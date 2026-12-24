//! Transactional desktop-icon exclusion for the Windows Explorer desktop view.
//!
//! This module deliberately fails closed when Explorer's layout mode is incompatible.
//! It never changes FOLDERFLAGS, file contents, names, selection state, or Explorer styles.
use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExclusionRect {
    /// Physical screen coordinates, in pixels.
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IconLayoutReport {
    pub moved: usize,
    pub restored: usize,
    pub skipped: usize,
    /// Entries still blocked from restoration and retained in the undo journal.
    pub pending: usize,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Journal {
    version: u32,
    explorer_pid: u32,
    view_mode: u32,
    spacing: [i32; 2],
    view_size: [i32; 2],
    layout_flags: u32,
    entries: Vec<JournalEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct JournalEntry {
    /// Desktop-relative child PIDL bytes. Renamed/deleted items intentionally won't match.
    pidl: Vec<u8>,
    original: [i32; 2],
    applied: [i32; 2],
}

fn journal_path(app: &AppHandle) -> Result<PathBuf, String> {
    let mut path = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Cannot resolve app data directory: {e}"))?;
    fs::create_dir_all(&path).map_err(|e| format!("Cannot create app data directory: {e}"))?;
    path.push("desktop-icon-layout-v1.json");
    Ok(path)
}

#[cfg(target_os = "windows")]
mod win {
    use super::*;
    use std::{collections::HashSet, mem, ptr};
    use windows::Win32::System::Variant::VARIANT;
    use windows::Win32::UI::Shell::Common::ITEMIDLIST;
    use windows::{
        core::{Interface, GUID},
        Win32::{
            Foundation::{HWND, POINT, RECT},
            Graphics::Gdi::{
                ClientToScreen, GetMonitorInfoW, MonitorFromPoint, MONITORINFO,
                MONITOR_DEFAULTTONEAREST,
            },
            System::Com::{
                CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, IServiceProvider,
                CLSCTX_ALL, COINIT_APARTMENTTHREADED,
            },
            UI::{
                Shell::{
                    IFolderView, IFolderView2, IShellBrowser, IShellWindows,
                    ShellWindowFindWindowOptions, ShellWindowTypeConstants, SVGIO_ALLVIEW,
                },
                WindowsAndMessaging::{GetClientRect, GetWindowThreadProcessId},
            },
        },
    };

    const SID_TOP_LEVEL_BROWSER: GUID = GUID::from_u128(0x4C96BE40915C11CF99D300AA004AE837);
    const FWF_AUTOARRANGE: u32 = 0x0000_0001;
    const FWF_SNAPTOGRID: u32 = 0x0000_0004;
    const SVSI_POSITIONITEM: u32 = 0x0000_8000;
    const MAX_DESKTOP_ITEMS: i32 = 4096;

    struct ComApartment {
        initialized: bool,
    }

    impl ComApartment {
        fn new() -> Result<Self, String> {
            // A dedicated blocking thread owns this STA for the full operation.
            unsafe {
                let result = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
                if result.0 < 0 {
                    return Err(format!(
                        "Could not initialize the Windows Shell COM apartment (HRESULT 0x{:08X}).",
                        result.0 as u32
                    ));
                }
            }
            Ok(Self { initialized: true })
        }
    }

    impl Drop for ComApartment {
        fn drop(&mut self) {
            if self.initialized {
                unsafe { CoUninitialize() };
            }
        }
    }

    struct OwnedPidl(*mut ITEMIDLIST);

    impl Drop for OwnedPidl {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe { CoTaskMemFree(Some(self.0.cast())) };
            }
        }
    }

    struct Item {
        pidl: OwnedPidl,
        key: Vec<u8>,
        point: POINT,
    }

    struct ViewMetadata {
        view_mode: u32,
        spacing: [i32; 2],
        view_size: [i32; 2],
        explorer_pid: u32,
        layout_flags: u32,
    }

    fn desktop_view() -> Result<(IFolderView, HWND), String> {
        unsafe {
            let shell_windows: IShellWindows = CoCreateInstance(
                &GUID::from_u128(0x9BA05972F6A811CFA44200A0C90A8F39),
                None,
                CLSCTX_ALL,
            )
            .map_err(|e| format!("Cannot connect to Explorer's Shell windows: {e}"))?;

            let location = VARIANT::from(0i32); // CSIDL_DESKTOP
            let empty = VARIANT::default();
            let mut shell_hwnd = 0i32;
            let dispatch = shell_windows
                .FindWindowSW(
                    &location,
                    &empty,
                    ShellWindowTypeConstants(8), // SWC_DESKTOP
                    &mut shell_hwnd,
                    ShellWindowFindWindowOptions(1), // SWFO_NEEDDISPATCH
                )
                .map_err(|e| format!("Explorer desktop view was not found: {e}"))?;

            let service: IServiceProvider = dispatch
                .cast()
                .map_err(|e| format!("Explorer desktop service provider unavailable: {e}"))?;
            let browser: IShellBrowser = service
                .QueryService(&SID_TOP_LEVEL_BROWSER)
                .map_err(|e| format!("Cannot query Explorer's top-level browser: {e}"))?;
            let shell_view = browser
                .QueryActiveShellView()
                .map_err(|e| format!("Explorer has no active desktop shell view: {e}"))?;
            let view: IFolderView = shell_view
                .cast()
                .map_err(|e| format!("Explorer desktop does not expose IFolderView: {e}"))?;
            let view_hwnd = shell_view
                .GetWindow()
                .map_err(|e| format!("Cannot obtain desktop view window: {e}"))?;
            Ok((view, view_hwnd))
        }
    }

    unsafe fn pidl_bytes(pidl: *const ITEMIDLIST) -> Result<Vec<u8>, String> {
        if pidl.is_null() {
            return Err("Explorer returned a null desktop item identifier.".into());
        }
        // ITEMIDLIST is a sequence of SHITEMID records terminated by cb == 0.
        // The pointer is owned by Explorer's COM result and remains valid until freed.
        let base = pidl.cast::<u8>();
        let mut offset = 0usize;
        loop {
            if offset > 65_535 {
                return Err("Desktop item identifier exceeded the safety limit.".into());
            }
            let cb = ptr::read_unaligned(base.add(offset).cast::<u16>()) as usize;
            offset = offset
                .checked_add(if cb == 0 {
                    2
                } else if cb >= 2 {
                    cb
                } else {
                    return Err("Explorer returned a malformed desktop item identifier.".into());
                })
                .ok_or_else(|| "Desktop item identifier length overflowed.".to_string())?;
            if cb == 0 {
                break;
            }
        }
        Ok(std::slice::from_raw_parts(base, offset).to_vec())
    }

    fn enumerate(view: &IFolderView) -> Result<Vec<Item>, String> {
        unsafe {
            let count = view
                .ItemCount(SVGIO_ALLVIEW)
                .map_err(|e| format!("Cannot count desktop icons: {e}"))?;
            if !(0..=MAX_DESKTOP_ITEMS).contains(&count) {
                return Err(format!(
                    "Desktop icon count {count} is outside the supported safety limit."
                ));
            }
            let mut items = Vec::with_capacity(count as usize);
            for index in 0..count {
                let raw = view
                    .Item(index)
                    .map_err(|e| format!("Cannot read desktop item {index}: {e}"))?;
                let pidl = OwnedPidl(raw);
                let key = pidl_bytes(pidl.0)?;
                let point = view
                    .GetItemPosition(pidl.0)
                    .map_err(|e| format!("Cannot read position for desktop item {index}: {e}"))?;
                items.push(Item { pidl, key, point });
            }
            Ok(items)
        }
    }

    fn intersects(x: i32, y: i32, w: i32, h: i32, r: [i32; 4]) -> bool {
        x < r[0] + r[2] && x + w > r[0] && y < r[1] + r[3] && y + h > r[1]
    }

    fn inside_monitor_work_area(x: i32, y: i32, w: i32, h: i32, view_origin: POINT) -> bool {
        unsafe {
            let center = POINT {
                x: view_origin.x + x + w / 2,
                y: view_origin.y + y + h / 2,
            };
            let monitor = MonitorFromPoint(center, MONITOR_DEFAULTTONEAREST);
            if monitor.0.is_null() {
                return false;
            }
            let mut info = MONITORINFO {
                cbSize: mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            if !GetMonitorInfoW(monitor, &mut info).as_bool() {
                return false;
            }

            let left = view_origin.x + x;
            let top = view_origin.y + y;
            let right = left + w;
            let bottom = top + h;
            left >= info.rcWork.left
                && top >= info.rcWork.top
                && right <= info.rcWork.right
                && bottom <= info.rcWork.bottom
        }
    }

    fn move_items(view: &IFolderView, items: &[&Item], positions: &[POINT]) -> Result<(), String> {
        if items.is_empty() {
            return Ok(());
        }
        let pidls: Vec<*const ITEMIDLIST> = items
            .iter()
            .map(|item| item.pidl.0 as *const ITEMIDLIST)
            .collect();
        unsafe {
            view.SelectAndPositionItems(
                pidls.len() as u32,
                pidls.as_ptr(),
                Some(positions.as_ptr()),
                SVSI_POSITIONITEM,
            )
            .map_err(|e| format!("Explorer rejected the desktop icon layout update: {e}"))?;
        }
        Ok(())
    }

    /// Remove the undo journal only after Explorer confirms every affected item
    /// has returned to its original position. A successful COM call alone is
    /// not proof that the shell applied the full layout transaction.
    fn rollback_and_clear_journal(
        view: &IFolderView,
        selected: &[&Item],
        assignments: &[(usize, POINT)],
        items: &[Item],
        journal: &PathBuf,
    ) -> bool {
        let original_positions: Vec<POINT> = assignments
            .iter()
            .map(|(index, _)| items[*index].point)
            .collect();
        if move_items(view, selected, &original_positions).is_err() {
            return false;
        }
        let Ok(current) = enumerate(view) else {
            return false;
        };
        let verified = assignments.iter().all(|(index, _)| {
            current.iter().any(|item| {
                item.key == items[*index].key
                    && item.point.x == items[*index].point.x
                    && item.point.y == items[*index].point.y
            })
        });
        verified && fs::remove_file(journal).is_ok()
    }

    fn view_metadata(view: &IFolderView, hwnd: HWND) -> Result<ViewMetadata, String> {
        unsafe {
            let view2: IFolderView2 = view
                .cast()
                .map_err(|e| format!("Explorer does not expose IFolderView2: {e}"))?;
            let flags = view2
                .GetCurrentFolderFlags()
                .map_err(|e| format!("Cannot inspect desktop icon arrangement settings: {e}"))?;
            if flags & FWF_AUTOARRANGE != 0 {
                return Err("For safety, turn OFF “Auto arrange icons” in the Windows desktop View menu, then retry. “Align icons to grid” may remain ON; the app will place moved icons on grid-aligned cells and will not change either Windows preference.".into());
            }

            let mut spacing = POINT { x: 0, y: 0 };
            view.GetSpacing(&mut spacing)
                .map_err(|e| format!("Cannot read desktop icon grid spacing: {e}"))?;
            if spacing.x <= 0 || spacing.y <= 0 || spacing.x > 1024 || spacing.y > 1024 {
                return Err("Explorer returned invalid desktop icon spacing.".into());
            }

            let view_mode = view
                .GetCurrentViewMode()
                .map_err(|e| format!("Cannot read desktop view mode: {e}"))?;
            let mut client = RECT::default();
            GetClientRect(hwnd, &mut client)
                .map_err(|e| format!("Cannot read desktop view bounds: {e}"))?;
            let mut process_id = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut process_id));
            if process_id == 0 || client.right <= client.left || client.bottom <= client.top {
                return Err(
                    "Explorer desktop view bounds or process identity are unavailable.".into(),
                );
            }
            Ok(ViewMetadata {
                view_mode,
                spacing: [spacing.x, spacing.y],
                view_size: [client.right - client.left, client.bottom - client.top],
                explorer_pid: process_id,
                layout_flags: flags & (FWF_AUTOARRANGE | FWF_SNAPTOGRID),
            })
        }
    }

    pub fn apply(app: &AppHandle, rect: ExclusionRect) -> Result<IconLayoutReport, String> {
        if rect.width <= 0
            || rect.height <= 0
            || rect.width > 20_000
            || rect.height > 20_000
            || !(-100_000..=100_000).contains(&rect.x)
            || !(-100_000..=100_000).contains(&rect.y)
        {
            return Err(
                "The icon exclusion rectangle has invalid dimensions or screen coordinates.".into(),
            );
        }
        let path = journal_path(app)?;
        if path.exists() {
            return Err("A previous icon-layout transaction is still recorded. Restore it before applying another exclusion zone.".into());
        }

        let _com = ComApartment::new()?;
        let (view, hwnd) = desktop_view()?;
        let ViewMetadata {
            view_mode,
            spacing,
            view_size,
            explorer_pid,
            layout_flags,
        } = view_metadata(&view, hwnd)?;

        let mut view_origin = POINT { x: 0, y: 0 };
        unsafe {
            if !ClientToScreen(hwnd, &mut view_origin).as_bool() {
                return Err("Cannot map desktop view coordinates to screen coordinates.".into());
            }
        }
        let exclusion = [
            rect.x - view_origin.x,
            rect.y - view_origin.y,
            rect.width,
            rect.height,
        ];
        if exclusion[0] < 0
            || exclusion[1] < 0
            || exclusion[0] + exclusion[2] > view_size[0]
            || exclusion[1] + exclusion[3] > view_size[1]
        {
            return Err("The exclusion zone is not fully inside the active desktop view. Multi-monitor or DPI coordinate mapping needs recalibration.".into());
        }

        let items = enumerate(&view)?;
        if items.is_empty() {
            return Ok(IconLayoutReport {
                moved: 0,
                restored: 0,
                skipped: 0,
                pending: 0,
                message: "No desktop icons need to move.".into(),
            });
        }

        let mut moving: Vec<usize> = items
            .iter()
            .enumerate()
            .filter_map(|(i, item)| {
                intersects(
                    item.point.x,
                    item.point.y,
                    spacing[0],
                    spacing[1],
                    exclusion,
                )
                .then_some(i)
            })
            .collect();
        moving.sort_by_key(|&i| (items[i].point.y, items[i].point.x));

        if moving.is_empty() {
            return Ok(IconLayoutReport {
                moved: 0,
                restored: 0,
                skipped: 0,
                pending: 0,
                message: "The globe area is already clear.".into(),
            });
        }

        let moving_set: HashSet<usize> = moving.iter().copied().collect();
        // Treat every existing icon as occupying a full grid cell. This also
        // catches manually placed icons whose coordinates are not grid-aligned.
        let mut occupied: Vec<(i32, i32)> = items
            .iter()
            .enumerate()
            .filter(|(i, _)| !moving_set.contains(i))
            .map(|(_, item)| (item.point.x, item.point.y))
            .collect();

        let anchor = items
            .first()
            .map(|item| {
                (
                    item.point.x.rem_euclid(spacing[0]),
                    item.point.y.rem_euclid(spacing[1]),
                )
            })
            .unwrap_or((0, 0));

        let mut candidates = Vec::new();
        let mut y = anchor.1;
        while y + spacing[1] <= view_size[1] {
            let mut x = anchor.0;
            while x + spacing[0] <= view_size[0] {
                if !intersects(x, y, spacing[0], spacing[1], exclusion)
                    && inside_monitor_work_area(x, y, spacing[0], spacing[1], view_origin)
                {
                    candidates.push(POINT { x, y });
                }
                x += spacing[0];
            }
            y += spacing[1];
        }

        let mut assignments = Vec::with_capacity(moving.len());
        for &index in &moving {
            let original = &items[index];
            let mut ranked = candidates.clone();
            ranked.sort_by(|a, b| {
                let da =
                    (a.x - original.point.x).abs() as i64 + (a.y - original.point.y).abs() as i64;
                let db =
                    (b.x - original.point.x).abs() as i64 + (b.y - original.point.y).abs() as i64;
                da.cmp(&db)
                    .then_with(|| a.y.cmp(&b.y))
                    .then_with(|| a.x.cmp(&b.x))
            });
            let destination = ranked.into_iter().find(|p| {
                !occupied.iter().any(|(ox, oy)| {
                    p.x < *ox + spacing[0] && p.x + spacing[0] > *ox
                        && p.y < *oy + spacing[1] && p.y + spacing[1] > *oy
                })
            }).ok_or_else(|| "There is not enough free desktop grid space to move every intersecting icon safely.".to_string())?;
            occupied.push((destination.x, destination.y));
            assignments.push((index, destination));
        }

        let entries: Vec<JournalEntry> = assignments
            .iter()
            .map(|(index, destination)| JournalEntry {
                pidl: items[*index].key.clone(),
                original: [items[*index].point.x, items[*index].point.y],
                applied: [destination.x, destination.y],
            })
            .collect();

        let journal = Journal {
            version: 1,
            explorer_pid,
            view_mode,
            spacing,
            view_size,
            layout_flags,
            entries,
        };

        // Persist the undo journal before touching Explorer. If the process dies mid-operation,
        // restore only items still found at the exact positions written in this journal.
        let serialized = serde_json::to_vec_pretty(&journal)
            .map_err(|e| format!("Cannot serialize icon-layout undo journal: {e}"))?;
        fs::write(&path, serialized)
            .map_err(|e| format!("Cannot persist icon-layout undo journal: {e}"))?;

        let selected: Vec<&Item> = assignments
            .iter()
            .map(|(index, _)| &items[*index])
            .collect();
        let positions: Vec<POINT> = assignments.iter().map(|(_, p)| *p).collect();
        if let Err(error) = move_items(&view, &selected, &positions) {
            let rollback_verified =
                rollback_and_clear_journal(&view, &selected, &assignments, &items, &path);
            return Err(if rollback_verified {
                error
            } else {
                format!("{error} Rollback could not be fully verified; the undo journal was preserved for recovery.")
            });
        }

        let verified = enumerate(&view);
        let all_moved = verified.as_ref().is_ok_and(|now| {
            assignments.iter().all(|(index, destination)| {
                now.iter().any(|item| {
                    item.key == items[*index].key
                        && item.point.x == destination.x
                        && item.point.y == destination.y
                })
            })
        });
        if !all_moved {
            let rollback_verified =
                rollback_and_clear_journal(&view, &selected, &assignments, &items, &path);
            return Err(if rollback_verified {
                "Explorer did not confirm every icon move. The original layout was restored and verified.".into()
            } else {
                "Explorer did not confirm every icon move. Rollback could not be fully verified; the undo journal was preserved for recovery.".into()
            });
        }

        Ok(IconLayoutReport {
            moved: assignments.len(),
            restored: 0,
            skipped: 0,
            pending: 0,
            message: format!("Moved {} desktop icon(s) outside the globe area. The original positions are saved for safe restoration.", assignments.len()),
        })
    }

    pub fn restore(app: &AppHandle) -> Result<IconLayoutReport, String> {
        let path = journal_path(app)?;
        if !path.exists() {
            return Ok(IconLayoutReport {
                moved: 0,
                restored: 0,
                skipped: 0,
                pending: 0,
                message: "No saved desktop icon layout exists.".into(),
            });
        }
        let bytes =
            fs::read(&path).map_err(|e| format!("Cannot read icon-layout undo journal: {e}"))?;
        let journal: Journal = serde_json::from_slice(&bytes).map_err(|e| {
            format!("Icon-layout undo journal is invalid; it was preserved for recovery: {e}")
        })?;
        if journal.version != 1 {
            return Err(
                "The saved icon-layout journal uses an unsupported version; it was preserved."
                    .into(),
            );
        }
        if journal.entries.len() > MAX_DESKTOP_ITEMS as usize
            || journal
                .spacing
                .iter()
                .any(|value| *value <= 0 || *value > 1024)
            || journal
                .view_size
                .iter()
                .any(|value| *value <= 0 || *value > 100_000)
        {
            return Err("The saved icon-layout journal contains invalid dimensions or too many entries; it was preserved.".into());
        }

        let _com = ComApartment::new()?;
        let (view, hwnd) = desktop_view()?;
        let ViewMetadata {
            view_mode,
            spacing,
            view_size,
            explorer_pid,
            layout_flags,
        } = view_metadata_allow_arrangement(&view, hwnd)?;
        if view_mode != journal.view_mode
            || spacing != journal.spacing
            || view_size != journal.view_size
            || layout_flags != journal.layout_flags
        {
            return Err("The desktop view or icon grid changed. Automatic restoration was stopped to avoid overwriting a newer layout; the undo journal was preserved.".into());
        }
        // Explorer PID changes are expected after a shell restart. The stable
        // PIDL plus exact applied-position checks below are the actual safety
        // gate, so a same-layout Explorer restart can recover the transaction.
        let explorer_restarted = explorer_pid != journal.explorer_pid;
        let position_is_valid = |position: &[i32; 2]| {
            position[0] >= 0
                && position[1] >= 0
                && position[0] <= view_size[0] - spacing[0]
                && position[1] <= view_size[1] - spacing[1]
        };
        if journal
            .entries
            .iter()
            .any(|entry| !position_is_valid(&entry.original) || !position_is_valid(&entry.applied))
        {
            return Err(
                "The saved icon-layout journal contains out-of-bounds positions; it was preserved."
                    .into(),
            );
        }

        let current = enumerate(&view)?;
        let mut eligible = Vec::new();
        let mut remaining_entries = Vec::new();
        let mut skipped = 0usize;

        for entry in &journal.entries {
            match current
                .iter()
                .enumerate()
                .find(|(_, item)| item.key == entry.pidl)
            {
                Some((index, item))
                    if item.point.x == entry.applied[0] && item.point.y == entry.applied[1] =>
                {
                    eligible.push((
                        index,
                        POINT {
                            x: entry.original[0],
                            y: entry.original[1],
                        },
                        entry.clone(),
                    ));
                }
                // A renamed, deleted or manually moved item is no longer
                // eligible for automatic restoration; never overwrite it.
                _ => skipped += 1,
            }
        }

        // Keep every current icon occupied until its own restoration is
        // accepted. This conservative ordering prevents a skipped item from
        // being overlapped by an earlier restoration target.
        let mut occupied: Vec<(i32, i32)> = current
            .iter()
            .map(|item| (item.point.x, item.point.y))
            .collect();
        let mut selected = Vec::new();
        let mut destinations = Vec::new();
        for (index, destination, entry) in eligible {
            let current_point = (current[index].point.x, current[index].point.y);
            if let Some(slot) = occupied.iter().position(|point| *point == current_point) {
                occupied.remove(slot);
            }
            let collides = occupied.iter().any(|(x, y)| {
                destination.x < *x + spacing[0]
                    && destination.x + spacing[0] > *x
                    && destination.y < *y + spacing[1]
                    && destination.y + spacing[1] > *y
            });
            if collides {
                skipped += 1;
                remaining_entries.push(entry);
                occupied.push(current_point);
            } else {
                selected.push(&current[index]);
                destinations.push(destination);
                occupied.push((destination.x, destination.y));
            }
        }

        move_items(&view, &selected, &destinations)?;
        let verified = enumerate(&view)?;
        let all_restored = selected
            .iter()
            .zip(destinations.iter())
            .all(|(item, destination)| {
                verified.iter().any(|now| {
                    now.key == item.key
                        && now.point.x == destination.x
                        && now.point.y == destination.y
                })
            });
        if !all_restored {
            return Err("Explorer did not confirm every restoration. The undo journal was preserved so the operation can be retried safely.".into());
        }

        let deferred_count = remaining_entries.len();
        if deferred_count == 0 {
            fs::remove_file(&path).map_err(|e| {
                format!("Icons were restored, but the undo journal could not be removed: {e}")
            })?;
        } else {
            let mut updated_journal = journal.clone();
            updated_journal.entries = remaining_entries;
            let serialized = serde_json::to_vec_pretty(&updated_journal)
                .map_err(|e| format!("Cannot update remaining icon-layout undo entries: {e}"))?;
            fs::write(&path, serialized)
                .map_err(|e| format!("Icons were partly restored, but remaining undo entries could not be saved: {e}"))?;
        }
        let restart_note = if explorer_restarted {
            "Explorer restarted; matching items were checked by stable ID and exact applied position. "
        } else {
            ""
        };
        let deferred = if deferred_count == 0 {
            String::new()
        } else {
            format!(" {deferred_count} still-blocked icon(s) remain in the undo journal for a later retry.")
        };
        Ok(IconLayoutReport {
            moved: 0,
            restored: selected.len(),
            skipped,
            pending: deferred_count,
            message: format!("{restart_note}Restored {} icon(s); skipped {} changed, renamed, missing or blocked icon(s).{deferred}", selected.len(), skipped),
        })
    }

    fn view_metadata_allow_arrangement(
        view: &IFolderView,
        hwnd: HWND,
    ) -> Result<ViewMetadata, String> {
        unsafe {
            let view2: IFolderView2 = view
                .cast()
                .map_err(|e| format!("Cannot inspect desktop layout flags: {e}"))?;
            let flags = view2
                .GetCurrentFolderFlags()
                .map_err(|e| format!("Cannot inspect desktop layout flags: {e}"))?;
            let mut spacing = POINT { x: 0, y: 0 };
            view.GetSpacing(&mut spacing)
                .map_err(|e| format!("Cannot read desktop grid spacing: {e}"))?;
            let view_mode = view
                .GetCurrentViewMode()
                .map_err(|e| format!("Cannot read desktop view mode: {e}"))?;
            let mut client = RECT::default();
            GetClientRect(hwnd, &mut client)
                .map_err(|e| format!("Cannot read desktop view bounds: {e}"))?;
            let mut process_id = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut process_id));
            if spacing.x <= 0 || spacing.y <= 0 || spacing.x > 1024 || spacing.y > 1024
                || process_id == 0 || client.right <= client.left || client.bottom <= client.top
            {
                return Err("Explorer returned invalid desktop grid, bounds or process metadata.".into());
            }
            Ok(ViewMetadata {
                view_mode,
                spacing: [spacing.x, spacing.y],
                view_size: [client.right - client.left, client.bottom - client.top],
                explorer_pid: process_id,
                layout_flags: flags & (FWF_AUTOARRANGE | FWF_SNAPTOGRID),
            })
        }
    }
}

#[tauri::command]
pub async fn enable_icon_exclusion(
    app: AppHandle,
    rect: ExclusionRect,
) -> Result<IconLayoutReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            win::apply(&app, rect)
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (app, rect);
            Err("Desktop icon exclusion is only available on Windows.".into())
        }
    })
    .await
    .map_err(|e| format!("Icon exclusion worker failed: {e}"))?
}

#[tauri::command]
pub async fn restore_icon_layout(app: AppHandle) -> Result<IconLayoutReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            win::restore(&app)
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = app;
            Err("Desktop icon restoration is only available on Windows.".into())
        }
    })
    .await
    .map_err(|e| format!("Icon restoration worker failed: {e}"))?
}

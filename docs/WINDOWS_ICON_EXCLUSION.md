# Windows desktop icon exclusion

Status: IMPLEMENTED IN CODE / WINDOWS CI AND DEVICE VERIFICATION PENDING

## Implementation

- Native Rust module: `src-tauri/src/desktop_icons.rs`.
- Uses Explorer's documented Shell COM path: `IShellWindows` → `IShellBrowser` → `IFolderView`.
- Reads item positions and grid spacing, then moves only intersecting icons with `IFolderView::SelectAndPositionItems`.
- The globe's exclusion rectangle is derived from the rendered globe host bounds and passed in physical screen pixels.
- The feature is opt-in and defaults OFF.
- Before moving icons, a JSON undo journal is persisted in the application's per-user data directory.
- Restore matches the original child PIDL and only moves an item back when it is still at the exact position assigned by this transaction. Renamed, deleted, or manually moved items are skipped; still-blocked entries remain in the undo journal for a later retry.
- Restore is attempted when the globe is hidden, when the feature is disabled, during orderly tray exit, and on the next app startup.
- The app does not change Explorer folder flags, rename/delete files, modify file contents, or continuously poll/reposition icons.

## Deliberate safety limits

- **Auto Arrange must be OFF.** Explorer owns placement in this mode; the app refuses to move icons rather than changing a Windows preference behind the user's back.
- **Align to Grid may remain ON.** Candidate positions use Explorer's reported grid spacing and are selected only when their full cell does not overlap another icon or the exclusion rectangle.
- An Explorer PID change alone does not block recovery: after an Explorer restart, the app revalidates each item by stable PIDL and exact applied position. If view mode, grid spacing, layout flags, or desktop view size changed, automatic restore is refused and the journal is preserved.
- If a user moves, renames, or deletes an affected item, restoration skips it rather than overwriting the newer user action.
- Mixed-DPI and multi-monitor coordinate mapping still require physical-device verification. If the supplied rectangle does not fit inside the active desktop view, the operation fails closed.

## Required Windows acceptance tests

1. Auto Arrange OFF + Align to Grid ON: enable, verify no icon overlaps the globe, disable, verify unchanged icons return.
2. Auto Arrange OFF + Align to Grid OFF: same test.
3. Auto Arrange ON: operation must refuse without moving any icon or changing Explorer settings.
4. Manually move one relocated icon before restore: that icon must remain where the user placed it; other unchanged icons should restore.
5. Rename/delete/create desktop items while enabled; test Recycle Bin and OneDrive placeholders.
6. Hide/show the globe, orderly exit, force-terminate and restart the app; verify recovery behavior.
7. Test mixed-DPI multi-monitor, resolution changes, Explorer restart, sleep/wake, taskbar placement, and icon sizes.
8. Verify right-click, drag/drop, selection, copy, move, delete, and desktop refresh remain normal.

A successful GitHub build is not a substitute for these Explorer runtime tests. This feature must remain labelled unverified until the Windows acceptance matrix is completed.

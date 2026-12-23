# Windows desktop icon exclusion — implementation design

Status: RESEARCHED / NOT IMPLEMENTED

## Finding

The wallpaper plugin places the application behind Explorer's desktop icon layer. It does not reserve an icon-free region. The relevant supported Shell abstraction is the desktop folder's `IFolderView` interface:

- `GetItemPosition` reads an icon's position.
- `SelectAndPositionItems` can position one or more desktop items.
- `GetDefaultSpacing` / `GetSpacing` expose the icon-grid spacing.

Microsoft API references:
- https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nn-shobjidl_core-ifolderview
- https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-ifolderview-getitemposition
- https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-ifolderview-selectandpositionitems

## Safe implementation contract

A production implementation must not continuously fight Explorer's auto-arrange or silently rewrite the user's desktop layout.

1. Default OFF. No icon position is changed until the user explicitly enables the exclusion zone.
2. Capture a snapshot before moving anything: stable Shell item identity/PIDL-derived key, original icon coordinates, monitor identity, DPI, desktop view mode, and icon spacing.
3. Calculate a collision-free destination outside the globe's exclusion rectangle, respecting the current icon grid, work area, taskbar, multi-monitor coordinate space and DPI scale.
4. Move only icons intersecting the exclusion rectangle. Preserve relative order where possible. Never rename, delete, select, open or alter file contents.
5. Keep an undo journal and restore only entries whose identity still resolves and whose position has not subsequently been changed by the user.
6. If Explorer restarts, the display topology changes, the desktop view mode changes, or any Shell call fails, stop moving icons and report the condition.
7. Provide immediate Disable + Restore previous positions. If restoration is ambiguous, ask before overwriting newer user positions.
8. Test with Auto Arrange ON/OFF, Align to Grid ON/OFF, OneDrive/cloud placeholders, hidden/system icons, multiple monitors, mixed DPI, Explorer restart, and icons created/renamed/deleted while enabled.

## Why this is not implemented as a blind shortcut

The Shell APIs can move desktop items, but they do not provide a native declarative "reserved rectangle" for a wallpaper object. Moving icons is a user-visible mutation. The implementation must therefore be transactional and reversible; a periodic loop that repositions icons would be unsafe and could destroy the user's carefully arranged desktop.

## Current product behavior

The globe remains behind desktop icons. Icon exclusion is not available yet and must not be advertised as implemented.

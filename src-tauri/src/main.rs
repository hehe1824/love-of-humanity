#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod desktop_icons;

use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Emitter, Manager,
};
use tauri_plugin_wallpaper::{AttachRequest, DetachRequest, WallpaperExt};

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            desktop_icons::enable_icon_exclusion,
            desktop_icons::restore_icon_layout
        ])
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .app_name("Love of Humanity")
                .build(),
        )
        .plugin(tauri_plugin_wallpaper::init())
        .setup(|app| {
            // Attach the transparent scene to the Windows desktop wallpaper layer.
            // The wallpaper plugin keeps Explorer's icon layer above this window.
            if let Some(window) = app.get_webview_window("main") {
                let handle = app.handle();
                let request = window
                    .primary_monitor()
                    .ok()
                    .flatten()
                    .and_then(|monitor| {
                        monitor.name().map(|name| {
                            AttachRequest::new(window.label())
                                .with_monitor(name)
                                .with_input_forwarding(true, false)
                        })
                    })
                    .unwrap_or_else(|| {
                        AttachRequest::new(window.label()).with_input_forwarding(true, false)
                    });
                if let Err(error) = handle.wallpaper().attach(request) {
                    eprintln!("Failed to attach Love of Humanity to the desktop: {error}");
                }
            }

            let show_hide =
                MenuItem::with_id(app, "show_hide", "显示 / 隐藏地球", true, None::<&str>)?;
            let pause = MenuItem::with_id(app, "pause", "暂停 / 恢复展示", true, None::<&str>)?;
            let next = MenuItem::with_id(app, "next", "下一条知识", true, None::<&str>)?;
            let immersive =
                MenuItem::with_id(app, "immersive", "切换沉浸模式", true, None::<&str>)?;
            let settings = MenuItem::with_id(app, "settings", "设置", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "退出 Love of Humanity", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[&show_hide, &pause, &next, &immersive, &settings, &quit],
            )?;

            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Love of Humanity")
                .on_menu_event(|app, event| {
                    match event.id().as_ref() {
                        "show_hide" => {
                            let _ = app.emit("tray://toggle-wallpaper", ());
                        }
                        "pause" => {
                            let _ = app.emit("tray://pause", ());
                        }
                        "next" => {
                            let _ = app.emit("tray://next", ());
                        }
                        "immersive" => {
                            let _ = app.emit("tray://immersive", ());
                        }
                        "settings" => {
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = window.emit("tray://settings", ());
                            }
                        }
                        "quit" => {
                            // Restore the user's icon layout before detaching the wallpaper layer.
                            let handle = app.clone();
                            tauri::async_runtime::spawn(async move {
                                if let Err(error) =
                                    desktop_icons::restore_icon_layout(handle.clone()).await
                                {
                                    eprintln!(
                                        "Desktop icon restoration on exit needs attention: {error}"
                                    );
                                }
                                let wallpaper = handle.wallpaper();
                                let _ = wallpaper.detach(DetachRequest::new("main"));
                                let _ = wallpaper.reset();
                                handle.exit(0);
                            });
                        }
                        _ => {}
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Love of Humanity");
}

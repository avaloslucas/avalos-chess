pub mod chess;
pub mod commands;
pub mod engine_manager;
pub mod utils;

use crate::commands::AppState;
use crate::engine_manager::EngineManager;
use crate::utils::db::GameDatabase;
use crate::utils::paths::{db_path, resolve_data_dir, resolve_resource_dir_with_extra};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{Manager, RunEvent};

/// Versión unificada de Avalos Chess derivada directamente de `Cargo.toml`.
pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

fn find_cli_value(args: &[String], flag: &str) -> Option<String> {
    args.windows(2)
        .find(|w| w[0] == flag)
        .map(|w| w[1].clone())
}

#[cfg(target_os = "linux")]
fn configure_linux_webview_performance(app: &tauri::App) {
    use webkit2gtk::{HardwareAccelerationPolicy, SettingsExt, WebViewExt};

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.with_webview(|wv| {
            let wk = wv.inner();
            if let Some(settings) = WebViewExt::settings(&wk) {
                let force_sw = std::env::var("AVALOS_SW_RENDER").ok().as_deref() == Some("1")
                    || std::env::var("WEBKIT_DISABLE_COMPOSITING_MODE")
                        .ok()
                        .as_deref()
                        == Some("1");
                if !force_sw {
                    settings.set_hardware_acceleration_policy(HardwareAccelerationPolicy::Always);
                    settings.set_enable_webgl(true);
                }
                settings.set_enable_smooth_scrolling(true);
                settings.set_enable_page_cache(true);
            }
        });
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--version" || a == "-V") {
        println!("Avalos Chess v{}", APP_VERSION);
        return;
    }

    let cli_data_dir: Option<PathBuf> = find_cli_value(&args, "--data-dir").map(PathBuf::from);

    let app = tauri::Builder::default()
        .setup(move |app| {
            let tauri_res_dir = app.path().resource_dir().ok();
            let resource_dir = resolve_resource_dir_with_extra(tauri_res_dir.as_deref());
            let data_dir = resolve_data_dir(&resource_dir, cli_data_dir.as_deref());
            let sqlite_path = db_path(&data_dir);

            let engines = EngineManager::from_workspace(&resource_dir);
            let db = Arc::new(
                GameDatabase::open(&sqlite_path)
                    .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?,
            );

            println!(
                "Avalos Chess v{} (Tauri v2) iniciado. Recursos: {} | Datos: {} | Base SQLite: {}",
                APP_VERSION,
                resource_dir.display(),
                data_dir.display(),
                db.path().display()
            );
            for eng in engines.list_engines() {
                println!(
                    "  - [{}] {} ({})",
                    if eng.available { "OK" } else { "FALTA" },
                    eng.name,
                    eng.id
                );
            }

            let warmup_engines = engines.clone();
            tauri::async_runtime::spawn(async move {
                warmup_engines.warmup_defaults();
            });

            app.manage(AppState { engines, db });

            #[cfg(target_os = "linux")]
            configure_linux_webview_performance(app);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_app_version,
            commands::list_engines,
            commands::engine_play,
            commands::engine_compare,
            commands::engine_review,
            commands::engine_review_stream,
            commands::cancel_game_review,
            commands::start_eval_bar,
            commands::stop_eval_bar,
            commands::start_analysis_stream,
            commands::stop_analysis_stream,
            commands::list_games,
            commands::get_game,
            commands::create_game,
            commands::delete_game,
            commands::import_bulk_pgn,
        ])
        .build(tauri::generate_context!())
        .expect("Error al construir la aplicación Avalos Chess (Tauri v2)");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<AppState>() {
                let engines = state.engines.clone();
                tauri::async_runtime::block_on(async move {
                    engines.shutdown_all().await;
                });
            }
        }
    });
}

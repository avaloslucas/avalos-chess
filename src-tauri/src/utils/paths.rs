//! Resolución de rutas de recursos (solo lectura) y datos persistentes (escritura)
//! para ejecución tanto en desarrollo local como empaquetado en AppImage / Linux.

use std::ffi::OsString;
use std::fs::OpenOptions;
use std::path::{Path, PathBuf};

pub const APP_DIR_NAME: &str = "avalos-chess";

#[derive(Debug, Default, Clone)]
struct EnvSnapshot {
    resources_dir: Option<PathBuf>,
    data_dir: Option<PathBuf>,
    appdir: Option<PathBuf>,
    appimage: Option<PathBuf>,
    xdg_data_home: Option<PathBuf>,
    home: Option<PathBuf>,
}

impl EnvSnapshot {
    fn from_process() -> Self {
        let non_empty = |key: &str| -> Option<PathBuf> {
            let val: OsString = std::env::var_os(key)?;
            if val.is_empty() {
                None
            } else {
                Some(PathBuf::from(val))
            }
        };
        Self {
            resources_dir: non_empty("AVALOS_RESOURCES_DIR"),
            data_dir: non_empty("AVALOS_DATA_DIR"),
            appdir: non_empty("APPDIR"),
            appimage: non_empty("APPIMAGE"),
            xdg_data_home: non_empty("XDG_DATA_HOME"),
            home: non_empty("HOME"),
        }
    }
}

fn has_resources(dir: &Path) -> bool {
    dir.join("config/engines.toml").is_file() || dir.join("engines").is_dir()
}

fn is_dir_writable(resource_dir: &Path) -> bool {
    let probe_dir = {
        let data = resource_dir.join("data");
        if data.is_dir() {
            data
        } else {
            resource_dir.to_path_buf()
        }
    };
    let probe = probe_dir.join(format!(".avalos_write_probe_{}", std::process::id()));
    match OpenOptions::new().write(true).create_new(true).open(&probe) {
        Ok(_) => {
            let _ = std::fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

fn resolve_resource_dir_with(
    env: &EnvSnapshot,
    cwd: Option<&Path>,
    current_exe: Option<&Path>,
    extra_dir: Option<&Path>,
) -> PathBuf {
    if let Some(ref explicit) = env.resources_dir {
        if has_resources(explicit) || explicit.is_dir() {
            return explicit.clone();
        }
    }

    if let Some(ref appdir) = env.appdir {
        let bundled = appdir.join("usr/share").join(APP_DIR_NAME);
        if has_resources(&bundled) {
            return bundled;
        }
    }

    if let Some(extra) = extra_dir {
        if has_resources(extra) {
            return extra.to_path_buf();
        }
    }

    if let Some(cwd_path) = cwd {
        if has_resources(cwd_path) {
            return cwd_path.to_path_buf();
        }
        // En `cargo tauri dev`, el CWD suele ser `src-tauri/` y los recursos viven en el padre.
        if let Some(parent) = cwd_path.parent() {
            if has_resources(parent) {
                return parent.to_path_buf();
            }
        }
    }

    if let Some(exe_path) = current_exe {
        for ancestor in exe_path.ancestors().skip(1) {
            if has_resources(ancestor) {
                return ancestor.to_path_buf();
            }
            let installed = ancestor.join("share").join(APP_DIR_NAME);
            if has_resources(&installed) {
                return installed;
            }
        }
    }

    PathBuf::from(".")
}

fn resolve_data_dir_with(
    resource_dir: &Path,
    cli_override: Option<&Path>,
    env: &EnvSnapshot,
    resource_writable: bool,
) -> PathBuf {
    if let Some(explicit) = cli_override {
        return explicit.to_path_buf();
    }
    if let Some(ref explicit) = env.data_dir {
        return explicit.clone();
    }

    let packaged = env.appimage.is_some() || env.appdir.is_some() || !resource_writable;
    if packaged {
        if let Some(ref xdg) = env.xdg_data_home {
            return xdg.join(APP_DIR_NAME);
        }
        if let Some(ref home) = env.home {
            return home.join(".local/share").join(APP_DIR_NAME);
        }
        return std::env::temp_dir().join(APP_DIR_NAME);
    }

    resource_dir.join("data")
}

/// Resuelve el directorio de recursos (config/engines.toml y engines/).
/// Puede estar en un sistema de archivos de solo lectura (como `$APPDIR` en AppImage).
pub fn resolve_resource_dir() -> PathBuf {
    resolve_resource_dir_with_extra(None)
}

/// Igual que `resolve_resource_dir`, permitiendo pasar `app.path().resource_dir()` de Tauri.
pub fn resolve_resource_dir_with_extra(extra_dir: Option<&Path>) -> PathBuf {
    let env = EnvSnapshot::from_process();
    let cwd = std::env::current_dir().ok();
    let exe = std::env::current_exe().ok();
    resolve_resource_dir_with(&env, cwd.as_deref(), exe.as_deref(), extra_dir)
}

/// Resuelve el directorio escribible de datos del usuario (SQLite y WebView).
/// En modo AppImage o cuando los recursos son de solo lectura usa `$XDG_DATA_HOME/avalos-chess`
/// (o `~/.local/share/avalos-chess`). En desarrollo local mantiene `<workspace>/data`.
pub fn resolve_data_dir(resource_dir: &Path, cli_override: Option<&Path>) -> PathBuf {
    let env = EnvSnapshot::from_process();
    let writable = if env.appimage.is_some() || env.appdir.is_some() || cli_override.is_some() || env.data_dir.is_some() {
        false
    } else {
        is_dir_writable(resource_dir)
    };
    resolve_data_dir_with(resource_dir, cli_override, &env, writable)
}

/// Ruta de la base SQLite dentro del directorio de datos.
pub fn db_path(data_dir: &Path) -> PathBuf {
    data_dir.join("games").join("avalos.db")
}

/// Ruta persistente para almacenamiento del WebView (`localStorage`, cookies, caché).
pub fn webview_data_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("webview")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "avalos_paths_test_{}_{}",
            label,
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn resolves_resources_from_appdir_and_explicit_env() {
        let root = make_temp_dir("resources");
        let appdir_share = root.join("appdir/usr/share/avalos-chess/config");
        std::fs::create_dir_all(&appdir_share).unwrap();
        std::fs::write(appdir_share.join("engines.toml"), "").unwrap();

        let env_appdir = EnvSnapshot {
            appdir: Some(root.join("appdir")),
            ..Default::default()
        };
        assert_eq!(
            resolve_resource_dir_with(&env_appdir, None, None, None),
            root.join("appdir/usr/share/avalos-chess")
        );

        let custom = root.join("custom_res");
        std::fs::create_dir_all(&custom).unwrap();
        let env_explicit = EnvSnapshot {
            resources_dir: Some(custom.clone()),
            appdir: Some(root.join("appdir")),
            ..Default::default()
        };
        assert_eq!(resolve_resource_dir_with(&env_explicit, None, None, None), custom);

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn resolves_installed_share_from_exe_ancestor() {
        let root = make_temp_dir("exe_ancestor");
        let bin_dir = root.join("usr/bin");
        let share_cfg = root.join("usr/share/avalos-chess/config");
        std::fs::create_dir_all(&bin_dir).unwrap();
        std::fs::create_dir_all(&share_cfg).unwrap();
        std::fs::write(share_cfg.join("engines.toml"), "").unwrap();

        let exe = bin_dir.join("avalos-chess");
        let resolved = resolve_resource_dir_with(&EnvSnapshot::default(), None, Some(&exe), None);
        assert_eq!(resolved, root.join("usr/share/avalos-chess"));

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn resolves_data_dir_for_appimage_xdg_cli_and_dev() {
        let res = PathBuf::from("/opt/avalos");

        // AppImage + XDG_DATA_HOME
        let env_xdg = EnvSnapshot {
            appimage: Some(PathBuf::from("/tmp/Avalos.AppImage")),
            xdg_data_home: Some(PathBuf::from("/home/u/.xdg-data")),
            home: Some(PathBuf::from("/home/u")),
            ..Default::default()
        };
        assert_eq!(
            resolve_data_dir_with(&res, None, &env_xdg, true),
            PathBuf::from("/home/u/.xdg-data/avalos-chess")
        );

        // AppImage sin XDG_DATA_HOME -> ~/.local/share/avalos-chess
        let env_home = EnvSnapshot {
            appdir: Some(PathBuf::from("/tmp/.mount_Avalos")),
            home: Some(PathBuf::from("/home/u")),
            ..Default::default()
        };
        assert_eq!(
            resolve_data_dir_with(&res, None, &env_home, true),
            PathBuf::from("/home/u/.local/share/avalos-chess")
        );

        // Override CLI tiene prioridad máxima
        assert_eq!(
            resolve_data_dir_with(&res, Some(Path::new("/custom/data")), &env_xdg, true),
            PathBuf::from("/custom/data")
        );

        // Override por AVALOS_DATA_DIR
        let env_override = EnvSnapshot {
            data_dir: Some(PathBuf::from("/env/data")),
            ..env_xdg
        };
        assert_eq!(
            resolve_data_dir_with(&res, None, &env_override, true),
            PathBuf::from("/env/data")
        );

        // Desarrollo local escribible -> <resource_dir>/data
        assert_eq!(
            resolve_data_dir_with(&res, None, &EnvSnapshot::default(), true),
            PathBuf::from("/opt/avalos/data")
        );

        // Directorio de recursos solo lectura -> XDG/HOME
        let env_ro = EnvSnapshot {
            home: Some(PathBuf::from("/home/u")),
            ..Default::default()
        };
        assert_eq!(
            resolve_data_dir_with(&res, None, &env_ro, false),
            PathBuf::from("/home/u/.local/share/avalos-chess")
        );
    }
}

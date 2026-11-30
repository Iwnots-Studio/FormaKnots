#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Manager, RunEvent, State};
use tauri_plugin_dialog::DialogExt;

struct SidecarState {
    child: Mutex<Option<Child>>,
    port: Mutex<u16>,
    port_file: PathBuf,
    ipc_token: String,
    launch_files: Mutex<Vec<PathBuf>>,
}

/// Output folder the user picked; persisted so the renderer never supplies a raw path.
struct OutputDirState {
    store_file: PathBuf,
}

impl OutputDirState {
    fn current(&self) -> Option<PathBuf> {
        let raw = fs::read_to_string(&self.store_file).ok()?;
        let dir = PathBuf::from(raw.trim());
        dir.is_dir().then_some(dir)
    }
}

#[derive(Serialize)]
struct WorkerEndpointInfo {
    base_url: String,
    ipc_token: String,
    ready: bool,
}

#[derive(Serialize)]
struct NativeFilePayload {
    name: String,
    mime: String,
    data_base64: String,
}

fn guess_mime_from_ext(path: &Path) -> String {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "pdf" => "application/pdf",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "gif" => "image/gif",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "zip" => "application/zip",
        "csv" => "text/csv",
        "json" => "application/json",
        "md" => "text/markdown",
        _ => "application/octet-stream",
    }
    .to_string()
}

fn resolve_sidecar_executable() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let exe_dir = exe.parent()?;
    let triple = if cfg!(target_os = "windows") {
        "x86_64-pc-windows-msvc"
    } else if cfg!(target_os = "macos") {
        if cfg!(target_arch = "aarch64") {
            "aarch64-apple-darwin"
        } else {
            "x86_64-apple-darwin"
        }
    } else {
        "x86_64-unknown-linux-gnu"
    };

    let ext = if cfg!(target_os = "windows") { ".exe" } else { "" };
    let candidates = [
        exe_dir.join(format!("formaknot-worker{ext}")),
        exe_dir.join(format!("formaknot-worker-{triple}{ext}")),
        exe_dir
            .join("binaries")
            .join(format!("formaknot-worker-{triple}{ext}")),
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("binaries")
            .join(format!("formaknot-worker-{triple}{ext}")),
    ];

    candidates.into_iter().find(|p| p.is_file())
}

fn spawn_sidecar(app_data_dir: &Path, ipc_token: &str) -> (Option<Child>, u16, PathBuf) {
    let port_file = app_data_dir.join("sidecar.port");
    let Some(sidecar_path) = resolve_sidecar_executable() else {
        return (None, 0, port_file);
    };

    let _ = fs::remove_file(&port_file);

    let mut cmd = Command::new(&sidecar_path);
    cmd.args([
        "--host",
        "127.0.0.1",
        "--port",
        "0",
        "--port-file",
        &port_file.to_string_lossy(),
        "--data-dir",
        &app_data_dir.to_string_lossy(),
        "--ipc-token",
        ipc_token,
    ])
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::null());

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }

    let Ok(mut child) = cmd.spawn() else {
        return (None, 0, port_file);
    };

    let start = Instant::now();
    let mut resolved_port: u16 = 0;
    while start.elapsed() < Duration::from_secs(25) {
        if let Ok(raw) = fs::read_to_string(&port_file) {
            if let Ok(p) = raw.trim().parse::<u16>() {
                resolved_port = p;
                break;
            }
        }
        if let Ok(Some(_)) = child.try_wait() {
            break;
        }
        std::thread::sleep(Duration::from_millis(120));
    }

    (Some(child), resolved_port, port_file)
}

#[tauri::command]
fn get_worker_endpoint(state: State<'_, SidecarState>) -> WorkerEndpointInfo {
    let mut port_guard = state.port.lock().unwrap_or_else(|e| e.into_inner());
    if *port_guard == 0 {
        if let Ok(raw) = fs::read_to_string(&state.port_file) {
            if let Ok(p) = raw.trim().parse::<u16>() {
                *port_guard = p;
            }
        }
    }
    let resolved = *port_guard;
    WorkerEndpointInfo {
        base_url: if resolved > 0 {
            format!("http://127.0.0.1:{resolved}")
        } else {
            String::new()
        },
        ipc_token: state.ipc_token.clone(),
        ready: resolved > 0,
    }
}

#[tauri::command]
fn take_launch_files(state: State<'_, SidecarState>) -> Vec<NativeFilePayload> {
    let mut guard = state.launch_files.lock().unwrap_or_else(|e| e.into_inner());
    let paths: Vec<PathBuf> = guard.drain(..).collect();
    paths
        .into_iter()
        .filter_map(|p| {
            let bytes = fs::read(&p).ok()?;
            let name = p.file_name()?.to_string_lossy().to_string();
            Some(NativeFilePayload {
                name,
                mime: guess_mime_from_ext(&p),
                data_base64: B64.encode(bytes),
            })
        })
        .collect()
}

#[tauri::command]
async fn save_exported_file(
    app: tauri::AppHandle,
    suggested_name: String,
    base64_data: String,
) -> Result<bool, String> {
    let bytes = B64
        .decode(base64_data.as_bytes())
        .map_err(|e| format!("Invalid payload encoding: {e}"))?;

    let picked = app
        .dialog()
        .file()
        .set_file_name(&suggested_name)
        .blocking_save_file();

    let Some(file_path) = picked else {
        return Ok(false);
    };

    let path = file_path
        .into_path()
        .map_err(|e| format!("Invalid destination path: {e}"))?;
    fs::write(path, bytes).map_err(|e| format!("Failed writing file: {e}"))?;
    Ok(true)
}

#[tauri::command]
fn get_output_dir(state: State<'_, OutputDirState>) -> Option<String> {
    state.current().map(|d| d.to_string_lossy().to_string())
}

#[tauri::command]
async fn pick_output_dir(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let Some(picked) = app.dialog().file().blocking_pick_folder() else {
        return Ok(None);
    };
    let dir = picked
        .into_path()
        .map_err(|e| format!("Invalid folder: {e}"))?;
    let state = app.state::<OutputDirState>();
    fs::write(&state.store_file, dir.to_string_lossy().as_bytes())
        .map_err(|e| format!("Failed remembering folder: {e}"))?;
    Ok(Some(dir.to_string_lossy().to_string()))
}

#[tauri::command]
fn clear_output_dir(state: State<'_, OutputDirState>) {
    let _ = fs::remove_file(&state.store_file);
}

/// Only a bare file name is accepted: no separators, no `..`, nothing that escapes the picked folder.
fn safe_file_name(name: &str) -> Option<&str> {
    let trimmed = name.trim();
    let ok = !trimmed.is_empty()
        && trimmed != "."
        && trimmed != ".."
        && !trimmed.contains(['/', '\\', ':', '\0'])
        && Path::new(trimmed).file_name().map(|f| f == trimmed).unwrap_or(false);
    ok.then_some(trimmed)
}

#[tauri::command]
async fn save_to_output_dir(
    state: State<'_, OutputDirState>,
    file_name: String,
    base64_data: String,
) -> Result<String, String> {
    let dir = state.current().ok_or("No output folder selected")?;
    let name = safe_file_name(&file_name).ok_or("Invalid file name")?;
    let bytes = B64
        .decode(base64_data.as_bytes())
        .map_err(|e| format!("Invalid payload encoding: {e}"))?;

    let path = Path::new(name);
    let stem = path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let ext = path.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    let mut target = dir.join(name);
    let mut n = 1;
    while target.exists() {
        target = dir.join(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    fs::write(&target, bytes).map_err(|e| format!("Failed writing file: {e}"))?;
    Ok(target.to_string_lossy().to_string())
}

fn shutdown_sidecar(app: &tauri::AppHandle) {
    let state = app.state::<SidecarState>();
    let mut guard = state.child.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(mut child) = guard.take() {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            let pid = child.id().to_string();
            let _ = Command::new("taskkill")
                .args(["/PID", &pid, "/T", "/F"])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .creation_flags(0x08000000)
                .status();
        }
        let _ = child.kill();
        let _ = child.wait();
    }
    if let Ok(dir) = app.path().app_local_data_dir() {
        let _ = fs::remove_dir_all(dir.join("tmp"));
        let _ = fs::remove_file(dir.join("sidecar.port"));
    }
}

fn main() {
    let launch_files: Vec<PathBuf> = std::env::args_os()
        .skip(1)
        .map(PathBuf::from)
        .filter(|p| p.is_file())
        .collect();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(move |app| {
            let data_dir = app
                .path()
                .app_local_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("formaknot-desktop"));
            let _ = fs::create_dir_all(&data_dir);

            let ipc_token = uuid::Uuid::new_v4().to_string();
            let (child, port, port_file) = spawn_sidecar(&data_dir, &ipc_token);

            app.manage(SidecarState {
                child: Mutex::new(child),
                port: Mutex::new(port),
                port_file,
                ipc_token,
                launch_files: Mutex::new(launch_files.clone()),
            });
            app.manage(OutputDirState {
                store_file: data_dir.join("output_dir.txt"),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_worker_endpoint,
            take_launch_files,
            save_exported_file,
            get_output_dir,
            pick_output_dir,
            clear_output_dir,
            save_to_output_dir
        ])
        .build(tauri::generate_context!())
        .expect("error building FormaKnot Desktop application");

    app.run(|app_handle, event| {
        if matches!(event, RunEvent::Exit | RunEvent::ExitRequested { .. }) {
            shutdown_sidecar(app_handle);
        }
    });
}

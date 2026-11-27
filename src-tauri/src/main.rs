#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod workspace;
use std::path::Path;
use tauri::ipc::Channel;

async fn worker<T: Send + 'static>(
    job: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(job)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn inspect(root: String) -> Result<workspace::Snapshot, String> {
    worker(move || workspace::snapshot(Path::new(&root))).await
}

#[tauri::command]
async fn create_folder(root: String, row: String) -> Result<(), String> {
    worker(move || workspace::create(Path::new(&root), &row)).await
}

#[tauri::command]
async fn open_folder(root: String, row: String) -> Result<(), String> {
    worker(move || workspace::explore(Path::new(&root), &row)).await
}

#[tauri::command]
async fn publish(
    root: String,
    row: String,
    message: String,
    push_only: bool,
    output: Channel<String>,
) -> Result<(), String> {
    worker(move || {
        workspace::publish(Path::new(&root), &row, &message, push_only, |line| {
            let _ = output.send(line);
        })
    })
    .await
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            inspect,
            create_folder,
            open_folder,
            publish
        ])
        .run(tauri::generate_context!())
        .expect("could not launch FestinaLente");
}

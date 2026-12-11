// APRA Billing Book — desktop shell (Windows and macOS).
// The window shows the bundled copy of the website (apps/www). Two small commands give the page
// what a browser normally provides: a Save dialog for exports and the system print dialog.
use tauri_plugin_dialog::DialogExt;

/// Ask where to save an export (CSV / JSON backup) and write it. Returns the saved path,
/// or None if the person cancelled the dialog.
#[tauri::command]
async fn save_text_file(app: tauri::AppHandle, filename: String, contents: String) -> Result<Option<String>, String> {
    let ext = std::path::Path::new(&filename)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_string();
    let mut dialog = app.dialog().file().set_file_name(&filename);
    if !ext.is_empty() {
        let label = if ext.eq_ignore_ascii_case("csv") { "CSV (opens in Excel)" } else { "File" };
        dialog = dialog.add_filter(label, &[ext.as_str()]);
    }
    let Some(chosen) = dialog.blocking_save_file() else { return Ok(None) };
    let path = chosen.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, contents.as_bytes()).map_err(|e| e.to_string())?;
    Ok(Some(path.display().to_string()))
}

/// Open the system print dialog for the page (prints the invoice view prepared by the page).
#[tauri::command]
fn print_page(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![save_text_file, print_page])
        .run(tauri::generate_context!())
        .expect("error while running APRA Billing Book");
}

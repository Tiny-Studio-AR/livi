mod clipboard;
mod convert;
mod files;
mod images;
mod jobs;
mod launch;
mod markdown;
mod mcp;
mod ocr;
mod pdf;
mod pdf_text;
mod preview;
mod store;
mod table;
mod table_out;
mod watermark;
mod winimage;

use tauri::Manager;

/// En una pantalla más baja que la ventana de siempre, la ventana se achica a lo que
/// entra: si no, el botón queda debajo de la barra de tareas.
fn fit(window: &tauri::WebviewWindow) {
    let (Ok(Some(monitor)), Ok(size)) = (window.current_monitor(), window.outer_size()) else {
        return;
    };
    let room = monitor.work_area().size;
    if size.width <= room.width && size.height <= room.height {
        return;
    }
    let fitted = tauri::PhysicalSize::new(size.width.min(room.width), size.height.min(room.height));
    if window.set_size(fitted).is_ok() {
        let _ = window.center();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let args: Vec<String> = std::env::args().collect();
    // Con `--mcp` no hay ventana: Livi atiende a un asistente por la entrada estándar.
    if args.iter().skip(1).any(|arg| arg == "--mcp") {
        return mcp::serve(std::io::stdin().lock(), std::io::stdout().lock());
    }
    let cwd = std::env::current_dir().unwrap_or_default();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            launch::forward(app, &args, &cwd);
        }))
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(launch::LaunchFiles::new(launch::Launch::from_args(
            &args, &cwd,
        )))
        .manage(jobs::Cancelled::default())
        .manage(table::Opened::default())
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                fit(&window);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            files::inspect_files,
            clipboard::clipboard_files,
            jobs::process_images,
            jobs::process_pdfs,
            jobs::join_files,
            jobs::images_to_pdfs,
            jobs::edit_pdf,
            jobs::pdf_text,
            jobs::pdf_texts,
            jobs::pdf_ocr,
            jobs::write_pdf_text,
            jobs::to_markdown,
            jobs::convert_tables,
            jobs::cancel_job,
            preview::pdf_pages,
            preview::pdf_thumbnail,
            preview::pdf_thumbnails,
            table::open_table,
            table::table_rows,
            table::find_in_table,
            table::copy_table,
            table::close_table,
            launch::launch_files,
            store::distribution,
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar Livi");
}

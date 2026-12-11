mod clipboard;
mod convert;
mod files;
mod images;
mod jobs;
mod launch;
mod markdown;
mod mcp;
mod pdf;
mod preview;
mod store;
mod winimage;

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
        .invoke_handler(tauri::generate_handler![
            files::inspect_files,
            clipboard::clipboard_files,
            jobs::process_images,
            jobs::process_pdfs,
            jobs::join_files,
            jobs::images_to_pdfs,
            jobs::edit_pdf,
            jobs::to_markdown,
            jobs::cancel_job,
            preview::pdf_pages,
            preview::pdf_thumbnail,
            preview::pdf_thumbnails,
            launch::launch_files,
            store::distribution,
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar Livi");
}

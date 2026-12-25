#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use phantom::build;

fn main() {
    match build().run(tauri::generate_context!()) {
        Ok(()) => {}
        Err(e) => {
            // Emit a runtime error event is not possible after run fails;
            // print to stderr for diagnostics and exit non-zero.
            eprintln!("PHANTOM runtime error: {}", e);
            std::process::exit(1);
        }
    }
}

//! flb-scanner: reads the tags and the cover art of a list of audio files.
//!
//! The Electron main process sends the file list as JSON on the stdin and gets
//! one JSON line per file back, so parsing a big library no longer blocks the
//! UI event loop the way the old JavaScript parser did.

mod cover;
mod scanner;

use std::io::{self, Read};

use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ScanRequest {
    #[serde(default)]
    files: Vec<String>,
    #[serde(default)]
    album_art_folder: String,
}

fn main() {
    let mut input = String::new();
    if let Err(error) = io::stdin().read_to_string(&mut input) {
        emit_fatal(&error.to_string());
    }

    let request: ScanRequest = match serde_json::from_str(&input) {
        Ok(request) => request,
        Err(error) => emit_fatal(&error.to_string()),
    };

    let summary = scanner::scan(&request.files, &request.album_art_folder);
    println!(
        "{}",
        serde_json::json!({
            "type": "done",
            "parsed": summary.parsed,
            "unsupported": summary.unsupported,
        })
    );
}

fn emit_fatal(message: &str) -> ! {
    println!(
        "{}",
        serde_json::json!({ "type": "fatal", "message": message })
    );
    std::process::exit(1);
}

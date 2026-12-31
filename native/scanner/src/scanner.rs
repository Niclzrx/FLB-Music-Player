use std::fs;
use std::path::Path;
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

use lofty::prelude::*;
use rayon::prelude::*;
use serde_json::{json, Value};

use crate::cover;

pub struct Summary {
    pub parsed: usize,
    pub unsupported: usize,
}

struct Progress {
    current: usize,
    total: usize,
    parsed: usize,
    unsupported: usize,
}

/// Parses every file in parallel and writes one JSON line per file to the
/// stdout. A file the tag reader does not know (mka, dsf, tak...) is reported
/// as `unsupported` so the JavaScript parser can take care of it.
pub fn scan(files: &[String], album_art_folder: &str) -> Summary {
    let progress = Mutex::new(Progress {
        current: 0,
        total: files.len(),
        parsed: 0,
        unsupported: 0,
    });

    files.par_iter().for_each(|file| {
        let outcome = parse(file, album_art_folder);
        let mut progress = progress.lock().expect("scanner mutex poisoned");
        progress.current += 1;

        let line = match outcome {
            Ok(mut message) => {
                progress.parsed += 1;
                message["current"] = json!(progress.current);
                message["total"] = json!(progress.total);
                message
            }
            Err(()) => {
                progress.unsupported += 1;
                json!({
                    "type": "unsupported",
                    "fileLocation": file,
                    "current": progress.current,
                    "total": progress.total,
                })
            }
        };
        // Holding the lock keeps every line complete: two threads must never
        // write their JSON at the same time.
        println!("{}", line);
    });

    let progress = progress.into_inner().expect("scanner mutex poisoned");
    Summary {
        parsed: progress.parsed,
        unsupported: progress.unsupported,
    }
}

fn parse(file: &str, album_art_folder: &str) -> Result<Value, ()> {
    let path = Path::new(file);
    if !magic_matches(path) {
        return Err(());
    }
    let tagged = lofty::read_from_path(path).map_err(|_| ())?;

    let embedded = tagged.primary_tag().or_else(|| tagged.first_tag());
    let (title, artist, album, picture) = match embedded {
        Some(tag) => (
            tag.title().map(|value| value.to_string()),
            tag.artist().map(|value| value.to_string()),
            tag.album().map(|value| value.to_string()),
            tag.pictures()
                .iter()
                .map(|picture| picture.data())
                .max_by_key(|data| data.len()),
        ),
        None => (None, None, None, None),
    };

    let album_art = cover::extract(file, picture, album_art_folder)?;

    Ok(json!({
        "type": "track",
        "fileLocation": file,
        "title": title,
        "artist": artist,
        "album": album,
        "duration": tagged.properties().duration().as_secs_f64(),
        "albumArt": album_art,
        "dateAdded": date_added(path),
    }))
}

/// Reads the first bytes of the file and makes sure they match the extension.
/// A WebM renamed to `.mp3` would otherwise make the tag reader scan all 80 MB
/// looking for an MP3 frame; JavaScript rejects it instantly, so we report it
/// as unsupported and let the fallback parser deal with it.
fn magic_matches(path: &Path) -> bool {
    use std::io::Read;

    let ext = path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
        .unwrap_or_default();
    let mut head = [0u8; 16];
    let read = fs::File::open(path)
        .and_then(|mut file| file.read(&mut head))
        .unwrap_or(0);
    if read < 4 {
        return false;
    }
    let starts = |magic: &[u8]| head.starts_with(magic);
    match ext.as_str() {
        "mp3" => starts(b"ID3") || (head[0] == 0xFF && head[1] & 0xE0 == 0xE0),
        "flac" => starts(b"fLaC"),
        "ogg" | "oga" | "opus" | "spx" => starts(b"OggS"),
        "wav" => starts(b"RIFF") && read >= 12 && &head[8..12] == b"WAVE",
        "aiff" | "aif" | "aifc" => starts(b"FORM"),
        "m4a" | "m4b" | "mp4" => read >= 8 && &head[4..8] == b"ftyp",
        "wma" => starts(&[0x30, 0x26, 0xB2, 0x75]),
        "ape" => starts(b"MAC "),
        // The formats the tag reader does not know (mka, dsf, tak...) are
        // reported as unsupported anyway; let it try.
        _ => true,
    }
}

/// The creation time of the file, the same value `fs.statSync().ctimeMs`
/// reports on Windows. Zero means "unknown" and the caller falls back to a
/// stat of its own.
fn date_added(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|metadata| metadata.created())
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|elapsed| elapsed.as_millis() as u64)
        .unwrap_or(0)
}

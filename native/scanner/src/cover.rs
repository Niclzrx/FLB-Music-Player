use std::fs;
use std::path::Path;

use sha1::{Digest, Sha1};

/// Image names commonly sitting next to the audio files, used when a track
/// does not carry an embedded picture.
const FALLBACK_COVER_NAMES: &[&str] = &[
    "cover",
    "folder",
    "front",
    "album",
    "albumart",
    "albumartsmall",
    "thumb",
];

/// Extensions of the cover files that may sit next to a track.
const IMAGE_EXTENSIONS: &[&str] = &["jpg", "jpeg", "png", "bmp", "gif", "webp"];

/// Image formats the renderer decodes on its own.
const BROWSER_READABLE_FORMATS: &[&str] = &["jpg", "png", "gif", "bmp", "webp", "svg"];

/// Extracts the cover art of a track and stores it in the album art folder.
///
/// `Ok("")` means the track simply has no cover, `Err(())` means there is one
/// but this side cannot convert it (tiff, ico, anything unknown): the file is
/// handed back to the JavaScript parser, which still knows how to convert it
/// with Jimp.
pub fn extract(
    file: &str,
    embedded: Option<&[u8]>,
    album_art_folder: &str,
) -> Result<String, ()> {
    if let Some(data) = embedded {
        return store(file, data, album_art_folder);
    }
    if let Some(data) = folder_cover(file) {
        return store(file, &data, album_art_folder);
    }
    Ok(String::new())
}

fn store(file: &str, data: &[u8], album_art_folder: &str) -> Result<String, ()> {
    let format = detect_image_format(data);
    if !BROWSER_READABLE_FORMATS.contains(&format) {
        return Err(());
    }

    let target = Path::new(album_art_folder).join(cover_art_file_name(file, format));
    match fs::write(&target, data) {
        Ok(()) => Ok(target.to_string_lossy().into_owned()),
        // A folder we cannot write into leaves the track without a cover,
        // exactly like the JavaScript writer does.
        Err(error) => {
            eprintln!("Could not write cover art for {}: {}", file, error);
            Ok(String::new())
        }
    }
}

/// Looks for a cover file sitting next to the track. The first match of the
/// directory listing wins, the same order the JavaScript reader follows.
fn folder_cover(file: &str) -> Option<Vec<u8>> {
    let folder = Path::new(file).parent()?;
    for entry in fs::read_dir(folder).ok()?.flatten() {
        let entry_path = entry.path();
        let extension = match entry_path.extension().and_then(|value| value.to_str()) {
            Some(value) => value.to_lowercase(),
            None => continue,
        };
        if !IMAGE_EXTENSIONS.contains(&extension.as_str()) {
            continue;
        }
        let name = entry_path
            .file_stem()
            .and_then(|value| value.to_str())
            .map(|value| value.to_lowercase())
            .unwrap_or_default();
        if !FALLBACK_COVER_NAMES.contains(&name.as_str()) {
            continue;
        }
        if let Ok(data) = fs::read(&entry_path) {
            return Some(data);
        }
    }
    None
}

/// Detects the real format of an image from its magic numbers: the mime type
/// stored inside a tag is frequently wrong (FLAC stores "-->" as the mime
/// type), and trusting it is what makes covers fail to render.
fn detect_image_format(data: &[u8]) -> &'static str {
    // JPEG: FF D8 FF
    if data.len() >= 3 && data[0] == 0xff && data[1] == 0xd8 && data[2] == 0xff {
        return "jpg";
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if data.len() >= 8
        && data[0..8] == [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
    {
        return "png";
    }
    // GIF: GIF87a / GIF89a
    if data.len() >= 6 && (&data[0..6] == b"GIF87a" || &data[0..6] == b"GIF89a") {
        return "gif";
    }
    // BMP: "BM"
    if data.len() >= 2 && data[0] == 0x42 && data[1] == 0x4d {
        return "bmp";
    }
    // WEBP: "RIFF" .... "WEBP"
    if data.len() >= 12 && &data[0..4] == b"RIFF" && &data[8..12] == b"WEBP" {
        return "webp";
    }
    // TIFF: "II*\0" (little endian) or "MM\0*" (big endian)
    if data.len() >= 4
        && ((data[0] == 0x49 && data[1] == 0x49 && data[2] == 0x2a && data[3] == 0x00)
            || (data[0] == 0x4d && data[1] == 0x4d && data[2] == 0x00 && data[3] == 0x2a))
    {
        return "tiff";
    }
    // ICO: 00 00 01 00
    if data.len() >= 4 && data[0] == 0x00 && data[1] == 0x00 && data[2] == 0x01 && data[3] == 0x00 {
        return "ico";
    }
    // SVG is a text based format
    let head: String = data.iter().take(256).map(|byte| *byte as char).collect();
    let head = head.trim().to_lowercase();
    if head.starts_with("<?xml") || head.starts_with("<svg") {
        return "svg";
    }
    ""
}

/// Builds a unique name for the extracted cover art: the hash of the track
/// location is appended so two tracks sharing the same file name (very common:
/// "01 - Intro.mp3") never overwrite each other's cover.
fn cover_art_file_name(file: &str, extension: &str) -> String {
    let name = Path::new(file)
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("cover");
    format!(
        "{}-{}.{}",
        sanitize_file_name(name),
        location_hash(file),
        extension
    )
}

fn location_hash(file: &str) -> String {
    let digest = Sha1::digest(file.as_bytes());
    digest.iter().take(4).map(|byte| format!("{:02x}", byte)).collect()
}

/// Removes every character that is not allowed in a file name on Windows and
/// squeezes the name so it stays readable.
fn sanitize_file_name(name: &str) -> String {
    let replaced: String = name
        .chars()
        .map(|character| {
            if (character as u32) < 0x20 || "<>:\"/\\|?*".contains(character) {
                ' '
            } else {
                character
            }
        })
        .collect();
    let collapsed = replaced.split_whitespace().collect::<Vec<_>>().join(" ");
    let trimmed = collapsed.trim_end_matches(|character| character == '.' || character == ' ');
    let name = if trimmed.is_empty() { "cover" } else { trimmed };
    name.chars().take(80).collect()
}

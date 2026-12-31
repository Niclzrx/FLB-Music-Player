/**
 * Talks to flb-scanner.exe, the Rust side car that reads the tags and writes
 * the cover art of the whole library in parallel.
 *
 * The file list goes in as JSON on the stdin and every file comes back as one
 * JSON line on the stdout, so the main process only has to forward progress to
 * the renderer. Anything the side car cannot handle (a format it does not know,
 * a cover it cannot convert, a missing binary) is reported back and parsed by
 * the old JavaScript reader instead: the scan never fails because of it.
 */
import { spawn, ChildProcess } from "child_process";
import fs from "fs";
import path from "path";
import { app } from "electron";
import { paths } from "../modules/Paths";

const BINARY_NAME = "flb-scanner.exe";

/**
 * Same candidate list as the SMTC bridge: the packaged app has it in the
 * resources folder, a dev build has it in the repository.
 */
const CANDIDATES = [
  path.join(process.resourcesPath, BINARY_NAME),
  path.join(__dirname, BINARY_NAME),
  path.join(__dirname, "..", "resources", "win", BINARY_NAME),
  path.join(__dirname, "..", "..", "resources", "win", BINARY_NAME),
  path.join(app.getAppPath(), "resources", "win", BINARY_NAME),
  path.join(process.cwd(), "resources", "win", BINARY_NAME),
];

export interface ScannedTrack {
  fileLocation: string;
  title: string | null;
  artist: string | null;
  album: string | null;
  duration: number;
  albumArt: string;
  dateAdded: number;
}

export interface RustScanResult {
  tracks: ScannedTrack[];
  unsupported: string[];
}

/** No line for this long means the side car is stuck; fall back to JavaScript. */
const IDLE_TIMEOUT_MS = 60000;

let knownBinary: string | null | undefined;

export function findScannerBinary(): string | null {
  if (knownBinary !== undefined) return knownBinary;
  knownBinary = null;
  for (const candidate of CANDIDATES) {
    try {
      if (fs.existsSync(candidate)) {
        knownBinary = candidate;
        break;
      }
    } catch (error) {
      // An unreadable candidate simply is not the binary we are after.
    }
  }
  return knownBinary;
}

/**
 * Parses every file with the Rust side car.
 *
 * Resolves to null when the binary is missing or stops answering, which is the
 * signal for the caller to parse the very same list the JavaScript way.
 */
export function scanWithRust(
  files: string[],
  onProgress: (current: number, total: number) => void
): Promise<RustScanResult | null> {
  const binary = findScannerBinary();
  if (!binary || !files.length) return Promise.resolve(null);

  return new Promise((resolve) => {
    let child: ChildProcess;
    try {
      child = spawn(binary, [], { windowsHide: true });
    } catch (error) {
      console.warn("Could not start the Rust scanner", error);
      resolve(null);
      return;
    }

    const result: RustScanResult = { tracks: [], unsupported: [] };
    let buffer = "";
    let settled = false;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = (value: RustScanResult | null) => {
      if (settled) return;
      settled = true;
      if (idleTimer) clearTimeout(idleTimer);
      resolve(value);
    };
    const giveUp = () => {
      if (settled) return;
      try {
        child.kill();
      } catch (error) {
        // It may already be gone.
      }
      finish(null);
    };
    const touch = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(giveUp, IDLE_TIMEOUT_MS);
    };
    touch();

    const handle = (line: string) => {
      touch();
      let message: any;
      try {
        message = JSON.parse(line);
      } catch (error) {
        return;
      }
      if (typeof message.current === "number") {
        onProgress(message.current, Number(message.total) || 0);
      }
      if (message.type === "track") {
        result.tracks.push(message as ScannedTrack);
      } else if (message.type === "unsupported") {
        result.unsupported.push(String(message.fileLocation));
      } else if (message.type === "done") {
        finish(result);
      } else if (message.type === "fatal") {
        console.warn("The Rust scanner gave up:", message.message);
        finish(null);
      }
    };

    if (child.stdout) {
      child.stdout.on("data", (chunk) => {
        buffer += chunk.toString();
        let index = buffer.indexOf("\n");
        while (index >= 0) {
          const line = buffer.slice(0, index).trim();
          buffer = buffer.slice(index + 1);
          if (line) handle(line);
          index = buffer.indexOf("\n");
        }
      });
    }
    if (child.stderr) {
      // Keep the pipe drained so the side car can never block on a full buffer.
      child.stderr.on("data", () => undefined);
    }
    child.on("error", giveUp);
    child.on("close", (code) => {
      if (settled) return;
      finish(code === 0 ? result : null);
    });

    const stdin = child.stdin;
    if (stdin) {
      stdin.on("error", () => {
        // The side car reads everything in one go; a broken pipe is not fatal.
      });
      stdin.end(
        JSON.stringify({ files, albumArtFolder: paths.albumArtFolder })
      );
    }
  });
}

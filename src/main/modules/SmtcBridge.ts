import { ChildProcess, spawn } from "child_process";
import fs from "fs";
import http from "http";
import https from "https";
import path from "path";
import { app, ipcMain } from "electron";

/**
 * Windows SMTC bridge.
 *
 * Electron 13 (Chromium 91) publishes a media session to Windows with no
 * metadata, no timeline and no working buttons, so the desktop widgets
 * (Rainmeter, notch overlays, the media flyout, the media keys) could show
 * nothing useful. The helper in resources/win talks to the native System
 * Media Transport Controls instead; this module keeps it alive and shuttles
 * JSON lines between it and the renderer.
 *
 *   renderer -> "smtcUpdate" / "smtcClear" -> helper
 *   helper   -> "smtcAction" -> renderer
 */

let bridge: ChildProcess | null = null;
let stdoutBuffer = "";
let lastArtworkSource = "";
let lastArtworkData = "";
/** Last message sent, used to drop the answer of an outdated download. */
let lastUpdate: Record<string, unknown> | null = null;
let lastLoggedKey = "";

/**
 * Playback keeps pushing the position every few seconds, so the console only
 * hears about a change of track or of play state.
 */
function logUpdate(message: Record<string, unknown>): void {
  const key = `${message.title}|${message.playing}`;
  if (key === lastLoggedKey) return;
  lastLoggedKey = key;
  console.log(
    "SMTC update:",
    message.title,
    "| playing=",
    message.playing,
    "| art=",
    String(message.artwork || "").length
  );
}

/** Every place the helper could live: packaged resources, dev output, repo. */
function findBridgeExecutable(): string | null {
  const candidates = [
    path.join(process.resourcesPath, "smtc-bridge.exe"),
    path.join(__dirname, "smtc-bridge.exe"),
    path.join(__dirname, "..", "resources", "win", "smtc-bridge.exe"),
    path.join(__dirname, "..", "..", "resources", "win", "smtc-bridge.exe"),
    path.join(app.getAppPath(), "resources", "win", "smtc-bridge.exe"),
    path.join(process.cwd(), "resources", "win", "smtc-bridge.exe"),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch (error) {
      // A candidate that cannot be read is simply not the helper.
    }
  }
  return null;
}

/**
 * The helper draws the cover from a data URL. Local covers arrive as an
 * absolute path, so they are read here (the main process may read files the
 * renderer cannot). Remote covers are skipped: the title and the artist are
 * what the widgets need most.
 */
function artworkDataUrl(source: string): string {
  if (!source) return "";
  if (source.indexOf("data:") === 0) return source;
  if (/^https?:/i.test(source)) return "";
  const file = source.replace(/^file:\/\//i, "");
  if (file === lastArtworkSource && lastArtworkData) return lastArtworkData;
  try {
    if (!fs.existsSync(file)) return "";
    const extension = path.extname(file).toLowerCase();
    const mime =
      extension === ".png"
        ? "image/png"
        : extension === ".webp"
        ? "image/webp"
        : "image/jpeg";
    lastArtworkSource = file;
    lastArtworkData = `data:${mime};base64,${fs
      .readFileSync(file)
      .toString("base64")}`;
    return lastArtworkData;
  } catch (error) {
    return "";
  }
}

/**
 * Covers that live on the internet (the YouTube thumbnails of Meld) are
 * fetched here so the widgets are not left without art. The result is kept in
 * memory: the same thumbnail comes back every time the track is played.
 */
const remoteArtworkCache = new Map<string, string>();
const remoteArtworkInFlight = new Set<string>();
const MAX_ARTWORK_BYTES = 8 * 1024 * 1024;
const MAX_ARTWORK_ENTRIES = 40;

function remoteArtworkDataUrl(source: string, onData: (dataUrl: string) => void): void {
  const cached = remoteArtworkCache.get(source);
  if (cached) {
    onData(cached);
    return;
  }
  if (remoteArtworkInFlight.has(source)) return;
  remoteArtworkInFlight.add(source);

  let settled = false;
  const finish = (dataUrl: string): void => {
    if (settled) return;
    settled = true;
    remoteArtworkInFlight.delete(source);
    if (dataUrl) {
      if (remoteArtworkCache.size >= MAX_ARTWORK_ENTRIES) remoteArtworkCache.clear();
      remoteArtworkCache.set(source, dataUrl);
    }
    onData(dataUrl);
  };

  const fetchFrom = (url: string, redirectsLeft: number): void => {
    const client = url.indexOf("https:") === 0 ? https : url.indexOf("http:") === 0 ? http : null;
    if (!client) {
      finish("");
      return;
    }
    const request = client.get(url, (response) => {
      const status = response.statusCode || 0;
      const location = response.headers.location;
      if (status >= 300 && status < 400 && location && redirectsLeft > 0) {
        response.resume();
        fetchFrom(new URL(location, url).toString(), redirectsLeft - 1);
        return;
      }
      if (status !== 200) {
        response.resume();
        finish("");
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_ARTWORK_BYTES) {
          finish("");
          response.destroy();
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => {
        if (settled) return;
        const header = String(response.headers["content-type"] || "").split(";")[0].trim();
        const mime = /^image\//i.test(header) ? header : "image/jpeg";
        finish(`data:${mime};base64,${Buffer.concat(chunks).toString("base64")}`);
      });
      response.on("error", () => finish(""));
    });
    request.on("error", () => finish(""));
    request.setTimeout(15000, () => {
      request.destroy();
      finish("");
    });
  };

  fetchFrom(source, 3);
}

function write(message: Record<string, unknown>): void {
  if (!bridge || !bridge.stdin || bridge.stdin.destroyed) return;
  try {
    bridge.stdin.write(`${JSON.stringify(message)}\n`);
  } catch (error) {
    // The helper is gone; the next update simply does nothing.
  }
}

function handleHelperLine(line: string): void {
  let message: any;
  try {
    message = JSON.parse(line);
  } catch (error) {
    return;
  }
  if (message && message.type === "action") {
    sendToRenderer("smtcAction", {
      action: message.action,
      position: message.position,
    });
  } else if (message && (message.type === "log" || message.type === "ready")) {
    console.log("SMTC helper:", line);
  }
}

let sendToRenderer: (channel: string, payload: any) => void = () => undefined;

export function startSmtcBridge(forward: (channel: string, payload: any) => void): void {
  if (process.platform !== "win32" || bridge) return;
  sendToRenderer = forward;

  const executable = findBridgeExecutable();
  if (!executable) {
    console.log("SMTC bridge not found, Windows widgets stay read-only");
    return;
  }

  try {
    // The path of the player tells the helper which icon the shell should
    // draw next to its name on the media card and in the toasts.
    bridge = spawn(executable, [process.execPath], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  } catch (error) {
    console.log("Could not start the SMTC bridge", error);
    bridge = null;
    return;
  }

  stdoutBuffer = "";
  if (bridge.stdout) {
    bridge.stdout.on("data", (chunk: Buffer) => {
      stdoutBuffer += chunk.toString();
      let newline = stdoutBuffer.indexOf("\n");
      while (newline >= 0) {
        const line = stdoutBuffer.slice(0, newline).trim();
        stdoutBuffer = stdoutBuffer.slice(newline + 1);
        if (line) handleHelperLine(line);
        newline = stdoutBuffer.indexOf("\n");
      }
    });
  }
  if (bridge.stderr) {
    bridge.stderr.on("data", (chunk: Buffer) => {
      console.log("SMTC bridge:", chunk.toString().trim());
    });
  }
  bridge.on("exit", (code: number | null) => {
    console.log("SMTC bridge exited with", code);
    bridge = null;
  });

  ipcMain.on("smtcUpdate", (_event, payload: any) => {
    if (!payload) return;
    const source = String(payload.artwork || "");
    const artwork = artworkDataUrl(source);
    const message: Record<string, unknown> = {
      type: "update",
      title: payload.title || "",
      artist: payload.artist || "",
      album: payload.album || "",
      artwork,
      position: Number(payload.position) || 0,
      duration: Number(payload.duration) || 0,
      playing: !!payload.playing,
    };
    lastUpdate = message;
    logUpdate(message);
    write(message);

    // A remote cover is fetched in the background: the widgets already show
    // the track itself, and the picture follows as soon as it arrives.
    if (!artwork && /^https?:/i.test(source)) {
      remoteArtworkDataUrl(source, (dataUrl) => {
        if (!dataUrl || lastUpdate !== message) return;
        const withArtwork = { ...message, artwork: dataUrl };
        lastUpdate = withArtwork;
        logUpdate(withArtwork);
        write(withArtwork);
      });
    }
  });
  ipcMain.on("smtcClear", () => {
    lastUpdate = null;
    lastLoggedKey = "";
    write({ type: "clear" });
  });
}

export function stopSmtcBridge(): void {
  if (!bridge) return;
  try {
    if (bridge.stdin) bridge.stdin.end();
    bridge.kill();
  } catch (error) {
    // Already gone.
  }
  bridge = null;
}

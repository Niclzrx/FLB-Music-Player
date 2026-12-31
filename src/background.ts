"use strict";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  protocol,
  screen,
  shell,
} from "electron";
import { createProtocol } from "vue-cli-plugin-electron-builder/lib";
import fs from "fs";
import https from "https";
import path from "path";
import { autoUpdater } from "electron-updater";
import NodeID3 from "node-id3";
import { paths } from "./main/modules/Paths";
import { PlaylistsTracker } from "./main/modules/PlaylistTracker";
import { FilesTracker } from "./main/modules/FilesTracker";
import { PlaybackStats } from "./main/modules/PlaybackStats";
import { registerMeldGoogleAuth } from "./main/modules/MeldGoogleAuth";
import { Settings } from "./main/modules/Settings";
import { createParsedTrack, finalizeTrack } from "./main/core/createParsedTrack";
import { scanWithRust } from "./main/core/rustScanner";
import {
  deleteFile,
  downloadFile,
  sendMessageToRenderer,
  sendNativeNotification,
  writeJsonFile,
} from "./main/utils";
import {
  SettingsType,
  TagChangesType,
  TrackType,
  UpdateDataPayload,
} from "@/types";
import { downloadArtistPicture } from "./main/services";
import { SUPPORTED_FORMATS } from "./main/utils/constants";
import { UsageManager } from "./main/modules/UsageStatistics";
import parseFolder from "./main/core/parseFolder";
import { sendNotificationToRenderer } from "./main/reusables/messageToRenderer";
import { initializeApp, resetApp } from "./main/core/utils";
import {
  getCoverArtFileName,
  isCoverArtUsable,
} from "./main/core/coverArt";
import { findSiblingCoverArt } from "./main/core/siblingCover";
import {
  fetchOnlineCoverArt,
  fetchOnlineCoverArtByTitleArtist,
  searchOnlineCoverOptions,
} from "./main/core/onlineCover";
import { PartyServer, PartyQueueSnapshot } from "./main/modules/party/PartyServer";
import { discoverPartyHost } from "./main/modules/party/partyDiscovery";
import { startSmtcBridge, stopSmtcBridge } from "./main/modules/SmtcBridge";
 
console.log(paths.appFolder);

// The Chromium media session reaches Windows as a second media source with no
// working buttons, so the panel shows two players for one: the feature below
// is what makes Chromium publish it, and the SMTC helper (which does have the
// buttons) takes over every media key of its own.
if (process.platform === "win32") {
  app.commandLine.appendSwitch("disable-features", "HardwareMediaKeyHandling");
  // Same id as the installer's appId: the Windows media card and the toasts
  // look the id up in the Start Menu shortcut to show the FLB name and logo.
  app.setAppUserModelId("com.flb.flbmusic");
}

dialog.showErrorBox = function (title, content) {
  sendMessageToRenderer(`dangerMsg`, `⚠Error⚠ 👉${title} ${content}`);
  console.log(`An Error Occurred ⚠`);
  console.log(`${title}\n ${content}`);
};

let appIsFocused = true;
export const fileTracker = new FilesTracker();
const playlistsTracker = new PlaylistsTracker();
const playbackStats = new PlaybackStats();
registerMeldGoogleAuth();
const settings = new Settings();
const usageTracker = new UsageManager();

console.log(paths.appFolder);
console.log(__dirname);

const isDevelopment = process.env.NODE_ENV !== "production";

// Scheme must be registered before the app is ready
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { secure: true, standard: true } },
]);
// Globally accessible window object

export let win: BrowserWindow;
async function createWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;
  // Create the browser window.
  win = new BrowserWindow({
    width,
    height,
    frame: false,
    darkTheme: true,
    webPreferences: {
      // Required for Spectron testing
      webSecurity: false,
      enableRemoteModule: true,
      webviewTag: true,
      // Use pluginOptions.nodeIntegration, leave this alone
      // See nklayman.github.io/vue-cli-plugin-electron-builder/guide/security.html#node-integration for more info
      nodeIntegration: true,
      contextIsolation: false,
      webgl: false,
    },
  });

  if (!process.env.WEBPACK_DEV_SERVER_URL) {
    // YouTube requires the installed application's identity for embedded
    // playback. The app:// scheme does not supply an HTTPS referrer itself.
    win.webContents.session.webRequest.onBeforeSendHeaders(
      { urls: ["https://www.youtube.com/embed/*", "https://www.youtube-nocookie.com/embed/*"] },
      (details, callback) => {
        const headers = details.requestHeaders;
        if (details.webContentsId === win.webContents.id) {
          const existing = Object.keys(headers).find(key => key.toLowerCase() === "referer");
          if (existing) delete headers[existing];
          headers.Referer = "https://com.flb.flbmusic/";
        }
        callback({ requestHeaders: headers });
      }
    );
  }

  if (process.env.WEBPACK_DEV_SERVER_URL) {
    // Load the url of the dev server if in development mode
    await win.loadURL(process.env.WEBPACK_DEV_SERVER_URL as string);
  } else {
    createProtocol("app");
    win.loadURL("app://./index.html");
    //  Load the index.html when not in development
  }

  win.on("blur", () => {
    appIsFocused = false;
  });
  win.on("focus", () => {
    appIsFocused = true;
  });
  win.on("close", () => {
    // do some stuff
  });
 
  win.webContents.on("new-window", function (e, url) {
    e.preventDefault();
    shell.openExternal(url);
  });
  autoUpdater.on("checking-for-update", () => {
    sendNotificationToRenderer("notification.checkingForUpdate");
  });
  autoUpdater.on("update-available", () => {
    sendNotificationToRenderer("notification.updateAvailable");
    setTimeout(() => {
      sendNotificationToRenderer("Downloading available.");
    }, 1000);
  });
  autoUpdater.on("update-not-available", () => {
    sendNotificationToRenderer("notification.noUpdate");
  });
  autoUpdater.on("error", (err) => {
    sendNotificationToRenderer("notification.updateError", "", "warning");
  });
  autoUpdater.on("update-downloaded", () => {
    sendNotificationToRenderer("notification.updateDownloaded");
  });
  autoUpdater.on("download-progress", () => {
    win.webContents.send("downloadingUpdate", "");
  });
  autoUpdater.checkForUpdatesAndNotify();
}
// Quit when all windows are closed.
app.on("window-all-closed", () => {
  // On macOS it is common for applications and their menu bar
  // to stay active until the user quits explicitly with Cmd + Q
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// The helper must not outlive the app, otherwise its session would keep
// answering the Windows widgets after FLB is gone.
app.on("will-quit", () => {
  stopSmtcBridge();
});

app.on("activate", () => {
  // On macOS it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
//
let devtools = null;

app.on("ready", async () => {
  createWindow();
  // The Windows widgets get their session from the native helper, because
  // the media session of this Electron version reaches Windows broken.
  startSmtcBridge((channel, payload) => {
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
  });
  protocol.registerFileProtocol("file", (request, callback) => {
    const pathname = decodeURI(request.url.replace("file:///", ""));
    callback(pathname);
  });
  if (isDevelopment) {
    devtools = new BrowserWindow();
    win.webContents.setDevToolsWebContents(devtools.webContents);

    console.log("Opening openDevTools");
    win.webContents.openDevTools({ mode: "detach" });
  }
});

// Exit cleanly on request from parent process in development mode.
if (isDevelopment) {
  if (process.platform === "win32") {
    process.on("message", (data) => {
      if (data === "graceful-exit") {
        app.quit();
      }
    });
  } else {
    process.on("SIGTERM", () => {
      app.quit();
    });
  }
}
ipcMain.on("initializeSettings", () => {
  win.webContents.send("userSettings", settings.getSettings);
});
ipcMain.on("getFirstTracks", async () => {
  const tracks = await getParsedTracks(settings.getSettings.foldersToScan);
  fileTracker.addMultipleTracks(tracks);
  sendMessageToRenderer("addMultipleTracks", tracks);
  fileTracker.saveChanges();
});
ipcMain.on("initializeApp", () => {
  initializeApp(fileTracker, playlistsTracker, playbackStats);
});

ipcMain.on("resetApp", () => {
  resetApp();
});

/**
 * Meld talks to music.youtube.com from the main process so authenticated
 * requests can send a Cookie header (renderer fetch forbids it). The body is
 * always JSON and the response is returned as parsed JSON when possible.
 */
interface MeldFetchPayload {
  url: string;
  headers: Record<string, string>;
  body: any;
}

ipcMain.handle(
  "meldFetch",
  (event, payload: MeldFetchPayload): Promise<any> => {
    return new Promise((resolve) => {
      let target: URL;
      try {
        target = new URL(payload.url);
      } catch (error) {
        resolve({ ok: false, status: 0, data: "Invalid request URL" });
        return;
      }

      if (target.protocol !== "https:") {
        resolve({ ok: false, status: 0, data: "Only HTTPS is supported" });
        return;
      }

      const body = JSON.stringify(payload.body || {});
      const headers = {
        ...(payload.headers || {}),
        "Content-Length": Buffer.byteLength(body),
      };

      const request = https.request(
        {
          protocol: target.protocol,
          hostname: target.hostname,
          port: target.port || 443,
          path: `${target.pathname}${target.search}`,
          method: "POST",
          headers,
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk) => {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          });
          response.on("end", () => {
            const text = Buffer.concat(chunks).toString("utf8");
            let data: any = text;
            try {
              data = JSON.parse(text);
            } catch (error) {
              // Keep the plain text, the renderer shows it as the error.
            }
            const status = response.statusCode || 0;
            resolve({ ok: status >= 200 && status < 300, status, data });
          });
        }
      );

      request.on("error", (error) => {
        resolve({ ok: false, status: 0, data: error.message });
      });
      request.setTimeout(30000, () => {
        request.destroy(new Error("YouTube Music request timed out"));
      });
      request.write(body);
      request.end();
    });
  }
);

ipcMain.on("updatePlaylists", (e, payload) => {
  playlistsTracker.updatePlaylists(payload);
});

ipcMain.on("addScanFolder", () => {
  dialog
    .showOpenDialog(win, { properties: ["openDirectory"] })
    .then(async (data) => {
      if (!data.canceled) {
        const isAdded = settings.addFolderToScan(data.filePaths[0]);
        if (isAdded) {
          win.webContents.send("userSettings", settings.getSettings);
          const tracks = await getParsedTracks([data.filePaths[0]]);
          sendMessageToRenderer("addMultipleTracks", tracks);
          fileTracker.saveChanges();
        } else {
          sendNotificationToRenderer("notification.folderAlreadyAdded");
        }
      }
    });
});

ipcMain.on("removeFromScannedFolders", (e, payload: UpdateDataPayload) => {
  console.log(payload);
  payload.path = payload.path.replace(/\\/g, "\\\\");
  settings.removeFromScannedFolders(payload);
    writeJsonFile(paths.filesTrackerLocation, payload.updatedData.tracks);
    writeJsonFile(paths.playlistsLocation, payload.updatedData.playlists);
    playbackStats.playedFiles = playbackStats.playedFiles.filter(file=>file.folderInfo.path != payload.path)
    playbackStats.saveChanges()
  win.webContents.send("userSettings", settings.getSettings);
});
ipcMain.on("refresh", async () => {
  sendNotificationToRenderer("notification.refreshing", "", "success");
  const tracks = await getParsedTracks(settings.getSettings.foldersToScan);
  fileTracker.addMultipleTracks(tracks);
  sendMessageToRenderer("addMultipleTracks", tracks);
  fileTracker.saveChanges();
});

/**
 * Re extracts the cover art of every track that has no usable cover
 * (missing file, wrong format, ...). Useful after upgrading the app or
 * after clearing the album art folder.
 */
ipcMain.on("repairCovers", async () => {
  sendNotificationToRenderer("notification.repairingCovers", "", "normal");
  const allTracks = fileTracker.getTracks;
  const tracksToRepair = allTracks.filter(
    (track) => !isCoverArtUsable(track.albumArt)
  );
  const repairedTracks: TrackType[] = [];

  // 1. Extract the embedded cover art again
  for (const [index, track] of tracksToRepair.entries()) {
    sendNotificationToRenderer(
      "notification.repairingCovers",
      `${index + 1}/${tracksToRepair.length}`,
      "normal",
      true
    );
    if (!fs.existsSync(track.fileLocation)) continue;
    try {
      const repairedTrack = await createParsedTrack(track.fileLocation);
      if (!repairedTrack.albumArt) continue;
      repairedTrack.dateAdded = track.dateAdded;
      fileTracker.updateFile(repairedTrack, false);
      repairedTracks.push(repairedTrack);
    } catch (error) {
      console.log("Could not repair the cover of", track.fileLocation);
      console.log(error);
    }
  }

  // 2. Use the cover of another track of the same album
  const stillMissing = fileTracker.getTracks.filter(
    (track) => !isCoverArtUsable(track.albumArt)
  );
  for (const track of stillMissing) {
    const siblingCover = findSiblingCoverArt(track, fileTracker.getTracks);
    if (!siblingCover) continue;
    track.albumArt = siblingCover;
    fileTracker.updateFile(track, false);
    repairedTracks.push(track);
  }

  // 3. Look the cover art up online
  const withoutCover = fileTracker.getTracks.filter(
    (track) => !isCoverArtUsable(track.albumArt)
  );
  for (const [index, track] of withoutCover.entries()) {
    sendNotificationToRenderer(
      "notification.searchingCovers",
      `${index + 1}/${withoutCover.length}`,
      "normal",
      true
    );
    try {
      const onlineCover = await fetchOnlineCoverArt(track);
      if (!onlineCover) continue;
      track.albumArt = onlineCover;
      fileTracker.updateFile(track, false);
      repairedTracks.push(track);
    } catch (error) {
      console.log("Could not fetch the cover of", track.fileLocation);
    }
  }

  sendMessageToRenderer("closeNotification", "notification.repairingCovers");
  await fileTracker.saveChanges();
  win.webContents.send("coversRepaired", repairedTracks);
  sendNotificationToRenderer(
    "notification.coversRepaired",
    "notification.coversRepairedCount",
    "success",
    false,
    { count: repairedTracks.length }
  );
});

/**
 * Custom cover repair with three modes:
 * - "force": re-extracts the cover of EVERY track (even ones that already
 *   have a usable cover), trying embedded art, folder art and online search.
 * - "manual": only re-extracts the cover of the tracks whose fileLocation
 *   are listed in payload.tracks.
 * - "forceDifferent": skips embedded art and forces an online search for
 *   each track so tracks that shared the same wrong cover get different,
 *   correct covers searched by title+artist.
 */
ipcMain.on("repairCoversCustom", async (e, payload: { mode: "force" | "manual" | "forceDifferent"; tracks?: string[] }) => {
  const { mode, tracks: selectedTracks } = payload;

  let tracksToProcess: TrackType[];
  let notificationKey: string;
  if (mode === "force") {
    tracksToProcess = fileTracker.getTracks;
    notificationKey = "notification.repairingCoversForce";
    sendNotificationToRenderer(notificationKey, "", "normal");
  } else if (mode === "forceDifferent") {
    tracksToProcess = fileTracker.getTracks;
    notificationKey = "notification.repairingCoversDifferent";
    sendNotificationToRenderer(notificationKey, "", "normal");
  } else {
    if (!selectedTracks || !selectedTracks.length) {
      sendNotificationToRenderer("notification.noTracksSelected", "", "warning");
      return;
    }
    tracksToProcess = fileTracker.getTracks.filter((t) =>
      selectedTracks.includes(t.fileLocation)
    );
    notificationKey = "notification.repairingCoversManual";
    sendNotificationToRenderer(notificationKey, "", "normal");
  }

  const repairedTracks: TrackType[] = [];

  for (const [index, track] of tracksToProcess.entries()) {
    sendNotificationToRenderer(
      notificationKey,
      `${index + 1}/${tracksToProcess.length}`,
      "normal",
      true
    );
    if (!fs.existsSync(track.fileLocation)) continue;
    try {
      let newTrack: TrackType;

      if (mode === "forceDifferent") {
        // Skip embedded/folder art. Force online search by title+artist so
        // each track gets its own correct cover instead of copying the same
        // wrong cover from another file.
        newTrack = { ...track };
        newTrack.albumArt = "";
        const onlineCover = await fetchOnlineCoverArtByTitleArtist(newTrack);
        if (onlineCover) {
          newTrack.albumArt = onlineCover;
        }
        newTrack.dateAdded = track.dateAdded;
      } else {
        // Always re-extract from scratch (embedded + folder cover).
        newTrack = await createParsedTrack(track.fileLocation);
        newTrack.dateAdded = track.dateAdded;

        // If still no usable cover, try online search (Deezer).
        if (!newTrack.albumArt || !isCoverArtUsable(newTrack.albumArt)) {
          const onlineCover = await fetchOnlineCoverArt(newTrack);
          if (onlineCover) {
            newTrack.albumArt = onlineCover;
          }
        }

        // If still nothing, borrow from a sibling track of the same album/artist.
        if (!newTrack.albumArt || !isCoverArtUsable(newTrack.albumArt)) {
          const siblingCover = findSiblingCoverArt(newTrack, fileTracker.getTracks);
          if (siblingCover) {
            newTrack.albumArt = siblingCover;
          }
        }
      }

      fileTracker.updateFile(newTrack, false);
      repairedTracks.push(newTrack);
    } catch (error) {
      console.log("Could not repair cover of", track.fileLocation);
      console.log(error);
    }
  }

  sendMessageToRenderer("closeNotification", notificationKey);
  await fileTracker.saveChanges();
  win.webContents.send("coversRepaired", repairedTracks);
  sendNotificationToRenderer(
    "notification.coversRepaired",
    "notification.coversRepairedCount",
    "success",
    false,
    { count: repairedTracks.length }
  );
});

/**
 * The lyrics are kept as files in the app data folder, the same way the
 * covers are. Every file starts with a line that says which track it belongs
 * to, the rest is plain text so the lyrics can be read and edited outside of
 * the app.
 */
const LYRICS_FILE_HEADER = "# flb-lyrics |";

interface StoredLyricsPayload {
  trackName: string;
  artist: string;
  lyrics: string;
}

function lyricsFileName(trackName: string, artist: string) {
  const safe = (value: string) =>
    (value || "unknown")
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "unknown";
  return `${safe(trackName)} - ${safe(artist)}.txt`;
}

function writeLyricsFile(payload: StoredLyricsPayload) {
  const fileContent = `${LYRICS_FILE_HEADER} ${payload.trackName} | ${
    payload.artist || ""
  }\n\n${payload.lyrics}`;
  fs.writeFileSync(
    path.join(paths.lyricsFolder, lyricsFileName(payload.trackName, payload.artist)),
    fileContent,
    "utf-8"
  );
}

ipcMain.handle("saveLyricsFile", (e, payload: StoredLyricsPayload) => {
  try {
    if (!fs.existsSync(paths.lyricsFolder)) fs.mkdirSync(paths.lyricsFolder);
    writeLyricsFile(payload);
    return true;
  } catch (error) {
    console.log("Could not save the lyrics of", payload.trackName);
    console.log(error);
    return false;
  }
});

// the lyrics of the old versions of the app, that lived in the browser
// storage, are moved to files the first time they are loaded
ipcMain.handle("saveLyricsBatch", (e, payloads: StoredLyricsPayload[]) => {
  try {
    if (!fs.existsSync(paths.lyricsFolder)) fs.mkdirSync(paths.lyricsFolder);
    for (const payload of payloads) {
      if (!payload.trackName || !payload.lyrics) continue;
      writeLyricsFile(payload);
    }
    return true;
  } catch (error) {
    console.log("Could not save the lyrics batch");
    console.log(error);
    return false;
  }
});

ipcMain.handle("loadLyricsFiles", () => {
  const loadedLyrics: StoredLyricsPayload[] = [];
  try {
    if (!fs.existsSync(paths.lyricsFolder)) return loadedLyrics;
    for (const fileName of fs.readdirSync(paths.lyricsFolder)) {
      if (!fileName.endsWith(".txt")) continue;
      const content = fs.readFileSync(
        path.join(paths.lyricsFolder, fileName),
        "utf-8"
      );
      const firstLine = content.split("\n")[0];
      if (!firstLine.startsWith(LYRICS_FILE_HEADER)) continue;
      const parts = firstLine.split("|");
      const trackName = (parts[1] || "").trim();
      const artist = parts.slice(2).join("|").trim();
      const lyricsText = content
        .slice(content.indexOf("\n") + 1)
        .trim();
      if (!trackName || !lyricsText) continue;
      loadedLyrics.push({ trackName, artist, lyrics: lyricsText });
    }
  } catch (error) {
    console.log("Could not load the lyrics files");
    console.log(error);
  }
  return loadedLyrics;
});

ipcMain.on("playingTrack", async (e, track: TrackType) => {
  playbackStats.addFile(track);
  if (!appIsFocused && settings.getSettings.desktopNotifications) {
    sendNativeNotification(
      track.defaultTitle,
      track.defaultArtist,
      track.albumArt
    );
  }
  // win.webContents.send("mostPlayedArtists", playbackStats.mostPlayedTracks);
});

ipcMain.on("processDroppedFiles", async (e, droppedFiles: string[]) => {
  sendNotificationToRenderer(`Processing Dropped Stuff: ${droppedFiles}`);
  // // User dropped an array of folders
  if (fs.lstatSync(droppedFiles[0]).isDirectory()) {
    console.log("User dropped folder(s)");
    const tracks = await getParsedTracks([droppedFiles[0]]);
    fileTracker.addMultipleTracks(tracks);
    sendMessageToRenderer("addMultipleTracks", tracks);
  } else {
    // User dropped an array of files
    console.log("User dropped file(s)");
    for (const file of droppedFiles) {
      const fileType = path.parse(file).ext;
      if (SUPPORTED_FORMATS.includes(fileType)) {
        const newTrack = await createParsedTrack(file);
        fileTracker.addFile(newTrack);
        win.webContents.send("newTrack", newTrack);
      }
    }
    fileTracker.saveChanges();
    win.webContents.send("playNow");
  }
});
ipcMain.on("updateSettings", async (e, payload: SettingsType) => {
  settings.updateSettings(payload);
});

ipcMain.on("updateTags", async (e, payload) => {
  win.webContents.send("removeSelectedTracks", "");
  console.log("---------Payload----------");
  console.log(payload);
  console.log("---------Payload----------");
  const isSuccess = await writeTags(
    payload.track.fileLocation,
    payload.tagChanges
  );
  if (isSuccess) {
    let updatedTrack: TrackType;
    const extension = path.extname(payload.track.fileLocation).toLowerCase();
    if (extension !== ".mp3") {
      // Non-mp3: tags were not written to disk, so apply changes in-memory
      // directly on the existing track object.
      updatedTrack = { ...payload.track };
      if (payload.tagChanges.title !== undefined)
        updatedTrack.title = payload.tagChanges.title;
      if (payload.tagChanges.artist !== undefined)
        updatedTrack.artist = payload.tagChanges.artist;
      if (payload.tagChanges.album !== undefined)
        updatedTrack.album = payload.tagChanges.album;
      updatedTrack.defaultTitle =
        updatedTrack.title || updatedTrack.extractedTitle || updatedTrack.fileName;
      updatedTrack.defaultArtist =
        updatedTrack.artist || updatedTrack.extractedArtist;
    } else {
      updatedTrack = await createParsedTrack(payload.track.fileLocation);
    }
    win.webContents.send("updatedTrack", updatedTrack);
    fileTracker.updateFile(updatedTrack);
    console.log("Updated Track 👇");
    console.log(updatedTrack);
  }
});
ipcMain.on("requestVersion", () =>
  win.webContents.send("appVersion", app.getVersion())
);
ipcMain.on("deleteFiles", async (e, payload: Array<TrackType>) => {
  win.webContents.send("removeSelectedTracks", "");
  payload.forEach((track) => {
    deleteFile(track.fileLocation, false);
  });
  console.log("Delete Done");
});

ipcMain.on("minimize", () => win.minimize());
ipcMain.on("maximize", () => {
  if (win.isMaximized()) {
    win.unmaximize();
    win.center();
  } else {
    win.maximize();
  }
});
ipcMain.on("closeWindow", async () => {
  await fileTracker.saveChanges();
  app.quit();
});

ipcMain.on("downloadArtistPicture", (e, payload) => {
  console.log("Downloading artist pic...");
  downloadArtistPicture(payload);
});

ipcMain.on("imageSearcherChoice", (e, sourceURL) => {
  sendMessageToRenderer("urlImage", sourceURL);
});

ipcMain.on("importCoverArt", async () => {
  const file = dialog.showOpenDialog({
    title: "Select Picture",
    filters: [
      {
        name: "Picture (.jpg, .png, .jpeg)",
        extensions: ["jpg", "png", "jpeg"],
      },
    ],
    properties: ["openFile"],
  });
  if (file) {
    for (const possibleCover of (await file).filePaths) {
      if (possibleCover.match(/\.jpeg|\.jpg|\.png/gi)) {
        win.webContents.send("importedCoverArt", possibleCover);
      }
    }
  } else {
    return;
  }
});

ipcMain.handle("searchCoverOptions", async (e, track: TrackType) => {
  try {
    const options = await searchOnlineCoverOptions(track);
    return options;
  } catch (error) {
    console.error("Error searching cover options:", error);
    return [];
  }
});

/**
 * Retorna todas as faixas que compartilham a mesma capa (albumArt).
 * Usado para agrupar/fazer pesquisa de músicas com capas iguais.
 */
ipcMain.handle("findTracksByCover", async (e, albumArt: string) => {
  try {
    const allTracks = fileTracker.getTracks;
    if (!albumArt) {
      return allTracks.filter((t) => !t.albumArt);
    }
    return allTracks.filter((t) => t.albumArt === albumArt);
  } catch (error) {
    console.error("Error finding tracks by cover:", error);
    return [];
  }
});

ipcMain.on("sendUsageStats", () => {
  usageTracker.sendUsageData();
  sendMessageToRenderer("userID", usageTracker.getUsageData.id);
});

ipcMain.on("checkForUpdate", () => {
  sendNotificationToRenderer("notification.checkingForUpdate");
  checkForUpdates();
});

ipcMain.on("toggleMiniMode", (e, payload) => {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;
  console.log("MiniMode " + payload);
  if (payload) {
    win.unmaximize();
    win.setSize(240, 300);
    win.setPosition(width - 250, height - 300, true);
    win.setAlwaysOnTop(true);
  } else {
    win.maximize();
    win.setAlwaysOnTop(false);
  }
});

ipcMain.handle("getPlaybackStats", () => playbackStats.getPlayStats);

/**
 * Party mode: a collaborative queue where the guests of the local network
 * can only suggest music. The server lives here in the main process, the
 * host keeps every control (removing, reordering, playback) in the app.
 */
const partyServer = new PartyServer({
  getLibraryTracks: () => fileTracker.getTracks,
  requestQueueAdd: (payload) =>
    win.webContents.send("partyGuestTrackRequested", payload),
  notifyRenderer: (channel, payload) => win.webContents.send(channel, payload),
});

ipcMain.handle("partyStart", (e, options) => partyServer.start(options));
ipcMain.on("partyStop", () => partyServer.stop());
ipcMain.on("partyQueueUpdate", (e, snapshot: PartyQueueSnapshot) =>
  partyServer.updateQueue(snapshot)
);
/** Admin actions of the host, all of them local, no HTTP involved. */
ipcMain.handle("partyKickGuest", (e, guestId: string) =>
  partyServer.kickGuest(guestId)
);
ipcMain.handle("partyBlockGuest", (e, guestId: string) =>
  partyServer.blockGuest(guestId)
);
ipcMain.handle("partyUnblockGuest", (e, deviceToken: string) =>
  partyServer.unblockGuest(deviceToken)
);
ipcMain.on("partySetEntryMode", (e, mode) => partyServer.setEntryMode(mode));
ipcMain.on("partyPendingResolve", (e, payload) =>
  partyServer.resolvePending(
    String(payload && payload.pendingId),
    !!(payload && payload.accept)
  )
);
/** Used by a guest: finds the host with an open room on the LAN. */
ipcMain.handle("partyDiscover", () => discoverPartyHost());

/**
 * Parses tracks in parallel batches to speed up library scanning.
 *
 * The heavy part (reading every tag and writing every cover art) goes to the
 * Rust side car, which does it in parallel without blocking the event loop.
 * Files it does not know and a missing binary fall back to the JavaScript
 * batches below, so the library is always complete.
 */
const PARSE_BATCH_SIZE = 8;

async function getParsedTracks(folders: string[] = []) {
  let allTracks: string[] = [];
  for (const folder of folders) {
    const tracks = parseFolder(folder);
    allTracks = [...allTracks, ...tracks];
  }
  const alreadyParsed = new Set(
    fileTracker.getTracks.map((track) => track.fileLocation)
  );
  const tracksToParse = allTracks.filter((t) => !alreadyParsed.has(t));

  let allParsedTracks: TrackType[] = [];
  let pendingTracks = tracksToParse;

  const scanned = await scanWithRust(
    tracksToParse,
    (current, total) => {
      sendNotificationToRenderer(
        "notification.loadingSongs",
        `${current}/${total}`,
        "normal",
        true
      );
    }
  );

  if (scanned) {
    allParsedTracks = await Promise.all(
      scanned.tracks.map((record) =>
        finalizeTrack(record.fileLocation, {
          title: record.title,
          artist: record.artist,
          album: record.album,
          duration: record.duration,
          pictures: [],
          albumArt: record.albumArt,
          dateAdded: record.dateAdded,
        })
      )
    );
    pendingTracks = scanned.unsupported;
    console.log(
      `${allParsedTracks.length} tracks parsed by the Rust scanner, ` +
        `${pendingTracks.length} left to the JavaScript parser`
    );
  }

  let processed = allParsedTracks.length;
  for (let i = 0; i < pendingTracks.length; i += PARSE_BATCH_SIZE) {
    const batch = pendingTracks.slice(i, i + PARSE_BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (track) => {
        processed += 1;
        sendNotificationToRenderer(
          "notification.loadingSongs",
          `${processed}/${allTracks.length}`,
          "normal",
          true
        );
        return createParsedTrack(track);
      })
    );
    allParsedTracks.push(...results);
  }
  sendMessageToRenderer("closeNotification", "notification.loadingSongs");
  // Tracks without an embedded picture borrow the cover of another track
  // of the same album
  for (const track of allParsedTracks) {
    if (track.albumArt) continue;
    const siblingCover = findSiblingCoverArt(track, allParsedTracks);
    if (siblingCover) {
      track.albumArt = siblingCover;
    }
  }
  console.log(allParsedTracks.length + " tracks parsed");
  return allParsedTracks;
}

export async function writeTags(
  filePath: string,
  tagChanges: TagChangesType,
  silent = false
) {
  const extension = path.extname(filePath).toLowerCase();

  // Handle embedded cover art download first (all formats)
  if (tagChanges.APIC && tagChanges.APIC.includes("http")) {
    console.log("downloading file");
    try {
      tagChanges.APIC = await downloadFile(
        tagChanges.APIC,
        paths.albumArtFolder,
        getCoverArtFileName(filePath, "jpeg")
      );
      sendNotificationToRenderer("Downloading Picture");
    } catch (error) {
      sendNotificationToRenderer("Error downloading Picture", "", "warning");
      console.log("errorobject");
      console.log(error);
    }
    console.log("Done downloading file");
    tagChanges.APIC = decodeURI(tagChanges.APIC);
  }

  let isSuccessFull = false;

  // NodeID3 only writes ID3 tags (mp3). For other containers we update the
  // in-app metadata only (the file on disk is not rewritten).
  if (extension === ".mp3") {
    const result = NodeID3.update(tagChanges, filePath);
    isSuccessFull = result === true;
    console.log("NodeID3 update result:", result);
  } else {
    // Non-mp3: cannot write tags to disk with the available libraries,
    // but we can still report success so the UI updates the track data.
    console.log("Tag write skipped for non-mp3 file:", filePath);
    isSuccessFull = true;
  }

  if (isSuccessFull && !silent) {
    sendNotificationToRenderer("Tags Successfully changed", "", "success");
  } else {
    sendMessageToRenderer("errorMsg", "An Error occurred while changing tags");
  }
  return isSuccessFull;
}

function checkForUpdates() {
  autoUpdater.checkForUpdatesAndNotify().then((res) => {
    console.log(res);
  });
}

import { SettingsType, UpdateDataPayload } from "@/types";
import fs from "fs";
import { writeJsonFile } from "../utils";
import { paths } from "./Paths";

export class Settings {
  /** One write of the file at a time, see saveSettings() */
  private writing = false;
  /** A save was asked for while the previous write was still running */
  private pendingWrite = false;
  settings: SettingsType = {
    includeVideo: false,
    desktopNotifications: true,
    defaultTab: "Home",
    theme: "fancy",
    accentColor: "accent_0",
    accentMode: "preset",
    accentWheelColor: "#4db6ac",
    wallpaperMotion: false,
    volume: 1,
    volumeBoost: false,
    foldersToScan: [paths.musicFolder],
    enableEqualizer: false,
    language: "en",
    wallpaperMode: "dynamic",
    wallpaperImage: "",
    wallpaperKind: "image",
    lightMode: false,
    equalizerBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    equalizerPreset: "Normal",
    reverbMix: 0,
    reverbDecay: 1.5,
    spatialSound: false,
  };
  constructor() {
    // Guards the save: see saveSettings()
    this.writing = false;
    this.pendingWrite = false;
    if (fs.existsSync(paths.settingsLocation)) {
      try {
        const data = JSON.parse(
          fs.readFileSync(paths.settingsLocation, "utf-8")
        );
        // the settings of an older version do not have every option, the
        // missing ones keep their default value
        this.settings = { ...this.settings, ...data };
      } catch (error) {
        console.log("An error occurred while reading the settings file");
      }
    }
  }
  updateSettings(payload: SettingsType) {
    this.settings = payload;
    this.saveSettings();
  }
  addFolderToScan(folderPath: string) {
    if (this.settings.foldersToScan.indexOf(folderPath) != -1) return false;
    this.settings.foldersToScan.push(folderPath);
    this.saveSettings();
    return true;
  }
  removeFromScannedFolders(payload: UpdateDataPayload) {
    this.settings.foldersToScan.forEach((folder, index) => {
      if (
        folder.replace(/(.*)[/\\]/, "") ===
        payload.path.replace(/(.*)[/\\]/, "")
      ) {
        this.settings.foldersToScan.splice(index, 1);
        return;
      }
    });
    this.saveSettings();
  }
  saveSettings() {
    // Two settings changed at the same time started two writes of the same
    // file and their buffers mixed: the file was left without a valid JSON
    // and the app came back with the default settings. One write at a time,
    // through a temporary file that replaces the old one in a single step,
    // and a request that arrives while a write runs saves again when it ends.
    if (this.writing) {
      this.pendingWrite = true;
      return;
    }
    this.writing = true;
    const payload = JSON.stringify(this.settings);
    const temporaryFile = paths.settingsLocation + ".tmp";
    fs.writeFile(temporaryFile, payload, (writeError: any) => {
      if (writeError) {
        console.log(writeError);
        this.writing = false;
        return;
      }
      fs.rename(temporaryFile, paths.settingsLocation, (renameError: any) => {
        if (renameError) console.log(renameError);
        this.writing = false;
        if (this.pendingWrite) {
          this.pendingWrite = false;
          this.saveSettings();
        }
      });
    });
  }

  public get getSettings(): SettingsType {
    return this.settings;
  }
}

<template>
  <div>
    <svg
      style="visibility: hidden; position: absolute"
      width="0"
      height="0"
      xmlns="http://www.w3.org/2000/svg"
      version="1.1"
    >
      <defs>
        <filter id="goo">
          <feGaussianBlur in="SourceGraphic" stdDeviation="8" result="blur" />
          <feColorMatrix
            in="blur"
            mode="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -9"
            result="goo"
          />
          <feComposite in="SourceGraphic" in2="goo" operator="atop" />
        </filter>
      </defs>
    </svg>
  </div>
</template>
<script>
import { ipcRenderer, isMobileApp } from "@/platform/ipc";
import { mapActions, mapMutations } from "vuex";
import { removeDuplicates } from "@/shared-utils";
import { sendMessageToNode } from "@/renderer/utils";
import { initMediaSession } from "@/renderer/utils/mediaSession";
import { applyEqualizerSettings } from "@/renderer/components/root/equalizer/equalizer";
import {
  dispatchMediaAction,
  setDefaultMediaActionHandler,
} from "@/renderer/global-activities/media-controller";
import { setMobileMediaActionHandler } from "@/platform/mobile-ipc";

export default {
  name: "IpcListener",
  data() {
    return {
      statsSent: false,
      queuePushTimer: null,
      partyPositionTimer: null,
      releaseMediaAction: null,
      releaseMobileMediaAction: null,
    };
  },
  methods: {
    ...mapMutations([
      "addTrack",
      "addMultipleTracks",
      "updateTrack",
      "updateTrackCover",
      "deleteTrack",
      "restoreTracks",
      "restoreRecentlyPlayed",
      "restorePlaylists",
      "restoreSettings",
      "restoreEqualizer",
      "setScannedFolders",
      "setPlayStats",
      "pushNotification",
      "removeNotification",
      "setDownloadedArtistInfo",
      "removeTrackFromPendingDownloads",
      "updateTrackDownloadProgress",
      "addToCompletedDownloads",
      "updatePendingTrackState",
      "seIstOnlineState",
      "setPlayingTrack",
      "queueTracksFromGuest",
      "removeQueuedTracksByGuest",
    ]),
    ...mapActions([
      "generateAlbumsData",
      "generateArtistsData",
      "generateFoldersData",
      "sortTracks",
      "removeSelectedTracksFromAppState",
      "fetchArtistsInfo",
      "getLyrics",
    ]),
    playLastPlayedTrack() {
      //load last played track
      const lastPlayedTrack = localStorage.getItem("lastPlayedTrack");
      if (lastPlayedTrack) {
        const trackObj = {
          track: JSON.parse(lastPlayedTrack),
          index: 0,
        };
        this.setPlayingTrack(trackObj);
        setTimeout(() => {
          document.querySelector("#toggle_play").click();
        }, 0);
        console.log("playing last track");
      }
    },
    /**
     * Sends the current queue to the main process so the party server can
     * share it with the guests. Only the host of the party pushes this.
     * The playback position is part of the snapshot so the phones of the
     * guests follow the progress of the song.
     */
    buildPartySnapshot() {
      const playback = this.$store.state.PlaybackManger;
      const audio = document.querySelector("audio");
      return {
        queue: playback.customQueue,
        nowPlaying: playback.playingTrackInfo.track,
        playing: playback.audioState.playing,
        position: audio ? audio.currentTime || 0 : 0,
        duration: audio && audio.duration ? audio.duration : 0,
        volume: audio ? audio.volume : 1,
      };
    },
    pushPartyQueueSnapshot() {
      if (this.$store.state.PartyManager.mode !== "host") return;
      clearTimeout(this.queuePushTimer);
      this.queuePushTimer = setTimeout(() => {
        ipcRenderer.send("partyQueueUpdate", this.buildPartySnapshot());
      }, 250);
    },
    /**
     * Transport buttons pressed in the Windows widgets, in the media flyout,
     * on the keyboard media keys, in the Android media notification or in the
     * system media session. This is the local player's half of the answer: a
     * player that owns the session (Meld) is asked first and takes the action
     * when it has a track loaded.
     */
    handleMediaAction(action, position) {
      if (!action) return;
      const playback = this.$store.state.PlaybackManger;
      const audio = document.querySelector("audio");
      if (action === "seek") {
        if (audio && Number.isFinite(position)) {
          audio.currentTime = position;
        }
        return;
      }
      if (!playback.playingTrackInfo.track) return;
      const playing = playback.audioState.playing;
      if (action === "play") {
        if (!playing) this.$store.dispatch("toggleIsPlaying");
      } else if (action === "pause" || action === "stop") {
        if (playing) this.$store.dispatch("toggleIsPlaying");
        if (action === "stop" && audio) audio.currentTime = 0;
      } else if (action === "toggle") {
        this.$store.dispatch("toggleIsPlaying");
      } else if (action === "next") {
        this.$store.dispatch("determineNextTrack", "next");
      } else if (action === "previous" || action === "prev") {
        this.$store.dispatch("determineNextTrack", "prev");
      }
    },
    /** Buttons of the Windows widgets, forwarded by the native SMTC helper. */
    handleSmtcAction(payload) {
      if (!payload || !payload.action) return;
      dispatchMediaAction(payload.action, payload.position);
    },
  },
  computed: {
    appIsOnline() {
      return this.$store.state.appIsOnline;
    },
    /** Changes in any of these mean the party queue has to be pushed. */
    partyQueueSnapshotSource() {
      return {
        queue: this.$store.state.PlaybackManger.customQueue,
        nowPlaying: this.$store.state.PlaybackManger.playingTrackInfo.track,
        playing: this.$store.state.PlaybackManger.audioState.playing,
      };
    },
  },
  watch: {
    appIsOnline() {
      if (this.appIsOnline) {
        this.fetchArtistsInfo();
        this.getLyrics();
      }
    },
    partyQueueSnapshotSource: {
      deep: true,
      handler() {
        this.pushPartyQueueSnapshot();
      },
    },
  },
  mounted() {
    ipcRenderer.send("initializeSettings");
    ipcRenderer.send("initializeApp");

    // PARTY MODE LISTENERS
    ipcRenderer.on("partyGuestTrackRequested", (e, payload) => {
      const { fileLocation, suggestedBy, uploadedTrack } = payload;
      if (uploadedTrack) {
        this.queueTracksFromGuest([{ ...uploadedTrack, suggestedBy }]);
        return;
      }
      const track = this.$store.state.TabsManager.tabsData.addedTracks.find(
        (candidate) => candidate.fileLocation === fileLocation
      );
      if (track) this.queueTracksFromGuest([{ ...track, suggestedBy }]);
    });
    ipcRenderer.on("partyGuestLeft", (e, payload) => {
      this.removeQueuedTracksByGuest(payload.guestId);
    });
    ipcRenderer.on("partyGuestsUpdate", (e, guests) => {
      this.$store.commit("setGuests", guests);
    });
    // A guest got blocked: their suggestions leave the queue of the host
    ipcRenderer.on("partyGuestBlocked", (e, payload) => {
      this.removeQueuedTracksByGuest(payload.guestId);
    });
    ipcRenderer.on("partyPendingUpdate", (e, list) => {
      this.$store.commit("setPendingList", list);
    });
    ipcRenderer.on("partyBlockedUpdate", (e, list) => {
      this.$store.commit("setBlockedList", list);
    });
    // While hosting a party the playback position goes out every few
    // seconds, this is what makes the progress bar of the guests move
    this.partyPositionTimer = setInterval(() => {
      if (this.$store.state.PartyManager.mode !== "host") return;
      ipcRenderer.send("partyQueueUpdate", this.buildPartySnapshot());
    }, 3000);

    ipcRenderer.on("newTrack", (e, newTrack) => {
      this.addTrack(newTrack);
    });
    ipcRenderer.on("userID", (e, id) => {
      localStorage.setItem("userID", id);
    });
    ipcRenderer.on("playThisTrack", (e, track) => {
      if (document.querySelector("audio")) {
        document.querySelector("audio").muted = false;
      }
      this.setPlayingTrack({ track, index: 0 });
    });

    ipcRenderer.on("addMultipleTracks", (e, payload) => {
      this.addMultipleTracks(payload);
    });

    ipcRenderer.on("updatedTrack", (e, updatedTrack) => {
      console.log("Updated Track");
      console.log(updatedTrack);
      this.updateTrack(updatedTrack);
    });
    ipcRenderer.on("coversRepaired", (e, repairedTracks) => {
      if (!repairedTracks || !repairedTracks.length) return;
      repairedTracks.forEach((track) => {
        this.updateTrackCover(track);
      });
      this.generateAlbumsData();
      this.generateArtistsData();
      this.generateFoldersData();
    });
    ipcRenderer.on("deleteComplete", (e, pathToTrack) => {
      this.deleteTrack(pathToTrack);
    });
    ipcRenderer.on("processedFiles", (e, tracks) => {
      this.hideOnboard = true;
      this.restoreTracks(tracks);
      this.generateAlbumsData();
      this.generateArtistsData();
      this.generateFoldersData();
      // Background rescans and imports can refresh the library more than once.
      // Only the first restore is allowed to bring back the last played track,
      // otherwise a rescan would toggle the player of the user.
      if (!this.$store.state.PlaybackManger.playingTrackInfo.track) {
        this.playLastPlayedTrack();
      }
    });
    if (this.appIsOnline) {
      this.fetchArtistsInfo();
      this.getLyrics();
    }
    ipcRenderer.on("playStats", (e, tracks) => {
      this.setPlayStats(tracks);
    });
    ipcRenderer.on("recentlyPlayed", (e, tracks) => {
      this.restoreRecentlyPlayed(tracks);
    });
    ipcRenderer.on("userPlaylists", (e, playlists) => {
      this.restorePlaylists(playlists);
    });
    ipcRenderer.on("userSettings", (e, payload) => {
      this.restoreSettings(payload);
      // the equalizer keeps its own module, the bands and the effects it
      // saved travel inside the settings file
      this.restoreEqualizer(payload);
      // the widget that reacts to these settings only exists once a track is
      // loaded, so the graph is brought up to date right here
      applyEqualizerSettings(payload);
    });
    ipcRenderer.on("foldersToScan", (e, folders) => {
      this.setScannedFolders(folders);
    });
    ipcRenderer.on("mobileFolderScanError", (e, payload) => {
      this.pushNotification({
        title: "mobile.folderScanFailed",
        subTitle: payload && payload.message ? payload.message : "mobile.folderScanError",
        type: "danger",
      });
    });
    ipcRenderer.on("removeSelectedTracks", () => {
      this.removeSelectedTracksFromAppState();
    });
    ipcRenderer.on("playFirstTrack", () => {
      this.playFirstTrack();
    });
    ipcRenderer.on("parsingDone", (e, result) => {
      this.generateAlbumsData();
      this.generateArtistsData();
      this.generateFoldersData();
      this.sortTracks("dateAdded");
      this.hideOnboard = true;
      this.removeNotification("mobile-import");
      const imported = result && Number.isFinite(Number(result.imported))
        ? Number(result.imported)
        : 0;
      if (imported > 0) {
        this.pushNotification({
          title: "notification.tracksAdded",
          subTitle: "notification.tracksAddedCount",
          values: { count: imported },
          type: "success",
        });
      }
    });
    ipcRenderer.on("parsingProgress", (e, [currentIndex, total]) => {
      if (total > 0 && currentIndex >= total) {
        this.hideOnboard = true;
      }
      this.pushNotification({
        groupKey: "mobile-import",
        isPersistent: true,
        title: "notification.addingTracks",
        subTitle: `${currentIndex}/${total}`,
        progress: { current: currentIndex, total },
        type: "normal",
      });
    });
    const dbInfo = localStorage.getItem("downloadedArtists");
    let downloadedArtists = [];
    if (dbInfo) {
      downloadedArtists = JSON.parse(dbInfo);
    }
    ipcRenderer.on("downloadedArtistPictureInfo", (e, payload) => {
      downloadedArtists.push(payload);
      downloadedArtists = removeDuplicates(downloadedArtists, "name");
      localStorage.setItem(
        "downloadedArtists",
        JSON.stringify(removeDuplicates(downloadedArtists, "name"))
      );
      this.setDownloadedArtistInfo(downloadedArtists);
    });

    // FLBING LISTENERS
    ipcRenderer.on("bingDownloadProgress", (e, payload) => {
      this.updateTrackDownloadProgress(payload);
    });
    ipcRenderer.on("bingTrackDownloaded", (e, payload) => {
      this.removeTrackFromPendingDownloads(payload);
    });
    ipcRenderer.on("downloadedTrack", (e, payload) => {
      console.log("I've received the newly downloaded track");
      console.log(payload);
      this.addToCompletedDownloads(payload);
      setTimeout(() => {
        this.generateFoldersData();
      }, 1000);
    });
    ipcRenderer.on("updatePendingTrackState", (e, payload) => {
      console.log("updating Pending Track State to");
      console.table(payload);
      this.updatePendingTrackState(payload);
    });
    ipcRenderer.on("isOnline", (e, payload) => {
      console.log(payload);
    });
    if (localStorage.getItem("launches")) {
      let launches = localStorage.getItem("launches");
      launches += 1;
      localStorage.setItem("launches", launches);
    } else {
      localStorage.setItem("launches", 1);
    }
    setInterval(() => {
      ipcRenderer.invoke("checkOnline").then((result) => {
        if (result && !this.statsSent) {
          sendMessageToNode("sendUsageStats");
          this.statsSent = true;
        }
        this.seIstOnlineState(result);
      });
    }, 3000);

    // MEDIA SESSION - compatibilidade com widgets de player do sistema
    const mediaSession = initMediaSession();
    if (mediaSession) {
      const updateMediaMeta = () => {
        const track = this.$store.state.PlaybackManger.playingTrackInfo.track;
        mediaSession.updateMetadata(track);
      };
      updateMediaMeta();
      this.$store.watch(
        (state) => state.PlaybackManger.playingTrackInfo.track,
        updateMediaMeta
      );
    }

    // The system media session answers through the same router as the
    // Windows widgets, so a player that owns the session (Meld) gets these
    // too instead of the local player always winning.
    const sessionActions = {
      "media-session-play": "play",
      "media-session-pause": "pause",
      "media-session-prev": "previous",
      "media-session-next": "next",
      "media-session-stop": "stop",
    };
    for (const [eventName, action] of Object.entries(sessionActions)) {
      window.addEventListener(eventName, () => dispatchMediaAction(action));
    }

    // Transport buttons of the Windows widgets (Rainmeter, media flyout,
    // keyboard media keys), forwarded by the native SMTC helper.
    ipcRenderer.on('smtcAction', (event, payload) => {
      this.handleSmtcAction(payload);
    });

    // One registration for the whole app: the local player answers unless a
    // view has taken the session over.
    this.releaseMediaAction = setDefaultMediaActionHandler((action, position) =>
      this.handleMediaAction(action, position)
    );
    if (isMobileApp) {
      this.releaseMobileMediaAction = setMobileMediaActionHandler((action) =>
        dispatchMediaAction(action)
      );
    }
  },
  beforeDestroy() {
    if (this.releaseMediaAction) this.releaseMediaAction();
    if (this.releaseMobileMediaAction) this.releaseMobileMediaAction();
  },
};
</script>

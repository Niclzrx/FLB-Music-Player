<template>
  <div :class="['Settings blurred_bg blur40', isMobileApp ? 'mobileSettings' : '']">
    <div
      class="widget_header"
      data-drag-lock
      @pointerdown="startPullClose"
      @pointermove="movePullClose"
      @pointerup="endPullClose"
      @pointercancel="cancelPullClose"
    >
      <h1 class="widget_title">{{ t('settings.title') }}</h1>
      <base-button
        icon="x"
        extra-class="shrink8 shrink8 pos-abs top5 right5"
        :small="true"
        @click.native="UIcontrollerToggleProperty('showSettings')"
      />
    </div>
    <main>
      <section>
        <article class="bg1">
          <h4>{{ t('settings.library') }}</h4>
          <div class="folderBoxWrapper">
            <div
              v-for="folder in settings.foldersToScan"
              :key="folder"
              class="folderBox bg1"
            >
              <div>
                <p>{{ folder.replace(/(.*)[\/\\]/, "") }}</p>
                <p v-if="!isMobileApp" style="font-family: inherit; font-size: 0.9rem">
                  {{ folder }}
                </p>
              </div>
              <base-button
                icon="x"
                extra-class="shrink_icon circle"
                :small="true"
                @click.native="removeFromScannedFolders(folder)"
              />
            </div>
          </div>
          <p v-if="isMobileApp" class="mobileLibraryHint">
            {{ t('onboard.mobileHint') }}
          </p>
          <div class="uselessWrapper">
            <base-button
              :text="t('settings.addFolder')"
              :block="true"
              :active="true"
              @click.native="addFolder"
            />
            <base-button
              :text="t('settings.repairCovers')"
              :block="true"
              @click.native="repairCovers"
            />
          </div>
        </article>
        <article class="bg1">
          <h4>{{ t('settings.repairCoversCustom') }}</h4>
          <p class="text-small-0 mb10">{{ t('settings.repairCoversCustomHint') }}</p>
          <div class="switchList">
            <div
              :class="[
                repairMode === 'force' ? 'activeBtn' : '',
                'switch bg1',
              ]"
              @click="repairMode = 'force'"
            >
              <p>{{ t('settings.repairModeForce') }}</p>
            </div>
            <div
              :class="[
                repairMode === 'manual' ? 'activeBtn' : '',
                'switch bg1',
              ]"
              @click="repairMode = 'manual'"
            >
              <p>{{ t('settings.repairModeManual') }}</p>
            </div>
            <div
              :class="[
                repairMode === 'forceDifferent' ? 'activeBtn' : '',
                'switch bg1',
              ]"
              @click="repairMode = 'forceDifferent'"
            >
              <p>{{ t('settings.repairModeDifferent') }}</p>
            </div>
          </div>
          <div v-if="repairMode === 'manual'" class="manualTracksWrapper mb10">
            <div class="cover-filter-bar mb8">
              <input
                v-model="coverSearchQuery"
                type="text"
                :placeholder="t('settings.searchTracksPlaceholder')"
                class="coverSearchInput"
              />
              <base-button
                :text="t('settings.groupSameCovers')"
                :small="true"
                @click.native="groupBySameCover = !groupBySameCover"
                :active="groupBySameCover"
              />
              <span class="coverFilterHint">{{ t('settings.showingCurrentCover') }}</span>
            </div>
            <p class="text-small-0 mb5">{{ t('settings.repairTracksLabel') }}</p>
            <div class="trackCheckboxList" style="max-height: 300px; overflow-y: auto; border: 1px solid rgba(255,255,255,0.15); border-radius: 10px; padding: 8px;">
              <div v-for="(group, gIdx) in groupedTracks" :key="gIdx" class="coverGroup">
                <div v-if="groupBySameCover && group.label" class="coverGroupLabel">
                  {{ group.label }}
                </div>
                <label
                  v-for="track in group.tracks"
                  :key="track.fileLocation"
                  :class="[
                    'coverTrackRow',
                    { selected: selectedTracks.includes(track.fileLocation) },
                  ]"
                  style="display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-bottom: 1px solid rgba(255,255,255,0.08); cursor: pointer;"
                >
                  <input
                    type="checkbox"
                    :value="track.fileLocation"
                    v-model="selectedTracks"
                    class="coverCheck"
                  />
                  <img
                    :src="
                      track.albumArt ? toFileUrl(track.albumArt) : defaultCover
                    "
                    class="coverTrackThumb"
                    :class="{ hasCover: !!track.albumArt }"
                  />
                  <div class="coverTrackInfo" style="flex: 1; min-width: 0;">
                    <div style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 0.85rem;">
                      {{ track.defaultTitle || track.title || track.fileName }}
                    </div>
                    <div style="font-size: 0.7rem; opacity: 0.6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                      {{ track.artist || 'unknown' }}
                    </div>
                  </div>
                  <span v-if="!track.albumArt" class="noCoverBadge">{{ t('settings.noCover') }}</span>
                  <base-icon
                    v-if="track.albumArt"
                    icon="copy"
                    extra-class="findSameCoverIcon"
                    @click.native.stop="findSameCoverTracks(track.albumArt)"
                  />
                </label>
              </div>
            </div>
            <div v-if="filteredTracksCount === 0 && repairMode === 'manual'" class="emptyCoverList">
              {{ t('settings.noTracksFound') }}
            </div>
          </div>
          <div v-if="sameCoverTracks.length > 0" class="sameCoverResults mb10">
            <p class="text-small-0 mb5">{{ t('settings.sameCoverFound') }} <span style="font-weight:600">{{ sameCoverTracks.length }}</span></p>
            <div class="trackCheckboxList" style="max-height: 150px; overflow-y: auto; border: 1px solid rgba(255,255,255,0.15); border-radius: 10px; padding: 8px; background: rgba(0,255,145,0.1);">
              <label
                v-for="track in sameCoverTracks"
                :key="track.fileLocation"
                :class="[
                  'coverTrackRow',
                  { selected: selectedTracks.includes(track.fileLocation) },
                ]"
                style="display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-bottom: 1px solid rgba(255,255,255,0.08); cursor: pointer;"
              >
                <input
                  type="checkbox"
                  :value="track.fileLocation"
                  v-model="selectedTracks"
                  class="coverCheck"
                />
                <div style="flex: 1; min-width: 0;">
                  <div style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 0.85rem;">
                    {{ track.defaultTitle || track.title || track.fileName }}
                  </div>
                  <div style="font-size: 0.7rem; opacity: 0.6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    {{ track.artist || 'unknown' }}
                  </div>
                </div>
              </label>
            </div>
            <base-button
              :text="t('settings.selectAllSameCover')"
              :small="true"
              @click.native="selectAllSameCover"
            />
          </div>
          <base-button
            :text="t('settings.repairCoversExecute')"
            :block="true"
            :active="true"
            @click.native="repairCoversCustom"
          />
        </article>
        <article class="bg1">
          <div class="settingBox">
            <h4>{{ t('settings.defaultTab') }}</h4>
            <ul class="grid3 gap20">
              <div
                v-for="tab in tabs"
                :key="tab.name"
                :class="[
                  settings.defaultTab === tab.name ? 'defaultTab' : '',
                  'tabDiv',
                  'bg2',
                ]"
                @click="
                  setSettingValue({
                    property: 'defaultTab',
                    newValue: tab.name,
                  })
                "
              >
                <base-icon class="icon" :icon="tab.icon" />
                <p>{{ t('tabs.' + tab.name.toLowerCase()) }}</p>
              </div>
            </ul>
          </div>
        </article>
        <article class="bg1">
          <h4>{{ t('settings.accentColor') }}</h4>
          <ul class="grid5 gap10">
            <div
              v-for="(color, index) in accentColors"
              :key="color"
              :style="{ background: color }"
              :class="[
                settings.accentMode === 'preset' &&
                settings.accentColor == 'accent_' + index
                  ? 'active_colorDiv'
                  : '',
                'colorDiv',
              ]"
              @click="setPresetAccent(index)"
            />
          </ul>
        </article>
        <article class="bg1">
          <h4>{{ t('settings.accentMode') }}</h4>
          <ul class="grid2 gap10">
            <div
              v-for="mode in accentModes"
              :key="mode"
              :class="[
                settings.accentMode === mode ? 'activeSetting' : '',
                'bg2',
              ]"
              @click="setAccentMode(mode)"
            >
              <p>{{ t('settings.accentMode.' + mode) }}</p>
            </div>
          </ul>
          <color-wheel v-if="settings.accentMode === 'wheel'" />
          <small
            v-if="settings.accentMode === 'wallpaper'"
            class="settingHint"
          >
            {{ t('settings.accentMode.wallpaperHint') }}
          </small>
        </article>
      </section>
      <section>
        <article class="bg1">
          <h4>{{ t('settings.theme') }}</h4>
          <ul class="grid2 gap20">
            <div
              :class="[
                settings.theme === 'fancy' ? 'activeSetting' : '',
                'bg2',
              ]"
              @click="setSettingValue({ property: 'theme', newValue: 'fancy' })"
            >
              <p>{{ t('settings.theme.fancy') }}</p>
            </div>
            <div
              :class="[settings.theme === 'dark' ? 'activeSetting' : '', 'bg2']"
              @click="setSettingValue({ property: 'theme', newValue: 'dark' })"
            >
              <p>{{ t('settings.theme.dark') }}</p>
            </div>
            <div
              :class="[
                settings.theme === 'black' ? 'activeSetting' : '',
                'bg2',
              ]"
              @click="setSettingValue({ property: 'theme', newValue: 'black' })"
            >
              <p>{{ t('settings.theme.black') }}</p>
            </div>
            <div
              :class="[
                settings.theme === 'light' ? 'activeSetting' : '',
                'bg2',
              ]"
              @click="setSettingValue({ property: 'theme', newValue: 'light' })"
            >
              <p>{{ t('settings.theme.light') }}</p>
            </div>
            <div
              :class="[
                settings.theme === 'nord' ? 'activeSetting' : '',
                'bg2',
              ]"
              @click="setSettingValue({ property: 'theme', newValue: 'nord' })"
            >
              <p>{{ t('settings.theme.nord') }}</p>
            </div>
            <div
              :class="[
                settings.theme === 'solarized' ? 'activeSetting' : '',
                'bg2',
              ]"
              @click="setSettingValue({ property: 'theme', newValue: 'solarized' })"
            >
              <p>{{ t('settings.theme.solarized') }}</p>
            </div>
            <div
              :class="[
                settings.theme === 'amoled' ? 'activeSetting' : '',
                'bg2',
              ]"
              @click="setSettingValue({ property: 'theme', newValue: 'amoled' })"
            >
              <p>{{ t('settings.theme.amoled') }}</p>
            </div>
            <div
              :class="[
                settings.theme === 'synthwave' ? 'activeSetting' : '',
                'bg2',
              ]"
              @click="setSettingValue({ property: 'theme', newValue: 'synthwave' })"
            >
              <p>{{ t('settings.theme.synthwave') }}</p>
            </div>
          </ul>
        </article>
        <article class="bg1 wallpaperSettings">
          <h4>{{ t('settings.wallpaper') }}</h4>
          <ul class="grid2 gap20 wallpaperModes">
            <div
              :class="[
                settings.wallpaperMode !== 'fixed' ? 'activeSetting' : '',
                'bg2',
              ]"
              @click="useDynamicWallpaper"
            >
              <p>{{ t('settings.wallpaperDynamic') }}</p>
              <small>{{ t('settings.wallpaperDynamicHint') }}</small>
            </div>
            <div
              :class="[
                settings.wallpaperMode === 'fixed' ? 'activeSetting' : '',
                'bg2',
              ]"
              @click="useFixedWallpaper"
            >
              <p>{{ t('settings.wallpaperFixed') }}</p>
              <small>{{ t('settings.wallpaperFixedHint') }}</small>
            </div>
          </ul>
          <div v-if="settings.wallpaperImage" class="wallpaperPreview">
            <video
              v-if="settings.wallpaperKind === 'video'"
              class="wallpaperPreviewMedia"
              :src="toFileUrl(settings.wallpaperImage)"
              autoplay
              loop
              muted
              playsinline
            />
            <div
              v-else
              class="wallpaperPreviewMedia"
              :style="{ backgroundImage: `url('${settings.wallpaperImage}')` }"
            />
          </div>
          <div class="wallpaperActions">
            <base-button
              :text="settings.wallpaperImage ? t('settings.changeWallpaper') : t('settings.chooseWallpaper')"
              :active="!settings.wallpaperImage"
              @click.native="openWallpaperPicker"
            />
            <base-button
              v-if="settings.wallpaperImage"
              :text="t('settings.removeWallpaper')"
              :transparent="true"
              @click.native="removeWallpaper"
            />
          </div>
          <small class="settingHint">{{ t('settings.wallpaperVideoHint') }}</small>
          <!-- Only a fixed wallpaper has an image to animate. -->
          <div
            v-if="settings.wallpaperMode === 'fixed' && settings.wallpaperImage"
            class="wallpaperMotionSetting"
          >
            <div
              :class="[
                settings.wallpaperMotion ? 'activeBtn' : '',
                'switch bg1 ma10',
              ]"
              @click="toggleWallpaperMotion"
            >
              <p>{{ t('settings.wallpaperMotion') }}</p>
            </div>
            <small class="settingHint">{{ t('settings.wallpaperMotionHint') }}</small>
          </div>
          <input
            ref="wallpaperInput"
            class="wallpaperInput"
            type="file"
            accept="image/*,video/*"
            @change="handleWallpaperFile"
          >
        </article>
        <article class="bg1">
          <h4>{{ t('settings.language') }}</h4>
          <ul class="grid2 gap20">
            <div
              v-for="language in languages"
              :key="language.value"
              :class="[
                settings.language === language.value ? 'activeSetting' : '',
                'bg2',
              ]"
              @click="
                setSettingValue({
                  property: 'language',
                  newValue: language.value,
                })
              "
            >
              <p>{{ t('settings.language.' + language.value) }}</p>
            </div>
          </ul>
        </article>

        <div class="switchList">
          <div
            v-if="!isMobileApp"
            :class="[
              settings.desktopNotifications ? 'activeBtn' : '',
              'switch bg1',
            ]"
            @click="
              setSettingValue({
                property: 'desktopNotifications',
                newValue: !settings.desktopNotifications,
              })
            "
          >
            <p>{{ t('settings.notifications') }}</p>
          </div>
          <div
            v-if="!isMobileApp"
            :class="[settings.videoSupport ? 'activeBtn' : '', 'switch bg1']"
            @click="toggleVideoSupport"
          >
            <p>{{ t('settings.videoSupport') }}</p>
          </div>
          <div
            :class="[settings.volumeBoost ? 'activeBtn' : '', 'switch bg1']"
            @click="toggleVolumeBoost"
          >
            <p>{{ t('settings.volumeBoost') }}</p>
          </div>
          <div
            :class="[settings.lightMode ? 'activeBtn' : '', 'switch bg1']"
            @click="
              setSettingValue({
                property: 'lightMode',
                newValue: !settings.lightMode,
              })
            "
          >
            <p>{{ t('settings.lightMode') }}</p>
            <small class="settingHint">{{ t('settings.lightModeHint') }}</small>
          </div>
        </div>
      </section>
      <section>
        <div class="grid2 gap10 pa10">
          <div v-if="!isMobileApp" class="switch bg1" @click="checkForUpdate">
            <p>{{ t('settings.checkForUpdate') }}</p>
          </div>
          <div class="switch bg1">
            <a target="_blank" href="https://t.me/flbmusiccommunity">
              <p>{{ t('settings.telegram') }}</p>
            </a>
          </div>
          <div class="switch bg1" @click="selectFeedbackType('request')">
            <p>{{ t('settings.requestFeature') }}</p>
          </div>
          <div class="switch bg1" @click="selectFeedbackType('issue')">
            <p>{{ t('settings.reportBug') }}</p>
          </div>
        </div>
        <article v-if="!isMobileApp" class="bg1">
          <h3 class="mb5">{{ t('settings.shortcuts') }}</h3>
          <div class="pb5 mb5 border_split">
            <p class="text-small-0">{{ t('settings.shortcuts.play') }}</p>
            <pre class="text-small-1">Space🔘</pre>
          </div>
          <div class="pb5 mb5 border_split">
            <p class="text-small-0">{{ t('settings.shortcuts.next') }}</p>
            <pre class="text-small-1">Arrows ◀ ▶</pre>
          </div>
          <div class="pb5 mb5 border_split">
            <p class="text-small-0">{{ t('settings.shortcuts.search') }}</p>
            <pre class="text-small-1">Tab 🧈</pre>
          </div>
        </article>
        <article class="bg1">
          <h3 class="mb5">{{ t('settings.about') }}</h3>
          <div class="infos">
            <div class="pb5 border_split mb5">
              <p class="text-small-0">{{ t('settings.version') }}</p>
              <p class="text-small-1">
                {{ appVersion }}
              </p>
            </div>
            <div class="pb5 border_split mb5">
              <p class="text-small-0">{{ t('settings.aboutThisVersion') }}</p>
              <p class="text-small-1">
                {{ t('settings.aboutThisVersionInfo') }}
              </p>
            </div>
            <div class="">
              <p class="text-small-0">{{ t('settings.email') }}</p>
              <a
                class="text-small-1"
                href="mailto:niclzrx@gmail.com"
                >niclzrx@gmail.com</a
              >
            </div>
          </div>
        </article>
      </section>
    </main>
    <transition enter-active-class="animated fadeInUp extrafaster">
      <feedback-widget
        v-if="showFeedbackWidget"
        :feedback-type="feedbackType"
      />
    </transition>
  </div>
</template>

<script>
import { sendMessageToNode } from "@/renderer/utils/index";
import { mapMutations, mapActions } from "vuex";
import { ipcRenderer, isMobileApp } from "@/platform/ipc";
import { availableLanguages } from "@/renderer/i18n";
import ColorWheel from "./color-wheel.vue";

export default {
  name: "Settings",

  components: {
    ColorWheel,
  },

  data() {
    return {
      appVersion: "0.0.1",
      languages: availableLanguages,
      accentModes: ["preset", "album", "wallpaper", "wheel"],
      tabs: [
        { name: "Home", icon: "house" },
        { name: "Tracks", icon: "music-note-simple" },
        { name: "Playlists", icon: "playlist" },
        { name: "Artists", icon: "user" },
        { name: "Albums", icon: "disc" },
        { name: "Folders", icon: "folder-simple" },
      ],
      accentColors: [
        "#0066ff",
        "#7A86CB",
        "#BA68C6",
        "#FD8B64",
        "#ACD580",
        "#FCD450",
        "#4DB6AC",
        "#EE6390",
        "#E57375",
        "#FF8A66",
      ],
      feedbackType: "issue",
      repairMode: "force",
      selectedTracks: [],
      coverSearchQuery: "",
      groupBySameCover: false,
      sameCoverTracks: [],
      pullStartY: null,
      pullDy: 0,
      pullActive: false,
    };
  },
  computed: {
    settings() {
      return this.$store.state.SettingsManager.settings;
    },
    showFeedbackWidget() {
      return this.$store.state.UIController.UIProperties.showFeedbackWidget;
    },
    allTracks() {
      return this.$store.state.TabsManager.tabsData.addedTracks || [];
    },
    defaultCover() {
      return require('@img/flbdefault-cover.png');
    },
    /**
     * Agrupa faixas por capa igual quando groupBySameCover está ativo.
     * Senão, retorna todas em um único grupo.
     */
    groupedTracks() {
      const tracks = this.allTracks.filter((track) => {
        const q = this.coverSearchQuery.toLowerCase().trim();
        if (!q) return true;
        const title = (track.defaultTitle || track.title || track.fileName || "").toLowerCase();
        const artist = (track.artist || "").toLowerCase();
        const album = (track.album || "").toLowerCase();
        return title.includes(q) || artist.includes(q) || album.includes(q);
      });

      if (!this.groupBySameCover) {
        return [{ label: "", tracks }];
      }

      // Agrupa por albumArt (capas iguais)
      const groups = new Map();
      for (const track of tracks) {
        const key = track.albumArt || "__nocover__";
        if (!groups.has(key)) {
          groups.set(key, { label: key === "__nocover__" ? this.t('settings.noCoverGroup') : this.t('settings.sameCoverGroup'), tracks: [] });
        }
        groups.get(key).tracks.push(track);
      }

      // Ordena grupos: maior primeiro
      return Array.from(groups.values()).sort((a, b) => b.tracks.length - a.tracks.length);
    },
    filteredTracksCount() {
      return this.allTracks.filter((track) => {
        const q = this.coverSearchQuery.toLowerCase().trim();
        if (!q) return true;
        const title = (track.defaultTitle || track.title || track.fileName || "").toLowerCase();
        const artist = (track.artist || "").toLowerCase();
        const album = (track.album || "").toLowerCase();
        return title.includes(q) || artist.includes(q) || album.includes(q);
      }).length;
    },
  },
  methods: {
    ...mapMutations([
      "setSettingValue",
      "UIcontrollerToggleProperty",
      "UIcontrollerSetPropertyValue",
      "removeFolderTracks",
      "pushNotification"
    ]),
    ...mapActions([
      "generateArtistsData",
      "generateAlbumsData",
      "generateFoldersData",
    ]),
    addFolder() {
      sendMessageToNode("addScanFolder", "");
    },
    /** Mobile: dragging the top of the settings panel down closes it. */
    startPullClose(event) {
      if (!this.isMobileApp) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      this.pullStartY = event.clientY;
      this.pullDy = 0;
      this.pullActive = false;
      this.$el.classList.add("pullDragging");
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch (error) {
        // Older WebViews may not support pointer capture.
      }
    },
    movePullClose(event) {
      if (this.pullStartY === null) return;
      const dy = event.clientY - this.pullStartY;
      if (dy <= 4) return;
      this.pullActive = true;
      this.pullDy = Math.min(dy, 400);
      // The panel follows the finger with a little resistance.
      this.$el.style.setProperty("margin-top", `${this.pullDy * 0.6}px`);
    },
    endPullClose() {
      if (this.pullStartY === null) return;
      const shouldClose = this.pullActive && this.pullDy > 90;
      this.pullStartY = null;
      this.pullDy = 0;
      this.pullActive = false;
      this.$el.classList.remove("pullDragging");
      if (shouldClose) {
        // The leave animation starts from the pulled position.
        this.$el.classList.add("pullClosing");
        this.UIcontrollerToggleProperty("showSettings");
      } else {
        this.$el.style.removeProperty("margin-top");
      }
    },
    cancelPullClose() {
      this.pullStartY = null;
      this.pullDy = 0;
      this.pullActive = false;
      this.$el.classList.remove("pullDragging");
      this.$el.style.removeProperty("margin-top");
    },
    repairCovers() {
      this.pushNotification({
        title: this.t('settings.repairingCovers'),
        subTitle: this.t('settings.repairingCoversHint'),
        type: "normal",
        isPersistent: true,
      });
      sendMessageToNode("repairCovers", "");
    },
    repairCoversCustom() {
      const payload = {
        mode: this.repairMode,
        tracks: this.repairMode === "manual" ? this.selectedTracks : undefined,
      };
      this.pushNotification({
        title: this.t('settings.repairCoversCustom'),
        subTitle: this.t('settings.repairingCoversHint'),
        type: "normal",
        isPersistent: true,
      });
      sendMessageToNode("repairCoversCustom", payload);
    },
    findSameCoverTracks(albumArt) {
      ipcRenderer.invoke("findTracksByCover", albumArt).then((tracks) => {
        this.sameCoverTracks = tracks || [];
        // Auto-seleciona todas as faixas com mesma capa
        this.selectedTracks = [...new Set([...this.selectedTracks, ...(tracks || []).map((t) => t.fileLocation)])];
      }).catch((error) => {
        console.error("Error finding same cover tracks:", error);
      });
    },
    selectAllSameCover() {
      this.sameCoverTracks.forEach((track) => {
        if (!this.selectedTracks.includes(track.fileLocation)) {
          this.selectedTracks.push(track.fileLocation);
        }
      });
    },
    removeFromScannedFolders(path) {
      console.log(path);
      this.removeFolderTracks(path);
      setTimeout(() => {
        this.generateAlbumsData();
        this.generateArtistsData();
        this.generateFoldersData();
        sendMessageToNode("removeFromScannedFolders", {
          path,
          updatedData: {
            tracks: this.$store.state.TabsManager.tabsData.addedTracks,
            playlists: this.$store.state.TabsManager.tabsData.playlists,
          },
        });
      this.pushNotification({
          title: this.t('settings.removedFolder', { path }),
          subTitle: this.t('settings.folderRemovedHint'),
          type: "danger",
        })
      }, 500);
    },
    resetApp() {
      localStorage.removeItem("downloadedArtists");
      localStorage.removeItem("lyrics");
      sendMessageToNode("resetApp");
    },
    checkForUpdate() {
      console.log("Checking");
      sendMessageToNode("checkForUpdate");
    },
    toggleVideoSupport() {
      this.setSettingValue({
        property: "videoSupport",
        newValue: !this.settings.videoSupport,
      });
    },
    toggleVolumeBoost() {
      this.setSettingValue({
        property: "volumeBoost",
        newValue: !this.settings.volumeBoost,
      });
      // the volume rocker watches the boost setting and brings the gain back
      // to the normal limit of 100% when the mode is turned off
    },
    /**
     * Where the accent color comes from. The preset one lives in a CSS class,
     * the album one is painted by the player, and the wheel and the wallpaper
     * ones are written on #app by the app shell.
     */
    setAccentMode(mode) {
      if (this.settings.accentMode === mode) return;
      this.setSettingValue({
        property: "accentMode",
        newValue: mode,
      });
    },
    setPresetAccent(index) {
      this.setSettingValue({
        property: "accentColor",
        newValue: "accent_" + index,
      });
      // picking a color is choosing the preset source, otherwise the click
      // would look like it did nothing while another source is active
      this.setAccentMode("preset");
    },
    toggleWallpaperMotion() {
      this.setSettingValue({
        property: "wallpaperMotion",
        newValue: !this.settings.wallpaperMotion,
      });
    },
    useDynamicWallpaper() {
      this.setSettingValue({
        property: "wallpaperMode",
        newValue: "dynamic",
      });
    },
    useFixedWallpaper() {
      if (!this.settings.wallpaperImage) {
        // Picking an image is the only sensible next step when the user
        // selects the fixed mode for the first time.
        this.openWallpaperPicker();
        return;
      }
      this.setSettingValue({
        property: "wallpaperMode",
        newValue: "fixed",
      });
    },
    openWallpaperPicker() {
      const input = this.$refs.wallpaperInput;
      if (input) input.click();
    },
    async handleWallpaperFile(event) {
      const input = event.target;
      const file = input.files && input.files[0];
      // Allow selecting the same file again after a failed attempt.
      input.value = "";
      if (!file) return;
      const isImage = !!file.type && file.type.startsWith("image/");
      const isVideo =
        (!!file.type && file.type.startsWith("video/")) ||
        /\.(mp4|webm|mkv|mov|avi|m4v)$/i.test(file.name || "");
      if (!isImage && !isVideo) {
        this.pushNotification({
          title: this.t("settings.wallpaperError"),
          subTitle: this.t("settings.wallpaperInvalid"),
          type: "danger",
        });
        return;
      }
      if (isVideo) {
        // A video is kept as its file path: a data url of a few megabytes
        // would be written into the settings file on every save.
        if (!file.path) {
          this.pushNotification({
            title: this.t("settings.wallpaperError"),
            subTitle: this.t("settings.wallpaperVideoDesktop"),
            type: "danger",
          });
          return;
        }
        this.setSettingValue({
          property: "wallpaperImage",
          newValue: file.path,
        });
        this.setSettingValue({
          property: "wallpaperKind",
          newValue: "video",
        });
        this.setSettingValue({
          property: "wallpaperMode",
          newValue: "fixed",
        });
        this.pushNotification({
          title: this.t("settings.wallpaperUpdated"),
          subTitle: this.t("settings.wallpaperUpdatedHint"),
          type: "normal",
        });
        return;
      }
      try {
        const wallpaperImage = await this.compressWallpaper(file);
        this.setSettingValue({
          property: "wallpaperImage",
          newValue: wallpaperImage,
        });
        this.setSettingValue({
          property: "wallpaperKind",
          newValue: "image",
        });
        this.setSettingValue({
          property: "wallpaperMode",
          newValue: "fixed",
        });
        this.pushNotification({
          title: this.t("settings.wallpaperUpdated"),
          subTitle: this.t("settings.wallpaperUpdatedHint"),
          type: "normal",
        });
      } catch (error) {
        console.error("Could not prepare wallpaper", error);
        this.pushNotification({
          title: this.t("settings.wallpaperError"),
          subTitle: this.t("settings.wallpaperErrorHint"),
          type: "danger",
        });
      }
    },
    compressWallpaper(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error || new Error("read failed"));
        reader.onload = () => {
          const image = new Image();
          image.onerror = () => reject(new Error("decode failed"));
          image.onload = () => {
            // Keep the settings JSON small enough for localStorage and the
            // mobile settings record. 1920px is plenty for a phone/desktop
            // background and avoids multi-megabyte data URLs.
            const maxSide = 1920;
            const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
            const width = Math.max(1, Math.round(image.width * scale));
            const height = Math.max(1, Math.round(image.height * scale));
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext("2d");
            if (!context) {
              reject(new Error("canvas unavailable"));
              return;
            }
            // Transparent images become a neutral surface instead of black.
            context.fillStyle = "#111318";
            context.fillRect(0, 0, width, height);
            context.drawImage(image, 0, 0, width, height);
            try {
              resolve(canvas.toDataURL("image/jpeg", 0.82));
            } catch (error) {
              reject(error);
            }
          };
          image.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
    },
    removeWallpaper() {
      this.setSettingValue({
        property: "wallpaperMode",
        newValue: "dynamic",
      });
      this.setSettingValue({
        property: "wallpaperImage",
        newValue: "",
      });
      this.setSettingValue({
        property: "wallpaperKind",
        newValue: "image",
      });
    },
    selectFeedbackType(type) {
      this.feedbackType = type;
      this.UIcontrollerSetPropertyValue({
        property: "showFeedbackWidget",
        newValue: true,
      });
    },
  },
  mounted() {
    ipcRenderer.send("requestVersion");
    ipcRenderer.on("appVersion", (e, version) => {
      this.appVersion = version;
    });
  },
};
</script>

<style lang="scss">
@keyframes settingsPullOut {
  to {
    transform: translate3d(0, 130%, 0);
    opacity: 0.3;
  }
}
.Settings {
  position: fixed;
  overflow: hidden;
  // the panel is a column so the content area can take whatever height is
  // left and scroll inside of it
  display: flex;
  flex-direction: column;
  top: 40px;
  left: 10px;
  height: 90%;
  width: 97%;
  z-index: 50;
  border: 1px solid rgba(255, 255, 255, 0.315);
  border-radius: 20px;
  padding: 10px;
  transition: margin-top 0.22s ease;
  .widget_header {
    // the drag-to-close gesture lives on the top bar of the panel
    touch-action: none;
  }
  &.pullDragging {
    transition: none;
  }
  // Dragging the top down and releasing far enough slides the panel away
  // from where the finger left it.
  &.pullClosing {
    animation: settingsPullOut 0.24s ease forwards;
  }
  main {
    display: grid !important;
    grid-template-columns: 1fr 1fr 1fr;
    width: 100%;
    gap: 10px;
    // the panel used to clip everything that did not fit in 90vh. The new
    // themes and the language section pushed the content past that limit
    // and the bottom of the panel became unreachable
    flex: 1;
    min-height: 0;
    align-content: start;
    overflow-y: auto;
    section {
      // the columns are now as tall as their content and the whole panel
      // scrolls, instead of every column being cut at a fixed height
      height: auto;
      p {
        font-family: inherit;
      }
      .folderBoxWrapper {
        max-height: 70px;
        overflow: hidden;
        overflow-y: scroll;
        padding: 10px;
        padding-bottom: 0px;
        padding-top: 0px;
      }
      .uselessWrapper {
        padding: 15px;
        padding-top: 0px;
        padding-bottom: 0px;
      }
      // the switches are one under the other so the label has room, the
      // accent color of the button is what says if it is on or off
      .switchList {
        display: flex;
        flex-direction: column;
        gap: 10px;
        margin: 10px;
      }
    }
    article {
      margin: 10px;
      padding: 10px;
      border-radius: 20px;
      overflow: hidden;
      h4 {
        text-align: center;
        margin-bottom: 10px;
        font-size: 1.2rem;
      }
      .folderBox {
        padding: 10px;
        margin-bottom: 10px;
        border-radius: 20px;
        display: flex;
        justify-content: space-between;
      }
      ul {
        div {
          justify-self: center;
          height: 50px;
          width: 100%;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: center;
          border-radius: 15px;
          cursor: pointer;
        }
      }
    }
  }
  .mobileLibraryHint {
    margin: 0 4px 14px;
    font-size: 13px;
    line-height: 1.45;
    opacity: .78;
  }
  h1 {
    text-align: center;
  }
  h3 {
    margin-top: 10px;
    text-align: center;
  }
  .setting {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-radius: 20px;
    padding: 5px;
    padding-left: 10px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.192);
    border-radius: 0px;
    cursor: pointer;
    &:hover {
      background-color: #ffffff1e;
      border-radius: 20px;
      margin: 5px;
    }
  }
  .activeSetting {
    background: var(--accentColor) !important;
  }
  /* Extra line under a setting that only makes sense in one situation. */
  .settingHint {
    display: block;
    margin: 2px 10px 0;
    font-size: 0.72rem;
    line-height: 1.35;
    opacity: 0.72;
  }
  .wallpaperMotionSetting .switch {
    margin-bottom: 4px;
  }
  /* Wallpaper picker */
  .wallpaperModes div {
    box-sizing: border-box;
    height: auto !important;
    min-height: 54px;
    padding: 8px;
    text-align: center;
    white-space: normal;
  }
  .wallpaperModes small {
    display: block;
    margin-top: 4px;
    font-size: 0.68rem;
    line-height: 1.3;
    opacity: 0.72;
    white-space: normal;
  }
  .wallpaperPreview {
    width: 100%;
    aspect-ratio: 16 / 9;
    max-height: 190px;
    margin-top: 12px;
    border: 1px solid var(--borderColor);
    border-radius: 14px;
    overflow: hidden;
    background-color: rgba(0, 0, 0, 0.18);
  }
  .wallpaperPreviewMedia {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    background-position: center;
    background-repeat: no-repeat;
    background-size: cover;
  }
  .wallpaperActions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
  }
  .wallpaperInput {
    display: none;
  }
  .shortcut {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 10px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.192);
    padding-bottom: 5px;
    font-family: inherit;
    pre {
      background: rgba(0, 0, 0, 0.24);
      padding: 5px;
      border-radius: 8px;
    }
  }
  .info-group {
    padding-bottom: 5px;
    margin-top: 10px;
    margin-bottom: 10px;
    margin-left: 10px;
    font-size: 1.2em;
    display: flex;
    justify-content: space-between;
    border-bottom: 1px solid rgba(255, 255, 255, 0.39);
    font-family: inherit;
    font-size: var(--baseFontSize);
    p {
      font-size: 0.9rem;
    }
  }
}
.colorDiv {
  border-radius: 50% !important;
  width: 40px !important;
  height: 40px !important;
  &:hover {
    transform: scale(1.1);
  }
}
.active_colorDiv {
  border: 3px solid white;
}
.tabDiv {
  width: 70px !important;
  padding: 10px;
  &:hover {
    svg {
      transform: translateY(10px) scale(1.3);
    }
    p {
      transform: translateY(20px) scale(0);
    }
  }
  p {
    font-family: inherit;
  }
  img {
    width: 25px;
  }
}
.defaultTab {
  background: var(--accentColor) !important;
  svg {
    transform: translateY(10px) scale(1.3);
  }
  p {
    transform: translateY(20px) scale(0);
  }
}

.Settings.mobileSettings {
  box-sizing: border-box;
  inset: calc(env(safe-area-inset-top) + 5px) 5px 5px !important;
  width: auto !important;
  height: auto !important;
  max-height: none !important;
  border-radius: 0 !important;
  padding: 8px !important;

  > .widget_header {
    position: sticky;
    top: 0;
    z-index: 3;
    min-height: 48px;
    background: var(--appBackground);
  }

  > main {
    display: flex !important;
    flex: 1 1 auto;
    flex-direction: column !important;
    align-items: stretch;
    width: 100%;
    min-height: 0;
    gap: 14px;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  > main > section {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: 12px;
    width: 100% !important;
    max-width: none !important;
    min-width: 0;
    height: auto !important;
    margin: 0 !important;
  }

  > main article {
    box-sizing: border-box;
    width: 100%;
    margin: 0 !important;
    padding: 16px !important;
    border: 1px solid var(--borderColor);
    border-radius: 18px !important;
  }

  .uselessWrapper {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 0 0 !important;
  }

  .switchList {
    margin: 0 !important;
  }

  .info-group {
    gap: 12px;
    margin-right: 0;
    margin-left: 0;
  }

  .info-group p:last-child {
    text-align: right;
    overflow-wrap: anywhere;
  }

  .tabDiv {
    width: 100% !important;
    min-height: 44px;
  }

  .grid2,
  .grid3,
  .grid5 {
    gap: 8px !important;
  }
}

/* Custom cover repair UI */
.Settings main article {
  animation: settingsSectionIn 0.35s ease both;
}
.Settings main article:nth-child(1) { animation-delay: 0s; }
.Settings main article:nth-child(2) { animation-delay: 0.06s; }
.Settings main article:nth-child(3) { animation-delay: 0.12s; }
.Settings main article:nth-child(4) { animation-delay: 0.18s; }
.Settings main article:nth-child(5) { animation-delay: 0.24s; }
.Settings main article:nth-child(6) { animation-delay: 0.3s; }
@keyframes settingsSectionIn {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
.cover-filter-bar {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-bottom: 8px;
    padding: 6px 10px;
    background: rgba(255, 255, 255, 0.05);
    border-radius: 8px;
    flex-wrap: wrap;
  }
  .coverSearchInput {
    flex: 1;
    min-width: 150px;
    background: rgba(0, 0, 0, 0.3);
    border: 1px solid rgba(255, 255, 255, 0.15);
    border-radius: 6px;
    padding: 6px 10px;
    color: white;
    font-size: 0.8rem;
  }
  .coverSearchInput::placeholder {
    opacity: 0.6;
  }
  .coverFilterHint {
    font-size: 0.7rem;
    opacity: 0.6;
    margin-left: auto;
    white-space: nowrap;
  }
  .coverGroup {
    margin-bottom: 8px;
  }
  .coverGroupLabel {
    font-size: 0.75rem;
    font-weight: 600;
    padding: 4px 8px;
    background: rgba(255, 255, 255, 0.08);
    border-radius: 6px;
    margin-bottom: 4px;
    border-left: 3px solid var(--accentColor);
  }
  .coverTrackRow {
    background: transparent;
    border-radius: 6px;
    transition: background 0.2s;
  }
  .coverTrackRow:hover {
    background: rgba(255, 255, 255, 0.06);
  }
  .coverTrackRow.selected {
    background: rgba(0, 255, 145, 0.12);
    box-shadow: inset 2px 0 0 0 var(--accentColor);
  }
  /* Custom animated checkbox */
  .coverCheck {
    appearance: none;
    -webkit-appearance: none;
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    border: 2px solid rgba(255, 255, 255, 0.35);
    border-radius: 50%;
    cursor: pointer;
    position: relative;
    transition: border-color 0.2s, background 0.2s, transform 0.15s;
    margin: 0;
  }
  .coverCheck:hover {
    border-color: var(--accentColor);
    transform: scale(1.1);
  }
  .coverCheck:checked {
    background: var(--accentColor);
    border-color: var(--accentColor);
    animation: checkPop 0.25s ease;
  }
  .coverCheck:checked::after {
    content: "";
    position: absolute;
    left: 4px;
    top: 1px;
    width: 5px;
    height: 9px;
    border: solid #101418;
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
    animation: checkMark 0.2s ease 0.05s both;
  }
  @keyframes checkPop {
    0% { transform: scale(0.7); }
    60% { transform: scale(1.2); }
    100% { transform: scale(1); }
  }
  @keyframes checkMark {
    from { opacity: 0; transform: rotate(45deg) scale(0.5); }
    to { opacity: 1; transform: rotate(45deg) scale(1); }
  }
  .coverTrackThumb {
    width: 32px !important;
    height: 32px !important;
    border-radius: 6px !important;
    object-fit: cover !important;
    flex-shrink: 0 !important;
    border: 1px solid rgba(255, 255, 255, 0.2) !important;
  }
  .coverTrackThumb.hasCover {
    border-color: #00ff91;
  }
  .coverTrackThumb:not(.hasCover) {
    opacity: 0.5;
  }
  .noCoverBadge {
    font-size: 0.65rem;
    opacity: 0.5;
    background: rgba(255, 255, 255, 0.1);
    padding: 1px 6px;
    border-radius: 4px;
    flex-shrink: 0;
  }
  .emptyCoverList {
    padding: 20px;
    text-align: center;
    opacity: 0.6;
    font-size: 0.8rem;
  }
  .findSameCoverIcon {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    opacity: 0.5;
    cursor: pointer;
    margin-left: auto;
  }
  .findSameCoverIcon:hover {
    opacity: 1;
    color: var(--accentColor);
  }
  .sameCoverResults {
    border: 1px solid rgba(0, 255, 145, 0.3);
    border-radius: 10px;
    padding: 10px;
    background: rgba(0, 255, 145, 0.05);
  }
</style>

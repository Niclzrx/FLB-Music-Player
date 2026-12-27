<template>
  <div class="LocalMusic">
    <transition
      enter-active-class="animated fadeInUp extrafaster"
      leave-active-class="animated fadeOutDown extrafaster"
    >
      <playlist-widget v-if="showPlaylistWidget" />
      <tag-editor v-if="showTagEditor" :target-track="selectedTrack" />
    </transition>
    <transition
      enter-active-class="animated fadeInUp extrafaster"
      leave-active-class="animated fadeOutDown extrafaster"
    >
      <image-search v-if="showImageSearcher" />
    </transition>
    <main>
      <section
        id="tabsArea"
        :class="[multiSelectOn ? 'multiSelectMode' : '', 'bg2']"
      >
        <track-context-menu @targetTrack="setTagEditorTrack" />
        <tabs-pane-header />
        <tab-switcher />
        <!-- The sideways track: every page sits at its own offset and the whole
             strip is dragged by the finger, so the movement always matches the
             gesture instead of cutting to the next tab. -->
        <div class="tabSlide">
          <div class="pageTrack" :style="trackStyle">
            <div
              v-for="page in visiblePages"
              :key="page.path"
              class="tabPage"
              :style="{ left: page.left }"
            >
              <component :is="page.component" />
            </div>
          </div>
        </div>
      </section>
      <side-pane @targetTrack="setTagEditorTrack" />
    </main>
  </div>
</template>

<script>
import { ipcRenderer, isMobileApp } from "@/platform/ipc";
import { MAIN_TABS } from "@/renderer/utils/elasticScroll";
import HomeTab from "./tabs/home-tab.vue";
import TracksTab from "./tabs/tracks-tab.vue";
import RecentsTab from "./tabs/recents-tab.vue";
import PlaylistsTab from "./tabs/playlist/playlists-tab.vue";
import ArtistsTab from "./tabs/artists-tab.vue";
import AlbumsTab from "./tabs/albums-tab.vue";
import FoldersTab from "./tabs/folders-tab.vue";

/** The page each entry of MAIN_TABS renders, in the same order. */
const TAB_COMPONENTS = {
  "/": HomeTab,
  "/Tracks": TracksTab,
  "/Recents": RecentsTab,
  "/Playlists": PlaylistsTab,
  "/Artists": ArtistsTab,
  "/Albums": AlbumsTab,
  "/Folders": FoldersTab,
};

const SLIDE_DURATION = 300;

export default {
  name: "LocalMusic",

  data() {
    return {
      selectedTrack: null,
      // Horizontal offset of the track, in px, while the finger drags it.
      dragDx: 0,
      // True only for the duration of a sideways drag: the track has to stick
      // to the finger, so its own transition must be off.
      dragging: false,
      // Enables the transition for the movement that ends a drag (springing
      // back, or finishing the page change) and is cleared right after, so a
      // tab picked with a plain tap still switches instantly, like before.
      slideTransition: false,
      // The pages on either side of the current one are built before the first
      // drag, so a swipe never waits for a tab to mount mid-gesture.
      neighborsMounted: false,
    };
  },

  computed: {
    showPlaylistWidget() {
      return this.$store.state.UIController.UIProperties.showPlaylistWidget;
    },
    showTagEditor() {
      return this.$store.state.UIController.UIProperties.showTagEditor;
    },
    showImageSearcher() {
      return this.$store.state.UIController.UIProperties.showImageSearcher;
    },
    multiSelectOn() {
      return this.$store.state.UIController.UIProperties.multiSelectMode;
    },
    /** Which page of the track is on screen, taken from the route. */
    currentIndex() {
      const path = (this.$route.path || "").toLowerCase();
      const index = MAIN_TABS.findIndex(
        (tab) => tab.path.toLowerCase() === path
      );
      return index === -1 ? 0 : index;
    },
    /**
     * The current page plus its neighbours: the only ones worth keeping
     * alive, so switching stays instant without building all seven tabs.
     */
    visiblePages() {
      const indexes = [this.currentIndex];
      if (this.neighborsMounted) {
        indexes.push(this.currentIndex - 1, this.currentIndex + 1);
      }
      return indexes
        .filter((index) => index >= 0 && index < MAIN_TABS.length)
        .sort((a, b) => a - b)
        .map((index) => {
          const tab = MAIN_TABS[index];
          return {
            path: tab.path,
            component: TAB_COMPONENTS[tab.path],
            left: index * 100 + "%",
          };
        });
    },
    trackStyle() {
      const offset = `calc(${-this.currentIndex * 100}% + ${this.dragDx}px)`;
      return {
        transform: `translate3d(${offset}, 0, 0)`,
        transition:
          !this.dragging && this.slideTransition
            ? `transform ${SLIDE_DURATION}ms cubic-bezier(0.22, 1, 0.36, 1)`
            : "none",
      };
    },
  },

  mounted() {
    // Runs while the finger is still down: it mounts the neighbouring pages
    // and remembers how wide a page is, which is what caps the drag.
    this.dragStartHandler = () => {
      this.neighborsMounted = true;
      const track = this.$el && this.$el.querySelector(".pageTrack");
      this.trackWidth = track ? track.clientWidth : 0;
    };
    this.dragHandler = (event) => {
      this.neighborsMounted = true;
      this.dragging = true;
      this.dragDx = this.limitDrag(event.detail.dx);
    };
    // Both outcomes of a gesture end the same way: the track settles. When the
    // route changes too it happens in this very same task, so Vue renders the
    // settle and the page change as a single movement.
    this.dragEndHandler = () => {
      this.dragging = false;
      this.dragDx = 0;
      this.slideTransition = true;
      if (this.slideTimer) window.clearTimeout(this.slideTimer);
      this.slideTimer = window.setTimeout(() => {
        this.slideTransition = false;
        this.slideTimer = null;
      }, SLIDE_DURATION + 120);
    };
    window.addEventListener("flb-tab-drag-start", this.dragStartHandler);
    window.addEventListener("flb-tab-drag", this.dragHandler);
    window.addEventListener("flb-tab-drag-end", this.dragEndHandler);

    const tabsArea = document.querySelector("#tabsArea");
    tabsArea.addEventListener("drop", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const files = Array.from(event.dataTransfer.files);
      const payload = isMobileApp ? files : files.map((file) => file.path);
      ipcRenderer.send("processDroppedFiles", payload);
    });
    tabsArea.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.stopPropagation();
      // document.body.classList.add("droppingAFile");
    });
    // tabsArea.addEventListener("dragleave", () => {
    //   document.body.classList.remove("droppingAFile");
    // });
  },

  beforeDestroy() {
    window.removeEventListener("flb-tab-drag-start", this.dragStartHandler);
    window.removeEventListener("flb-tab-drag", this.dragHandler);
    window.removeEventListener("flb-tab-drag-end", this.dragEndHandler);
    if (this.slideTimer) window.clearTimeout(this.slideTimer);
  },

  methods: {
    setTagEditorTrack(track) {
      this.selectedTrack = track;
    },
    /**
     * The track follows the finger, but never slides far enough to uncover the
     * empty space past the last page. With no page on that side it only
     * stretches a little, like the rubber band of a scrollable list.
     */
    limitDrag(dx) {
      const width = this.trackWidth || window.innerWidth || 1;
      const hasNext = this.currentIndex + 1 < MAIN_TABS.length;
      const hasPrev = this.currentIndex - 1 >= 0;
      if (dx < 0 && !hasNext) return Math.max(dx * 0.3, -90);
      if (dx > 0 && !hasPrev) return Math.min(dx * 0.3, 90);
      return Math.min(width, Math.max(-width, dx));
    },
  },
};
</script>
<style lang="scss">
@import "@scss/mixins.scss";
.droppingAFile {
  .LocalMusic {
    main {
      #tabsArea {
        &::before {
          display: flex;
        }
      }
    }
  }
}
.LocalMusic {
  height: 100%;
  width: 100%;
  main {
    height: 100%;
    display: flex;
    #tabsArea {
      position: relative;
      display: flex;
      flex-direction: column;
      padding: 10px;
      height: 97%;
      width: 80%;
      margin-right: 5px;
      border-radius: 20px;
      &::before {
        content: "💧Drop it, Right Here 🛒";
        position: absolute;
        z-index: 100;
        border-radius: 15px;
        font-size: 2rem;
        @include center-flex;
        display: none;
        top: 0;
        left: 0;
        height: 100%;
        width: 100%;
        @include blur-bg(20px);
        cursor: copy;
        // pointer-events: none;
      }
    }
  }
}
@media (max-width: 900px) {
  .LocalMusic {
    #tabsArea {
      width: 87vw !important;
      max-width: 87vw !important;
    }
  }
}
// Viewport of the sideways track: clips the strip to the tab area, whatever
// the finger is doing with it.
.tabSlide {
  position: relative;
  height: 100%;
  overflow: hidden;
}
// The strip itself. Each page is placed at its own offset inside it and the
// strip carries both the page index and the drag, so a page never jumps.
.pageTrack {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
}
.tabPage {
  position: absolute;
  top: 0;
  width: 100%;
  height: 100%;
}
</style>

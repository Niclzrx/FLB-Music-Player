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
        <div class="tabSlide">
          <transition :name="tabSlideName">
            <router-view :key="$route.path" />
          </transition>
        </div>
      </section>
      <side-pane @targetTrack="setTagEditorTrack" />
    </main>
  </div>
</template>

<script>
import { ipcRenderer, isMobileApp } from "@/platform/ipc";

export default {
  name: "LocalMusic",

  data() {
    return {
      selectedTrack: null,
      // Direction of the sideways page slide, set by the mobile swipe
      // gesture (null = no animation, the desktop behaviour).
      tabSlideName: null,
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
  },
  mounted() {
    this.tabSlideHandler = (event) => {
      this.tabSlideName =
        (event.detail === -1 ? "tab-slide-backward" : "tab-slide-forward");
    };
    window.addEventListener("flb-tab-slide", this.tabSlideHandler);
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
    window.removeEventListener("flb-tab-slide", this.tabSlideHandler);
  },
  methods: {
    setTagEditorTrack(track) {
      this.selectedTrack = track;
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
// Wrapper of the tab area pages: the mobile sideways swipe slides the old
// page out and the new one in. Same box the tabs had before (height 100% +
// hidden overflow), so nothing changes for the layout of each page.
.tabSlide {
  position: relative;
  height: 100%;
  overflow: hidden;
}
.tab-slide-forward-enter-active,
.tab-slide-forward-leave-active,
.tab-slide-backward-enter-active,
.tab-slide-backward-leave-active {
  transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s ease;
}
.tab-slide-forward-leave-active,
.tab-slide-backward-leave-active {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
}
.tab-slide-forward-enter,
.tab-slide-backward-leave-to {
  transform: translateX(48px);
  opacity: 0;
}
.tab-slide-forward-leave-to,
.tab-slide-backward-enter {
  transform: translateX(-48px);
  opacity: 0;
}
</style>

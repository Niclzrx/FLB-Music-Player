<template>
  <div class="album_art_wrapper">
    <img
      id="playing_track_album_art"
      :key="albumArt"
      class="album_art round15"
      :src="albumArt"
      alt=""
      @load="onArtLoaded"
      @click="$emit('togglePlayerMode')"
    />
  </div>
</template>

<script>
// eslint-disable-next-line import/extensions
import ColorThief from "./color-thief.min.js";

export default {
  computed: {
    accentMode() {
      return this.$store.state.SettingsManager.settings.accentMode;
    },
    presetAccentColor() {
      return this.$store.state.SettingsManager.settings.accentColor;
    },
    playingTrack() {
      return this.$store.state.PlaybackManger.playingTrackInfo.track;
    },
  },
  watch: {
    playingTrack() {
      this.setThemeColor();
      this.recolorDefaultAlbumArt(
        parseInt(this.presetAccentColor.replace("accent_", ""))
      );
      setTimeout(() => {
        this.setThemeColor();
        this.recolorDefaultAlbumArt(
          parseInt(this.presetAccentColor.replace("accent_", ""))
        );
      }, 500);
    },
    presetAccentColor(newAccent) {
      this.recolorDefaultAlbumArt(parseInt(newAccent.replace("accent_", "")));
    },
    accentMode() {
      this.setThemeColor();
    },
  },
  methods: {
    onArtLoaded() {
      this.setThemeColor();
      this.recolorDefaultAlbumArt(parseInt(this.presetAccentColor.replace("accent_", "")));
    },
    setThemeColor() {
      if (this.accentMode === "album") {
        const art = document.querySelector("#playing_track_album_art");
        // The palette needs decoded pixels: while the cover is still loading
        // the extraction fails, so the attempt is redone once it is ready.
        if (art && (!art.complete || !art.naturalWidth)) {
          if (!art.flbPaletteRetry) {
            art.flbPaletteRetry = true;
            art.addEventListener(
              "load",
              () => {
                art.flbPaletteRetry = false;
                this.setThemeColor();
              },
              { once: true }
            );
          }
          return;
        }
        setTimeout(async () => {
          try {
            const palette = await ColorThief.prototype.getPalette(
              document.querySelector("#playing_track_album_art")
            );
            const app = document.querySelector("#app");
            if (palette[0] && palette[1]) {
              app.style.setProperty(
                "--accentColor",
                `linear-gradient(120deg,rgba(${palette[0]}),rgba(${palette[1]}))`
              );
              // a gradient can't be used as text color, so links get a solid
              // color picked from the album art
              app.style.setProperty("--linkColor", `rgb(${palette[0]})`);
            }
          } catch (error) {
            console.log("Error changing dynamic accent color");
            console.log(error);
          }
        }, 0);
      }
    },
    recolorDefaultAlbumArt(index) {
      //only recolor when dc is off
      if (this.accentMode !== "album") {
        const accentColorHues = [231, 268, 298, 38, 169, 27, 193, 328, 0, 19];
        const hueToApply = accentColorHues[index];

        const bgImage = document.querySelector("#bg_fancy");
        const albumArt = document.querySelector("#playing_track_album_art");
        const blurredAlbumArt = document.querySelector(".album_art_blurred")
        setTimeout(() => {
          if (bgImage) {
            if (bgImage.src.includes("flbdefault")) {
              bgImage.style.filter = `hue-rotate(${hueToApply}deg) blur(50px)`;
            } else {
              bgImage.style.filter = `blur(50px)`;
            }
          }
          if (albumArt) {
            if (albumArt.src.includes("flbdefault")) {
              albumArt.style.filter = `hue-rotate(${hueToApply}deg)`;
            } else {
              albumArt.style.filter = `none`;
            }
          }
          if(blurredAlbumArt){
            if (blurredAlbumArt.src.includes("flbdefault")) {
              blurredAlbumArt.style.filter = `hue-rotate(${hueToApply}deg) blur(60px)`;
            } else {
              blurredAlbumArt.style.filter = `blur(60px)`;
            }
          }
        }, 0);
      }
    },
  },
  props: {
    albumArt: String,
  },
  mounted() {
    this.recolorDefaultAlbumArt(
      parseInt(this.presetAccentColor.replace("accent_", ""))
    );
  },
};
</script>

<style lang="scss">
.album_art_wrapper {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 70px;
  height: 70px;
  overflow: hidden;
  position: relative;
  border-radius: 15px;
  cursor: pointer;
  transition: none;
  .album_art {
    position: absolute;
    width: 100%;
    height: 100%;
    inset: 0;
    object-fit: cover;
    border-radius: inherit;
    animation: playerCoverIn .25s ease both;
  }
}
@keyframes playerCoverIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .album_art_wrapper .album_art { animation: none; }
}
</style>

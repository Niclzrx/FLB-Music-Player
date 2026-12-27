<template>
  <div :class="['bg', { 'bgFixed': isFixedWallpaper }]">
    <div
      v-if="isFixedWallpaper"
      ref="wallpaper"
      class="bgFixedImage"
      :class="{ motion: wallpaperMotion }"
      :style="wallpaperStyle"
    >
      <video
        v-if="isVideoWallpaper"
        ref="bgVideo"
        :src="videoSrc"
        autoplay
        loop
        muted
        playsinline
      />
    </div>
    <img
      v-else
      id="bg_fancy"
      :src="albumArt"
    >
  </div>
</template>

<script>
/* eslint-disable */
import { toFileUrl } from '@/renderer/utils';
import { readMusicLevel } from '@/renderer/components/root/equalizer/equalizer';
const defaultCover = require('@img/flbdefault-cover.png');
/* eslint-disable */
export default {
  name: 'Bg',

  data() {
    return {
      // the animation loop is not reactive: nothing in the template depends
      // on it, only on the CSS variables it writes
      motionFrame: null,
      motionRunning: false,
    };
  },

  computed: {
    playingTrack() {
      return this.$store.state.PlaybackManger.playingTrackInfo.track;
    },
    settings() {
      return this.$store.state.SettingsManager.settings;
    },
    theme() {
      return this.settings.theme;
    },
    wallpaperImage() {
      return this.settings.wallpaperImage || '';
    },
    /** Whether wallpaperImage holds a video path instead of a picture. */
    isVideoWallpaper() {
      return this.isFixedWallpaper && this.settings.wallpaperKind === 'video';
    },
    /** Pictures are painted as a background, videos need their own tag. */
    wallpaperStyle() {
      return this.isVideoWallpaper
        ? {}
        : { backgroundImage: `url(${this.wallpaperImage})` };
    },
    videoSrc() {
      return toFileUrl(this.wallpaperImage);
    },
    isFixedWallpaper() {
      return this.settings.wallpaperMode === 'fixed' && !!this.wallpaperImage;
    },
    /** Only a fixed wallpaper has an image that can drift on its own. */
    wallpaperMotion() {
      return this.isFixedWallpaper && !!this.settings.wallpaperMotion;
    },
    albumArt() {
      if (this.playingTrack?.albumArt) {
        return toFileUrl(this.playingTrack.albumArt);
      }
      return defaultCover;
    }
  },

  watch: {
    wallpaperMotion() {
      // the element is created or removed by the same change, so the refs
      // are only trustworthy once the patch is done
      this.$nextTick(() => this.setMotion(this.wallpaperMotion));
    },
    isVideoWallpaper(on) {
      if (on) this.$nextTick(this.playWallpaperVideo);
    },
    videoSrc() {
      // a new file was picked: the element reloads and has to start again
      this.$nextTick(this.playWallpaperVideo);
    },
  },

  mounted() {
    this.setMotion(this.wallpaperMotion);
    this.playWallpaperVideo();
  },

  beforeDestroy() {
    this.setMotion(false);
  },

  methods: {
    /**
     * Starts the wallpaper video. The autoplay attribute alone is not enough:
     * the browser withholds it while the window is hidden, so the playback is
     * requested again as soon as the element exists.
     */
    playWallpaperVideo() {
      const video = this.$refs.bgVideo;
      if (!video) return;
      const attempt = video.play();
      if (attempt && typeof attempt.catch === 'function') {
        attempt.catch(() => undefined);
      }
    },
    /**
     * Starts or stops the slow drift of the wallpaper. While it runs it writes
     * three variables: the Ken Burns movement, and on top of it a small push
     * that follows how loud the track is at that moment.
     */
    setMotion(on) {
      if (on === this.motionRunning && (on ? this.motionFrame : true)) return;
      this.motionRunning = on;
      if (this.motionFrame) {
        cancelAnimationFrame(this.motionFrame);
        this.motionFrame = null;
      }
      const image = this.$refs.wallpaper;
      if (!on || !image) {
        if (image) {
          image.style.removeProperty('--kb-x');
          image.style.removeProperty('--kb-y');
          image.style.removeProperty('--kb-scale');
          image.style.removeProperty('--music-glow');
        }
        return;
      }
      const tick = () => {
        if (!this.motionRunning) return;
        // the wallpaper can be swapped while the loop is running
        const target = this.$refs.wallpaper;
        if (!target) {
          this.motionRunning = false;
          return;
        }
        const now = performance.now();
        // Ken Burns: a drift and a zoom that never repeat the same frame.
        // The scale never goes below 1.08 so the drift can never uncover an
        // edge of the image.
        const x = Math.sin(now / 17000) * 2.2;
        const y = Math.cos(now / 23000) * 1.6;
        const zoom = 1.12 + Math.sin(now / 29000) * 0.04;
        const level = readMusicLevel();
        target.style.setProperty('--kb-x', `${x.toFixed(3)}%`);
        target.style.setProperty('--kb-y', `${y.toFixed(3)}%`);
        target.style.setProperty(
          '--kb-scale',
          (zoom + level * 0.055).toFixed(4)
        );
        target.style.setProperty('--music-glow', (level * 0.16).toFixed(4));
        this.motionFrame = requestAnimationFrame(tick);
      };
      this.motionFrame = requestAnimationFrame(tick);
    },
  },
};
</script>

<style lang="scss">
.bg {
  pointer-events: none;
  position: fixed;
  top: 0%;
  left: 0;
  width: 120%;
  height: 100vh;
  height: 100dvh;
  .hideImage {
    border-radius: 50% !important;
    height: 0% !important;
    width: 0% !important;
  }
  #bg_fancy {
    border-radius: 0%;
    position: fixed;
    top: 0%;
    width: 100%;
    height: 100%;
    filter: blur(50px);
    opacity: 0.3;
  }
  &.bgFixed {
    width: 100vw;
    height: 100dvh;
  }
  .bgFixedImage {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100dvh;
    background-position: center;
    background-repeat: no-repeat;
    background-size: cover;
    opacity: 0.58;
    // --music-glow brightens the image a little on every beat
    filter: brightness(calc(0.78 + var(--music-glow, 0))) saturate(1.06);
    transform: translate3d(var(--kb-x, 0%), var(--kb-y, 0%), 0)
      scale(var(--kb-scale, 1.01));
    // a video wallpaper fills the same box the picture would, so the Ken
    // Burns drift and the music reaction apply to it unchanged
    > video {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  }
  .bgFixedImage.motion {
    will-change: transform;
  }
  &.bgFixed::after {
    content: "";
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.22);
    background: color-mix(in srgb, var(--appBackground) 24%, transparent);
  }
}
</style>

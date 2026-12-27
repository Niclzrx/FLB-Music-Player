<template>
  <div class="colorWheel">
    <div
      ref="wheel"
      class="wheel"
      @pointerdown="startPick"
    >
      <span class="wheelPointer" :style="pointerStyle" />
    </div>
    <div class="wheelLightness">
      <p>{{ t("settings.accentWheelLightness") }}</p>
      <input
        type="range"
        min="25"
        max="78"
        step="1"
        :value="lightness"
        :style="lightnessTrack"
        @input="setLightness"
      >
    </div>
  </div>
</template>

<script>
import { hexToHsl, hslToHex } from "@/renderer/utils/color";

// Must match the size of .wheel below: the pointer is placed with it.
const WHEEL_SIZE = 148;

export default {
  name: "ColorWheel",

  data() {
    return {
      hue: 170,
      saturation: 60,
      lightness: 50,
      picking: false,
      // The value this wheel last wrote, so the watcher that follows the
      // setting does not fight the drag with the rounding of the hex value.
      lastWritten: "",
    };
  },

  computed: {
    value() {
      return this.$store.state.SettingsManager.settings.accentWheelColor;
    },
    pointerStyle() {
      const radius = (this.saturation / 100) * (WHEEL_SIZE / 2);
      const angle = ((this.hue - 90) * Math.PI) / 180;
      return {
        left: `${(WHEEL_SIZE / 2 + radius * Math.cos(angle)).toFixed(1)}px`,
        top: `${(WHEEL_SIZE / 2 + radius * Math.sin(angle)).toFixed(1)}px`,
      };
    },
    lightnessTrack() {
      return {
        background: `linear-gradient(to right, hsl(${this.hue}, ${this.saturation}%, 4%), hsl(${this.hue}, ${this.saturation}%, 50%), hsl(${this.hue}, ${this.saturation}%, 96%))`,
      };
    },
  },

  watch: {
    value: {
      immediate: true,
      handler(color) {
        if (color && color.toLowerCase() === this.lastWritten) return;
        const hsl = hexToHsl(color);
        this.hue = hsl.h;
        this.saturation = hsl.s;
        this.lightness = hsl.l;
      },
    },
  },

  beforeDestroy() {
    this.stopPick();
  },

  methods: {
    startPick(event) {
      this.picking = true;
      const wheel = this.$refs.wheel;
      if (wheel && wheel.setPointerCapture) {
        try {
          wheel.setPointerCapture(event.pointerId);
        } catch (error) {
          // the pointer is already gone, the move listeners still work
        }
      }
      this.pick(event);
      window.addEventListener("pointermove", this.pick);
      window.addEventListener("pointerup", this.stopPick);
      window.addEventListener("pointercancel", this.stopPick);
    },
    stopPick() {
      if (!this.picking) return;
      this.picking = false;
      window.removeEventListener("pointermove", this.pick);
      window.removeEventListener("pointerup", this.stopPick);
      window.removeEventListener("pointercancel", this.stopPick);
    },
    pick(event) {
      if (!this.picking) return;
      const wheel = this.$refs.wheel;
      if (!wheel) return;
      const rect = wheel.getBoundingClientRect();
      const radius = rect.width / 2;
      const dx = event.clientX - (rect.left + radius);
      const dy = event.clientY - (rect.top + radius);
      const distance = Math.min(Math.sqrt(dx * dx + dy * dy), radius);
      this.saturation = Math.round((distance / radius) * 100);
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      if (angle < 0) angle += 360;
      this.hue = Math.round(angle) % 360;
      this.commit();
    },
    setLightness(event) {
      this.lightness = parseInt(event.target.value, 10);
      this.commit();
    },
    commit() {
      const hex = hslToHex(this.hue, this.saturation, this.lightness);
      this.lastWritten = hex.toLowerCase();
      this.$store.commit("setSettingValue", {
        property: "accentWheelColor",
        newValue: hex,
      });
    },
  },
};
</script>

<style lang="scss">
.colorWheel {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 12px;
  .wheel {
    position: relative;
    flex: 0 0 auto;
    width: 148px;
    height: 148px;
    box-sizing: border-box;
    border-radius: 50%;
    cursor: crosshair;
    // white in the middle fading outwards: the radius is the saturation, the
    // angle around the circle is the hue
    background:
      radial-gradient(
        circle at center,
        rgba(255, 255, 255, 1) 0%,
        rgba(255, 255, 255, 0) 100%
      ),
      conic-gradient(
        from 0deg,
        #ff0000,
        #ffff00,
        #00ff00,
        #00ffff,
        #0000ff,
        #ff00ff,
        #ff0000
      );
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.25);
    touch-action: none;
  }
  .wheelPointer {
    position: absolute;
    width: 16px;
    height: 16px;
    margin: -8px 0 0 -8px;
    border-radius: 50%;
    border: 2px solid #fff;
    background: rgba(255, 255, 255, 0.14);
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.4), 0 1px 4px rgba(0, 0, 0, 0.5);
    pointer-events: none;
  }
  .wheelLightness {
    flex: 1 1 auto;
    min-width: 0;
    p {
      margin-bottom: 6px;
      font-size: 0.85rem;
      opacity: 0.8;
    }
    input[type="range"] {
      -webkit-appearance: none;
      appearance: none;
      width: 100%;
      height: 12px;
      margin: 0;
      border-radius: 999px;
      outline: none;
      cursor: pointer;
      box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.25);
    }
    input[type="range"]::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #fff;
      border: 2px solid rgba(0, 0, 0, 0.45);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
    }
  }
}
</style>

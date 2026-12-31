<template>
  <div class="Equalizer widget blurred_bg blur20">
    <div class="widget_header">
      <toggle-button
        :active="enableEqualizer"
        v-on:toggled="toggleEqualizer"
        style="position: absolute; top: 2px"
      />
      <h1 class="widget_title">{{ t('equalizer.title') }}</h1>
      <base-button
        icon="x"
        class="widget_close circle shrink8"
        :small="true"
        @click.native="UIcontrollerToggleProperty('showEqualizerWidget')"
      />
    </div>
    <div :class="[enableEqualizer ? '' : 'equalizerOff']">
      <div class="presets">
        <base-button
          v-for="preset in equalizerPresets"
          :key="preset.name"
          extra-class="bg1"
          :text="t('equalizer.preset.' + presetKey(preset.name))"
          :active="currentPreset === preset.name"
          @click.native.stop="setPreset(preset)"
        />
      </div>
      <div class="filter_sliders">
        <div v-for="(band, index) in bands" :key="band.id" class="filter">
          <p>{{ band.value }}db</p>
          <filter-slider
            :target-band="band.id"
            :band-index="index"
            :filter-value="band.value"
            @rangeUpdated="updateBandFilter"
          />
          <p>{{ band.frequency }}</p>
        </div>
      </div>
      <div class="b_t">
        <triangle-slider filter-name="Bass" @newGainValues="changeBandGains" />
        <triangle-slider
          filter-name="Treble"
          @newGainValues="changeBandGains"
        />
        <triangle-slider filter-name="VBoost" :title="t('equalizer.boostVolume')" />
      </div>
      <base-button
        class="advanced_bt"
        extra-class="bg1"
        :block="true"
        :icon="showAdvanced ? 'caret-up' : 'caret-down'"
        :text="t('equalizer.advanced')"
        @click.native="showAdvanced = !showAdvanced"
      />
      <div v-show="showAdvanced" class="fx_row">
        <div class="fx_control">
          <p class="fx_label">{{ t('equalizer.reverb') }}</p>
          <input
            class="fx_slider"
            type="range"
            min="0"
            max="100"
            step="1"
            :value="Math.round(reverbMix * 100)"
            :style="{ '--fx-pct': Math.round(reverbMix * 100) + '%' }"
            @input="onReverbMix"
          >
          <p class="fx_value">{{ Math.round(reverbMix * 100) }}%</p>
        </div>
        <div class="fx_control">
          <p class="fx_label">{{ t('equalizer.room') }}</p>
          <input
            class="fx_slider"
            type="range"
            min="3"
            max="40"
            step="1"
            :value="Math.round(reverbDecay * 10)"
            :style="{ '--fx-pct': decayPercent + '%' }"
            @input="onReverbDecay"
          >
          <p class="fx_value">{{ reverbDecay.toFixed(1) }}s</p>
        </div>
        <div class="fx_control fx_spatial">
          <p class="fx_label">{{ t('equalizer.spatial') }}</p>
          <toggle-button
            :active="spatialSound"
            v-on:toggled="onSpatial"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { mapMutations } from "vuex";
import {
  setupEqualizer,
  disableEqualizer,
  setReverbMix,
  setReverbDecay,
  setSpatialSound,
} from "../equalizer/equalizer";
export default {
  name: "Equalizer",
  data() {
    const settings = this.$store.state.SettingsManager.settings;
    return {
      localPreset: null,
      persistTimer: null,
      // the advanced section opens by itself only when it holds something the
      // user already set, so the widget starts compact for everyone else
      showAdvanced:
        Number(settings.reverbMix) > 0 || !!settings.spatialSound,
    };
  },
  computed: {
    bands() {
      return this.$store.state.EqualizerManager.bands;
    },
    equalizerPresets() {
      return this.$store.state.EqualizerManager.equalizerPresets;
    },
    currentPreset() {
      return this.$store.state.EqualizerManager.currentPreset;
    },
    enableEqualizer() {
      return this.$store.state.SettingsManager.settings.enableEqualizer;
    },
    reverbMix() {
      return Number(this.$store.state.SettingsManager.settings.reverbMix) || 0;
    },
    reverbDecay() {
      const saved = Number(this.$store.state.SettingsManager.settings.reverbDecay);
      return Number.isNaN(saved) || saved <= 0 ? 1.5 : saved;
    },
    spatialSound() {
      return !!this.$store.state.SettingsManager.settings.spatialSound;
    },
    /**
     * Position of the room size slider, in percent. The slider works in
     * tenths of a second from 0.3s to 4.0s and the painted fill has to
     * follow the same scale.
     */
    decayPercent() {
      const tenths = Math.round(this.reverbDecay * 10);
      return Math.round(((tenths - 3) / 37) * 100);
    },
  },
  watch: {
    /**
     * The graph follows the setting, not the click: the settings arrive from
     * the disk after the app starts, so a saved equalizer has to be built
     * without the user touching the switch again.
     */
    enableEqualizer(enabled) {
      if (enabled) {
        setupEqualizer(this.bands.map((band) => band.value));
      } else {
        disableEqualizer();
      }
    },
    reverbMix(value) {
      setReverbMix(value);
    },
    reverbDecay(value) {
      setReverbDecay(value);
    },
    spatialSound(value) {
      setSpatialSound(value);
    },
    // The bands and the preset are saved together, debounced so a slider
    // drag does not write the settings file on every pixel.
    bands: {
      deep: true,
      handler() {
        this.persistEqualizer();
      },
    },
    currentPreset() {
      this.persistEqualizer();
    },
  },
  methods: {
    ...mapMutations([
      "UIcontrollerToggleProperty",
      "updateBandFilter",
      "changeBandGains",
      "loadPreset",
      "setSettingValue",
    ]),
    setPreset(preset) {
      this.loadPreset(preset);
      this.localPreset = preset;
    },
    persistEqualizer() {
      clearTimeout(this.persistTimer);
      this.persistTimer = setTimeout(() => {
        this.setSettingValue({
          property: "equalizerBands",
          newValue: this.bands.map((band) => band.value),
        });
        this.setSettingValue({
          property: "equalizerPreset",
          newValue: this.currentPreset,
        });
      }, 300);
    },
    onReverbMix(event) {
      const percent = parseInt(event.srcElement.value, 10) || 0;
      this.setSettingValue({ property: "reverbMix", newValue: percent / 100 });
    },
    onReverbDecay(event){
      const tenths = parseInt(event.srcElement.value, 10) || 15;
      this.setSettingValue({
        property: "reverbDecay",
        newValue: Math.round(tenths) / 10,
      });
    },
    onSpatial(value) {
      this.setSettingValue({ property: "spatialSound", newValue: !!value });
    },
    /**
     * The name of the preset is used as the key of the translation. It is
     * turned into camelCase so it matches the keys of the translation files,
     * "Hip Hop" has to become "hipHop" and not "hiphop". Without this the
     * button showed the raw key and, being that long, broke the layout of
     * the widget.
     */
    presetKey(name) {
      return String(name)
        .toLowerCase()
        .replace(/\s+(.)/g, (_, character) => character.toUpperCase());
    },
    toggleEqualizer(value) {
      // Only the setting changes here: the watcher on it builds or tears
      // down the graph, which is also what runs when the settings come back
      // from the disk on a restart.
      this.setSettingValue({ property: "enableEqualizer", newValue: value });
    },
  },
};
</script>

<style lang="scss">
.Equalizer {
  // the padding and the border have to count inside the width: without this
  // the widget was 22px wider than its box and stuck out of the screen on
  // phone widths
  box-sizing: border-box;
  padding: 10px;
  padding-top: 5px;
  box-shadow: 0px 0px 20px rgba(0, 0, 0, 0.582);
  display: flex;
  flex-direction: column;
  align-items: center;
  z-index: 50;
  // the widget sits 108px above the bottom of the window and it is taller
  // than that space on short windows, where it used to stick out of the top
  // of the screen. It now shrinks at that limit and scrolls inside of itself
  max-height: calc(100vh - 124px);
  overflow: auto;
}
// The generic widget is 240px wide, which squeezed the ten band sliders and
// their labels into overlapping columns. The equalizer gets its own width so
// ten bands fit in one row on the desktop.
.Equalizer.widget {
  width: min(460px, calc(100vw - 26px));
}
.Equalizer {
  // presets as chips that wrap: one or two centered rows instead of the old
  // three-column grid that ate a third of the widget
  .presets {
    width: 100%;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    padding: 6px 0 2px;
  }
  .filter_sliders {
    width: 100%;
    padding: 8px 0 4px;
    // the columns share the width instead of every slider keeping a fixed
    // size, so ten bands fit without pushing the widget past the screen
    display: grid;
    grid-template-columns: repeat(10, minmax(0, 1fr));
    gap: 6px;
    .filter {
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      p {
        margin: 0;
        font-size: 0.72rem;
        font-family: inherit;
        // a wrapped frequency label stretched its column and pushed gaps
        // between the labels and the bars
        white-space: nowrap;
      }
      // shorter bars: with the old 200px the widget never fit above the
      // compact player without scrolling
      .base_slider {
        --slider-h: 150px;
      }
    }
  }
  .b_t {
    width: 100%;
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0px;
  }
  // opens the effects section (reverb, room size, spatial)
  .advanced_bt {
    width: 100%;
    margin-top: 6px;
    justify-content: center;
    gap: 8px;
    p {
      font-size: 0.82rem;
    }
  }
  // Reverb and spatial effect: hidden behind the advanced button
  .fx_row {
    width: 100%;
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    gap: 12px;
    align-items: center;
    .fx_control {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      .fx_label,
      .fx_value {
        margin: 0;
        font-size: 0.78rem;
        font-family: inherit;
      }
      .fx_value {
        opacity: 0.75;
      }
      .fx_slider {
        // Electron 13 runs Chromium 91, which does not know accent-color:
        // the native slider came out blue and clashed with the theme. The
        // fill is painted here as a gradient fed by --fx-pct, the same
        // value the slider holds.
        -webkit-appearance: none;
        appearance: none;
        width: 100%;
        height: 8px;
        margin: 0;
        border-radius: 999px;
        outline: none;
        cursor: pointer;
        background: linear-gradient(
          to right,
          var(--accentColor) 0%,
          var(--accentColor) var(--fx-pct, 0%),
          rgba(255, 255, 255, 0.12) var(--fx-pct, 0%),
          rgba(255, 255, 255, 0.12) 100%
        );
        // same lift as the band bars: with a near-black accent the fill
        // would disappear on the track
        filter: brightness(1.6);
        &::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          width: 16px;
          height: 16px;
          border-radius: 50%;
          background: #fff;
          border: 2px solid rgba(0, 0, 0, 0.45);
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
          cursor: pointer;
        }
      }
    }
    .fx_spatial {
      gap: 6px;
    }
  }
  // Phones: two rows of five, and shorter bars so the widget fits on a
  // small screen without scrolling through it.
  @media (max-width: 560px) {
    .filter_sliders {
      grid-template-columns: repeat(5, minmax(0, 1fr));
      row-gap: 10px;
      // the selector repeats the full path on purpose: the desktop rule
      // above has four classes and a shorter one here would lose to it
      .filter .base_slider {
        --slider-h: 130px;
      }
    }
  }
}
.equalizerOff {
  opacity: 0.5;
  transform: scale(0.85);
}
</style>

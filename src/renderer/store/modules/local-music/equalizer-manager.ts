import {
  bandFilterPresets,
  createdFilters,
} from "@/renderer/components/root/equalizer/bandEditor";

const state = {
  currentPreset: "Normal",
  customPreset: null,
  equalizerPresets: bandFilterPresets,
  bands: [
    { id: "band1", frequency: "31hz", value: 0 },
    { id: "band2", frequency: "62hz", value: 0 },
    { id: "band3", frequency: "125hz", value: 0 },
    { id: "band4", frequency: "250hz", value: 0 },
    { id: "band5", frequency: "500hz", value: 0 },
    { id: "band6", frequency: "1khz", value: 0 },
    { id: "band7", frequency: "2khz", value: 0 },
    { id: "band8", frequency: "4khz", value: 0 },
    { id: "band9", frequency: "8khz", value: 0 },
    { id: "band10", frequency: "16khz", value: 0 },
  ],
};

/** Writes a value list into the sliders and into the audio filters. */
function applyBandValues(state: any, values: number[]) {
  values.forEach((value, index) => {
    if (index >= state.bands.length) return;
    const gain = Number.isNaN(Number(value)) ? 0 : Number(value);
    state.bands[index].value = gain;
    if (createdFilters[index]) createdFilters[index].gain.value = gain;
  });
}

const mutations = {
  updateBandFilter(state: any, data: any) {
    state.bands[data.targetBandIndex].value = data.newValue;
    if (createdFilters[data.targetBandIndex]) {
      createdFilters[data.targetBandIndex].gain.value = data.newValue;
    }
    state.currentPreset = "Custom";
    const customBandValues = state.bands.map((band: any) => band.value);
    bandFilterPresets[1].bandValues = [...customBandValues];
  },
  loadPreset(state: any, preset: any) {
    state.currentPreset = preset.name;
    applyBandValues(state, preset.bandValues);
  },
  changeBandGains(state: any, payload: any) {
    state.currentPreset = "Custom";
    applyBandValues(state, payload);
    bandFilterPresets[1].bandValues = state.bands.map(
      (band: any) => band.value
    );
  },
  /**
   * Puts back what the settings file holds: the bands the user left, the
   * preset they were under. A file saved by an older version carries five
   * values instead of ten and only the ones it has are restored.
   */
  restoreEqualizer(state: any, payload: any) {
    if (!payload) return;
    if (Array.isArray(payload.equalizerBands)) {
      applyBandValues(state, payload.equalizerBands);
      bandFilterPresets[1].bandValues = state.bands.map(
        (band: any) => band.value
      );
    }
    if (typeof payload.equalizerPreset === "string") {
      state.currentPreset = payload.equalizerPreset;
    }
  },
};

export default {
  state,
  mutations,
};

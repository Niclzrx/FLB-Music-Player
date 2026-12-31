<template>
  <div class="base_slider">
    <input
      :value="-filterValue"
      min="-15"
      max="15"
      type="range"
      @input="updateInput($event)"
    >
    <div
      :style="{ height: progressBarHeight }"
      class="base_slider_progress"
    />
  </div>
</template>

<script>
export default {
  name: 'FilterSlider',

  props: {
    filterValue: Number,
    targetBand: String,
    bandIndex: Number
  },
  data() {
    return {
      newFilterValue: 15
    };
  },
  computed: {
    progressBarHeight() {
      let absoluteValue = 15;
      absoluteValue = 15 + this.filterValue;
      return `${Math.trunc((absoluteValue / 30) * 100)}%`;
    }
  },
  methods: {
    updateInput(e) {
      this.newFilterValue = parseInt(e.srcElement.value, 10);
      this.$emit('rangeUpdated', {
        targetBandIndex: this.bandIndex,
        newValue: this.newFilterValue * -1
      });
    }
  }
};
</script>

<style lang="scss">
.base_slider {
  // The height is a variable because the range input inside is rotated and
  // sized from it: its width and both translate distances are derived from
  // the same number, so changing only one of them would push the input
  // outside the visible bar.
  --slider-h: 200px;
  position: relative;
  // slim bar: the old 30px solid pill swallowed the level inside it and
  // read as a gray blob instead of a slider
  width: 10px;
  height: var(--slider-h);
  border-radius: 6px;
  cursor: pointer;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.08);
  input {
    cursor: pointer;
    -webkit-appearance: none;
    opacity: 0;
    position: absolute;
    z-index: 2;
    top: 0px;
    left: 0px;
    height: 10px;
    width: calc(var(--slider-h) - 10px);
    background: none;
    transform-origin: center center;
    transform: rotate(90deg)
      translateX(calc(var(--slider-h) / 2 - 10px))
      translateY(calc(var(--slider-h) / 2 - 10px));
    &::-webkit-range-progress {
      -webkit-appearance: none;
      width: 90px;
    }
    &::-webkit-slider-runnable-track {
      height: 100%;
      border-radius: 3px;
    }
    &::-webkit-slider-thumb {
      -webkit-appearance: none !important;
      background: none;
      height: 100%;
      width: 10px;
    }
  }
  .base_slider_progress {
    position: absolute;
    border-radius: 6px;
    bottom: 0px;
    left: 0px;
    height: 50%;
    background: var(--accentColor);
    width: 100%;
    // some themes pick an accent that is nearly black and the level would
    // vanish on the track: the bass/treble triangles get the same lift
    filter: brightness(1.6);
    // white line marking the level currently applied
    &::after {
      content: "";
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 3px;
      background: rgba(255, 255, 255, 0.92);
    }
  }
}
</style>

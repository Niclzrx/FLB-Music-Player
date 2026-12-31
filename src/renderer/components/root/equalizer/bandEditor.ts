/**
 * The bands of the graphic equalizer. The frequencies are the usual ten of a
 * graphic EQ, so a preset written for five bands is doubled across the two
 * new bands each old band covers.
 */
const BAND_FREQUENCIES = [
  31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000,
];

export let createdFilters = [] as BiquadFilterNode[];

/**
 * Creates the chain of peaking filters, one per band, already connected to
 * each other. The caller connects the audio source to the first filter of
 * the returned array and the last one to the rest of the graph: every band
 * has to sit in the path, the chain used to end on the third filter and
 * leave the other four silently out of it.
 */
export function setupBandFilter(audioContext: AudioContext): BiquadFilterNode[] {
  const filters = BAND_FREQUENCIES.map((frequency) => {
    const filter = audioContext.createBiquadFilter();
    filter.type = "peaking";
    filter.frequency.value = frequency;
    filter.gain.value = 0;
    // A wide enough Q keeps the bands overlapping like a graphic equalizer
    // instead of carving a notch per slider.
    filter.Q.value = 1.1;
    return filter;
  });

  for (let index = 0; index < filters.length - 1; index++) {
    filters[index].connect(filters[index + 1]);
  }

  createdFilters = filters;
  return filters;
}

/** Doubles a five band value list across the ten bands of the equalizer. */
function expand(values: number[]): number[] {
  const doubled: number[] = [];
  values.forEach((value) => {
    doubled.push(value, value);
  });
  while (doubled.length < BAND_FREQUENCIES.length) doubled.push(0);
  return doubled.slice(0, BAND_FREQUENCIES.length);
}

export const bandFilterPresets = [
  {
    name: "Normal",
    bandValues: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  {
    name: "Custom",
    bandValues: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  {
    name: "Classical",
    bandValues: expand([5, 3, -2, 4, 4]),
  },
  {
    name: "Dance",
    bandValues: expand([6, 0, 2, 4, 1]),
  },
  {
    name: "Folk",
    bandValues: expand([3, 0, 0, 2, -1]),
  },
  {
    name: "Hip Hop",
    bandValues: expand([5, 3, 0, 1, 3]),
  },
  {
    name: "Jazz",
    bandValues: expand([4, 2, -2, 2, 5]),
  },
  {
    name: "Pop",
    bandValues: expand([-1, 2, 5, 1, 0]),
  },
  {
    name: "Rock",
    bandValues: expand([5, 3, -1, 3, 5]),
  },
];

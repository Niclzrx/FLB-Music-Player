import { setupBandFilter } from "./bandEditor";
import {
  setupSpatializer,
  startSpatialMotion,
  stopSpatialMotion,
} from "./spatializer";

const audioContext = new window.AudioContext();

// the context can be created suspended by the browser policy, while it is
// suspended the whole audio graph is silent, the first interaction with the
// app brings it back
const resumeAudioContext = () => {
  if (audioContext.state === "suspended") {
    audioContext.resume().catch(() => {});
  }
};
window.addEventListener("pointerdown", resumeAudioContext);
window.addEventListener("keydown", resumeAudioContext);

// the gain starts at 1, the default volume of the settings. It used to start
// at 0.5 and every track played at half volume until the volume rocker was
// mounted and applied the saved value
export let gainNode = new GainNode(audioContext, { gain: 1 });

/**
 * Taps the master volume without changing what is heard: nothing is connected
 * after it, it only observes, and it reads as silence until an audio element
 * feeds the graph. The wallpaper follows it to move with the music.
 */
export const musicAnalyser = audioContext.createAnalyser();
musicAnalyser.fftSize = 1024;
gainNode.connect(musicAnalyser);

let analyserBuffer: Uint8Array | null = null;

/**
 * How loud the track is right now, from 0 (silence) to 1. The waveform is
 * read instead of the spectrum because its energy already rises and falls
 * with every beat, which is what a background reacts to.
 */
export function readMusicLevel(): number {
  if (!analyserBuffer || analyserBuffer.length !== musicAnalyser.fftSize) {
    analyserBuffer = new Uint8Array(musicAnalyser.fftSize);
  }
  musicAnalyser.getByteTimeDomainData(analyserBuffer);
  let sum = 0;
  for (let index = 0; index < analyserBuffer.length; index++) {
    const value = (analyserBuffer[index] - 128) / 128;
    sum += value * value;
  }
  return Math.min(1, Math.sqrt(sum / analyserBuffer.length) * 2.6);
}

/**
 * Applies the master volume of the app. The value is normalized because the
 * settings can hold a string (the range inputs store strings) or a value that
 * is out of range. The boost mode of the settings is what allows the gain to
 * go past 1, up to 200%, without it the volume never exceeds 100%.
 *
 * @returns the volume that was actually applied
 */
export function setMasterVolume(
  volume: string | number,
  boostEnabled = false
): number {
  const parsed = parseFloat(String(volume));
  const safeVolume = Number.isNaN(parsed) ? 1 : parsed;
  const limit = boostEnabled ? 2 : 1;
  const limitedVolume = Math.min(Math.max(safeVolume, 0), limit);
  gainNode.gain.value = limitedVolume;
  return limitedVolume;
}

// ---------------------------------------------------------------------------
// Effects chain. The nodes are created once and reused: the graph is torn
// down and rebuilt whenever an effect is turned on or off, but the nodes
// themselves live as long as the context does.
// ---------------------------------------------------------------------------

/** Wet path of the reverb. Its impulse is regenerated when the room grows. */
const convolver = audioContext.createConvolver();
/** Dry path, the sound that skips the reverb. */
const dryGain = audioContext.createGain();
const wetGain = audioContext.createGain();
/** Where both paths meet, before the spatial effect and the master volume. */
const mixOut = audioContext.createGain();

let source: MediaElementAudioSourceNode | null = null;
let bandFilters: BiquadFilterNode[] = [];
let pannerNode: PannerNode | null = null;

// the state the graph is built from, kept so a rebuild can read it back
let eqEnabled = false;
let spatialOn = false;
let reverbMix = 0;
let reverbDecay = 1.5;

/**
 * A synthetic room: white noise falling off exponentially, which is what a
 * convolution reverb reads as reverberation. It is generated instead of
 * shipped as a file so the app carries no audio assets and the decay can be
 * changed at runtime.
 */
function makeImpulse(seconds: number): AudioBuffer {
  const rate = audioContext.sampleRate;
  const length = Math.max(1, Math.floor(rate * Math.max(0.1, seconds)));
  const buffer = audioContext.createBuffer(2, length, rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < length; index++) {
      const position = index / length;
      // the short fade-in keeps the first sample from clicking
      const fade = index < 400 ? index / 400 : 1;
      data[index] = (Math.random() * 2 - 1) * Math.exp(-6 * position) * fade;
    }
  }
  return buffer;
}

convolver.buffer = makeImpulse(reverbDecay);

/** Equal power crossfade: at 50% both paths are at -3dB, not at half volume. */
function applyReverbMix() {
  const mix = Math.min(Math.max(reverbMix, 0), 1);
  const angle = (mix * Math.PI) / 2;
  dryGain.gain.value = Math.cos(angle);
  wetGain.gain.value = Math.sin(angle);
}
applyReverbMix();

/**
 * The master volume taps everything that plays. It is rebuilt from scratch
 * because connect() stacks: reconnecting the same pair twice would sum the
 * signal and make the app louder every time the equalizer was toggled.
 */
function connectMaster() {
  try {
    gainNode.disconnect();
  } catch (error) {
    // nothing was connected yet
  }
  gainNode.connect(musicAnalyser);
  gainNode.connect(audioContext.destination);
}

/** Drops every connection the effects chain owns, keeping the nodes. */
function teardownGraph() {
  const owned: AudioNode[] = [
    ...bandFilters,
    convolver,
    dryGain,
    wetGain,
    mixOut,
  ];
  if (pannerNode) owned.push(pannerNode);
  if (source) owned.push(source);
  owned.forEach((node) => {
    try {
      node.disconnect();
    } catch (error) {
      // the node was not connected
    }
  });
  stopSpatialMotion();
}

/**
 * source -> bands -> (dry | reverb) -> spatial? -> gain -> speakers.
 * With the equalizer off the source talks straight to the master gain, so
 * the effect chain costs nothing while it is disabled.
 *
 * The effects half of the chain is built even before an audio element shows
 * up: only the link from the source depends on it, and that is what lets the
 * graph be tested while no track is loaded.
 */
function rebuildGraph() {
  teardownGraph();

  if (eqEnabled && bandFilters.length) {
    // the teardown dropped every link, the bands have to be chained again
    for (let index = 0; index < bandFilters.length - 1; index++) {
      bandFilters[index].connect(bandFilters[index + 1]);
    }
    const tail = bandFilters[bandFilters.length - 1];
    tail.connect(dryGain);
    tail.connect(convolver);
    convolver.connect(wetGain);
    dryGain.connect(mixOut);
    wetGain.connect(mixOut);

    if (spatialOn) {
      if (!pannerNode) pannerNode = setupSpatializer(audioContext);
      mixOut.connect(pannerNode);
      pannerNode.connect(gainNode);
      startSpatialMotion(audioContext);
    } else {
      mixOut.connect(gainNode);
    }
    if (source) source.connect(bandFilters[0]);
    return;
  }

  if (source) source.connect(gainNode);
}

export function initializeAudio() {
  const mediaElement = document.querySelector("audio") as HTMLAudioElement;
  if (!mediaElement) return;
  // The player unmounts when no track is left and comes back with a new
  // element: the old source node is bound to the element that is gone, so a
  // fresh one has to take its place or the app would go silent.
  if (source && source.mediaElement === mediaElement) return;
  if (source) {
    try {
      source.disconnect();
    } catch (error) {
      // the old graph was already torn down
    }
  }
  source = audioContext.createMediaElementSource(mediaElement);
  connectMaster();
  // builds the saved equalizer state if the settings arrived first
  rebuildGraph();
  console.log("Audio Initialized");
  resumeAudioContext();
}

/**
 * @param bands gain of every band, in dB, applied after the filters exist.
 * The settings carry them because the filters are only created here, on the
 * first time the equalizer is turned on.
 */
export function setupEqualizer(bands?: number[]) {
  eqEnabled = true;
  if (!bandFilters.length) bandFilters = setupBandFilter(audioContext);
  if (Array.isArray(bands)) {
    bands.forEach((value, index) => {
      const gain = Number(value);
      if (bandFilters[index] && !Number.isNaN(gain)) {
        bandFilters[index].gain.value = gain;
      }
    });
  }
  rebuildGraph();
  resumeAudioContext();
}

export function disableEqualizer() {
  eqEnabled = false;
  rebuildGraph();
}

/**
 * Puts the sound settings of the file into the graph. It runs when the
 * settings arrive from the disk, which happens before any track is loaded
 * and therefore before the equalizer widget exists to react to them.
 */
export function applyEqualizerSettings(settings: any) {
  if (!settings) return;
  setReverbMix(settings.reverbMix ?? 0);
  setReverbDecay(settings.reverbDecay ?? 1.5);
  setSpatialSound(!!settings.spatialSound);
  if (settings.enableEqualizer) {
    setupEqualizer(settings.equalizerBands);
  } else {
    disableEqualizer();
  }
}

/** @param mix 0 (dry) to 1 (only reverberation) */
export function setReverbMix(mix: number) {
  const parsed = Number(mix);
  reverbMix = Number.isNaN(parsed) ? 0 : parsed;
  applyReverbMix();
}

/** @param seconds how long the synthetic room rings, 0.3 to 4 */
export function setReverbDecay(seconds: number) {
  const parsed = Number(seconds);
  if (Number.isNaN(parsed)) return;
  reverbDecay = Math.min(Math.max(parsed, 0.3), 4);
  convolver.buffer = makeImpulse(reverbDecay);
}

export function setSpatialSound(enabled: boolean) {
  spatialOn = !!enabled;
  if (eqEnabled) {
    rebuildGraph();
  } else if (!spatialOn) {
    stopSpatialMotion();
  }
}

/**
 * Connects an extra audio element to the graph of the player, so it sounds
 * with the same master volume as the track that is playing. It is used by
 * the tail of the track that is left behind when the player moves to the
 * next one. The returned function detaches the element from the graph when
 * it is not needed anymore.
 */
export function connectExtraAudioElement(
  element: HTMLAudioElement
): () => void {
  try {
    const extraSource = audioContext.createMediaElementSource(element);
    extraSource.connect(gainNode);
    return () => {
      try {
        extraSource.disconnect();
      } catch (error) {
        // the graph was already torn down
      }
    };
  } catch (error) {
    // the element stays out of the graph and sounds without the equalizer
    return () => {
      // the element was never part of the graph
    };
  }
}

/**
 * Development only. The audio graph cannot be inspected from the outside, so
 * the tests push a signal through it and read what arrives at the master
 * volume: a level close to the one of a direct connection means every node
 * in between is in the path.
 */
declare const process: { env: { NODE_ENV?: string } };
if (process.env.NODE_ENV !== "production") {
  (window as any).__flbAudio = {
    get state() {
      return audioContext.state;
    },
    get eqEnabled() {
      return eqEnabled;
    },
    get spatialOn() {
      return spatialOn;
    },
    get reverbMix() {
      return reverbMix;
    },
    get bandCount() {
      return bandFilters.length;
    },
    get bandGains() {
      return bandFilters.map((filter) => filter.gain.value);
    },
    get panning() {
      return pannerNode ? pannerNode.positionX.value : null;
    },
    /** RMS of the analyser right now, 0 when nothing reaches the output. */
    level() {
      return readMusicLevel();
    },
    /** Pushes a 440Hz test tone into the chain and reports what comes out. */
    probe() {
      return new Promise<number>((resolve) => {
        const oscillator = audioContext.createOscillator();
        const feed = audioContext.createGain();
        feed.gain.value = 0.5;
        oscillator.connect(feed);
        if (eqEnabled && bandFilters.length) feed.connect(bandFilters[0]);
        else feed.connect(gainNode);
        oscillator.start();
        window.setTimeout(() => {
          const level = readMusicLevel();
          oscillator.stop();
          try {
            oscillator.disconnect();
            feed.disconnect();
          } catch (error) {
            // already gone
          }
          resolve(level);
        }, 200);
      });
    },
  };
}

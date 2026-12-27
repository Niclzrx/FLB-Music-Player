import { setupBandFilter } from "./bandEditor";
import { setupSpatializer } from "./spatializer";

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

let source: any;
export function initializeAudio(){
  const mediaElement = document.querySelector("audio") as HTMLAudioElement;
  source = audioContext.createMediaElementSource(mediaElement);
  source.connect(gainNode).connect(audioContext.destination)
  console.log("Audio Initialized");
  resumeAudioContext();
}

export function setupEqualizer() {
  source.disconnect()
  const bandFilter = setupBandFilter(audioContext);
  const spatializer = setupSpatializer(audioContext);
  // source.connect(bandFilter).connect(spatializer).connect(audioContext.destination);
  source.connect(bandFilter).connect(gainNode).connect(audioContext.destination)
  console.log("Equalizer setup");
  
}

export function disableEqualizer(){
  source.disconnect()
  source.connect(gainNode).connect(audioContext.destination)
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

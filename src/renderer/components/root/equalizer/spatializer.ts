/**
 * The spatial effect of the equalizer: the sound is placed on a HRTF panner
 * that slowly orbits the listener, so it travels around the head instead of
 * sitting between the two drivers.
 *
 * The listener stays at the center of the window looking forward, and the
 * panner walks a circle of a fixed radius in front of it. The distance model
 * is linear with a rolloff of 1, so a radius of a few hundred pixels keeps
 * the volume essentially where it was.
 */
export let panner: PannerNode | null = null;

const ORBIT_RADIUS = 260;
const STEP_MS = 50;
const STEP_RADIANS = 0.035;

let motionTimer: number | null = null;
let phase = 0;
let centerX = 0;
let centerY = 0;

export function setupSpatializer(audioContext: AudioContext): PannerNode {
  centerX = window.innerWidth / 2;
  centerY = window.innerHeight / 2;

  const listener = audioContext.listener;
  if (listener.positionX) {
    listener.positionX.value = centerX;
    listener.positionY.value = centerY;
    listener.positionZ.value = 0;
  } else if (listener.setPosition) {
    listener.setPosition(centerX, centerY, 0);
  }

  if (listener.forwardX) {
    listener.forwardX.value = 0;
    listener.forwardY.value = 0;
    listener.forwardZ.value = -1;
    listener.upX.value = 0;
    listener.upY.value = 1;
    listener.upZ.value = 0;
  } else if (listener.setOrientation) {
    listener.setOrientation(0, 0, -1, 0, 1, 0);
  }

  panner = new PannerNode(audioContext, {
    panningModel: "HRTF",
    distanceModel: "linear",
    positionX: centerX,
    positionY: centerY,
    positionZ: -ORBIT_RADIUS,
    orientationX: 0,
    orientationY: 0,
    orientationZ: -1,
    refDistance: 1,
    maxDistance: 20000,
    rolloffFactor: 1,
    coneInnerAngle: 40,
    coneOuterAngle: 50,
    coneOuterGain: 0.4,
  });
  return panner;
}

/**
 * Starts the orbit. The position is eased towards the next point of the
 * circle instead of jumping to it, which is what keeps the HRTF from
 * clicking on every step.
 */
export function startSpatialMotion(audioContext: AudioContext) {
  if (motionTimer !== null || !panner) return;

  motionTimer = window.setInterval(() => {
    if (!panner) return;
    phase += STEP_RADIANS;
    const targetX = centerX + Math.sin(phase) * ORBIT_RADIUS;
    const targetZ = -Math.cos(phase) * ORBIT_RADIUS;
    const now = audioContext.currentTime;
    if (panner.positionX) {
      panner.positionX.setTargetAtTime(targetX, now, 0.08);
      panner.positionY.setTargetAtTime(centerY, now, 0.08);
      panner.positionZ.setTargetAtTime(targetZ, now, 0.08);
    } else if (panner.setPosition) {
      panner.setPosition(targetX, centerY, targetZ);
    }
  }, STEP_MS);
}

export function stopSpatialMotion() {
  if (motionTimer !== null) {
    clearInterval(motionTimer);
    motionTimer = null;
  }
}

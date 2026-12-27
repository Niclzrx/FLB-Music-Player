/**
 * Color helpers for the accent modes.
 *
 * The wheel stores a hex value but works in HSL while the user drags it, and
 * the wallpaper mode has to reduce a whole image to a single color that still
 * reads well as an accent.
 */

export interface HslColor {
  /** 0..360 */
  h: number;
  /** 0..100 */
  s: number;
  /** 0..100 */
  l: number;
}

function normalizeHex(hex: string): string {
  const clean = String(hex || "").replace("#", "").trim();
  if (clean.length === 3) {
    return clean
      .split("")
      .map((char) => char + char)
      .join("");
  }
  return clean;
}

export function rgbToHsl(red: number, green: number, blue: number): HslColor {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  let hue = 0;
  let saturation = 0;
  if (max !== min) {
    const delta = max - min;
    saturation =
      lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    if (max === r) hue = (g - b) / delta + (g < b ? 6 : 0);
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
  }
  return { h: hue, s: saturation * 100, l: lightness * 100 };
}

export function hexToHsl(hex: string): HslColor {
  const clean = normalizeHex(hex);
  if (clean.length !== 6) return { h: 0, s: 0, l: 50 };
  return rgbToHsl(
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  );
}

export function rgbToHex(red: number, green: number, blue: number): string {
  const channel = (value: number) =>
    Math.min(255, Math.max(0, Math.round(value)))
      .toString(16)
      .padStart(2, "0");
  return `#${channel(red)}${channel(green)}${channel(blue)}`;
}

export function hslToHex(hue: number, saturation: number, lightness: number): string {
  const h = ((hue % 360) + 360) % 360;
  const s = Math.min(100, Math.max(0, saturation)) / 100;
  const l = Math.min(100, Math.max(0, lightness)) / 100;
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const second = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const match = l - chroma / 2;
  let red = 0;
  let green = 0;
  let blue = 0;
  if (h < 60) {
    red = chroma;
    green = second;
  } else if (h < 120) {
    red = second;
    green = chroma;
  } else if (h < 180) {
    green = chroma;
    blue = second;
  } else if (h < 240) {
    green = second;
    blue = chroma;
  } else if (h < 300) {
    red = second;
    blue = chroma;
  } else {
    red = chroma;
    blue = second;
  }
  return rgbToHex((red + match) * 255, (green + match) * 255, (blue + match) * 255);
}

// Roughly how many pixels of the wallpaper are looked at when its accent
// color is chosen.
const SAMPLE_PIXELS = 6000;
const HUE_BUCKETS = 36;

/**
 * Picks the color of an image (a data URL of the fixed wallpaper) that works
 * as an accent: the most prominent hue, pushed to a saturation and a
 * lightness where it stays readable on both light and dark themes.
 *
 * Resolves with null when the image cannot be read, which leaves the accent
 * on the preset color instead.
 */
export function extractAccentFromImage(source: string): Promise<string | null> {
  return new Promise((resolve) => {
    if (!source) {
      resolve(null);
      return;
    }
    const image = new Image();
    image.onload = () => {
      try {
        resolve(pickAccent(image));
      } catch (error) {
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = source;
  });
}

/**
 * Same choice for a video wallpaper: a frame from the middle of the clip is
 * read (the first frame is often a black slate) and reduced to one accent.
 * The url has to be one the page may draw, so callers pass a file url or a
 * data url, never a bare path.
 */
export function extractAccentFromVideo(source: string): Promise<string | null> {
  return new Promise((resolve) => {
    if (!source) {
      resolve(null);
      return;
    }
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    let settled = false;
    const finish = (color: string | null) => {
      if (settled) return;
      settled = true;
      video.removeAttribute("src");
      resolve(color);
    };
    const grab = () => {
      try {
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (!width || !height) {
          finish(null);
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) {
          finish(null);
          return;
        }
        context.drawImage(video, 0, 0);
        const pixels = context.getImageData(0, 0, width, height).data;
        finish(pickAccentFromPixels(pixels, width, height));
      } catch (error) {
        finish(null);
      }
    };
    video.addEventListener(
      "loadeddata",
      () => {
        const middle = video.duration ? video.duration / 2 : 0;
        if (isFinite(middle) && middle > 0.1) {
          video.addEventListener("seeked", grab, { once: true });
          try {
            video.currentTime = Math.min(middle, 5);
          } catch (error) {
            grab();
          }
        } else {
          grab();
        }
      },
      { once: true }
    );
    video.addEventListener("error", () => finish(null), { once: true });
    // a broken or unsupported file must not leave the promise hanging
    setTimeout(() => finish(null), 8000);
    video.src = source;
  });
}

function pickAccent(image: HTMLImageElement): string | null {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, width, height).data;
  return pickAccentFromPixels(pixels, width, height);
}

function pickAccentFromPixels(
  pixels: Uint8ClampedArray,
  width: number,
  height: number
): string | null {
  // The image is sampled at its own size instead of being shrunk first:
  // averaging a whole region into one pixel washes out the saturation that
  // the choice below is made on. The stride keeps the pass cheap even for a
  // 4K wallpaper.
  const stride =
    Math.max(1, Math.floor((width * height) / SAMPLE_PIXELS)) * 4;

  // One pass keeps the pixels that read well as an accent. When a wallpaper
  // is too dark or too washed out for that, the next passes take whatever
  // is left, so a nearly black image still contributes a hue instead of
  // silently falling back to the preset color.
  const buckets: Array<string | null> = new Array(HUE_BUCKETS).fill(null);
  const pick = (minL: number, maxL: number, minS: number): number => {
    const weight = new Array(HUE_BUCKETS).fill(0);
    const reds = new Array(HUE_BUCKETS).fill(0);
    const greens = new Array(HUE_BUCKETS).fill(0);
    const blues = new Array(HUE_BUCKETS).fill(0);
    const counts = new Array(HUE_BUCKETS).fill(0);

    for (let index = 0; index < pixels.length; index += stride) {
      const hsl = rgbToHsl(pixels[index], pixels[index + 1], pixels[index + 2]);
      // shadows and highlights carry no usable hue, and grey has none at all
      if (hsl.l < minL || hsl.l > maxL || hsl.s < minS) continue;
      const bucket = Math.min(
        HUE_BUCKETS - 1,
        Math.floor(hsl.h / (360 / HUE_BUCKETS))
      );
      // mid lightness with strong saturation makes the best accent
      weight[bucket] += (hsl.s / 100) * (1 - Math.abs(hsl.l / 100 - 0.5) * 1.4);
      reds[bucket] += pixels[index];
      greens[bucket] += pixels[index + 1];
      blues[bucket] += pixels[index + 2];
      counts[bucket] += 1;
    }

    let best = -1;
    for (let bucket = 0; bucket < HUE_BUCKETS; bucket++) {
      if (counts[bucket] > 0 && (best === -1 || weight[bucket] > weight[best])) {
        best = bucket;
      }
    }
    if (best === -1) return -1;
    // the bucket keeps the average color so the result stays close to the
    // wallpaper instead of jumping to the pure hue of the wheel
    const average = rgbToHsl(
      reds[best] / counts[best],
      greens[best] / counts[best],
      blues[best] / counts[best]
    );
    buckets[best] = hslToHex(
      average.h,
      Math.max(average.s, 62),
      Math.min(64, Math.max(44, average.l))
    );
    return best;
  };

  let best = pick(14, 93, 16);
  if (best === -1) best = pick(5, 97, 5);
  if (best === -1) best = pick(1, 99, 2);
  return best === -1 ? null : buckets[best];
}

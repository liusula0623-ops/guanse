import { COLOR_IDS, SIM_DEFAULT, SENSOR } from './config.js';

/**
 * Light tendencies, not a measurement of the physical spectrum.
 * Each pixel contributes one vote: a hue family, or the neutral / white family
 * when it has too little chroma (or is too dark for a stable hue).
 */
const HUE_RANGES = Object.freeze([
  { id: 'red', test: (hue) => hue >= 345 || hue < 15 },
  { id: 'orange', test: (hue) => hue >= 15 && hue < 45 },
  { id: 'yellow', test: (hue) => hue >= 45 && hue < 70 },
  { id: 'green', test: (hue) => hue >= 70 && hue < 160 },
  { id: 'cyan', test: (hue) => hue >= 160 && hue < 195 },
  { id: 'blue', test: (hue) => hue >= 195 && hue < 345 }
]);

const WHITE_INDEX = COLOR_IDS.indexOf('white');

export function hueFamilyIndex(hue) {
  const normalized = ((hue % 360) + 360) % 360;
  for (const range of HUE_RANGES) {
    if (range.test(normalized)) return COLOR_IDS.indexOf(range.id);
  }
  return WHITE_INDEX;
}

export function sharesFromColor(colorId) {
  const index = COLOR_IDS.indexOf(colorId);
  if (index < 0) {
    throw new RangeError(`Unknown colour id: ${colorId}`);
  }
  return COLOR_IDS.map((_, i) => (i === index ? 1 : 0));
}

export function dominantColorIndex(shares) {
  let best = 0;
  for (let i = 1; i < shares.length; i += 1) {
    if (shares[i] > shares[best]) best = i;
  }
  return best;
}

/**
 * Analyze an RGBA frame.
 *
 * brightness: mean Rec.709 luma, normalized to 0..1.
 * shares: seven light tendencies (red, orange, yellow, green, cyan, blue, white),
 *         normalized so they sum to 1.
 */
export function analyzePixels(rgba, width, height) {
  if (!rgba || !width || !height) {
    throw new TypeError('analyzePixels needs pixel data and dimensions');
  }

  const total = width * height;
  if (rgba.length < total * 4) {
    throw new RangeError('Pixel buffer is too small');
  }

  const counts = new Array(COLOR_IDS.length).fill(0);
  let lumaSum = 0;

  for (let i = 0; i < total; i += 1) {
    const offset = i * 4;
    const r = rgba[offset];
    const g = rgba[offset + 1];
    const b = rgba[offset + 2];

    lumaSum += 0.2126 * r + 0.7152 * g + 0.0722 * b;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    const saturation = max === 0 ? 0 : delta / max;
    const value = max / 255;

    if (saturation < SENSOR.whiteSaturation || value < SENSOR.minimumValueForHue) {
      counts[WHITE_INDEX] += 1;
      continue;
    }

    let hue = 0;
    if (max === r) {
      hue = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      hue = 60 * ((b - r) / delta + 2);
    } else {
      hue = 60 * ((r - g) / delta + 4);
    }
    if (hue < 0) hue += 360;

    counts[hueFamilyIndex(hue)] += 1;
  }

  const shares = counts.map((count) => count / total);
  const brightness = lumaSum / total / 255;

  return {
    brightness,
    shares,
    dominantIndex: dominantColorIndex(shares),
    pixelCount: total
  };
}

/**
 * Exponential moving average used for both camera and simulation light.
 * The low pass means text, colours and even the dominant tendency rarely flicker.
 */
export class LightFilter {
  constructor({ brightness = SIM_DEFAULT.brightness, colorId = SIM_DEFAULT.colorId, alpha = 0.16 } = {}) {
    this.alpha = alpha;
    this.brightness = brightness;
    this.shares = sharesFromColor(colorId);
  }

  push(reading, alpha = this.alpha) {
    const amount = Math.min(1, Math.max(0, alpha));
    const nextBrightness = Math.min(1, Math.max(0, reading.brightness));
    this.brightness += (nextBrightness - this.brightness) * amount;

    let total = 0;
    for (let i = 0; i < this.shares.length; i += 1) {
      this.shares[i] += (reading.shares[i] - this.shares[i]) * amount;
      total += this.shares[i];
    }

    if (total > 0) {
      for (let i = 0; i < this.shares.length; i += 1) {
        this.shares[i] /= total;
      }
    }

    return this.state;
  }

  get state() {
    return {
      brightness: this.brightness,
      shares: [...this.shares],
      dominantIndex: dominantColorIndex(this.shares)
    };
  }
}

export { WHITE_INDEX };

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LightFilter,
  analyzePixels,
  dominantColorIndex,
  hueFamilyIndex,
  sharesFromColor
} from '../src/perception.js';
import { COLOR_IDS, SENSOR, SIM_DEFAULT } from '../src/config.js';

function solid(r, g, b, width = 4, height = 4) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
  }
  return data;
}

const sum = (values) => values.reduce((total, value) => total + value, 0);

test('seven light tendencies are defined, including white', () => {
  assert.deepEqual(COLOR_IDS, ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'white']);
  assert.equal(sharesFromColor('red')[0], 1);
  assert.equal(sharesFromColor('white')[6], 1);
  assert.throws(() => sharesFromColor('ultraviolet'), RangeError);
});

test('hue boundaries and the wraparound red family are classified deterministically', () => {
  const cases = [
    [0, 0],
    [14.99, 0],
    [15, 1],
    [44.99, 1],
    [45, 2],
    [69.99, 2],
    [70, 3],
    [159.99, 3],
    [160, 4],
    [194.99, 4],
    [195, 5],
    [300, 5],
    [344.99, 5],
    [345, 0],
    [359.99, 0],
    [-10, 0],
    [375, 1]
  ];
  for (const [hue, expected] of cases) {
    assert.equal(hueFamilyIndex(hue), expected, `hue ${hue}`);
  }
});

test('brightness is normalized luma and is not HSV value', () => {
  const gray = analyzePixels(solid(191, 191, 191), 4, 4);
  assert.ok(Math.abs(gray.brightness - 191 / 255) < 1e-9);
  assert.ok(Math.abs(gray.brightness - 0.749) < 0.001);
  assert.equal(gray.dominantIndex, 6);
  assert.equal(gray.shares[6], 1);

  const red = analyzePixels(solid(255, 0, 0), 4, 4);
  assert.ok(Math.abs(red.brightness - 0.2126) < 0.0002);
  assert.equal(red.dominantIndex, 0);

  const blue = analyzePixels(solid(0, 0, 255), 4, 4);
  assert.ok(Math.abs(blue.brightness - 0.0722) < 0.0002);
  assert.equal(blue.dominantIndex, 5);
});

test('each named colour tendency is detected from the expected anchors', () => {
  const cases = [
    [[255, 0, 0], 0],
    [[255, 128, 0], 1],
    [[255, 255, 0], 2],
    [[0, 255, 0], 3],
    [[0, 255, 255], 4],
    [[0, 0, 255], 5],
    [[255, 255, 255], 6],
    [[0, 0, 0], 6]
  ];
  for (const [rgb, index] of cases) {
    const result = analyzePixels(solid(...rgb), 3, 3);
    assert.equal(result.dominantIndex, index, `RGB ${rgb.join(',')}`);
    assert.ok(Math.abs(sum(result.shares) - 1) < 1e-9);
  }
});

test('low-saturation pixels join the white tendency and shares reflect pixel counts', () => {
  const width = 10;
  const height = 1;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width; i += 1) {
    const offset = i * 4;
    const blue = i < 3;
    data[offset] = blue ? 0 : 255;
    data[offset + 1] = 0;
    data[offset + 2] = blue ? 255 : 0;
    data[offset + 3] = 255;
  }
  const result = analyzePixels(data, width, height);
  assert.equal(result.dominantIndex, 0);
  assert.ok(Math.abs(result.shares[0] - 0.7) < 1e-9);
  assert.ok(Math.abs(result.shares[5] - 0.3) < 1e-9);
  assert.equal(dominantColorIndex(result.shares), 0);

  const pale = analyzePixels(solid(250, 242, 232), 2, 2);
  assert.equal(pale.dominantIndex, 6);
  assert.equal(pale.shares[6], 1);
});

test('the low-pass filter smooths a camera sample instead of jumping to it', () => {
  const filter = new LightFilter({
    brightness: SIM_DEFAULT.brightness,
    colorId: SIM_DEFAULT.colorId
  });
  const red = analyzePixels(solid(255, 0, 0), 2, 2);
  const before = filter.state;
  const after = filter.push(red, 0.5);

  assert.ok(Math.abs(after.brightness - (before.brightness + (red.brightness - before.brightness) * 0.5)) < 1e-9);
  assert.ok(after.shares[0] > 0.4 && after.shares[0] < 0.6);
  assert.ok(after.shares[6] > 0.4 && after.shares[6] < 0.6);
  assert.ok(Math.abs(sum(after.shares) - 1) < 1e-9);
  assert.ok(Math.abs(after.brightness - red.brightness) > 0.1);
});

test('invalid frames are rejected clearly', () => {
  assert.throws(() => analyzePixels(null, 2, 2), TypeError);
  assert.throws(() => analyzePixels(new Uint8ClampedArray(3), 2, 2), RangeError);
  assert.throws(() => analyzePixels(new Uint8ClampedArray(16), 0, 2), TypeError);
});

test('sensor thresholds are exposed and deterministic', () => {
  assert.equal(SENSOR.whiteSaturation, 0.16);
  assert.equal(typeof SENSOR.sampleIntervalMs, 'number');
  assert.ok(SENSOR.sampleWidth >= 64);
});

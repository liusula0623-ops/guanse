const test = require('node:test');
const assert = require('node:assert/strict');

const Sense = require('../perception.js');
const {
  COLOR_CLASSES,
  analyzePixels,
  brightnessBandFor,
  colorIndexForHue
} = Sense;

function solidPixels(r, g, b, width = 8, height = 8) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
  }
  return data;
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

test('七种颜色定义完整且互不重复', () => {
  assert.equal(COLOR_CLASSES.length, 7);
  assert.deepEqual(
    COLOR_CLASSES.map((item) => item.name),
    ['红色', '橙色', '黄色', '绿色', '青色', '蓝色', '紫色']
  );
  assert.equal(new Set(COLOR_CLASSES.map((item) => item.id)).size, 7);
});

test('色相分类的边界与跨 0° 的红色', () => {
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
    [254.99, 5],
    [255, 6],
    [344.99, 6],
    [345, 0],
    [359.99, 0],
    [-10, 0],
    [370, 0],
    [375, 1]
  ];

  for (const [hue, expected] of cases) {
    assert.equal(colorIndexForHue(hue), expected, `色相 ${hue} 应归入 ${expected}`);
  }
});

test('亮度量化到五档，并正确处理边界与越界值', () => {
  const cases = [
    [0, '很暗', 1],
    [20, '很暗', 1],
    [21, '偏暗', 2],
    [40, '偏暗', 2],
    [41, '适中', 3],
    [60, '适中', 3],
    [61, '偏亮', 4],
    [80, '偏亮', 4],
    [81, '很亮', 5],
    [100, '很亮', 5],
    [-5, '很暗', 1],
    [120, '很亮', 5]
  ];

  for (const [brightness, name, level] of cases) {
    const band = brightnessBandFor(brightness);
    assert.equal(band.name, name, `亮度 ${brightness} 的档位名称`);
    assert.equal(band.level, level, `亮度 ${brightness} 的档位序号`);
  }
});

test('纯红色画面：感知亮度 21、主色红色、彩色占比 100%', () => {
  const result = analyzePixels(solidPixels(255, 0, 0), 8, 8);

  assert.equal(result.brightness, 21);
  assert.equal(result.brightnessBand, '偏暗');
  assert.equal(result.brightnessLevel, 2);
  assert.equal(result.dominantIndex, 0);
  assert.equal(result.dominantColor, '红色');
  assert.equal(result.dominantShare, 1);
  assert.equal(result.coloredRatio, 1);
  assert.equal(result.usedFallback, false);
  assert.ok(Math.abs(sum(result.shares) - 1) < 1e-9);
});

test('示例亮度 75 可以由中灰画面得到，并归入偏亮档', () => {
  const result = analyzePixels(solidPixels(191, 191, 191), 8, 8);

  assert.equal(result.brightness, 75);
  assert.equal(result.brightnessBand, '偏亮');
  assert.equal(result.brightnessLevel, 4);
  assert.equal(result.coloredRatio, 0);
  assert.equal(result.usedFallback, true);
  assert.ok(Math.abs(sum(result.shares) - 1) < 1e-9);
});

test('纯蓝画面得到低亮度与蓝色主色', () => {
  const result = analyzePixels(solidPixels(0, 0, 255), 4, 4);

  assert.equal(result.brightness, 7);
  assert.equal(result.brightnessBand, '很暗');
  assert.equal(result.dominantColor, '蓝色');
});

test('七个色相锚点都能命中对应类别', () => {
  const anchors = [
    [255, 0, 0],
    [255, 128, 0],
    [255, 255, 0],
    [0, 255, 0],
    [0, 255, 255],
    [0, 0, 255],
    [160, 0, 255]
  ];

  anchors.forEach((rgb, index) => {
    const result = analyzePixels(solidPixels(rgb[0], rgb[1], rgb[2]), 2, 2);
    assert.equal(result.dominantIndex, index, `RGB ${rgb.join(',')} 应是第 ${index} 类`);
    assert.equal(result.dominantColor, COLOR_CLASSES[index].name);
  });
});

test('按像素数量选出占比最大的颜色，并给出彩色区域内占比', () => {
  const width = 10;
  const height = 1;
  const data = new Uint8ClampedArray(width * height * 4);

  for (let i = 0; i < width; i += 1) {
    const offset = i * 4;
    const isBlue = i < 3;
    data[offset] = isBlue ? 0 : 255;
    data[offset + 1] = 0;
    data[offset + 2] = isBlue ? 255 : 0;
    data[offset + 3] = 255;
  }

  const result = analyzePixels(data, width, height);

  assert.equal(result.dominantColor, '红色');
  assert.ok(Math.abs(result.shares[0] - 0.7) < 1e-9);
  assert.ok(Math.abs(result.shares[5] - 0.3) < 1e-9);
  assert.equal(result.dominantShare, 0.7);
  assert.equal(result.coloredRatio, 1);
});

test('彩色像素很少时退化到保证七色可比，并标记低彩色占比', () => {
  const result = analyzePixels(solidPixels(128, 120, 120), 6, 6);

  assert.equal(result.coloredRatio, 0);
  assert.equal(result.usedFallback, true);
  assert.ok(Number.isInteger(result.dominantIndex));
  assert.ok(result.dominantIndex >= 0 && result.dominantIndex < 7);
  assert.ok(Math.abs(sum(result.shares) - 1) < 1e-9);
});

test('非法输入会抛出明确错误', () => {
  assert.throws(() => analyzePixels(null, 2, 2), TypeError);
  assert.throws(() => analyzePixels(new Uint8ClampedArray(3), 2, 2), RangeError);
  assert.throws(() => analyzePixels(new Uint8ClampedArray(16), 0, 2), TypeError);
});

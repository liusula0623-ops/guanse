/**
 * 观色 · 画面感知核心
 *
 * 纯计算逻辑，不依赖 DOM，浏览器和 Node.js 都可以直接使用。
 */
(function (root, factory) {
  var api = factory();

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.ColorSense = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * 七种颜色。色相区间为左闭右开，红色跨越 0°。
   */
  var COLOR_CLASSES = Object.freeze([
    Object.freeze({ id: 'red', name: '红色', short: '红', swatch: '#FF5C63', hueStart: 345, hueEnd: 15 }),
    Object.freeze({ id: 'orange', name: '橙色', short: '橙', swatch: '#FF9E45', hueStart: 15, hueEnd: 45 }),
    Object.freeze({ id: 'yellow', name: '黄色', short: '黄', swatch: '#FFD84D', hueStart: 45, hueEnd: 70 }),
    Object.freeze({ id: 'green', name: '绿色', short: '绿', swatch: '#4FD17A', hueStart: 70, hueEnd: 160 }),
    Object.freeze({ id: 'cyan', name: '青色', short: '青', swatch: '#3FD5D9', hueStart: 160, hueEnd: 195 }),
    Object.freeze({ id: 'blue', name: '蓝色', short: '蓝', swatch: '#5C8DFF', hueStart: 195, hueEnd: 255 }),
    Object.freeze({ id: 'purple', name: '紫色', short: '紫', swatch: '#B16DFF', hueStart: 255, hueEnd: 345 })
  ]);

  /**
   * 亮度量化为五个档位：0–20、21–40、41–60、61–80、81–100。
   */
  var BRIGHTNESS_BANDS = Object.freeze([
    Object.freeze({ name: '很暗', level: 1, max: 20 }),
    Object.freeze({ name: '偏暗', level: 2, max: 40 }),
    Object.freeze({ name: '适中', level: 3, max: 60 }),
    Object.freeze({ name: '偏亮', level: 4, max: 80 }),
    Object.freeze({ name: '很亮', level: 5, max: 100 })
  ]);

  /**
   * 色相落在 [hueStart, hueEnd) 内则属于该颜色。
   * 红色跨过 0°，单独处理。
   */
  function colorIndexForHue(hue) {
    var h = ((hue % 360) + 360) % 360;

    if (h >= 345 || h < 15) return 0;
    if (h < 45) return 1;
    if (h < 70) return 2;
    if (h < 160) return 3;
    if (h < 195) return 4;
    if (h < 255) return 5;
    return 6;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /**
   * 将 0–100 的亮度映射到五档量化等级。
   * @param {number} brightness
   * @returns {{name: string, level: number, max: number}}
   */
  function brightnessBandFor(brightness) {
    var value = clamp(brightness, 0, 100);
    var index = clamp(Math.ceil(value / 20) - 1, 0, 4);
    return BRIGHTNESS_BANDS[index];
  }

  /**
   * 分析一帧 RGBA 像素。
   *
   * 亮度：按 Rec.709 感知亮度加权（0.2126R + 0.7152G + 0.0722B），
   * 归一化到 0–100 并四舍五入。
   *
   * 主色：只统计有足够饱和度的“彩色像素”，再按七种色相归类，
   * 占比最高者即主要颜色。占比是相对彩色像素而言的。
   * 如果画面几乎没有彩色，则逐级放宽饱和度阈值，仍保证给出七色之一，
   * 同时用 coloredRatio 标记彩色像素的真实占比，供界面提示。
   *
   * @param {Uint8ClampedArray|Uint8Array|number[]} rgba
   * @param {number} width
   * @param {number} height
   */
  function analyzePixels(rgba, width, height) {
    if (!rgba || !width || !height) {
      throw new TypeError('analyzePixels 需要有效的像素数据与宽高');
    }

    var totalPixels = width * height;
    if (rgba.length < totalPixels * 4) {
      throw new RangeError('像素数据长度不足以覆盖画布');
    }

    var primaryCounts = [0, 0, 0, 0, 0, 0, 0];
    var relaxedCounts = [0, 0, 0, 0, 0, 0, 0];
    var allCounts = [0, 0, 0, 0, 0, 0, 0];

    var primaryPixels = 0;
    var relaxedPixels = 0;
    var lumaTotal = 0;

    for (var i = 0; i < totalPixels; i += 1) {
      var offset = i * 4;
      var r = rgba[offset];
      var g = rgba[offset + 1];
      var b = rgba[offset + 2];

      lumaTotal += 0.2126 * r + 0.7152 * g + 0.0722 * b;

      var max = Math.max(r, g, b);
      var min = Math.min(r, g, b);
      var delta = max - min;
      var saturation = max === 0 ? 0 : delta / max;
      var value = max / 255;
      var hue = 0;

      if (delta !== 0) {
        if (max === r) {
          hue = 60 * (((g - b) / delta) % 6);
        } else if (max === g) {
          hue = 60 * ((b - r) / delta + 2);
        } else {
          hue = 60 * ((r - g) / delta + 4);
        }
        if (hue < 0) hue += 360;
      }

      var colorIndex = colorIndexForHue(hue);
      allCounts[colorIndex] += 1;

      if (saturation >= 0.18 && value >= 0.1) {
        primaryCounts[colorIndex] += 1;
        primaryPixels += 1;
      }

      if (saturation >= 0.04 && value >= 0.04) {
        relaxedCounts[colorIndex] += 1;
        relaxedPixels += 1;
      }
    }

    var counts;
    var basisPixels;
    var usedFallback = false;

    // 至少 0.5% 的像素是明显彩色时，才把结果当作可靠的彩色分布。
    if (primaryPixels >= totalPixels * 0.005) {
      counts = primaryCounts;
      basisPixels = primaryPixels;
    } else if (relaxedPixels > 0) {
      counts = relaxedCounts;
      basisPixels = relaxedPixels;
      usedFallback = true;
    } else {
      counts = allCounts;
      basisPixels = totalPixels;
      usedFallback = true;
    }

    var shares = [];
    var dominantIndex = 0;

    for (var c = 0; c < COLOR_CLASSES.length; c += 1) {
      var share = counts[c] / basisPixels;
      shares.push(share);
      if (share > shares[dominantIndex]) dominantIndex = c;
    }

    var brightness = Math.round((lumaTotal / totalPixels / 255) * 100);
    var brightnessBand = brightnessBandFor(brightness);

    return {
      brightness: brightness,
      brightnessBand: brightnessBand.name,
      brightnessLevel: brightnessBand.level,
      shares: shares,
      dominantIndex: dominantIndex,
      dominantColor: COLOR_CLASSES[dominantIndex].name,
      dominantShare: shares[dominantIndex],
      coloredRatio: primaryPixels / totalPixels,
      usedFallback: usedFallback,
      pixelCount: totalPixels
    };
  }

  return Object.freeze({
    COLOR_CLASSES: COLOR_CLASSES,
    BRIGHTNESS_BANDS: BRIGHTNESS_BANDS,
    colorIndexForHue: colorIndexForHue,
    brightnessBandFor: brightnessBandFor,
    analyzePixels: analyzePixels
  });
});

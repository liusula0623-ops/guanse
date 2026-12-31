(function () {
  'use strict';

  var Sense = window.ColorSense;
  var COLOR_CLASSES = Sense.COLOR_CLASSES;

  var SAMPLE_INTERVAL = 180;
  var SAMPLE_WIDTH = 144;
  var SMOOTHING = 0.3;
  var LOW_COLOR_ENTER = 0.08;
  var LOW_COLOR_EXIT = 0.12;
  var METER_SEGMENTS = 20;
  var ANNOUNCE_INTERVAL = 4000;

  var app = document.getElementById('app');
  var video = document.getElementById('camera');
  var gate = document.getElementById('cameraGate');
  var gateOrb = document.getElementById('gateOrb');
  var gateTitle = document.getElementById('gateTitle');
  var gateCopy = document.getElementById('gateCopy');
  var gateAction = document.getElementById('gateAction');
  var livePill = document.getElementById('livePill');
  var liveLabel = document.getElementById('liveLabel');
  var feedbackText = document.getElementById('feedbackText');
  var feedbackMeta = document.getElementById('feedbackMeta');
  var brightnessValue = document.getElementById('brightnessValue');
  var brightnessTag = document.getElementById('brightnessTag');
  var lightMeter = document.getElementById('lightMeter');
  var colorName = document.getElementById('colorName');
  var colorMeta = document.getElementById('colorMeta');
  var swatch = document.getElementById('swatch');
  var palette = document.getElementById('palette');
  var paletteHint = document.getElementById('paletteHint');
  var srStatus = document.getElementById('srStatus');

  var canvas = document.createElement('canvas');
  var context = canvas.getContext('2d', { willReadFrequently: true });

  var state = {
    stream: null,
    starting: false,
    running: false,
    rafId: 0,
    lastSampleAt: -Infinity,
    model: null,
    lowColor: false,
    mirrored: false,
    lastFeedback: '',
    lastColorName: '',
    lastBrightnessTag: '',
    lastColorMeta: '',
    lastPaletteHint: '',
    lastMeterCount: -1,
    lastAnnouncementKey: '',
    lastAnnouncementAt: -Infinity
  };

  // 先搭好亮度条和七色分布的骨架，后续只更新状态。
  var meterCells = [];
  for (var m = 0; m < METER_SEGMENTS; m += 1) {
    var cell = document.createElement('span');
    cell.className = 'meter-cell';
    cell.setAttribute('aria-hidden', 'true');
    lightMeter.appendChild(cell);
    meterCells.push(cell);
  }

  var paletteSegments = [];
  for (var p = 0; p < COLOR_CLASSES.length; p += 1) {
    var segment = document.createElement('span');
    segment.className = 'palette-segment';
    segment.style.backgroundColor = COLOR_CLASSES[p].swatch;
    segment.setAttribute('aria-hidden', 'true');
    segment.dataset.color = COLOR_CLASSES[p].id;
    palette.appendChild(segment);
    paletteSegments.push(segment);
  }

  function setCameraState(value) {
    app.dataset.camera = value;
  }

  function setLiveState(value, label) {
    livePill.dataset.state = value;
    liveLabel.textContent = label;
  }

  function setGate(options) {
    gate.dataset.state = options.state || 'loading';
    gateOrb.classList.toggle('is-error', options.state === 'error');
    gateTitle.textContent = options.title;
    gateCopy.textContent = options.copy;

    if (options.actionLabel) {
      gateAction.hidden = false;
      gateAction.innerHTML =
        '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" ' +
        'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M20 11a8 8 0 1 0-2.3 6.7"/><path d="M20 4v7h-7"/></svg>' +
        '<span></span>';
      gateAction.lastElementChild.textContent = options.actionLabel;
    } else {
      gateAction.hidden = true;
    }
  }

  function setFeedbackMeta(text) {
    feedbackMeta.textContent = text;
  }

  function updateMeter(count) {
    if (count === state.lastMeterCount) return;
    state.lastMeterCount = count;

    for (var i = 0; i < meterCells.length; i += 1) {
      meterCells[i].classList.toggle('is-on', i < count);
    }
  }

  function fillPalette(shares, dominantIndex, active) {
    for (var i = 0; i < paletteSegments.length; i += 1) {
      var share = active ? shares[i] : 1 / paletteSegments.length;
      var visible = active ? share > 0.004 : true;
      paletteSegments[i].style.display = visible ? 'block' : 'none';
      paletteSegments[i].style.flexGrow = visible ? String(active ? Math.max(share, 0.002) : 1) : '0';
      paletteSegments[i].classList.toggle('is-dominant', active && i === dominantIndex);
    }
  }

  function resetReading(feedbackMessage) {
    state.model = null;
    state.lowColor = false;
    state.lastMeterCount = -1;

    brightnessValue.textContent = '--';
    brightnessTag.textContent = '— / 5 档';
    lightMeter.setAttribute('aria-valuenow', '0');
    lightMeter.setAttribute('aria-valuetext', '等待画面');
    updateMeter(0);

    colorName.textContent = '—';
    colorMeta.textContent = '等待画面';
    swatch.style.backgroundColor = 'transparent';
    app.style.removeProperty('--dominant');
    state.lastColorName = '—';
    state.lastColorMeta = '等待画面';
    state.lastBrightnessTag = '— / 5 档';

    feedbackText.textContent = feedbackMessage;
    state.lastFeedback = feedbackMessage;

    palette.classList.remove('is-low-color');
    fillPalette(null, -1, false);
    palette.setAttribute('aria-label', '等待画面');
    paletteHint.textContent = '彩色区域';
    state.lastPaletteHint = '彩色区域';

    srStatus.textContent = '';
    state.lastAnnouncementKey = '';
    state.lastAnnouncementAt = -Infinity;
  }

  function setLoadingView() {
    resetReading('正在读取画面…');
    setFeedbackMeta('准备中');
    setLiveState('loading', '正在连接');
    setCameraState('loading');
    setGate({
      state: 'loading',
      title: '正在开启摄像头',
      copy: '请允许浏览器访问摄像头\n画面仅在本机分析，不会上传'
    });
  }

  function setLiveView() {
    setCameraState('live');
    setLiveState('live', '实时分析');
    setFeedbackMeta('每 0.2 秒');
    gate.dataset.state = 'live';
    gateAction.hidden = true;
  }

  function setErrorView(description) {
    setCameraState('error');
    setLiveState('error', '未连接');
    setFeedbackMeta('已暂停');
    resetReading(description.feedback || '尚未获取画面');

    setGate({
      state: 'error',
      title: description.title,
      copy: description.copy,
      actionLabel: description.canRetry ? (description.actionLabel || '重新开启') : ''
    });
  }

  function describeCameraError(error) {
    var name = error && error.name ? error.name : '';

    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return {
        title: '需要摄像头权限',
        copy: '请在浏览器的网站设置中允许摄像头，\n然后回到这里重试。',
        actionLabel: '再试一次',
        canRetry: true
      };
    }

    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return {
        title: '没有找到摄像头',
        copy: '请确认设备有可用的前置或后置摄像头，\n然后再试一次。',
        canRetry: true
      };
    }

    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return {
        title: '摄像头暂时不可用',
        copy: '摄像头可能正被其他应用占用，\n请关闭占用它的应用后重试。',
        canRetry: true
      };
    }

    if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
      return {
        title: '无法匹配画面规格',
        copy: '当前设备不支持所请求的摄像头画面规格，\n请重试。',
        canRetry: true
      };
    }

    if (name === 'TrackEndedError') {
      return {
        title: '摄像头已断开',
        copy: '摄像头连接已中断，\n重新开启后即可继续实时分析。',
        feedback: '摄像头已断开，画面暂停。',
        canRetry: true
      };
    }

    if (name === 'PlaybackError' || name === 'VideoError' || name === 'VideoTimeout') {
      return {
        title: '无法播放摄像头画面',
        copy: '摄像头画面没有正常显示，\n请重新开启后再试。',
        canRetry: true
      };
    }

    return {
      title: '无法开启摄像头',
      copy: '请检查浏览器权限，\n并确认设备摄像头可用后重试。',
      canRetry: true
    };
  }

  function stopStream() {
    state.running = false;
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }

    var stream = state.stream;
    state.stream = null;

    if (stream) {
      stream.getTracks().forEach(function (track) {
        track.stop();
      });
    }

    video.pause();
    video.srcObject = null;
    video.classList.remove('is-mirrored');
    state.mirrored = false;
  }

  function cameraUnavailable(name) {
    var description;

    if (!window.isSecureContext) {
      description = {
        title: '需要 HTTPS 才能使用',
        copy: '摄像头需要通过 HTTPS 打开。\n请改用安全链接访问本页。',
        canRetry: false
      };
    } else if (name === 'unsupported' && window.location.protocol === 'file:') {
      description = {
        title: '请通过网页地址打开',
        copy: '直接双击打开本地文件时，浏览器可能不会开放摄像头。\n请运行 node serve.mjs 后访问 http://localhost:4173。',
        canRetry: false
      };
    } else if (name === 'unsupported') {
      description = {
        title: '浏览器无法调用摄像头',
        copy: '当前浏览器不支持摄像头接口，\n请使用最新版的 Safari、Chrome 或 Edge。',
        canRetry: false
      };
    } else {
      description = {
        title: '设备不支持摄像头',
        copy: '没有找到可用的摄像头接口，\n请在带有摄像头的设备上打开本页。',
        canRetry: false
      };
    }

    setErrorView(description);
  }

  function waitForVideoMetadata(timeoutMs) {
    return new Promise(function (resolve, reject) {
      if (video.readyState >= 1 && video.videoWidth > 0) {
        resolve();
        return;
      }

      var timer = 0;

      function cleanup() {
        window.clearTimeout(timer);
        video.removeEventListener('loadedmetadata', onReady);
        video.removeEventListener('error', onError);
      }

      function onReady() {
        if (video.videoWidth > 0) {
          cleanup();
          resolve();
        }
      }

      function onError() {
        cleanup();
        var error = new Error('摄像头画面加载失败');
        error.name = 'VideoError';
        reject(error);
      }

      video.addEventListener('loadedmetadata', onReady);
      video.addEventListener('error', onError);
      timer = window.setTimeout(function () {
        cleanup();
        var error = new Error('摄像头画面加载超时');
        error.name = 'VideoTimeout';
        reject(error);
      }, timeoutMs);
    });
  }

  async function requestCameraStream() {
    // 让理想分辨率跟随屏幕方向，竖屏时优先拿到竖向画面，预览不必大幅裁切。
    var isPortrait = window.matchMedia('(orientation: portrait)').matches;
    var attempts = [
      {
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: isPortrait ? 1080 : 1920 },
          height: { ideal: isPortrait ? 1920 : 1080 }
        }
      },
      {
        audio: false,
        video: { facingMode: { ideal: 'environment' } }
      },
      {
        audio: false,
        video: true
      }
    ];

    var lastError = null;

    for (var i = 0; i < attempts.length; i += 1) {
      try {
        return await navigator.mediaDevices.getUserMedia(attempts[i]);
      } catch (error) {
        lastError = error;
        var name = error && error.name ? error.name : '';

        // 权限被拒绝、镜头被占用或安全策略拦截时，换约束条件没有意义。
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'NotReadableError') {
          break;
        }
      }
    }

    throw lastError || new Error('无法打开摄像头');
  }

  async function startCamera() {
    if (state.starting) return;

    state.starting = true;
    stopStream();
    setLoadingView();

    try {
      if (!window.isSecureContext) {
        cameraUnavailable('insecure');
        return;
      }

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        cameraUnavailable('unsupported');
        return;
      }

      var stream = await requestCameraStream();
      state.stream = stream;

      var tracks = stream.getVideoTracks();
      if (!tracks.length) {
        var emptyError = new Error('摄像头没有返回视频轨道');
        emptyError.name = 'NotFoundError';
        throw emptyError;
      }

      var track = tracks[0];
      var settings = typeof track.getSettings === 'function' ? track.getSettings() : {};
      state.mirrored = settings.facingMode === 'user';
      video.classList.toggle('is-mirrored', state.mirrored);

      track.addEventListener('ended', function () {
        if (state.stream !== stream) return;
        stopStream();
        setErrorView(describeCameraError({ name: 'TrackEndedError' }));
      });

      video.srcObject = stream;
      await waitForVideoMetadata(8000);

      try {
        await video.play();
      } catch (playError) {
        var playbackError = new Error('摄像头画面无法播放');
        playbackError.name = 'PlaybackError';
        throw playbackError;
      }

      if (state.stream !== stream) {
        stream.getTracks().forEach(function (item) {
          item.stop();
        });
        return;
      }

      state.model = null;
      state.lowColor = false;
      state.lastSampleAt = -Infinity;
      state.running = true;
      setLiveView();
      state.rafId = requestAnimationFrame(sampleLoop);
    } catch (error) {
      stopStream();
      setErrorView(describeCameraError(error));
    } finally {
      state.starting = false;
    }
  }

  function readFrame() {
    if (!state.running || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      return null;
    }

    var sampleWidth = SAMPLE_WIDTH;
    var sampleHeight = Math.max(1, Math.round((sampleWidth * video.videoHeight) / video.videoWidth));

    if (canvas.width !== sampleWidth || canvas.height !== sampleHeight) {
      canvas.width = sampleWidth;
      canvas.height = sampleHeight;
    }

    try {
      context.drawImage(video, 0, 0, sampleWidth, sampleHeight);
      var imageData = context.getImageData(0, 0, sampleWidth, sampleHeight);
      return Sense.analyzePixels(imageData.data, sampleWidth, sampleHeight);
    } catch (error) {
      return null;
    }
  }

  function ingestReading(reading) {
    if (!state.model) {
      state.model = {
        brightness: reading.brightness,
        shares: reading.shares.slice(),
        coloredRatio: reading.coloredRatio
      };
      state.lowColor = reading.coloredRatio < 0.1;
      return;
    }

    state.model.brightness += (reading.brightness - state.model.brightness) * SMOOTHING;
    state.model.coloredRatio += (reading.coloredRatio - state.model.coloredRatio) * SMOOTHING;

    for (var i = 0; i < state.model.shares.length; i += 1) {
      state.model.shares[i] += (reading.shares[i] - state.model.shares[i]) * SMOOTHING;
    }

    if (state.lowColor) {
      if (state.model.coloredRatio > LOW_COLOR_EXIT) state.lowColor = false;
    } else if (state.model.coloredRatio < LOW_COLOR_ENTER) {
      state.lowColor = true;
    }
  }

  function updateFeedbackText(markup) {
    if (markup === state.lastFeedback) return;
    feedbackText.innerHTML = markup;
    state.lastFeedback = markup;
  }

  function updateColorName(name) {
    if (name === state.lastColorName) return;
    colorName.textContent = name;
    state.lastColorName = name;
  }

  function updateBrightnessTag(text) {
    if (text === state.lastBrightnessTag) return;
    brightnessTag.textContent = text;
    state.lastBrightnessTag = text;
  }

  function updateColorMeta(text) {
    if (text === state.lastColorMeta) return;
    colorMeta.textContent = text;
    state.lastColorMeta = text;
  }

  function updatePaletteHint(text) {
    if (text === state.lastPaletteHint) return;
    paletteHint.textContent = text;
    state.lastPaletteHint = text;
  }

  function announce(key, text, now) {
    if (key === state.lastAnnouncementKey) return;
    if (now - state.lastAnnouncementAt < ANNOUNCE_INTERVAL) return;

    srStatus.textContent = text;
    state.lastAnnouncementKey = key;
    state.lastAnnouncementAt = now;
  }

  function renderReading() {
    if (!state.model) return;

    var brightness = Math.min(100, Math.max(0, Math.round(state.model.brightness)));
    var band = Sense.brightnessBandFor(brightness);

    var dominantIndex = 0;
    for (var i = 1; i < state.model.shares.length; i += 1) {
      if (state.model.shares[i] > state.model.shares[dominantIndex]) dominantIndex = i;
    }

    var dominant = COLOR_CLASSES[dominantIndex];
    var sharePercent = Math.round(state.model.shares[dominantIndex] * 100);
    var feedback = '亮度 ' + brightness + '（' + band.name + '），主要颜色是' + dominant.name + '。';
    var feedbackMarkup =
      '亮度 ' + brightness + '（' + band.name + '），<br>主要颜色是' + dominant.name + '。';

    brightnessValue.textContent = String(brightness);
    updateBrightnessTag(band.name + ' · ' + band.level + '/5');
    lightMeter.setAttribute('aria-valuenow', String(brightness));
    lightMeter.setAttribute('aria-valuetext', brightness + ' 分，' + band.name);
    updateMeter(brightness === 0 ? 0 : Math.ceil(brightness / 5));

    updateColorName(dominant.name);
    swatch.style.backgroundColor = dominant.swatch;
    app.style.setProperty('--dominant', dominant.swatch);
    updateColorMeta(state.lowColor ? '画面彩色较少' : '占彩色区域 ' + sharePercent + '%');

    palette.classList.toggle('is-low-color', state.lowColor);
    updatePaletteHint(state.lowColor ? '彩色较少' : '彩色区域');
    fillPalette(state.model.shares, dominantIndex, true);

    var parts = [];
    for (var j = 0; j < COLOR_CLASSES.length; j += 1) {
      var part = Math.round(state.model.shares[j] * 100);
      if (part > 0) parts.push(COLOR_CLASSES[j].short + ' ' + part + '%');
    }
    palette.setAttribute('aria-label', '七种颜色在彩色区域中的占比：' + parts.join('，'));

    updateFeedbackText(feedbackMarkup);
    announce(dominant.id + '-' + band.level, feedback, performance.now());
  }

  function sampleLoop(now) {
    if (!state.running) return;

    if (now - state.lastSampleAt >= SAMPLE_INTERVAL) {
      state.lastSampleAt = now;
      var reading = readFrame();
      if (reading) {
        ingestReading(reading);
        renderReading();
      }
    }

    state.rafId = requestAnimationFrame(sampleLoop);
  }

  gateAction.addEventListener('click', startCamera);

  setLoadingView();
  startCamera();
})();

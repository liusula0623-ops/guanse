import { COLOR_BY_ID, COLORS } from './config.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export class GameUI {
  constructor({ onCameraButton, onPipClick, onSimToggle, onSimColor, onSimBrightness } = {}) {
    this.handlers = { onCameraButton, onPipClick, onSimToggle, onSimColor, onSimBrightness };

    this.el = {
      stage: document.getElementById('stage'),
      boot: document.getElementById('boot'),
      bootTitle: document.querySelector('.boot-title'),
      bootCopy: document.querySelector('.boot-copy'),
      envChip: document.getElementById('envChip'),
      envMode: document.getElementById('envMode'),
      envBrightness: document.getElementById('envBrightness'),
      envColor: document.getElementById('envColor'),
      envSwatch: document.getElementById('envSwatch'),
      cameraPip: document.getElementById('cameraPip'),
      cameraVideo: document.getElementById('cameraVideo'),
      previewToggle: document.getElementById('previewToggle'),
      simToggle: document.getElementById('simToggle'),
      simCard: document.getElementById('simCard'),
      simPalette: document.getElementById('simPalette'),
      simBrightness: document.getElementById('simBrightness'),
      simBrightnessValue: document.getElementById('simBrightnessValue'),
      connectCard: document.getElementById('connectCard'),
      careTip: document.getElementById('careTip'),
      toast: document.getElementById('toast'),
      stats: {
        coral: {
          value: document.getElementById('statCoral'),
          bar: document.getElementById('barCoral')
        },
        plant: {
          value: document.getElementById('statPlant'),
          bar: document.getElementById('barPlant')
        },
        oxygen: {
          value: document.getElementById('statOxygen'),
          bar: document.getElementById('barOxygen')
        },
        balance: {
          value: document.getElementById('statBalance'),
          bar: document.getElementById('barBalance')
        }
      }
    };

    this.state = {
      mode: 'connecting',
      previewVisible: true,
      error: null,
      sim: { brightness: 0.62, colorId: 'white' }
    };
    this.environment = { brightness: 0.62, colorId: 'white' };
    this.toastTimer = 0;
    this.paletteButtons = [];

    this._buildSimPalette();
    this._bindEvents();
    this._syncSimControls(this.state.sim);
  }

  _buildSimPalette() {
    for (const color of COLORS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sim-color';
      button.style.setProperty('--swatch', color.swatch);
      button.dataset.colorId = color.id;
      button.setAttribute('aria-label', `模拟${color.name}光`);
      button.setAttribute('aria-pressed', 'false');
      button.title = color.name;
      button.addEventListener('click', () => {
        this.handlers.onSimColor?.(color.id);
      });
      this.el.simPalette.appendChild(button);
      this.paletteButtons.push(button);
    }
  }

  _bindEvents() {
    this.el.previewToggle.addEventListener('click', () => {
      this.handlers.onCameraButton?.();
    });
    this.el.simToggle.addEventListener('click', () => {
      this.handlers.onSimToggle?.();
    });
    this.el.cameraPip.addEventListener('click', () => {
      this.handlers.onPipClick?.();
    });
    this.el.simBrightness.addEventListener('input', (event) => {
      this.handlers.onSimBrightness?.(Number(event.target.value) / 100);
    });
  }

  _syncSimControls(sim) {
    const brightness = clamp(sim.brightness, 0, 1);
    const value = String(Math.round(brightness * 100));
    if (this.el.simBrightness.value !== value) {
      this.el.simBrightness.value = value;
    }
    this.el.simBrightnessValue.textContent = brightness.toFixed(2);

    for (const button of this.paletteButtons) {
      const selected = button.dataset.colorId === sim.colorId;
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
  }

  setSenseState(state) {
    this.state = {
      ...state,
      sim: { ...state.sim }
    };

    const mode = state.mode;
    const previewVisible = Boolean(state.previewVisible);
    const live = mode === 'live';
    const showPip = live && previewVisible;

    this.el.envChip.dataset.mode = mode;
    this.el.envMode.textContent =
      mode === 'live' ? '实时感知' : mode === 'connecting' ? '连接镜头' : '模拟光';

    const pip = this.el.cameraPip;
    pip.classList.toggle('is-hidden', !showPip);
    pip.disabled = !showPip;
    pip.tabIndex = showPip ? 0 : -1;
    pip.setAttribute('aria-hidden', String(!showPip));
    pip.setAttribute(
      'aria-label',
      previewVisible ? '隐藏摄像头预览' : '显示摄像头预览'
    );
    pip.title = previewVisible ? '点按收起预览' : '显示摄像头预览';

    this.el.connectCard.hidden = mode !== 'connecting';
    this.el.simCard.hidden = mode !== 'sim';

    const cameraButton = this.el.previewToggle;
    cameraButton.disabled = mode === 'connecting';
    cameraButton.classList.toggle('is-off', !live || !previewVisible);
    cameraButton.setAttribute('aria-pressed', String(showPip));
    cameraButton.setAttribute(
      'aria-label',
      live
        ? previewVisible
          ? '隐藏摄像头预览'
          : '显示摄像头预览'
        : mode === 'sim'
          ? '开启摄像头'
          : '正在请求摄像头权限'
    );
    cameraButton.title =
      live
        ? previewVisible
          ? '隐藏摄像头预览'
          : '显示摄像头预览'
        : mode === 'sim'
          ? '开启摄像头'
          : '正在请求摄像头权限';

    const simButton = this.el.simToggle;
    simButton.classList.toggle('is-active', mode === 'sim');
    simButton.setAttribute('aria-pressed', String(mode === 'sim'));
    simButton.setAttribute(
      'aria-label',
      mode === 'sim'
        ? '退出模拟光，尝试开启摄像头'
        : mode === 'connecting'
          ? '取消并进入模拟光'
          : '进入模拟光'
    );
    simButton.title = mode === 'sim' ? '开启摄像头' : '模拟光（手动）';

    if (mode === 'connecting') {
      this._renderConnectingEnvironment();
    } else {
      this._renderEnvironment();
    }

    this._syncSimControls(this.state.sim);
  }

  _renderConnectingEnvironment() {
    this.el.envBrightness.textContent = '--';
    this.el.envColor.textContent = '--';
    this.el.envSwatch.style.backgroundColor = 'transparent';
    this.el.envSwatch.style.opacity = '0.45';
    this.el.envChip.title = '正在连接摄像头';
  }

  _renderEnvironment() {
    const brightness = this.environment.brightness.toFixed(2);
    const color = COLOR_BY_ID[this.environment.colorId] || COLOR_BY_ID.white;

    if (this.el.envBrightness.textContent !== brightness) {
      this.el.envBrightness.textContent = brightness;
    }
    if (this.el.envColor.textContent !== color.short) {
      this.el.envColor.textContent = color.short;
    }

    this.el.envSwatch.style.backgroundColor = color.swatch;
    this.el.envSwatch.style.opacity = '1';
    this.el.envChip.title = `当前环境：亮度 ${brightness}，颜色倾向 ${color.name}`;
  }

  setEnvironment({ brightness, colorId }) {
    this.environment = { brightness, colorId };
    if (this.state.mode !== 'connecting') {
      this._renderEnvironment();
    }
  }

  setStats(stats) {
    for (const key of Object.keys(this.el.stats)) {
      const nodes = this.el.stats[key];
      const value = Math.round(clamp(stats[key] ?? 0, 0, 100));
      const text = String(value);
      if (nodes.value.textContent !== text) nodes.value.textContent = text;
      nodes.bar.style.width = `${value}%`;
    }
  }

  setTip(text) {
    if (!text || this.el.careTip.textContent === text) return;
    this.el.careTip.textContent = text;
  }

  showToast(message, tone = 'warning') {
    if (!message) return;
    window.clearTimeout(this.toastTimer);
    this.el.toast.textContent = message;
    this.el.toast.dataset.tone = tone;
    this.el.toast.classList.add('is-visible');
    this.toastTimer = window.setTimeout(() => {
      this.el.toast.classList.remove('is-visible');
    }, 4600);
  }

  dismissBoot() {
    this.el.boot.classList.add('is-done');
    window.setTimeout(() => {
      this.el.boot.hidden = true;
    }, 920);
  }

  bootError(message) {
    this.el.bootTitle.textContent = '海水没有亮起来';
    this.el.bootCopy.textContent = message;
  }
}

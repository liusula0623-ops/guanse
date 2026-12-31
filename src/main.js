import { SIM_DEFAULT } from './config.js';
import { AssetLibrary } from './assets.js';
import { Ecosystem } from './ecosystem.js';
import { LightController } from './light-controller.js';
import { sharesFromColor } from './perception.js';
import { SceneRenderer } from './renderer.js';
import { GameUI } from './ui.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('scene');
const video = document.getElementById('cameraVideo');

let light;
const ui = new GameUI({
  onCameraButton: () => {
    if (!light) return;
    if (light.mode === 'sim') light.retryCamera();
    else if (light.mode === 'live') light.togglePreview();
  },
  onPipClick: () => {
    if (light?.mode === 'live') light.togglePreview();
  },
  onSimToggle: () => {
    light?.toggleSimulation();
  },
  onSimColor: (colorId) => {
    light?.setSimColor(colorId);
  },
  onSimBrightness: (brightness) => {
    light?.setSimBrightness(brightness);
  }
});

async function boot() {
  let assets;
  try {
    assets = await new AssetLibrary().load();
  } catch (error) {
    console.error(error);
    ui.bootError('素材没有加载成功，请刷新页面再试。');
    return;
  }

  const scene = assets.scene;

  const plantById = new Map();
  for (const placement of scene.plants || []) {
    const id = placement.entity || placement.species;
    if (!id) continue;
    if (!plantById.has(id)) {
      plantById.set(id, { id, species: placement.species || id });
    }
  }

  const fishSpecies = (scene.fish || [])
    .map((entry) => entry.species)
    .filter(Boolean);

  const ecosystem = new Ecosystem({
    plants: plantById.size ? [...plantById.values()] : undefined,
    fish: fishSpecies.length ? fishSpecies : undefined,
    initialLight: {
      brightness: SIM_DEFAULT.brightness,
      shares: sharesFromColor(SIM_DEFAULT.colorId)
    }
  });

  const renderer = new SceneRenderer(canvas, assets);
  light = new LightController({ video });

  let tipDirty = true;
  let lastTipAt = -Infinity;
  let lastUiAt = -Infinity;
  let lastStatsAt = -Infinity;
  let firstLiveHintPending = true;
  let firstLiveHintUntil = 0;

  function updateTip(now) {
    if (light.mode === 'connecting') {
      ui.setTip('正在请求镜头权限，也可以点太阳按钮使用模拟光。');
      return;
    }
    if (light.mode === 'live' && now < firstLiveHintUntil) {
      ui.setTip('轻触小窗收起预览，背景识别仍会继续。');
      return;
    }
    ui.setTip(ecosystem.careTip(light.mode === 'live' ? 'camera' : 'sim'));
  }

  light.onStateChange = (state) => {
    ui.setSenseState(state);
    if (state.mode === 'live' && firstLiveHintPending) {
      firstLiveHintPending = false;
      firstLiveHintUntil = performance.now() + 5200;
    }
    tipDirty = true;
  };

  light.onNotice = (notice) => {
    ui.showToast(notice.message, notice.tone);
  };

  function fitStage() {
    const width = Math.max(1, stage.clientWidth);
    const pipWidth = Math.min(122, Math.max(80, width * 0.25));
    const simWidth = Math.min(146, Math.max(108, width * 0.34));
    stage.style.setProperty('--pip-w', `${Math.round(pipWidth)}px`);
    stage.style.setProperty('--sim-w', `${Math.round(simWidth)}px`);
    renderer.resize();
  }

  fitStage();
  new ResizeObserver(fitStage).observe(stage);

  ui.setSenseState(light.state);
  ui.setStats(ecosystem.summary());
  updateTip(performance.now());

  // First paint behind the loading veil.
  renderer.render({
    time: 0,
    light: light.light,
    ecosystem
  });

  let lastRender = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    if (now - lastRender < 30) return;

    const dt = Math.min(0.1, Math.max(0.001, (now - lastRender) / 1000));
    lastRender = now;

    light.update(now);
    const lightState = light.light;
    ecosystem.update(dt, lightState);

    renderer.render({
      time: now / 1000,
      light: lightState,
      ecosystem
    });

    if (now - lastUiAt > 90) {
      ui.setEnvironment({ brightness: lightState.brightness, colorId: light.colorId });
      lastUiAt = now;
    }

    if (now - lastStatsAt > 220) {
      ui.setStats(ecosystem.summary());
      lastStatsAt = now;
    }

    if (tipDirty || now - lastTipAt > 5000) {
      updateTip(now);
      lastTipAt = now;
      tipDirty = false;
    }
  }

  requestAnimationFrame(frame);

  if (new URLSearchParams(window.location.search).has('debug')) {
    window.__lightAquarium = { assets, ecosystem, renderer, light, ui };
  }

  ui.dismissBoot();
  void light.startCamera();
}

boot().catch((error) => {
  console.error(error);
  ui.bootError('页面没有启动成功，请刷新后重试。');
});

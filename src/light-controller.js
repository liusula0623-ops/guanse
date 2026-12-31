import { CameraController, cameraErrorInfo } from './camera.js';
import { COLOR_IDS, SIM_DEFAULT, SENSOR } from './config.js';
import { LightFilter, analyzePixels, sharesFromColor } from './perception.js';

/**
 * Owns the real camera and the manual simulation fallback.
 *
 * mode:
 *   'connecting' — asking for camera permission
 *   'live'       — camera stream is active (preview may be hidden; analysis continues)
 *   'sim'        — camera is stopped; deterministic manually-selected light is used
 */
export class LightController {
  constructor({ video, onStateChange, onNotice } = {}) {
    this.video = video;
    this.onStateChange = onStateChange;
    this.onNotice = onNotice;

    this.canvas = document.createElement('canvas');
    this.context = this.canvas.getContext('2d', { willReadFrequently: true });

    this.filter = new LightFilter({
      brightness: SIM_DEFAULT.brightness,
      colorId: SIM_DEFAULT.colorId,
      alpha: SENSOR.cameraAlpha
    });
    this.simulation = { ...SIM_DEFAULT };
    this.mode = 'connecting';
    this.starting = false;
    this.previewVisible = true;
    this.error = null;
    this.generation = 0;
    this.lastSampleAt = -Infinity;

    this.camera = new CameraController(video, {
      onEnded: () => this._handleCameraEnded()
    });
  }

  _state() {
    return {
      mode: this.mode,
      previewVisible: this.previewVisible,
      error: this.error,
      sim: { ...this.simulation }
    };
  }

  _emit() {
    this.onStateChange?.(this._state());
  }

  get state() {
    return this._state();
  }

  get light() {
    return this.filter.state;
  }

  get colorId() {
    return COLOR_IDS[this.filter.state.dominantIndex];
  }

  _handleCameraEnded() {
    if (this.mode !== 'live') return;
    this._fallbackToSimulation({ name: 'TrackEndedError' });
  }

  _fallbackToSimulation(error) {
    const info = cameraErrorInfo(error);
    this.generation += 1;
    this.starting = false;
    this.camera.stop();
    this.mode = 'sim';
    this.previewVisible = false;
    this.error = info;
    this.lastSampleAt = -Infinity;
    this._emit();
    this.onNotice?.({
      tone: 'warning',
      title: info.title,
      message: `${info.title} · 已切换到模拟光`
    });
  }

  async startCamera() {
    if (this.starting) return;
    if (this.mode === 'live' && this.camera.active) return;

    const generation = ++this.generation;
    this.starting = true;
    this.camera.stop();
    this.mode = 'connecting';
    this.previewVisible = true;
    this.error = null;
    this.lastSampleAt = -Infinity;
    this._emit();

    try {
      const stream = await this.camera.start();
      if (generation !== this.generation) return;
      if (!stream) {
        this.starting = false;
        return;
      }

      this.starting = false;
      this.mode = 'live';
      this.previewVisible = true;
      this.error = null;
      this.lastSampleAt = -Infinity;
      this._emit();
    } catch (error) {
      if (generation !== this.generation) return;
      this._fallbackToSimulation(error);
    }
  }

  enterSimulation() {
    this.generation += 1;
    this.starting = false;
    this.camera.stop();
    this.mode = 'sim';
    this.previewVisible = false;
    this.error = null;
    this.lastSampleAt = -Infinity;
    this._emit();
  }

  togglePreview() {
    if (this.mode !== 'live') return;
    this.previewVisible = !this.previewVisible;
    this._emit();
  }

  toggleSimulation() {
    if (this.mode === 'sim') {
      void this.startCamera();
    } else {
      this.enterSimulation();
    }
  }

  retryCamera() {
    if (this.mode !== 'live') {
      void this.startCamera();
    }
  }

  setSimColor(colorId) {
    if (!COLOR_IDS.includes(colorId)) return;
    this.simulation.colorId = colorId;
    this.lastSampleAt = -Infinity;
    this._emit();
  }

  setSimBrightness(value) {
    const brightness = Math.min(1, Math.max(0, Number(value)));
    if (!Number.isFinite(brightness)) return;
    this.simulation.brightness = brightness;
    this.lastSampleAt = -Infinity;
    this._emit();
  }

  /**
   * Called by the render loop. Camera frames are sampled at a low rate;
   * simulation light is pushed through the same low-pass filter.
   */
  update(now) {
    if (now - this.lastSampleAt < SENSOR.sampleIntervalMs) return;
    this.lastSampleAt = now;

    if (this.mode === 'live') {
      const reading = this._sampleCamera();
      if (reading) {
        this.filter.push(reading, SENSOR.cameraAlpha);
      }
      return;
    }

    this.filter.push(
      {
        brightness: this.simulation.brightness,
        shares: sharesFromColor(this.simulation.colorId)
      },
      SENSOR.simulationAlpha
    );
  }

  _sampleCamera() {
    const video = this.video;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      return null;
    }

    const width = SENSOR.sampleWidth;
    const height = Math.max(1, Math.round((width * video.videoHeight) / video.videoWidth));

    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    try {
      this.context.drawImage(video, 0, 0, width, height);
      const image = this.context.getImageData(0, 0, width, height);
      return analyzePixels(image.data, width, height);
    } catch {
      return null;
    }
  }
}

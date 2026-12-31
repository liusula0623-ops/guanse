/**
 * Thin getUserMedia wrapper. It owns the stream and the <video> element;
 * it never analyses pixels and never touches the game state.
 */
const stopTracks = (stream) => {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
};

function waitForMetadata(video, timeoutMs) {
  return new Promise((resolve, reject) => {
    if (video.readyState >= 1 && video.videoWidth > 0) {
      resolve();
      return;
    }

    let timer = 0;
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('loadedmetadata', onReady);
      video.removeEventListener('error', onError);
    };
    const onReady = () => {
      if (video.videoWidth > 0) {
        cleanup();
        resolve();
      }
    };
    const onError = () => {
      cleanup();
      const error = new Error('摄像头画面加载失败');
      error.name = 'VideoError';
      reject(error);
    };

    video.addEventListener('loadedmetadata', onReady);
    video.addEventListener('error', onError);
    timer = window.setTimeout(() => {
      cleanup();
      const error = new Error('摄像头画面加载超时');
      error.name = 'VideoTimeout';
      reject(error);
    }, timeoutMs);
  });
}

export function cameraErrorInfo(error) {
  const name = error && error.name ? error.name : '';

  if (name === 'InsecureContext') {
    return { title: '需要 HTTPS', message: '请通过 HTTPS 打开本页，才能使用摄像头。' };
  }
  if (name === 'UnsupportedError') {
    return { title: '无法使用摄像头', message: '当前浏览器不支持摄像头接口，请改用 Safari 或 Chrome。' };
  }
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return { title: '摄像头权限未开启', message: '允许摄像头后，才能用现实的光培育花园。' };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return { title: '没有找到摄像头', message: '可以使用模拟光继续培育花园。' };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return { title: '摄像头正被占用', message: '关闭占用摄像头的应用后再试，或先用模拟光。' };
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return { title: '摄像头画幅不匹配', message: '请重试，或先用模拟光继续。' };
  }
  if (name === 'TrackEndedError') {
    return { title: '摄像头已断开', message: '镜头连接中断，已切换到模拟光。' };
  }
  if (name === 'PlaybackError' || name === 'VideoError' || name === 'VideoTimeout') {
    return { title: '画面没有正常显示', message: '请重新开启摄像头，或先用模拟光。' };
  }
  return { title: '无法开启摄像头', message: '已切换到模拟光，你仍然可以培育花园。' };
}

export class CameraController {
  constructor(video, { onEnded, onMirrorChange } = {}) {
    this.video = video;
    this.onEnded = onEnded;
    this.onMirrorChange = onMirrorChange;
    this.stream = null;
    this.requestId = 0;
  }

  get active() {
    return Boolean(this.stream);
  }

  async _requestStream() {
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      const error = new Error('需要 HTTPS');
      error.name = 'InsecureContext';
      throw error;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      const error = new Error('浏览器不支持摄像头接口');
      error.name = 'UnsupportedError';
      throw error;
    }

    const portrait = window.matchMedia('(orientation: portrait)').matches;
    const attempts = [
      {
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: portrait ? 720 : 1280 },
          height: { ideal: portrait ? 1280 : 720 }
        }
      },
      { audio: false, video: { facingMode: { ideal: 'environment' } } },
      { audio: false, video: true }
    ];

    let lastError = null;
    for (const constraints of attempts) {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (error) {
        lastError = error;
        const name = error && error.name ? error.name : '';
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'NotReadableError') {
          break;
        }
      }
    }
    throw lastError || new Error('无法打开摄像头');
  }

  _clearVideo() {
    this.video.pause();
    this.video.srcObject = null;
    this.video.classList.remove('is-mirrored');
    this.onMirrorChange?.(false);
  }

  _stopInternal() {
    const stream = this.stream;
    this.stream = null;
    stopTracks(stream);
    this._clearVideo();
  }

  stop() {
    this.requestId += 1;
    this._stopInternal();
  }

  async start() {
    const requestId = ++this.requestId;
    this._stopInternal();

    let stream;
    try {
      stream = await this._requestStream();
      if (requestId !== this.requestId) {
        stopTracks(stream);
        return null;
      }

      const track = stream.getVideoTracks()[0];
      if (!track) {
        const error = new Error('摄像头没有返回视频轨道');
        error.name = 'NotFoundError';
        stopTracks(stream);
        throw error;
      }

      this.stream = stream;
      const settings = typeof track.getSettings === 'function' ? track.getSettings() : {};
      const mirrored = settings.facingMode === 'user';
      this.video.classList.toggle('is-mirrored', mirrored);
      this.onMirrorChange?.(mirrored);

      track.addEventListener('ended', () => {
        if (this.stream !== stream) return;
        this.stop();
        this.onEnded?.();
      });

      this.video.srcObject = stream;
      this.video.muted = true;
      this.video.playsInline = true;
      await waitForMetadata(this.video, 8000);
      if (requestId !== this.requestId) {
        stopTracks(stream);
        if (this.stream === stream) this._stopInternal();
        return null;
      }

      try {
        await this.video.play();
      } catch {
        const error = new Error('摄像头画面无法播放');
        error.name = 'PlaybackError';
        throw error;
      }

      if (requestId !== this.requestId) {
        stopTracks(stream);
        if (this.stream === stream) this._stopInternal();
        return null;
      }

      return stream;
    } catch (error) {
      if (stream) stopTracks(stream);
      if (requestId === this.requestId) {
        this._stopInternal();
      }
      throw error;
    }
  }
}

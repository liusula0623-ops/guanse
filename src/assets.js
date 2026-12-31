/**
 * Independent sprite library. Every coral, plant, fish, background and decor
 * element has its own entry in assets/manifest.json and its own image file.
 */
const ASSET_BASE = new URL('../assets/', import.meta.url);

function resolveAsset(path) {
  return new URL(path, ASSET_BASE).href;
}

function loadImage(path) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`无法加载素材：${path}`));
    image.src = resolveAsset(path);
  });
}

export class AssetLibrary {
  constructor(manifestUrl) {
    this.manifestUrl = manifestUrl || new URL('manifest.json', ASSET_BASE).href;
    this.manifest = null;
    this.background = null;
    this.sprites = new Map();
    this.missing = [];
  }

  async load() {
    const response = await fetch(this.manifestUrl, { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`素材清单加载失败（${response.status}）`);
    }
    this.manifest = await response.json();

    const backgroundSpec = this.manifest.background;
    const backgroundImage = await this._loadWithFallback(backgroundSpec);
    this.background = backgroundImage ? { ...backgroundSpec, image: backgroundImage } : null;

    const spriteEntries = Object.entries(this.manifest.sprites || {});
    await Promise.all(
      spriteEntries.map(async ([id, spec]) => {
        const primary = await this._loadWithFallback(spec);
        let alt = null;
        if (spec.altSrc) {
          try {
            alt = await loadImage(spec.altSrc);
          } catch (error) {
            console.warn(error.message);
          }
        }
        if (!primary) {
          this.missing.push(id);
          this.sprites.set(id, null);
          return;
        }
        this.sprites.set(id, { ...spec, image: primary, altImage: alt });
      })
    );

    return this;
  }

  async _loadWithFallback(spec) {
    if (!spec) return null;
    try {
      return await loadImage(spec.src);
    } catch (primaryError) {
      if (spec.fallback) {
        try {
          return await loadImage(spec.fallback);
        } catch (fallbackError) {
          console.warn(fallbackError.message);
        }
      }
      console.warn(primaryError.message);
      return null;
    }
  }

  sprite(id) {
    return this.sprites.get(id) || null;
  }

  get scene() {
    return this.manifest?.scene || { corals: [], plants: [], fish: [], decor: [] };
  }
}

export async function loadAssets() {
  return new AssetLibrary().load();
}

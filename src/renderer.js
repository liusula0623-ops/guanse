import { COLORS } from './config.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function parseHex(hex) {
  const value = hex.replace('#', '');
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16)
  };
}

const COLOR_RGB = COLORS.map((color) => parseHex(color.swatch));

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Canvas 2D illustration renderer.  It reads the current light and ecology
 * snapshots and composes the scene from independent sprite assets.  Camera UI
 * is intentionally left to the DOM layer so the game remains lightweight.
 */
export class SceneRenderer {
  constructor(canvas, assets) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.assets = assets;

    this.width = 390;
    this.height = 844;
    this.dpr = 1;
    this.time = 0;
    this.tintCache = new Map();
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.fixedEntities = [
      ...(assets.scene.corals || []).map((entry) => ({ ...entry, type: 'coral' })),
      ...(assets.scene.plants || []).map((entry) => ({ ...entry, type: 'plant' }))
    ].sort((a, b) => (a.layer ?? 0) - (b.layer ?? 0));

    this.decor = [...(assets.scene.decor || [])].sort(
      (a, b) => (a.layer ?? 0) - (b.layer ?? 0)
    );

    this._createParticles();
  }

  _createParticles() {
    const random = mulberry32(20261231);
    const factor = this.reducedMotion ? 0.55 : 1;

    this.dust = Array.from({ length: Math.round(34 * factor) }, () => ({
      x: random(),
      y: random(),
      radius: 0.75 + random() * 2.3,
      speed: 0.005 + random() * 0.011,
      wobble: 0.01 + random() * 0.035,
      drift: 0.35 + random() * 0.5,
      phase: random() * TAU,
      alpha: 0.18 + random() * 0.38
    }));

    this.bubbles = Array.from({ length: Math.round(10 * factor) }, () => ({
      x: 0.08 + random() * 0.84,
      y: random(),
      radius: 1.5 + random() * 4.2,
      speed: 0.018 + random() * 0.028,
      phase: random() * TAU,
      wobble: 0.005 + random() * 0.014
    }));
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

    if (
      this.canvas.width === Math.round(width * dpr) &&
      this.canvas.height === Math.round(height * dpr) &&
      this.width === width &&
      this.height === height
    ) {
      return;
    }

    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.context.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.context.imageSmoothingEnabled = true;
    this.context.imageSmoothingQuality = 'high';
  }

  render({ time, light, ecosystem }) {
    const ctx = this.context;
    const width = this.width;
    const height = this.height;
    this.time = time;

    ctx.save();
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';

    this._drawBackground(ctx, width, height, time, light);
    this._drawAmbientLight(ctx, width, height, time, light);
    this._drawDust(ctx, width, height, time, light);

    for (const entity of this.fixedEntities) {
      if (entity.type === 'coral') {
        this._drawCoral(ctx, width, height, time, entity, ecosystem);
      } else {
        this._drawPlant(ctx, width, height, time, entity, ecosystem);
      }
    }

    this._drawFish(ctx, width, height, time, ecosystem);
    this._drawDecor(ctx, width, height, time);
    this._drawBubbles(ctx, width, height, time);
    this._drawFinalAtmosphere(ctx, width, height, light);

    ctx.restore();
  }

  _drawBackground(ctx, width, height, time, light) {
    const background = this.assets.background;
    if (background?.image) {
      const image = background.image;
      const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
      const drawWidth = image.naturalWidth * scale;
      const drawHeight = image.naturalHeight * scale;
      const x = (width - drawWidth) / 2;
      const y = (height - drawHeight) / 2;
      ctx.drawImage(image, x, y, drawWidth, drawHeight);
      return;
    }

    const gradient = ctx.createLinearGradient(0, 0, width * 0.2, height);
    gradient.addColorStop(0, '#2C7077');
    gradient.addColorStop(0.55, '#0E3A49');
    gradient.addColorStop(1, '#041923');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    const glow = ctx.createRadialGradient(width * 0.22, 0, 0, width * 0.22, 0, height * 0.7);
    glow.addColorStop(0, 'rgba(248,232,198,0.28)');
    glow.addColorStop(0.5, 'rgba(120,185,170,0.08)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  _drawAmbientLight(ctx, width, height, time, light) {
    const brightness = light.brightness;
    const ambient = { r: 0, g: 0, b: 0 };
    for (let i = 0; i < light.shares.length; i += 1) {
      ambient.r += COLOR_RGB[i].r * light.shares[i];
      ambient.g += COLOR_RGB[i].g * light.shares[i];
      ambient.b += COLOR_RGB[i].b * light.shares[i];
    }

    // Low light lets the deep blue of the water settle over the illustration.
    const dim = clamp((0.58 - brightness) / 0.58, 0, 1);
    if (dim > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(3, 19, 29, ${0.55 * dim})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // A broad soft-light wash makes the colour tendency felt in the water.
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    const wash = ctx.createRadialGradient(
      width * 0.28,
      height * 0.08,
      0,
      width * 0.28,
      height * 0.08,
      Math.max(width, height) * 0.94
    );
    const washAlpha = 0.18 + brightness * 0.18;
    wash.addColorStop(0, `rgba(${ambient.r}, ${ambient.g}, ${ambient.b}, ${washAlpha})`);
    wash.addColorStop(0.55, `rgba(${ambient.r}, ${ambient.g}, ${ambient.b}, ${washAlpha * 0.55})`);
    wash.addColorStop(1, `rgba(${ambient.r}, ${ambient.g}, ${ambient.b}, 0)`);
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // Slow, soft shafts: cut-paper light rather than procedural neon.
    const lightR = Math.round(ambient.r * 0.45 + 247 * 0.55);
    const lightG = Math.round(ambient.g * 0.45 + 233 * 0.55);
    const lightB = Math.round(ambient.b * 0.45 + 203 * 0.55);
    const beamOpacity = clamp(0.2 + brightness * 0.38, 0.16, 0.62);
    const motion = this.reducedMotion ? 0.15 : 1;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 4; i += 1) {
      const drift = Math.sin(time * 0.12 + i * 1.7) * width * 0.018 * motion;
      const topX = width * (0.03 + i * 0.17) + drift;
      const topWidth = width * (0.1 + i * 0.012);
      const bottomX = topX - width * (0.17 + i * 0.025);
      const bottomWidth = topWidth * (1.45 + i * 0.06);

      const beam = ctx.createLinearGradient(topX, -height * 0.05, bottomX, height * 0.86);
      beam.addColorStop(0, `rgba(${lightR}, ${lightG}, ${lightB}, ${0.26 * beamOpacity})`);
      beam.addColorStop(0.45, `rgba(${lightR}, ${lightG}, ${lightB}, ${0.1 * beamOpacity})`);
      beam.addColorStop(1, `rgba(${lightR}, ${lightG}, ${lightB}, 0)`);

      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(topX - topWidth / 2, -height * 0.06);
      ctx.lineTo(topX + topWidth / 2, -height * 0.06);
      ctx.lineTo(bottomX + bottomWidth / 2, height * 0.88);
      ctx.lineTo(bottomX - bottomWidth / 2, height * 0.88);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    if (brightness > 0.7) {
      const warmth = clamp((brightness - 0.7) / 0.3, 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const surface = ctx.createRadialGradient(
        width * 0.22,
        0,
        0,
        width * 0.22,
        0,
        height * 0.48
      );
      surface.addColorStop(0, `rgba(${lightR}, ${lightG}, ${lightB}, ${0.2 * warmth})`);
      surface.addColorStop(1, `rgba(${lightR}, ${lightG}, ${lightB}, 0)`);
      ctx.fillStyle = surface;
      ctx.fillRect(0, 0, width, height * 0.55);
      ctx.restore();
    }
  }

  _drawDust(ctx, width, height, time) {
    ctx.save();
    for (const mote of this.dust) {
      const progress = ((mote.y - time * mote.speed) % 1 + 1) % 1;
      const x = (mote.x + Math.sin(time * mote.drift + mote.phase) * mote.wobble) * width;
      const y = (progress * 0.9 + 0.05) * height;
      const twinkle = 0.65 + 0.35 * Math.sin(time * 0.55 + mote.phase * 2.1);
      ctx.fillStyle = `rgba(247, 231, 203, ${mote.alpha * twinkle})`;
      ctx.beginPath();
      ctx.arc(x, y, mote.radius, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawFinalAtmosphere(ctx, width, height, light) {
    // A nearly invisible cream lift when the environment is very bright.
    if (light.brightness > 0.78) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = `rgba(248, 235, 211, ${(light.brightness - 0.78) * 0.35})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  }

  _drawCoral(ctx, width, height, time, placement, ecosystem) {
    const coral = ecosystem.coral;
    const sprite = this.assets.sprite(placement.sprite);
    const image = sprite?.image;
    const displayWidth = width * placement.width;

    let drawWidth = displayWidth;
    let drawHeight = displayWidth * 1.3;
    if (image) {
      drawHeight = displayWidth * (image.naturalHeight / image.naturalWidth);
    } else if (sprite) {
      drawHeight = displayWidth * ((sprite.height || 760) / (sprite.width || 600));
    }

    const growthScale = 0.88 + coral.growth * 0.26;
    const healthScale = 0.94 + coral.health * 0.06;
    const phase = placement.phase ?? 0;
    const breathe = (placement.breathe ?? 0.012) * (this.reducedMotion ? 0.35 : 1);
    const pulse = Math.sin(time * 0.78 + phase);
    const sway = (placement.sway ?? 0.012) * Math.sin(time * 0.42 + phase * 1.3) * 0.7;
    const scaleX = growthScale * healthScale * (1 + breathe * pulse * 0.8);
    const scaleY = growthScale * healthScale * (1 - breathe * pulse * 0.55);

    ctx.save();
    ctx.translate(placement.x * width, placement.y * height);
    ctx.rotate(sway);
    ctx.scale(scaleX, scaleY);
    if ((placement.layer ?? 1) === 1) ctx.globalAlpha = 0.9;

    if (image) {
      if (coral.fluorescence > 0.015) {
        this._drawCoralGlow(ctx, drawWidth, drawHeight, coral, phase, time, placement);
      }
      const weathered = this._weatheredCoral(sprite, image, coral.health, placement.sprite);
      ctx.drawImage(weathered, -drawWidth / 2, -drawHeight, drawWidth, drawHeight);
    } else {
      this._drawFallbackCoral(ctx, drawWidth, drawHeight, coral);
    }
    ctx.restore();
  }

  _weatheredCoral(sprite, image, health, cacheKey) {
    if (health >= 0.72) return image;
    const bucket = Math.round(clamp(health, 0, 0.7) * 10) / 10;
    const key = `${cacheKey}:${bucket}`;
    const cached = this.tintCache.get(key);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const tintContext = canvas.getContext('2d');
    tintContext.drawImage(image, 0, 0);
    tintContext.globalCompositeOperation = 'source-atop';
    tintContext.fillStyle = `rgba(238, 224, 202, ${clamp((0.78 - bucket) / 0.78, 0, 1) * 0.48})`;
    tintContext.fillRect(0, 0, canvas.width, canvas.height);
    this.tintCache.set(key, canvas);
    return canvas;
  }

  _drawCoralGlow(ctx, width, height, coral, phase, time, placement) {
    const glow = clamp(coral.fluorescence * coral.health, 0, 1);
    if (glow <= 0.01) return;
    const pulse = this.reducedMotion ? 0.9 : 0.86 + 0.14 * Math.sin(time * 1.05 + phase);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = glow * pulse * 0.62;
    const centreY = -height * 0.58;
    const halo = ctx.createRadialGradient(0, centreY, 0, 0, centreY, width * 0.82);
    halo.addColorStop(0, 'rgba(255, 209, 160, 0.74)');
    halo.addColorStop(0.42, 'rgba(255, 181, 124, 0.28)');
    halo.addColorStop(1, 'rgba(255, 164, 112, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.ellipse(0, centreY, width * 0.9, height * 0.45, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  _drawFallbackCoral(ctx, width, height, coral) {
    ctx.save();
    ctx.strokeStyle = '#D46550';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const strokes = [
      [0, 0, -0.05, -0.3, 0.08, -0.62, 0.02, -0.94],
      [-0.1, -0.28, -0.38, -0.48, -0.34, -0.76, -0.46, -0.84],
      [0.12, -0.34, 0.35, -0.48, 0.34, -0.72, 0.43, -0.82]
    ];
    for (const points of strokes) {
      ctx.lineWidth = Math.max(4, width * 0.075);
      ctx.beginPath();
      ctx.moveTo(points[0] * width, points[1] * height);
      ctx.bezierCurveTo(
        points[2] * width,
        points[3] * height,
        points[4] * width,
        points[5] * height,
        points[6] * width,
        points[7] * height
      );
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(246, 212, 179, 0.8)';
    ctx.beginPath();
    ctx.arc(0.02 * width, -0.93 * height, width * 0.045, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  _drawPlant(ctx, width, height, time, placement, ecosystem) {
    const plant = ecosystem.plants.find((entry) => entry.id === placement.entity);
    const sprite = this.assets.sprite(placement.sprite);
    if (!plant || !sprite?.image) return;

    const image = sprite.image;
    const drawWidth = width * placement.width;
    const drawHeight = drawWidth * (image.naturalHeight / image.naturalWidth);
    const growthScale = 0.82 + plant.growth * 0.28;
    const phase = placement.phase ?? 0;
    const motion = this.reducedMotion ? 0.35 : 1;
    const sway = (placement.sway ?? 0.045) * Math.sin(time * 0.55 + phase) * motion;
    const secondary = Math.sin(time * 0.87 + phase * 0.7) * (this.reducedMotion ? 0.003 : 0.012);
    const scaleX = growthScale * (1 + secondary * 0.4);
    const scaleY = growthScale * (1 + secondary);

    ctx.save();
    ctx.translate(placement.x * width, placement.y * height);
    ctx.rotate(sway);
    ctx.scale(scaleX, scaleY);
    if ((placement.layer ?? 1) === 1) ctx.globalAlpha = 0.9;

    ctx.drawImage(image, -drawWidth / 2, -drawHeight, drawWidth, drawHeight);

    if (sprite.altImage) {
      ctx.globalAlpha *= clamp(plant.redness, 0, 1);
      ctx.drawImage(sprite.altImage, -drawWidth / 2, -drawHeight, drawWidth, drawHeight);
    }
    ctx.restore();
  }

  _drawFish(ctx, width, height, time, ecosystem) {
    const entries = this.assets.scene.fish || [];
    const pairs = ecosystem.fish
      .map((fish, index) => ({ fish, entry: entries[index] }))
      .filter((pair) => pair.entry)
      .sort((a, b) => a.fish.y - b.fish.y);

    for (const { fish, entry } of pairs) {
      const sprite = this.assets.sprite(entry.sprite);
      const drawWidth = width * entry.width;
      let drawHeight;
      if (sprite?.image) {
        drawHeight = drawWidth * (sprite.image.naturalHeight / sprite.image.naturalWidth);
      } else {
        drawHeight = drawWidth * 0.56;
      }

      const bob = Math.sin(time * 1.3 + fish.phase) * height * 0.0035;
      const swim = Math.sin(time * 2.7 + fish.phase * 1.7);
      const tilt =
        Math.atan2(fish.vy, Math.abs(fish.vx) + 0.003) *
        0.62 *
        fish.facing *
        (this.reducedMotion ? 0.55 : 1);
      const squashX = 1 + swim * (this.reducedMotion ? 0.005 : 0.018);
      const squashY = 1 - swim * (this.reducedMotion ? 0.004 : 0.012);

      ctx.save();
      ctx.translate(fish.x * width, fish.y * height + bob);
      ctx.rotate(tilt);
      ctx.scale(fish.facing * squashX, squashY);
      ctx.globalAlpha = clamp(0.82 + fish.vitality * 0.18, 0.82, 1);

      if (sprite?.image) {
        ctx.drawImage(sprite.image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
      } else {
        this._drawFallbackFish(ctx, drawWidth, drawHeight, fish);
      }
      ctx.restore();
    }
  }

  _drawFallbackFish(ctx, width, height, fish) {
    const colors = {
      ember: ['#DD7058', '#F0C39E'],
      moon: ['#1F5F78', '#69B8B5'],
      gold: ['#D6A24F', '#EDC987']
    };
    const [body, accent] = colors[fish.species] || colors.ember;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(-width * 0.42, 0);
    ctx.lineTo(-width * 0.62, -height * 0.3);
    ctx.lineTo(-width * 0.57, height * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 0, width * 0.38, height * 0.32, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#10252e';
    ctx.beginPath();
    ctx.arc(width * 0.22, -height * 0.05, Math.max(1.5, width * 0.022), 0, TAU);
    ctx.fill();
  }

  _drawDecor(ctx, width, height, time) {
    for (const placement of this.decor) {
      const sprite = this.assets.sprite(placement.sprite);
      if (!sprite?.image) continue;
      const image = sprite.image;
      const drawWidth = width * placement.width;
      const drawHeight = drawWidth * (image.naturalHeight / image.naturalWidth);
      let sway = 0;
      if ((placement.layer ?? 4) >= 4) {
        sway = Math.sin(time * 0.4 + (placement.phase ?? 0)) * 0.004;
      }
      ctx.save();
      ctx.translate(placement.x * width, placement.y * height);
      ctx.rotate(sway);
      ctx.drawImage(image, -drawWidth / 2, -drawHeight, drawWidth, drawHeight);
      ctx.restore();
    }
  }

  _drawBubbles(ctx, width, height, time) {
    ctx.save();
    for (const bubble of this.bubbles) {
      const progress = ((bubble.y - time * bubble.speed) % 1 + 1) % 1;
      const x =
        (bubble.x + Math.sin(time * 0.7 + bubble.phase) * bubble.wobble) * width;
      const y = (0.12 + progress * 0.68) * height;
      const fade = 0.18 + 0.22 * Math.sin(progress * Math.PI);
      ctx.strokeStyle = `rgba(247, 233, 208, ${fade})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, bubble.radius, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = `rgba(247, 233, 208, ${fade * 0.7})`;
      ctx.beginPath();
      ctx.arc(x, y, bubble.radius, -2.4, -1.45);
      ctx.stroke();
    }
    ctx.restore();
  }
}

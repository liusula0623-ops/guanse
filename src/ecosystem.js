import {
  COLOR_AFFINITY,
  COLOR_BY_ID,
  COLOR_IDS,
  ECOLOGY,
  ECOLOGY_START,
  FISH_SPECIES,
  LIGHT_PREFERENCES,
  PLANT_SPECIES,
  SIM_DEFAULT,
  STAGE
} from './config.js';
import { dominantColorIndex, sharesFromColor } from './perception.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smooth = (current, target, tau, dt) => current + (target - current) * (1 - Math.exp(-dt / tau));

export function brightnessComfort(brightness, preference) {
  const delta = brightness - preference.ideal;
  const sigma = delta < 0 ? preference.lowSigma : preference.highSigma;
  return Math.exp(-0.5 * (delta / sigma) ** 2);
}

export function colorAffinity(shares, table) {
  let total = 0;
  for (let i = 0; i < COLOR_IDS.length; i += 1) {
    total += shares[i] * table[COLOR_IDS[i]];
  }
  return total;
}

function lightComfort(light, preference, table, floor) {
  const lightFit = brightnessComfort(light.brightness, preference);
  const colorFit = colorAffinity(light.shares, table);
  return clamp(lightFit * (floor + (1 - floor) * colorFit), 0, 1);
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

const DEFAULT_PLANTS = Object.freeze([
  Object.freeze({ id: 'kelp', species: 'kelp' }),
  Object.freeze({ id: 'ribbon', species: 'ribbon' })
]);

export class Ecosystem {
  constructor({ plants = DEFAULT_PLANTS, fish = ['ember', 'moon', 'gold'], initialLight } = {}) {
    this.plants = plants.map((entry) => {
      const definition = typeof entry === 'string' ? { id: entry, species: entry } : entry;
      const spec = PLANT_SPECIES[definition.species];
      if (!spec) throw new RangeError(`Unknown plant species: ${definition.species}`);
      return {
        id: definition.id,
        species: definition.species,
        name: spec.name,
        canRedden: spec.canRedden,
        growthRate: spec.growthRate,
        health: spec.initialHealth,
        growth: spec.initialGrowth,
        redness: spec.initialRedness,
        comfort: 0,
        stress: 0
      };
    });

    this.fish = fish.map((entry, index) => {
      const speciesId = typeof entry === 'string' ? entry : entry.species;
      const spec = FISH_SPECIES[speciesId];
      if (!spec) throw new RangeError(`Unknown fish species: ${speciesId}`);
      return {
        id: `${speciesId}-${index}`,
        species: speciesId,
        name: spec.name,
        x: spec.initial.x,
        y: spec.initial.y,
        vx: spec.initial.vx,
        vy: spec.initial.vy,
        facing: spec.initial.vx >= 0 ? 1 : -1,
        facingTarget: spec.initial.vx >= 0 ? 1 : -1,
        phase: spec.phase + index * 0.73,
        comfort: 0,
        vitality: 0.82
      };
    });

    this.coral = {
      health: ECOLOGY_START.coral.health,
      growth: ECOLOGY_START.coral.growth,
      fluorescence: ECOLOGY_START.coral.fluorescence,
      comfort: 0,
      stress: 0
    };

    this.oxygen = ECOLOGY_START.oxygen;
    this.resources = ECOLOGY_START.resources;
    this.balance = 0;
    this.time = 0;
    this.schoolAnchor = { x: 0.5, y: 0.45 };
    this.light = initialLight || {
      brightness: SIM_DEFAULT.brightness,
      shares: sharesFromColor(SIM_DEFAULT.colorId)
    };

    this._applyComfort(this.light);
    this.balance = this._computeBalance();
  }

  _plantHealth() {
    return mean(this.plants.map((plant) => plant.health));
  }

  _plantComfort() {
    return mean(this.plants.map((plant) => plant.comfort));
  }

  _fishVitality() {
    return mean(this.fish.map((fish) => fish.vitality));
  }

  _fishComfort() {
    return mean(this.fish.map((fish) => fish.comfort));
  }

  _fishLoad() {
    const load = this.fish.reduce((sum, fish) => sum + (0.45 + 0.55 * fish.vitality), 0);
    return load / 3;
  }

  _applyComfort(light) {
    this.coral.comfort = lightComfort(light, LIGHT_PREFERENCES.coral, COLOR_AFFINITY.coral, 0.45);

    for (const plant of this.plants) {
      plant.comfort = lightComfort(light, LIGHT_PREFERENCES.plants, COLOR_AFFINITY.plants, 0.45);
    }

    for (const fish of this.fish) {
      const spec = FISH_SPECIES[fish.species];
      fish.comfort = lightComfort(
        light,
        LIGHT_PREFERENCES.fish[fish.species],
        COLOR_AFFINITY.fish[fish.species],
        0.35
      );
      fish.depth = spec.depth;
      fish.speed = spec.speed;
      fish.school = spec.school;
    }
  }

  _updateCoral(dt, light) {
    const coral = this.coral;
    const e = ECOLOGY.coral;

    const coolLight =
      light.shares[COLOR_BY_ID.cyan.index] * 0.85 + light.shares[COLOR_BY_ID.blue.index];
    const fluorescenceTarget = clamp(0.1 + 0.82 * coolLight + 0.12 * light.brightness, 0, 1);
    coral.fluorescence = smooth(coral.fluorescence, fluorescenceTarget, e.fluorescenceTau, dt);

    if (coral.comfort < e.comfortStress) {
      coral.stress += dt;
      if (coral.stress > e.stressDelay) {
        const severity = clamp((e.comfortStress - coral.comfort) / e.comfortStress, 0, 1);
        coral.health -= dt * (e.healthDecayBase + e.healthDecaySeverity * severity);
      }
    } else {
      coral.stress = Math.max(0, coral.stress - dt * e.stressDecay);
      if (coral.comfort > e.comfortRecover && this.oxygen > e.stressThreshold) {
        coral.health +=
          dt * e.healthRecover * clamp((coral.comfort - 0.4) / 0.6, 0, 1);
      }
    }

    if (this.oxygen < e.stressThreshold) {
      coral.health -= dt * 0.0011;
    }

    if (coral.comfort > e.comfortGrowth && this.oxygen > e.stressThreshold) {
      const comfortFactor = clamp((coral.comfort - 0.5) / 0.5, 0, 1);
      coral.growth +=
        dt * e.growthRate * comfortFactor * (0.55 + 0.45 * coral.health);
    }

    coral.health = clamp(coral.health, e.healthMin, 1);
    coral.growth = clamp(coral.growth, 0.03, 1);
  }

  _updatePlant(plant, dt, light) {
    const e = ECOLOGY.plants;
    const oxygen = this.oxygen;

    if (plant.canRedden) {
      const warmLight =
        light.shares[COLOR_BY_ID.red.index] * 1.0 +
        light.shares[COLOR_BY_ID.orange.index] * 0.9 +
        light.shares[COLOR_BY_ID.yellow.index] * 0.75;
      const lightFactor = clamp((light.brightness - 0.28) / 0.55, 0, 1);
      const rednessTarget = clamp(warmLight * 1.15 * lightFactor, 0, 0.92);
      plant.redness = smooth(plant.redness, rednessTarget, e.rednessTau, dt);
    } else {
      plant.redness = 0;
    }

    if (plant.comfort < e.comfortStress) {
      plant.stress += dt;
      if (plant.stress > e.stressDelay) {
        const severity = clamp((e.comfortStress - plant.comfort) / e.comfortStress, 0, 1);
        plant.health -= dt * (e.healthDecayBase + e.healthDecaySeverity * severity);
      }
    } else {
      plant.stress = Math.max(0, plant.stress - dt * e.stressDecay);
      if (plant.comfort > e.comfortRecover && oxygen > e.stressThreshold) {
        plant.health +=
          dt * e.healthRecover * clamp((plant.comfort - 0.35) / 0.65, 0, 1);
      }
    }

    if (oxygen < e.stressThreshold) {
      plant.health -= dt * 0.001;
    }

    if (plant.comfort > e.comfortGrowth && oxygen > e.stressThreshold) {
      const comfortFactor = clamp((plant.comfort - 0.45) / 0.55, 0, 1);
      plant.growth +=
        dt * plant.growthRate * comfortFactor * (0.5 + 0.5 * plant.health);
    }

    plant.health = clamp(plant.health, e.healthMin, 1);
    plant.growth = clamp(plant.growth, 0.03, 1);
    plant.stress = Math.min(plant.stress, 60);
  }

  _updateOxygen(dt, light) {
    const e = ECOLOGY.oxygen;
    const photo =
      this._plantHealth() *
      (0.02 + 0.98 * light.brightness) *
      (0.7 + 0.3 * this._plantComfort());
    const target = clamp(
      e.base +
        e.plantGain * photo +
        e.coralGain * this.coral.health -
        e.fishPenalty * this._fishLoad(),
      0.1,
      0.97
    );
    this.oxygen = smooth(this.oxygen, target, e.tau, dt);
    this.oxygen = clamp(this.oxygen, 0.05, 1);
  }

  _updateResources(dt) {
    const e = ECOLOGY.resources;
    const target = clamp(
      e.base +
        e.plantGain * this._plantHealth() * (0.35 + 0.65 * this._plantComfort()) +
        e.coralGain * this.coral.health -
        e.fishPenalty * this._fishLoad(),
      0.1,
      0.95
    );
    this.resources = smooth(this.resources, target, e.tau, dt);
    this.resources = clamp(this.resources, 0.05, 1);
  }

  _updateFish(dt) {
    const e = ECOLOGY.fish;
    for (const fish of this.fish) {
      const target = clamp(
        0.2 +
          0.55 * fish.comfort +
          e.oxygenWeight * this.oxygen +
          e.resourceWeight * this.resources -
          0.06,
        0.05,
        1
      );
      fish.vitality = smooth(fish.vitality, target, e.vitalityTau, dt);
      fish.vitality = clamp(fish.vitality, 0.05, 1);
    }
  }

  _updateFishMovement(dt) {
    if (!this.fish.length) return;

    // A shared, slowly wandering point of interest. Comfortable fish follow it
    // and gather; uncomfortable fish fall back toward their own layer and spread.
    const anchorTargetX = 0.5 + 0.2 * Math.sin(this.time * 0.11 + 0.4);
    const anchorTargetY = 0.45 + 0.06 * Math.sin(this.time * 0.17 + 1.1);
    const anchorBlend = 1 - Math.exp(-dt * 0.22);
    this.schoolAnchor.x += (anchorTargetX - this.schoolAnchor.x) * anchorBlend;
    this.schoolAnchor.y += (anchorTargetY - this.schoolAnchor.y) * anchorBlend;
    const anchor = this.schoolAnchor;

    for (const fish of this.fish) {
      const spec = FISH_SPECIES[fish.species];
      const comfort = fish.comfort;
      const energy = 0.5 + 0.5 * fish.vitality;
      const activity = clamp(0.32 + 0.68 * comfort * energy, 0.22, 1);
      const school = spec.school * (0.15 + 0.85 * comfort);
      const time = this.time;
      const phase = fish.phase;

      let dx = 0;
      let dy = 0;

      // Slow, layered drift: two asynchronous oscillations rather than random numbers.
      // Comfortable fish wander less and drift together; uneasy fish explore more widely.
      const driftX =
        Math.sin(time * 0.37 + phase) * 0.8 + Math.sin(time * 0.19 + phase * 1.7) * 0.5;
      const driftY =
        Math.cos(time * 0.31 + phase * 1.1) * 0.55 + Math.sin(time * 0.23 + phase * 0.6) * 0.35;
      const wanderScale = 1 - 0.78 * clamp(comfort, 0, 1);
      dx += driftX * (0.55 + 0.45 * activity) * wanderScale;
      dy += driftY * 0.42 * wanderScale;

      // Preferred layer; uncomfortable fish fall back toward their own depth.
      const layer =
        anchor.y +
        (spec.depth - 0.46) * (1 - 0.78 * comfort) +
        (1 - comfort) * 0.08 +
        Math.sin(time * 0.21 + phase) * 0.035;
      dy += (layer - fish.y) * (1.6 - 1.0 * comfort);

      // Schooling / gathering when the light suits this fish.
      dx += (anchor.x - fish.x) * 2.4 * school;
      dy += (anchor.y - fish.y) * 1.5 * school;

      // Separation; stressed fish keep more distance, which spreads the group.
      const separationRadius = 0.18 + (1 - comfort) * 0.07;
      for (const other of this.fish) {
        if (other === fish) continue;
        const ox = fish.x - other.x;
        const oy = fish.y - other.y;
        const distance = Math.hypot(ox, oy);
        if (distance > 0.0001 && distance < separationRadius) {
          const push =
            (1 - distance / separationRadius) * (1.1 - 0.3 * comfort) * 1.35;
          dx += (ox / distance) * push;
          dy += (oy / distance) * push * 0.8;
        }
      }

      // Soft walls around the water region, below the surface and above the HUD.
      const marginX = 0.1;
      if (fish.x < marginX) dx += (marginX - fish.x) * 9;
      if (fish.x > 1 - marginX) dx += (1 - marginX - fish.x) * 9;
      if (fish.y < STAGE.fishYMin) dy += (STAGE.fishYMin - fish.y) * 11;
      if (fish.y > STAGE.fishYMax) dy += (STAGE.fishYMax - fish.y) * 11;

      const magnitude = Math.hypot(dx, dy) || 1;
      const targetSpeed = spec.speed * (0.55 + 0.7 * activity);
      const desiredVx = (dx / magnitude) * targetSpeed;
      const desiredVy = (dy / magnitude) * targetSpeed * 0.62;
      const turn = 1 - Math.exp(-dt * 1.7);

      fish.vx += (desiredVx - fish.vx) * turn;
      fish.vy += (desiredVy - fish.vy) * turn;
      fish.x = clamp(fish.x + fish.vx * dt, STAGE.fishXMin, STAGE.fishXMax);
      fish.y = clamp(fish.y + fish.vy * dt, STAGE.fishYMin, STAGE.fishYMax);

      if (Math.abs(fish.vx) > 0.0015) {
        fish.facingTarget = fish.vx >= 0 ? 1 : -1;
      }
      fish.facing += (fish.facingTarget - fish.facing) * (1 - Math.exp(-dt * 3.6));
    }

    // Keep a small personal space so fish never draw directly on top of each other.
    const minimumDistance = 0.14;
    for (let i = 0; i < this.fish.length; i += 1) {
      for (let j = i + 1; j < this.fish.length; j += 1) {
        const a = this.fish[i];
        const b = this.fish[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distance = Math.hypot(dx, dy);
        if (distance < minimumDistance) {
          if (distance < 0.0001) {
            dx = j - i;
            dy = 0.01;
            distance = Math.hypot(dx, dy);
          }
          const correction = (minimumDistance - distance) * 0.5;
          const nx = dx / distance;
          const ny = dy / distance;
          a.x = clamp(a.x - nx * correction, STAGE.fishXMin, STAGE.fishXMax);
          a.y = clamp(a.y - ny * correction, STAGE.fishYMin, STAGE.fishYMax);
          b.x = clamp(b.x + nx * correction, STAGE.fishXMin, STAGE.fishXMax);
          b.y = clamp(b.y + ny * correction, STAGE.fishYMin, STAGE.fishYMax);
        }
      }
    }
  }

  _computeBalance() {
    const w = ECOLOGY.balance;
    return clamp(
      w.coral * this.coral.health +
        w.plant * this._plantHealth() +
        w.oxygen * this.oxygen +
        w.fish * this._fishVitality() +
        w.resources * this.resources,
      0,
      1
    );
  }

  update(dt, light) {
    const step = clamp(dt, 0, 0.12);
    if (step <= 0) return;
    this.light = light;
    this._applyComfort(light);

    this._updateCoral(step, light);
    for (const plant of this.plants) {
      this._updatePlant(plant, step, light);
    }
    this._updateOxygen(step, light);
    this._updateResources(step);
    this._updateFish(step);
    this._updateFishMovement(step);
    this.balance = this._computeBalance();
    this.time += step;
  }

  summary() {
    return {
      coral: Math.round(this.coral.health * 100),
      plant: Math.round(this._plantHealth() * 100),
      oxygen: Math.round(this.oxygen * 100),
      balance: Math.round(this.balance * 100)
    };
  }

  careTip(mode = 'camera') {
    const dominant = COLOR_IDS[dominantColorIndex(this.light.shares)];
    const warm =
      this.light.shares[COLOR_BY_ID.red.index] +
      this.light.shares[COLOR_BY_ID.orange.index] +
      this.light.shares[COLOR_BY_ID.yellow.index];
    const cool = this.light.shares[COLOR_BY_ID.cyan.index] + this.light.shares[COLOR_BY_ID.blue.index];
    const green = this.light.shares[COLOR_BY_ID.green.index];

    if (this.oxygen < 0.42) return '水里氧气不足，鱼群慢了下来。';
    if (this.coral.stress > 3 && this.coral.comfort < 0.42) {
      return '珊瑚有些紧张，试试更柔和的光。';
    }
    if (this._plantComfort() < 0.38) return '水草在等待更合适的光。';
    if (this.balance < 0.48) return '生态有点失衡，让光线更均衡些。';
    if (this.light.brightness < 0.28) return '光线太暗，水草的生长慢了下来。';
    if (this.light.brightness > 0.88) return '光线太强，珊瑚会慢慢褪色。';
    if (warm > 0.55 && this.light.brightness > 0.48) return '暖光正好，珊瑚在慢慢舒展。';
    if (cool > 0.55) return '冷光里，月雾鱼安心，珊瑚亮起微光。';
    if (green > 0.5) return '水草喜欢这样的光，叶片正在舒展。';
    if (mode === 'sim') return '模拟光下，花园仍在慢慢生长。';
    if (dominant === 'white') return '光线正好，鱼群在花园里巡游。';
    return '慢慢移动手机，给花园找一束新的光。';
  }
}

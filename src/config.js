/**
 * LIGHT AQUARIUM — shared tuning, palette and species data.
 * Recognition is RGB / brightness based, not spectral measurement.
 */

export const COLORS = Object.freeze([
  { id: 'red', short: '红', name: '红色', swatch: '#EF6A5D' },
  { id: 'orange', short: '橙', name: '橙色', swatch: '#EF9956' },
  { id: 'yellow', short: '黄', name: '黄色', swatch: '#EBC96B' },
  { id: 'green', short: '绿', name: '绿色', swatch: '#6FA888' },
  { id: 'cyan', short: '青', name: '青色', swatch: '#62B5B0' },
  { id: 'blue', short: '蓝', name: '蓝色', swatch: '#4E82A3' },
  { id: 'white', short: '白', name: '白色', swatch: '#F3E8D4' }
]);

export const COLOR_IDS = Object.freeze(COLORS.map((color) => color.id));
export const COLOR_BY_ID = Object.freeze(
  Object.fromEntries(COLORS.map((color, index) => [color.id, { ...color, index }]))
);

export const SENSOR = Object.freeze({
  sampleIntervalMs: 180,
  sampleWidth: 128,
  cameraAlpha: 0.12,
  simulationAlpha: 0.2,
  // Below this saturation a pixel reads as a neutral / white light tendency.
  whiteSaturation: 0.16,
  // Very dark saturated pixels have unstable hue, so they join the neutral bucket.
  minimumValueForHue: 0.08
});

export const SIM_DEFAULT = Object.freeze({ brightness: 0.62, colorId: 'white' });

/**
 * How much each light colour tendency suits each form of life.
 * Order is arbitrary: lookups are by colour id.
 */
export const COLOR_AFFINITY = Object.freeze({
  coral: Object.freeze({
    red: 0.95, orange: 1.0, yellow: 0.9, green: 0.45, cyan: 0.3, blue: 0.18, white: 0.82
  }),
  plants: Object.freeze({
    red: 0.25, orange: 0.4, yellow: 0.7, green: 1.0, cyan: 0.85, blue: 0.55, white: 0.85
  }),
  fish: Object.freeze({
    ember: Object.freeze({
      red: 0.95, orange: 1.0, yellow: 0.82, green: 0.45, cyan: 0.28, blue: 0.2, white: 0.62
    }),
    moon: Object.freeze({
      red: 0.22, orange: 0.28, yellow: 0.42, green: 0.62, cyan: 0.95, blue: 1.0, white: 0.9
    }),
    gold: Object.freeze({
      red: 0.6, orange: 0.78, yellow: 1.0, green: 0.82, cyan: 0.52, blue: 0.35, white: 0.78
    })
  })
});

/**
 * Bell-shaped brightness response with separate dark-side / bright-side widths.
 */
export const LIGHT_PREFERENCES = Object.freeze({
  coral: Object.freeze({ ideal: 0.63, lowSigma: 0.28, highSigma: 0.18 }),
  plants: Object.freeze({ ideal: 0.56, lowSigma: 0.3, highSigma: 0.22 }),
  fish: Object.freeze({
    ember: Object.freeze({ ideal: 0.66, lowSigma: 0.3, highSigma: 0.18 }),
    moon: Object.freeze({ ideal: 0.4, lowSigma: 0.26, highSigma: 0.3 }),
    gold: Object.freeze({ ideal: 0.55, lowSigma: 0.3, highSigma: 0.22 })
  })
});

export const PLANT_SPECIES = Object.freeze({
  kelp: Object.freeze({
    name: '长叶藻',
    english: 'Kelp',
    initialHealth: 0.78,
    initialGrowth: 0.38,
    growthRate: 0.0075,
    canRedden: false,
    initialRedness: 0,
    description: '喜欢清凉的绿光与青绿光。'
  }),
  ribbon: Object.freeze({
    name: '绸带草',
    english: 'Ribbon Grass',
    initialHealth: 0.8,
    initialGrowth: 0.3,
    growthRate: 0.0085,
    canRedden: true,
    initialRedness: 0.12,
    description: '在持续的暖光下会慢慢由绿转红。'
  })
});

export const FISH_SPECIES = Object.freeze({
  ember: Object.freeze({
    name: '余晖鱼',
    english: 'Ember',
    initial: Object.freeze({ x: 0.27, y: 0.4, vx: 0.016, vy: -0.002 }),
    depth: 0.37,
    speed: 0.058,
    school: 0.8,
    phase: 0.4,
    description: '偏爱明亮温暖的光，红光下最活跃。'
  }),
  moon: Object.freeze({
    name: '月雾鱼',
    english: 'Moon',
    initial: Object.freeze({ x: 0.66, y: 0.47, vx: -0.013, vy: 0.002 }),
    depth: 0.46,
    speed: 0.046,
    school: 0.55,
    phase: 2.6,
    description: '偏爱偏暗的冷光，蓝光里会靠拢成群。'
  }),
  gold: Object.freeze({
    name: '金线鱼',
    english: 'Gold',
    initial: Object.freeze({ x: 0.44, y: 0.57, vx: 0.012, vy: -0.001 }),
    depth: 0.54,
    speed: 0.052,
    school: 0.9,
    phase: 4.2,
    description: '喜欢柔和的黄绿光，习惯成群巡游。'
  })
});

/**
 * Deliberately slow ecology. All rates are per second and all timers are in seconds.
 * Phenotype delays (colour, fluorescence, health) are what keep changes gradual.
 */
export const ECOLOGY = Object.freeze({
  coral: Object.freeze({
    comfortGrowth: 0.64,
    comfortRecover: 0.58,
    comfortStress: 0.42,
    stressDelay: 5,
    stressDecay: 1.8,
    stressThreshold: 0.32,
    healthRecover: 0.0028,
    healthDecayBase: 0.0014,
    healthDecaySeverity: 0.0075,
    growthRate: 0.0068,
    fluorescenceTau: 4.8,
    healthMin: 0.05
  }),
  plants: Object.freeze({
    comfortGrowth: 0.6,
    comfortRecover: 0.55,
    comfortStress: 0.4,
    stressDelay: 4,
    stressDecay: 2,
    stressThreshold: 0.3,
    healthRecover: 0.0034,
    healthDecayBase: 0.0013,
    healthDecaySeverity: 0.0065,
    growthRate: 0.008,
    rednessTau: 9,
    healthMin: 0.05
  }),
  fish: Object.freeze({
    vitalityTau: 7,
    oxygenWeight: 0.22,
    resourceWeight: 0.12
  }),
  oxygen: Object.freeze({
    base: 0.42,
    plantGain: 0.5,
    coralGain: 0.04,
    fishPenalty: 0.07,
    tau: 26,
    lowThreshold: 0.34
  }),
  resources: Object.freeze({
    base: 0.32,
    plantGain: 0.5,
    coralGain: 0.08,
    fishPenalty: 0.11,
    tau: 30
  }),
  balance: Object.freeze({
    coral: 0.28,
    plant: 0.27,
    oxygen: 0.2,
    fish: 0.15,
    resources: 0.1
  })
});

export const ECOLOGY_START = Object.freeze({
  coral: Object.freeze({ health: 0.82, growth: 0.35, fluorescence: 0.34 }),
  oxygen: 0.68,
  resources: 0.64
});

export const STAGE = Object.freeze({
  maxWidth: 480,
  refWidth: 390,
  fishYMin: 0.18,
  fishYMax: 0.67,
  fishXMin: 0.07,
  fishXMax: 0.93
});

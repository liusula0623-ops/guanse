import test from 'node:test';
import assert from 'node:assert/strict';

import { Ecosystem } from '../src/ecosystem.js';
import { sharesFromColor } from '../src/perception.js';
import { STAGE } from '../src/config.js';

const lightFor = (brightness, colorId) => ({
  brightness,
  shares: sharesFromColor(colorId)
});

function simulate(ecosystem, light, seconds, step = 0.1) {
  const count = Math.round(seconds / step);
  for (let i = 0; i < count; i += 1) {
    ecosystem.update(step, light);
  }
  return ecosystem;
}

test('an ecosystem starts with valid state and an understandable summary', () => {
  const ecosystem = new Ecosystem();
  const summary = ecosystem.summary();

  for (const value of Object.values(summary)) {
    assert.ok(Number.isInteger(value));
    assert.ok(value >= 0 && value <= 100, `${value} should be a percentage`);
  }
  assert.equal(ecosystem.fish.length, 3);
  assert.deepEqual(ecosystem.plants.map((plant) => plant.id), ['kelp', 'ribbon']);
  assert.deepEqual(ecosystem.fish.map((fish) => fish.species), ['ember', 'moon', 'gold']);
  assert.ok(ecosystem.oxygen > 0.5);
  assert.ok(ecosystem.balance > 0.6);
});

test('suitable neutral light grows coral and plants slowly over time', () => {
  const ecosystem = new Ecosystem();
  const light = lightFor(0.62, 'white');
  const coralGrowth = ecosystem.coral.growth;
  const kelpGrowth = ecosystem.plants[0].growth;

  ecosystem.update(0.1, light);
  assert.ok(ecosystem.coral.growth - coralGrowth < 0.005, 'growth must not jump');

  simulate(ecosystem, light, 60);
  assert.ok(ecosystem.coral.growth > coralGrowth + 0.15);
  assert.ok(ecosystem.plants[0].growth > kelpGrowth + 0.15);
  assert.ok(ecosystem.coral.health >= 0.82);
  assert.ok(ecosystem.balance > 0.7);
});

test('cool light raises coral fluorescence gradually', () => {
  const ecosystem = new Ecosystem();
  const blue = lightFor(0.55, 'blue');
  const before = ecosystem.coral.fluorescence;

  ecosystem.update(0.1, blue);
  assert.ok(ecosystem.coral.fluorescence > before);
  assert.ok(ecosystem.coral.fluorescence < 0.45, 'fluorescence cannot jump to its target');

  simulate(ecosystem, blue, 20);
  assert.ok(ecosystem.coral.fluorescence > 0.85);
});

test('coral health only falls after light has been unsuitable for a while', () => {
  const ecosystem = new Ecosystem();
  const dark = lightFor(0.15, 'white');
  const initialHealth = ecosystem.coral.health;

  simulate(ecosystem, dark, 4);
  assert.equal(ecosystem.coral.health, initialHealth, 'health must not fall immediately');
  assert.ok(ecosystem.coral.stress > 2);

  simulate(ecosystem, dark, 26);
  assert.ok(ecosystem.coral.health < initialHealth - 0.1);
  assert.ok(ecosystem.oxygen < 0.66);
  assert.ok(ecosystem.balance < 0.75);
});

test('too-bright light also becomes unsuitable after a delay', () => {
  const ecosystem = new Ecosystem();
  const bright = lightFor(0.92, 'white');
  const initialHealth = ecosystem.coral.health;

  simulate(ecosystem, bright, 30);
  assert.ok(ecosystem.coral.health < initialHealth - 0.08);
  assert.ok(ecosystem.plants[1].health < 0.8);
});

test('warm light slowly turns the ribbon grass red while kelp stays green', () => {
  const ecosystem = new Ecosystem();
  const red = lightFor(0.65, 'red');
  const initialRedness = ecosystem.plants[1].redness;

  ecosystem.update(0.1, red);
  assert.ok(ecosystem.plants[1].redness > initialRedness);
  assert.ok(ecosystem.plants[1].redness < initialRedness + 0.03, 'colour change must be gradual');
  assert.ok(ecosystem.plants[0].redness <= initialRedness + 0.03);

  simulate(ecosystem, red, 25);
  assert.ok(ecosystem.plants[1].redness > 0.55);
  assert.ok(ecosystem.plants[0].redness === 0);
});

test('fish species have clearly different light preferences', () => {
  const blue = lightFor(0.55, 'blue');
  const red = lightFor(0.65, 'red');
  const blueEco = new Ecosystem({ initialLight: blue });
  const redEco = new Ecosystem({ initialLight: red });

  const comfort = (ecosystem, species) =>
    ecosystem.fish.find((fish) => fish.species === species).comfort;

  assert.ok(comfort(blueEco, 'moon') > comfort(blueEco, 'ember') + 0.2);
  assert.ok(comfort(blueEco, 'moon') > 0.75);
  assert.ok(comfort(redEco, 'ember') > comfort(redEco, 'moon') + 0.3);
  assert.ok(comfort(redEco, 'ember') > 0.85);
});

test('fish consume oxygen and resources while plants and coral regenerate them', () => {
  const light = lightFor(0.62, 'white');
  const withFish = simulate(new Ecosystem(), light, 30);
  const withoutFish = simulate(new Ecosystem({ fish: [] }), light, 30);

  assert.ok(withFish.oxygen < withoutFish.oxygen - 0.02);
  assert.ok(withFish.resources < withoutFish.resources - 0.03);
  assert.ok(withFish.fish.every((fish) => fish.vitality > 0.55));
});

test('fish move, turn and stay inside the water column', () => {
  const ecosystem = new Ecosystem();
  const light = lightFor(0.62, 'white');
  const initial = ecosystem.fish.map((fish) => ({ x: fish.x, y: fish.y }));

  simulate(ecosystem, light, 60);

  let moved = 0;
  ecosystem.fish.forEach((fish, index) => {
    assert.ok(Number.isFinite(fish.x) && Number.isFinite(fish.y));
    assert.ok(fish.x >= STAGE.fishXMin && fish.x <= STAGE.fishXMax);
    assert.ok(fish.y >= STAGE.fishYMin && fish.y <= STAGE.fishYMax);
    assert.ok(fish.facing >= -1 && fish.facing <= 1);
    if (Math.hypot(fish.x - initial[index].x, fish.y - initial[index].y) > 0.1) moved += 1;
  });
  assert.ok(moved >= 2, 'fish should visibly explore the water');
});

test('care tips reflect urgency before ambient narration', () => {
  const healthy = simulate(new Ecosystem(), lightFor(0.62, 'white'), 20);
  assert.match(healthy.careTip('camera'), /光|鱼|水草|珊瑚/);

  const stressed = simulate(new Ecosystem(), lightFor(0.15, 'white'), 60);
  assert.match(stressed.careTip('camera'), /珊瑚|氧气|水草|失衡/);
});

test('unknown species are rejected instead of silently producing a broken garden', () => {
  assert.throws(() => new Ecosystem({ fish: ['kraken'] }), RangeError);
  assert.throws(() => new Ecosystem({ plants: [{ id: 'x', species: 'crystal' }] }), RangeError);
});

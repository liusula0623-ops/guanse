import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const svgDir = path.join(projectRoot, 'assets', 'source', 'svg');
const outDir = path.join(projectRoot, 'assets', 'source', 'rendered');

const jobs = [
  ['background_reef.svg', 'background_reef.png'],
  ['coral_branch.svg', 'coral_branch.png'],
  ['coral_fan.svg', 'coral_fan.png'],
  ['plant_kelp.svg', 'plant_kelp.png'],
  ['plant_ribbon_green.svg', 'plant_ribbon_green.png'],
  ['plant_ribbon_red.svg', 'plant_ribbon_red.png'],
  ['fish_ember.svg', 'fish_ember.png'],
  ['fish_moon.svg', 'fish_moon.png'],
  ['fish_gold.svg', 'fish_gold.png'],
  ['rock_left.svg', 'rock_left.png'],
  ['rock_right.svg', 'rock_right.png'],
  ['shell_spiral.svg', 'shell_spiral.png'],
  ['starfish.svg', 'starfish.png']
];

await mkdir(outDir, { recursive: true });

for (const [source, target] of jobs) {
  const svgPath = path.join(svgDir, source);
  const targetPath = path.join(outDir, target);
  const svg = await readFile(svgPath, 'utf8');
  const resvg = new Resvg(svg, { fitTo: { mode: 'original' }, background: 'rgba(0,0,0,0)' });
  const png = resvg.render().asPng();
  await writeFile(targetPath, png);
  console.log(`${source} -> source/rendered/${target} (${png.length} bytes)`);
}

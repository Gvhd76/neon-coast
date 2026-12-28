// The game's own model over the photographs it was measured from, seen by the same cameras (found by camfit.py):
//   node tools/cars/inspect/compare.mjs name model '#color' out.jpg photo_a.png photo_b.png
// Rows per photograph: the photograph, the model, the model's outline drawn on the photograph.
// (The photographs are not part of the repository; VEHICLE_PROGRESS.md says where they come from.)
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { room, save } from './inspect.mjs';

const [name, model, color, out, ...photos] = process.argv.slice(2);
const { cams } = JSON.parse(readFileSync(new URL(`../refs/${name}_cams.json`, import.meta.url)));
const size = (f) => execFileSync('identify', ['-format', '%w %h', f]).toString().split(' ').map(Number);

/** Rotation matrix of a rotation vector (rows: right, down, depth). */
function rot([x, y, z]) {
  const t = Math.hypot(x, y, z);
  const [a, b, c] = [x / t, y / t, z / t];
  const C = Math.cos(t);
  const S = Math.sin(t);
  const k = 1 - C;
  return [[C + a * a * k, a * b * k - c * S, a * c * k + b * S], [a * b * k + c * S, C + b * b * k, b * c * k - a * S], [a * c * k - b * S, b * c * k + a * S, C + c * c * k]];
}

const { page, close } = await room(950, 500);
await page.evaluate((a) => show(...a), [model, color, 0]);
const made = [];
for (const [i, key] of Object.keys(cams).entries()) {
  const c = cams[key];
  const [w, h] = size(photos[i]);
  const q = w / 1900; // (the cameras were found on pictures 1900 wide)
  const M = rot(c.slice(0, 3));
  const cam = { eye: c.slice(3, 6), right: M[0], up: M[1].map((v) => -v), back: M[2].map((v) => -v), f: Math.exp(c[6]) * q, cx: c[7] * q, cy: c[8] * q, w, h };
  const [r, m, o] = ['r', 'm', 'o'].map((k) => `${out}.${key}${k}.png`);
  save(r, await page.evaluate((x) => photo(x, false), cam));
  save(m, await page.evaluate((x) => photo(x, true), cam));
  execFileSync('convert', [photos[i], '(', m, '-colorspace', 'gray', '-threshold', '50%', '-morphology', 'EdgeOut', 'Disk:1.2', '-transparent', 'black', '-fill', '#ff2a2a', '-opaque', 'white', ')', '-composite', o]);
  made.push(photos[i], r, o);
}
await close();
execFileSync('montage', [...made, '-tile', '3x', '-geometry', '950x+4+4', '-quality', '90', out]);
for (const f of made) if (f.startsWith(out)) rmSync(f);

// Renders the PWA icons (the name of the game over Tehran at sunset) with a headless browser.
import { createRequire } from 'node:module';
// Playwright is resolved like require() does (global install / NODE_PATH or a local install).
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GAME } from '../src/config/names.js';

const root = new URL('..', import.meta.url).pathname;
const outDir = join(root, 'public/icons');
mkdirSync(outDir, { recursive: true });

const font = readFileSync(join(root, 'node_modules/@fontsource/vazirmatn/files/vazirmatn-arabic-900-normal.woff2')).toString('base64');

const draw = `
function icon(size, maskable) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.scale(size / 512, size / 512);
  if (!maskable) { g.beginPath(); g.roundRect(0, 0, 512, 512, 112); g.clip(); }
  // Sky.
  const sky = g.createLinearGradient(0, 0, 0, 400);
  sky.addColorStop(0, '#1b0f3d');
  sky.addColorStop(0.5, '#8f2a8a');
  sky.addColorStop(0.95, '#ff7a5c');
  g.fillStyle = sky;
  g.fillRect(0, 0, 512, 512);
  // (Launchers cut the edges of the maskable one: everything that matters stays in the middle.)
  if (maskable) { g.translate(256, 256); g.scale(0.8, 0.8); g.translate(-256, -256); }
  // The sun behind the tower.
  const sun = g.createLinearGradient(0, 90, 0, 330);
  sun.addColorStop(0, '#ffe066');
  sun.addColorStop(1, '#ff3d8b');
  g.fillStyle = sun;
  g.beginPath(); g.arc(256, 205, 122, 0, Math.PI * 2); g.fill();
  const shape = (color, pts) => { g.fillStyle = color; g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.fill(); };
  // The Alborz with snow on it.
  shape('#5b2f7d', [[-80, 330], [30, 222], [78, 256], [150, 196], [214, 262], [262, 238], [330, 280], [408, 202], [470, 252], [592, 330], [592, 640], [-80, 640]]);
  shape('#ffe9f0', [[150, 196], [122, 219], [140, 228], [152, 219], [164, 232], [177, 224]]);
  shape('#ffe9f0', [[408, 202], [382, 227], [398, 233], [410, 224], [422, 236], [436, 225]]);
  shape('#ffe9f0', [[30, 222], [10, 241], [26, 246], [36, 239], [49, 236]]);
  // Milad tower.
  const ink = '#170c33';
  shape(ink, [[246, 340], [250, 150], [262, 150], [266, 340]]);
  shape(ink, [[222, 124], [290, 124], [282, 152], [266, 166], [246, 166], [230, 152]]);
  shape(ink, [[230, 118], [282, 118], [272, 102], [240, 102]]);
  shape(ink, [[251, 102], [254, 34], [258, 34], [261, 102]]);
  g.fillStyle = '#ffd34d';
  g.fillRect(228, 132, 56, 6);
  // Roofs, and the name.
  g.fillStyle = ink;
  g.fillRect(-80, 320, 672, 320);
  for (const [x, y, w] of [[-80, 296, 96], [20, 280, 44], [70, 302, 60], [136, 286, 40], [182, 304, 52], [276, 300, 46], [328, 284, 50], [384, 304, 44], [434, 276, 46], [486, 298, 106]]) g.fillRect(x, y, w, 60);
  g.fillStyle = '#ffd34d';
  for (const [x, y] of [[32, 294], [46, 294], [32, 308], [148, 300], [342, 298], [358, 298], [342, 312], [446, 290], [460, 304]]) g.fillRect(x, y, 7, 7);
  g.font = '900 176px V';
  g.textAlign = 'center';
  g.direction = 'rtl';
  const m = g.measureText('${GAME.title}');
  const y = 404 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  g.shadowColor = '#ff3d8b';
  g.shadowBlur = size * 0.05;
  g.fillStyle = '#ffffff';
  g.fillText('${GAME.title}', 256, y);
  g.fillText('${GAME.title}', 256, y);
  return c.toDataURL('image/png');
}
window.__icons = {
  i180: icon(180, true), i192: icon(192, false), i512: icon(512, false), m512: icon(512, true),
};`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<html><body></body></html>');
await page.evaluate(async (b64) => {
  const f = new FontFace('V', `url(data:font/woff2;base64,${b64})`);
  document.fonts.add(await f.load());
}, font);
await page.addScriptTag({ content: draw });
const icons = await page.evaluate(() => window.__icons);
const save = (name, url) => writeFileSync(join(outDir, name), Buffer.from(url.split(',')[1], 'base64'));
save('icon-180.png', icons.i180);
save('icon-192.png', icons.i192);
save('icon-512.png', icons.i512);
save('icon-maskable-512.png', icons.m512);
await browser.close();
console.log('icons written to public/icons');

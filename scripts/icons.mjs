// Renders the PWA icons (sunset over the sea with a palm) with a headless browser.
import { createRequire } from 'node:module';
// Playwright is resolved like require() does (global install / NODE_PATH or a local install).
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const outDir = join(root, 'public/icons');
mkdirSync(outDir, { recursive: true });

const draw = `
function icon(size, maskable) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const s = size / 512;
  const pad = maskable ? 0 : 0;
  // Sky.
  const sky = g.createLinearGradient(0, 0, 0, size);
  sky.addColorStop(0, '#1b0f3d');
  sky.addColorStop(0.45, '#8f2a8a');
  sky.addColorStop(0.7, '#ff5f7a');
  g.fillStyle = sky;
  if (maskable) g.fillRect(0, 0, size, size);
  else { g.beginPath(); g.roundRect(pad, pad, size - pad * 2, size - pad * 2, 112 * s); g.fill(); g.save(); g.clip(); }
  // Sun with stripes.
  const cx = 256 * s, cy = 300 * s, r = (maskable ? 118 : 140) * s;
  const sun = g.createLinearGradient(0, cy - r, 0, cy + r);
  sun.addColorStop(0, '#ffe066');
  sun.addColorStop(1, '#ff3d8b');
  g.fillStyle = sun;
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ff5f7a';
  for (let i = 0; i < 5; i++) { const y = cy + r * (0.05 + i * 0.2); g.fillRect(cx - r, y, r * 2, (4 + i * 3) * s); }
  // Sea.
  const sea = g.createLinearGradient(0, 330 * s, 0, size);
  sea.addColorStop(0, '#2ee6d6');
  sea.addColorStop(1, '#0b4d6e');
  g.fillStyle = sea;
  g.fillRect(0, 336 * s, size, size);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 4; i++) g.fillRect((150 + i * 30) * s, (360 + i * 24) * s, (212 - i * 60) * s, 6 * s);
  // Palm.
  g.strokeStyle = '#120b2e'; g.fillStyle = '#120b2e'; g.lineCap = 'round';
  const bx = (maskable ? 360 : 380) * s, by = 470 * s;
  g.lineWidth = 16 * s;
  g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx - 10 * s, 330 * s, bx - 40 * s, 210 * s); g.stroke();
  const tx = bx - 40 * s, ty = 210 * s;
  const leaves = [[-150, 30], [-110, -40], [-30, -70], [60, -40], [110, 40], [20, 60]];
  for (const [lx, ly] of leaves) {
    g.beginPath();
    g.moveTo(tx, ty);
    g.quadraticCurveTo(tx + lx * 0.5 * s, ty + (ly - 60) * 0.5 * s, tx + lx * s * (maskable ? 0.8 : 1), ty + ly * s);
    g.quadraticCurveTo(tx + lx * 0.45 * s, ty + (ly - 20) * 0.45 * s, tx, ty + 8 * s);
    g.fill();
  }
  if (!maskable) g.restore();
  return c.toDataURL('image/png');
}
window.__icons = {
  i180: icon(180, true), i192: icon(192, false), i512: icon(512, false), m512: icon(512, true),
};`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<html><body></body></html>');
await page.addScriptTag({ content: draw });
const icons = await page.evaluate(() => window.__icons);
const save = (name, url) => writeFileSync(join(outDir, name), Buffer.from(url.split(',')[1], 'base64'));
save('icon-180.png', icons.i180);
save('icon-192.png', icons.i192);
save('icon-512.png', icons.i512);
save('icon-maskable-512.png', icons.m512);
await browser.close();
console.log('icons written to public/icons');

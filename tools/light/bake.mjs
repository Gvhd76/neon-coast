// Bakes the light of the sky between the houses into public/assets/light.bin (read by src/world/BakedLight.js).
//
//   node scripts/build.mjs --no-standalone && node tools/light/bake.mjs
//
// The built game is opened in a browser without a window; every chunk of the town is made once and the
// triangles of its houses are drawn from above into a map of heights (1 m a point). From each point
// of the streets the horizon is then followed in 32 directions. What is kept for every 2 m:
//   r  how much of the sky is seen from the ground (0..1, as a flat surface feels it)
//   g, b  in which direction there is more of it (x, z; 0.5 = none)
//   a  how high up the sky is as good as open (metres x 4)
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { WORLD } from '../../src/world/CityLayout.js';
import { bakeStamp, LIGHT_STEP } from '../../src/world/BakedLight.js';

const root = new URL('../..', import.meta.url).pathname;
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json' };
const server = createServer((q, r) => {
  const f = join(root, 'dist', decodeURIComponent(q.url.split('?')[0].replace(/\/$/, '/index.html')));
  try {
    const d = readFileSync(f);
    r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' });
    r.end(d);
  } catch {
    r.writeHead(404).end();
  }
}).listen(0);
await new Promise((r) => server.once('listening', r));

const W = WORLD.x1 - WORLD.x0;
const H = WORLD.z1 - WORLD.z0;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 320, height: 200 }, serviceWorkers: 'block' });
await page.addInitScript(() => localStorage.setItem('neoncoast.settings.v1', JSON.stringify({ quality: 'low', autoKnown: true, autoLearned: 2, persian: true })));
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForFunction(() => window.__game?.world?.city?.stream && window.__game.state && window.__game.player, null, { timeout: 90000 });
console.log('town open');
const b64 = await page.evaluate(
  ([x0, z0, W, H]) => {
    const g = window.__game;
    const S = g.world.city.stream;
    const top = new Uint16Array(W * H); // cm
    const draw = (geo, big) => {
      const p = geo.attributes.position.array;
      if (!p) return 0;
      const ix = geo.index?.array;
      const n = ix ? ix.length : p.length / 3;
      for (let i = 0; i < n; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => (ix ? ix[i + k] : i + k) * 3);
        const X = [p[a] - x0, p[b] - x0, p[c] - x0];
        const Z = [p[a + 2] - z0, p[b + 2] - z0, p[c + 2] - z0];
        const Y = Math.max(p[a + 1], p[b + 1], p[c + 1]);
        if (Y < 2.2) continue;
        const [lx, hx, lz, hz] = [Math.min(...X), Math.max(...X), Math.min(...Z), Math.max(...Z)];
        if (big && Math.min(hx - lx, hz - lz) < 4) continue;
        const det = (Z[1] - Z[2]) * (X[0] - X[2]) + (X[2] - X[1]) * (Z[0] - Z[2]);
        if (Math.abs(det) < 0.02) continue; // walls
        for (let v = Math.max(0, Math.floor(lz)); v <= Math.min(H - 1, Math.floor(hz)); v++)
          for (let u = Math.max(0, Math.floor(lx)); u <= Math.min(W - 1, Math.floor(hx)); u++) {
            const s = ((Z[1] - Z[2]) * (u + 0.5 - X[2]) + (X[2] - X[1]) * (v + 0.5 - Z[2])) / det;
            const t = ((Z[2] - Z[0]) * (u + 0.5 - X[2]) + (X[0] - X[2]) * (v + 0.5 - Z[2])) / det;
            if (s < -1e-3 || t < -1e-3 || s + t > 1.001) continue;
            const y = (s * p[a + 1] + t * p[b + 1] + (1 - s - t) * p[c + 1]) * 100;
            if (y > 220 && y > top[u + v * W]) top[u + v * W] = Math.min(65535, y);
          }
      }
      return n / 3;
    };
    const mats = g.world.mats;
    let tris = 0;
    for (const c of S.chunks) {
      if (!c.jobs.length) continue;
      S.drop(c);
      while (!S.step(c));
      for (const e of c.meshes) if (e.m.material === mats.buildings || e.m.material === mats.marble) tris += draw(e.m.geometry, false);
        else if (e.m.material === mats.props && e.cast) tris += draw(e.m.geometry, true);
      S.drop(c);
    }
    let s = '';
    const bytes = new Uint8Array(top.buffer);
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return [btoa(s), tris];
  },
  [WORLD.x0, WORLD.z0, W, H],
);
await browser.close();
server.close();
console.log('triangles', b64[1]);
const raw = Buffer.from(b64[0], 'base64');
const top = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
const at = (x, z) => (x < 0 || z < 0 || x >= W || z >= H ? 0 : top[Math.floor(x) + Math.floor(z) * W] / 100);

const nx = W / LIGHT_STEP;
const nz = H / LIGHT_STEP;
const DIRS = 32;
const reach = [];
for (let d = 1.2; d < 90; d *= 1.13) reach.push(d);
const cs = Array.from({ length: DIRS }, (_, k) => [Math.cos((k / DIRS) * 2 * Math.PI), Math.sin((k / DIRS) * 2 * Math.PI)]);
const out = new Uint8Array(nx * nz * 4);
const done = new Uint8Array(nx * nz);
const EYE = 0.3;
for (let j = 0; j < nz; j++)
  for (let i = 0; i < nx; i++) {
    const x = (i + 0.5) * LIGHT_STEP;
    const z = (j + 0.5) * LIGHT_STEP;
    // (Under a roof: takes the light of the nearest spot outside, below.)
    if (at(x - 0.5, z - 0.5) > 0 && at(x + 0.5, z + 0.5) > 0) continue;
    let v0 = 0;
    let v1 = 0;
    let bx = 0;
    let bz = 0;
    let most = 0;
    const Y1 = 6; // a second look from this high tells how fast it opens up
    for (const [c, s] of cs) {
      let t0 = 0;
      let t1 = 0;
      for (const d of reach) {
        const h = at(x + c * d, z + s * d);
        if (h <= EYE) continue;
        t0 = Math.max(t0, (h - EYE) / d);
        t1 = Math.max(t1, (h - Y1) / d);
        most = Math.max(most, h / Math.max(1, d / 25));
      }
      const o0 = 1 / (1 + t0 * t0); // cos^2 of the horizon
      v0 += o0;
      v1 += 1 / (1 + t1 * t1);
      bx += c * o0;
      bz += s * o0;
    }
    v0 /= DIRS;
    v1 /= DIRS;
    // 1 - v(y) = (1 - v0) (1 - y / top)^2, through both looks.
    let rise = 1;
    if (v0 < 0.98) rise = Math.min(Math.max(Y1 + 1, Y1 / Math.max(0.02, 1 - Math.sqrt(Math.max(0, 1 - v1) / (1 - v0)))), Math.max(most, 7));
    const k = (i + j * nx) * 4;
    out[k] = Math.round(v0 * 255);
    out[k + 1] = Math.round(127.5 + (bx / DIRS) * 127.5 * 2);
    out[k + 2] = Math.round(127.5 + (bz / DIRS) * 127.5 * 2);
    out[k + 3] = Math.min(255, Math.round(rise * 4));
    done[i + j * nx] = 1;
  }
// Spots inside houses: the light of the nearest one outside.
for (let pass = 0, left = 1; left && pass < 60; pass++) {
  left = 0;
  const now = done.slice();
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const q = i + j * nx;
      if (done[q]) continue;
      left++;
      const sum = [0, 0, 0, 0];
      let n = 0;
      for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const [u, v] = [i + a, j + b];
        if (u < 0 || v < 0 || u >= nx || v >= nz || !done[u + v * nx]) continue;
        for (let c = 0; c < 4; c++) sum[c] += out[(u + v * nx) * 4 + c];
        n++;
      }
      if (!n) continue;
      for (let c = 0; c < 4; c++) out[q * 4 + c] = Math.round(sum[c] / n);
      now[q] = 1;
    }
  done.set(now);
}
// Written one channel after the other, each point less its neighbour: that packs best.
const flat = new Uint8Array(out.length);
for (let c = 0, o = 0; c < 4; c++) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) flat[o++] = out[(i + j * nx) * 4 + c] - (i ? out[(i - 1 + j * nx) * 4 + c] : 0);
const head = Buffer.alloc(16);
head.write('NCL1', 0);
head.writeUInt32LE(nx, 4);
head.writeUInt32LE(nz, 8);
head.writeUInt32LE(bakeStamp(), 12);
const file = Buffer.concat([head, deflateSync(flat, { level: 9 })]);
writeFileSync(join(root, 'public/assets/light.bin'), file);
let mean = 0;
for (let i = 0; i < nx * nz; i++) mean += out[i * 4] / 255 / (nx * nz);
console.log(`light.bin ${nx} x ${nz}, ${(file.length / 1024).toFixed(0)} KB, sky seen on average ${mean.toFixed(2)}`);
if (process.argv[2]) {
  const ppm = Buffer.alloc(nx * nz * 3);
  for (let i = 0; i < nx * nz; i++) ppm.set([out[i * 4], out[i * 4], out[i * 4 + 3]], i * 3);
  writeFileSync(process.argv[2], Buffer.concat([Buffer.from(`P6 ${nx} ${nz} 255\n`), ppm]));
}
process.exit(0);

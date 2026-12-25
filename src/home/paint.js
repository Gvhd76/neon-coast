import * as THREE from 'three';
import { RNG } from '../core/math.js';
import { t, addStrings } from '../core/i18n.js';

// What the flat is papered, tiled and hung with, painted on canvases: floors, cloth, a Persian
// carpet, the pictures on the walls, the notice on the lift, and the television's programme.

addStrings('en', { hmLift: 'Out of order', hmLift2: 'Please take the stairs', hmNotice: 'Residents: service charge by the 5th', hmNews: 'NEWS', hmLive: 'LIVE' });
addStrings('fa', { hmLift: 'آسانسور خراب است', hmLift2: 'لطفاً از پله استفاده کنید', hmNotice: 'همسایه‌های عزیز، شارژ تا پنجم ماه', hmNews: 'اخبار تهران', hmLive: 'زنده' });

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function texture(c, repeat = true) {
  const x = new THREE.CanvasTexture(c);
  x.colorSpace = THREE.SRGBColorSpace;
  if (repeat) x.wrapS = x.wrapT = THREE.RepeatWrapping;
  x.anisotropy = 4;
  return x;
}

const grey = (v) => `rgb(${v},${v},${v})`;

/** Wood grain running up the picture; light, so that the colour of the piece shows. */
function grain(g, x, y, w, h, rng, base = 226) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = grey(base);
  g.fillRect(x, y, w, h);
  for (let i = 0; i < w * 0.9; i++) {
    const px = x + rng.next() * w;
    g.strokeStyle = `rgba(${rng.chance(0.7) ? '70,44,20' : '255,250,240'},${0.05 + rng.next() * 0.13})`;
    g.lineWidth = 0.5 + rng.next() * 1.4;
    const sway = (rng.next() - 0.5) * 9;
    g.beginPath();
    g.moveTo(px, y);
    g.bezierCurveTo(px + sway, y + h * 0.33, px - sway, y + h * 0.66, px, y + h);
    g.stroke();
  }
  g.restore();
}

function wood() {
  const [c, g] = canvas(256, 256);
  grain(g, 0, 0, 256, 256, new RNG(11));
  return texture(c);
}

/** Oak boards, laid in turn. */
function parquet() {
  const [c, g] = canvas(512, 512);
  const w = 64;
  for (let i = 0; i < 8; i++) {
    const off = (i % 4) * 128;
    for (let k = 0; k < 2; k++) {
      const y = off + k * 256;
      for (const yy of [y, y - 512]) grain(g, i * w, yy, w, 256, new RNG(100 + i * 7 + k), 204 + ((i * 37 + k * 23) % 5) * 9);
      g.fillStyle = 'rgba(40,24,12,.55)';
      g.fillRect(i * w, y % 512, w, 1.5);
    }
    g.fillStyle = 'rgba(40,24,12,.5)';
    g.fillRect(i * w, 0, 1.5, 512);
  }
  return texture(c);
}

/** Terrazzo (mosaic), the floor of every Iranian staircase: 40 cm slabs full of chips. */
function terrazzo() {
  const [c, g] = canvas(512, 512);
  const r = new RNG(13);
  g.fillStyle = '#d9d5cb';
  g.fillRect(0, 0, 512, 512);
  const tones = ['#8f8a80', '#b7ab98', '#f3f0e8', '#6d6a66', '#c9a98c', '#a9a59d'];
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = tones[Math.floor(r.next() * tones.length)];
    const x = r.next() * 512;
    const y = r.next() * 512;
    const s = 1.5 + r.next() * 5;
    g.save();
    g.translate(x, y);
    g.rotate(r.next() * 6);
    g.beginPath();
    g.moveTo(-s, -s * 0.4);
    g.lineTo(s * 0.3, -s * 0.8);
    g.lineTo(s, s * 0.3);
    g.lineTo(-s * 0.2, s * 0.8);
    g.fill();
    g.restore();
  }
  g.strokeStyle = 'rgba(80,74,66,.6)';
  g.lineWidth = 2.5;
  for (const v of [0, 256, 512]) {
    g.strokeRect(-9, v, 540, 0.01);
    g.strokeRect(v, -9, 0.01, 540);
  }
  return texture(c);
}

/** Glazed wall tiles. */
function tiles() {
  const [c, g] = canvas(256, 256);
  const r = new RNG(14);
  g.fillStyle = '#b9b6ae';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 2; j++) {
      const v = 238 + Math.floor(r.next() * 12);
      const k = g.createLinearGradient(i * 128, j * 128, i * 128 + 128, j * 128 + 128);
      k.addColorStop(0, grey(255));
      k.addColorStop(0.5, grey(v));
      k.addColorStop(1, grey(v - 10));
      g.fillStyle = k;
      g.fillRect(i * 128 + 2, j * 128 + 2, 124, 124);
    }
  return texture(c);
}

/** Woven cloth. */
function cloth() {
  const [c, g] = canvas(128, 128);
  const r = new RNG(15);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      g.fillStyle = grey(212 + ((x + y) % 2) * 16 + Math.floor(r.next() * 22));
      g.fillRect(x * 2, y * 2, 2, 2);
    }
  return texture(c);
}

// ---- the atlas of pictures ------------------------------------------------------------------------

const S = 1024;
/** Where each picture is on the atlas: [x, y, w, h]. */
const AT = {
  carpet: [0, 0, 512, 768],
  runner: [512, 0, 192, 512],
  damavand: [704, 0, 320, 200],
  poem: [704, 200, 320, 200],
  poster: [704, 400, 192, 272],
  notice: [896, 400, 128, 172],
  lift: [512, 512, 192, 128],
  check: [512, 640, 128, 128],
  clock: [640, 640, 128, 128],
  one: [768, 672, 96, 96],
  mirror: [864, 672, 96, 144],
  pillow: [0, 768, 256, 256],
  spread: [256, 768, 512, 256],
};
export function artUV(id) {
  const [x, y, w, h] = AT[id];
  const e = 1.5;
  return { u0: (x + e) / S, u1: (x + w - e) / S, v0: 1 - (y + h - e) / S, v1: 1 - (y + e) / S };
}

function flower(g, x, y, r, petals, a, b) {
  for (let i = 0; i < petals; i++) {
    const k = (i / petals) * Math.PI * 2;
    g.fillStyle = a;
    g.beginPath();
    g.ellipse(x + Math.cos(k) * r * 0.55, y + Math.sin(k) * r * 0.55, r * 0.5, r * 0.3, k, 0, 7);
    g.fill();
  }
  g.fillStyle = b;
  g.beginPath();
  g.arc(x, y, r * 0.3, 0, 7);
  g.fill();
}

/** A carpet of Kashan: red field, navy medallion and corners, a border of flowers between guards. */
function carpet(g, X, Y, W, H) {
  const RED = '#8e1f22';
  const NAVY = '#17233f';
  const CREAM = '#e6d5ae';
  const GOLD = '#c79a4b';
  const BLUE = '#6d92a8';
  g.save();
  g.translate(X, Y);
  g.fillStyle = CREAM;
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(120,96,60,.35)';
  for (let x = 2; x < W; x += 5) {
    g.fillRect(x, 0, 1.5, 12);
    g.fillRect(x, H - 12, 1.5, 12);
  }
  const band = (d, c) => {
    g.fillStyle = c;
    g.fillRect(d, d + 6, W - 2 * d, H - 2 * d - 12);
  };
  band(6, NAVY);
  band(18, GOLD);
  band(22, RED);
  band(36, CREAM);
  band(40, NAVY);
  band(86, CREAM);
  band(90, RED);
  band(102, GOLD);
  const d = 106;
  const run = (x0, y0, x1, y1, n, fn) => {
    for (let i = 0; i < n; i++) fn(x0 + ((x1 - x0) * (i + 0.5)) / n, y0 + ((y1 - y0) * (i + 0.5)) / n, i);
  };
  const edge = (o, n, m, fn) => {
    run(o, o + 6, W - o, o + 6, n, fn);
    run(o, H - o - 6, W - o, H - o - 6, n, fn);
    run(o, o + 6, o, H - o - 6, m, fn);
    run(W - o, o + 6, W - o, H - o - 6, m, fn);
  };
  edge(29, 34, 52, (x, y, i) => flower(g, x, y, 4.6, 4, i % 2 ? CREAM : BLUE, GOLD));
  edge(63, 9, 14, (x, y, i) => {
    flower(g, x, y, 17, 8, i % 2 ? '#c04a3a' : CREAM, GOLD);
    flower(g, x, y, 8, 6, NAVY, CREAM);
  });
  edge(96, 40, 62, (x, y, i) => flower(g, x, y, 3.6, 4, i % 2 ? GOLD : CREAM, RED));
  // The field.
  g.save();
  g.beginPath();
  g.rect(d, d + 6, W - 2 * d, H - 2 * d - 12);
  g.clip();
  g.fillStyle = RED;
  g.fillRect(0, 0, W, H);
  const rng = new RNG(3);
  g.lineWidth = 1.6;
  for (let i = 0; i < 46; i++) {
    const x = d + rng.next() * (W / 2 - d);
    const y = d + rng.next() * (H / 2 - d);
    const c = [CREAM, BLUE, GOLD, '#d98a6a'][i % 4];
    const r = 5 + rng.next() * 6;
    const bend = (rng.next() - 0.5) * 60;
    for (const [mx, my] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const px = W / 2 + mx * (W / 2 - x);
      const py = H / 2 + my * (H / 2 - y);
      g.strokeStyle = 'rgba(38,70,52,.9)';
      g.beginPath();
      g.moveTo(px, py);
      g.quadraticCurveTo(px + mx * 20, py + my * bend * 0.5, px + mx * 34, py + my * bend);
      g.stroke();
      flower(g, px, py, r, 6, c, NAVY);
    }
  }
  // Corners and the medallion, both with a scalloped edge.
  const scallop = (cx, cy, rx, ry, n, c) => {
    g.fillStyle = c;
    g.beginPath();
    for (let i = 0; i <= 160; i++) {
      const a = (i / 160) * Math.PI * 2;
      const k = 1 + 0.09 * Math.abs(Math.sin((a * n) / 2)) - 0.04;
      g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k);
    }
    g.fill();
  };
  for (const x of [d, W - d]) for (const y of [d + 6, H - d - 6]) {
    scallop(x, y, 96, 128, 14, GOLD);
    scallop(x, y, 91, 122, 14, NAVY);
    scallop(x, y, 60, 80, 12, BLUE);
    scallop(x, y, 54, 73, 12, RED);
    for (let k = 0; k < 14; k++) flower(g, x + Math.cos(k * 0.45) * 76, y + Math.sin(k * 0.45) * 101, 6.5, 6, CREAM, RED);
  }
  const cx = W / 2;
  const cy = H / 2;
  for (const s of [-1, 1]) {
    scallop(cx, cy + s * 176, 17, 34, 6, GOLD);
    scallop(cx, cy + s * 176, 12, 27, 6, NAVY);
  }
  scallop(cx, cy, 116, 150, 16, GOLD);
  scallop(cx, cy, 110, 143, 16, NAVY);
  scallop(cx, cy, 80, 104, 14, CREAM);
  scallop(cx, cy, 74, 97, 14, RED);
  scallop(cx, cy, 40, 52, 10, BLUE);
  scallop(cx, cy, 34, 45, 10, NAVY);
  for (let k = 0; k < 16; k++) flower(g, cx + Math.cos((k / 16) * 6.283) * 95, cy + Math.sin((k / 16) * 6.283) * 123, 9, 6, k % 2 ? CREAM : '#d98a6a', GOLD);
  for (let k = 0; k < 12; k++) flower(g, cx + Math.cos((k / 12) * 6.283) * 56, cy + Math.sin((k / 12) * 6.283) * 74, 8, 6, CREAM, NAVY);
  flower(g, cx, cy, 24, 8, CREAM, GOLD);
  g.restore();
  // The knots.
  g.fillStyle = 'rgba(0,0,0,.07)';
  for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
  g.restore();
}

/** A striped kilim. */
function kilim(g, X, Y, W, H) {
  const tones = ['#7c2a22', '#1f3550', '#d8c08e', '#4f6a4a', '#a9542f'];
  const h = 32;
  for (let i = 0; i < H / h; i++) {
    g.fillStyle = tones[i % 5];
    g.fillRect(X, Y + i * h, W, h);
    g.fillStyle = tones[(i + 2) % 5];
    for (let x = 0; x < W; x += 24) {
      g.beginPath();
      if (i % 2) {
        g.moveTo(X + x, Y + i * h + h / 2);
        g.lineTo(X + x + 12, Y + i * h + 5);
        g.lineTo(X + x + 24, Y + i * h + h / 2);
        g.lineTo(X + x + 12, Y + i * h + h - 5);
      } else {
        g.moveTo(X + x, Y + i * h + h - 4);
        g.lineTo(X + x + 12, Y + i * h + 6);
        g.lineTo(X + x + 24, Y + i * h + h - 4);
      }
      g.fill();
    }
  }
}

/** Damavand over the city in the evening. */
function damavand(g, X, Y, W, H) {
  const sky = g.createLinearGradient(0, Y, 0, Y + H);
  sky.addColorStop(0, '#4b6ea8');
  sky.addColorStop(0.55, '#e9b28c');
  sky.addColorStop(1, '#f6d9ae');
  g.fillStyle = sky;
  g.fillRect(X, Y, W, H);
  const hill = (pts, c) => {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(X, Y + H);
    for (const [x, y] of pts) g.lineTo(X + x * W, Y + y * H);
    g.lineTo(X + W, Y + H);
    g.fill();
  };
  hill([[0, 0.72], [0.2, 0.62], [0.36, 0.36], [0.46, 0.2], [0.5, 0.17], [0.55, 0.2], [0.68, 0.42], [0.85, 0.62], [1, 0.7]], '#6f7fa6');
  g.fillStyle = '#f4f1ee';
  g.beginPath();
  [[0.35, 0.39], [0.46, 0.2], [0.5, 0.17], [0.55, 0.2], [0.67, 0.41], [0.6, 0.38], [0.56, 0.47], [0.51, 0.38], [0.46, 0.48], [0.41, 0.39]].forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](X + x * W, Y + y * H));
  g.fill();
  hill([[0, 0.78], [0.15, 0.7], [0.33, 0.76], [0.52, 0.68], [0.75, 0.77], [1, 0.7]], '#56618a');
  hill([[0, 0.9], [0.25, 0.82], [0.5, 0.88], [0.8, 0.82], [1, 0.88]], '#3c4a4a');
}

function poem(g, X, Y, W, H) {
  g.fillStyle = '#f1e7cf';
  g.fillRect(X, Y, W, H);
  g.strokeStyle = '#a9813c';
  g.lineWidth = 5;
  g.strokeRect(X + 12, Y + 12, W - 24, H - 24);
  g.lineWidth = 1.5;
  g.strokeRect(X + 20, Y + 20, W - 40, H - 40);
  for (const x of [34, W - 34]) for (const y of [34, H - 34]) flower(g, X + x, Y + y, 11, 8, '#2c5f7c', '#c79a4b');
  g.fillStyle = '#1d1a16';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 27px Vazirmatn, sans-serif';
  // (Saadi, 13th century.)
  g.fillText('بنی‌آدم اعضای یکدیگرند', X + W / 2, Y + H * 0.4);
  g.fillText('که در آفرینش ز یک گوهرند', X + W / 2, Y + H * 0.62);
}

/** A strong man of the zurkhaneh with his clubs. */
function poster(g, X, Y, W, H) {
  g.fillStyle = '#c98a2b';
  g.fillRect(X, Y, W, H);
  g.fillStyle = '#e8c06a';
  g.beginPath();
  g.arc(X + W / 2, Y + H * 0.42, W * 0.42, 0, 7);
  g.fill();
  g.fillStyle = '#2a1712';
  const cx = X + W / 2;
  g.beginPath();
  g.arc(cx, Y + H * 0.25, 15, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(cx - 40, Y + H * 0.36);
  g.quadraticCurveTo(cx, Y + H * 0.28, cx + 40, Y + H * 0.36);
  g.lineTo(cx + 21, Y + H * 0.6);
  g.lineTo(cx + 26, Y + H * 0.82);
  g.lineTo(cx + 6, Y + H * 0.82);
  g.lineTo(cx, Y + H * 0.66);
  g.lineTo(cx - 6, Y + H * 0.82);
  g.lineTo(cx - 26, Y + H * 0.82);
  g.lineTo(cx - 21, Y + H * 0.6);
  g.fill();
  for (const s of [-1, 1]) {
    g.lineWidth = 13;
    g.lineCap = 'round';
    g.strokeStyle = '#2a1712';
    g.beginPath();
    g.moveTo(cx + s * 38, Y + H * 0.38);
    g.lineTo(cx + s * 56, Y + H * 0.48);
    g.lineTo(cx + s * 52, Y + H * 0.34);
    g.stroke();
    g.fillStyle = '#6a2f1a';
    g.beginPath();
    g.ellipse(cx + s * 54, Y + H * 0.2, 13, 34, s * 0.1, 0, 7);
    g.fill();
  }
  g.fillStyle = '#8e1f22';
  g.fillRect(X, Y + H * 0.86, W, H * 0.14);
  g.fillStyle = '#f6e6c0';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 24px Vazirmatn, sans-serif';
  g.fillText('پهلوان', cx, Y + H * 0.93);
}

function paper(g, [X, Y, W, H], title, line, red) {
  g.fillStyle = '#f7f5ee';
  g.fillRect(X, Y, W, H);
  g.strokeStyle = red ? '#b3261e' : '#4a5a78';
  g.lineWidth = 5;
  g.strokeRect(X + 5, Y + 5, W - 10, H - 10);
  g.fillStyle = red ? '#b3261e' : '#26324a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const fit = (s, size, y) => {
    g.font = `700 ${size}px Vazirmatn, sans-serif`;
    const w = g.measureText(s).width;
    if (w > W - 26) g.font = `700 ${(size * (W - 26)) / w}px Vazirmatn, sans-serif`;
    g.fillText(s, X + W / 2, y);
  };
  fit(title, 26, Y + H * 0.36);
  if (line) fit(line, 18, Y + H * 0.68);
}

function atlas() {
  const [c, g] = canvas(S, S);
  g.fillStyle = '#888';
  g.fillRect(0, 0, S, S);
  carpet(g, ...AT.carpet);
  kilim(g, ...AT.runner);
  damavand(g, ...AT.damavand);
  poem(g, ...AT.poem);
  poster(g, ...AT.poster);
  paper(g, AT.lift, t('hmLift'), t('hmLift2'), true);
  paper(g, AT.notice, t('hmNotice'), '', false);
  // A checked table cloth.
  const [kx, ky, kw] = AT.check;
  g.fillStyle = '#f4efe6';
  g.fillRect(kx, ky, kw, kw);
  g.fillStyle = 'rgba(176,36,32,.55)';
  for (let i = 0; i < 4; i++) {
    g.fillRect(kx + i * 32, ky, 16, kw);
    g.fillRect(kx, ky + i * 32, kw, 16);
  }
  const [cx, cy, cw] = AT.clock;
  g.fillStyle = '#efe9da';
  g.fillRect(cx, cy, cw, cw);
  g.fillStyle = '#222';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 17px Vazirmatn, sans-serif';
  [...'۱۲ ۱ ۲ ۳ ۴ ۵ ۶ ۷ ۸ ۹ ۱۰ ۱۱'.split(' ')].forEach((n, i) => g.fillText(n, cx + cw / 2 + Math.sin((i / 12) * 6.283) * 47, cy + cw / 2 - Math.cos((i / 12) * 6.283) * 47));
  const [ox, oy, ow] = AT.one;
  g.fillStyle = '#1f3d5c';
  g.fillRect(ox, oy, ow, ow);
  g.fillStyle = '#fff';
  g.font = '900 60px Vazirmatn, sans-serif';
  g.fillText('۱', ox + ow / 2, oy + ow / 2);
  const [mx, my, mw, mh] = AT.mirror;
  const m = g.createLinearGradient(mx, my, mx + mw, my + mh);
  m.addColorStop(0, '#dfe8ec');
  m.addColorStop(0.45, '#aebdc4');
  m.addColorStop(0.5, '#eef4f6');
  m.addColorStop(1, '#93a5ae');
  g.fillStyle = m;
  g.fillRect(mx, my, mw, mh);
  // A cushion of termeh, and the quilt.
  const [px, py, pw, ph] = AT.pillow;
  g.fillStyle = '#7a1d2a';
  g.fillRect(px, py, pw, ph);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) flower(g, px + 28 + i * 50, py + 28 + j * 50, 17, 8, (i + j) % 2 ? '#d9b25f' : '#e8dcc0', '#1f3550');
  const [sx, sy, sw, sh] = AT.spread;
  g.fillStyle = '#33506e';
  g.fillRect(sx, sy, sw, sh);
  g.strokeStyle = 'rgba(255,255,255,.16)';
  g.lineWidth = 2;
  for (let i = -sh; i < sw + sh; i += 32) {
    g.save();
    g.beginPath();
    g.rect(sx, sy, sw, sh);
    g.clip();
    g.beginPath();
    g.moveTo(sx + i, sy);
    g.lineTo(sx + i + sh, sy + sh);
    g.moveTo(sx + i, sy);
    g.lineTo(sx + i - sh, sy + sh);
    g.stroke();
    g.restore();
  }
  return texture(c, false);
}

export function paintHome() {
  return { wood: wood(), parquet: parquet(), stone: terrazzo(), tile: tiles(), cloth: cloth(), art: atlas() };
}

// ---- television ------------------------------------------------------------------------------------

export class Television {
  constructor() {
    [this.canvas, this.g] = canvas(256, 144);
    this.texture = texture(this.canvas, false);
    this.t = 0;
    this.next = 0;
    this.on = true;
    this.show(false);
  }

  show(on) {
    if (on === this.on) return;
    this.on = on;
    this.next = 0;
    if (on) return;
    this.g.fillStyle = '#07080a';
    this.g.fillRect(0, 0, 256, 144);
    this.texture.needsUpdate = true;
  }

  /** The news, a match, and the weather, turn by turn. */
  update(dt) {
    if (!this.on) return;
    this.t += dt;
    if ((this.next -= dt) > 0) return;
    this.next = 0.1;
    const { g, t: s } = this;
    const part = Math.floor(s / 14) % 3;
    if (part === 0) this.news(g, s);
    else if (part === 1) this.match(g, s);
    else this.sky(g, s);
    this.texture.needsUpdate = true;
  }

  news(g, s) {
    g.fillStyle = '#16325f';
    g.fillRect(0, 0, 256, 144);
    for (let i = 0; i < 9; i++) {
      g.fillStyle = `rgba(120,170,230,${0.14 + 0.08 * Math.sin(s * 0.7 + i)})`;
      const h = 24 + ((i * 37) % 46);
      g.fillRect(i * 30 - ((s * 4) % 30), 104 - h, 24, h);
    }
    // The newsreader.
    g.fillStyle = '#20242c';
    g.beginPath();
    g.ellipse(86, 116, 36, 32, 0, 0, 7);
    g.fill();
    g.fillStyle = '#eee';
    g.fillRect(80, 88, 12, 20);
    g.fillStyle = '#c99570';
    g.beginPath();
    g.ellipse(86, 70, 13, 16, 0, 0, 7);
    g.fill();
    g.fillStyle = '#241a14';
    g.beginPath();
    g.ellipse(86, 60, 14, 9, 0, Math.PI, 0);
    g.fill();
    g.fillRect(81, 78, 10, 1 + 2.4 * Math.abs(Math.sin(s * 9) * Math.sin(s * 2.3)));
    g.fillStyle = '#b3261e';
    g.fillRect(0, 112, 256, 32);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '700 19px Vazirmatn, sans-serif';
    g.fillText(t('hmNews'), 176, 128);
    g.fillStyle = '#e63a30';
    g.fillRect(206, 8, 42, 17);
    g.fillStyle = '#fff';
    g.font = '700 12px Vazirmatn, sans-serif';
    g.fillText(t('hmLive'), 227, 17);
  }

  match(g, s) {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#2f8a3c' : '#287a34';
      g.fillRect(i * 40 - 20 - 10 * Math.sin(s * 0.5), 0, 41, 144);
    }
    const o = -20 * Math.sin(s * 0.5);
    g.strokeStyle = 'rgba(255,255,255,.8)';
    g.lineWidth = 2;
    g.strokeRect(-30 + o, 14, 316, 116);
    g.beginPath();
    g.moveTo(128 + o, 14);
    g.lineTo(128 + o, 130);
    g.stroke();
    g.beginPath();
    g.arc(128 + o, 72, 24, 0, 7);
    g.stroke();
    for (let i = 0; i < 14; i++) {
      g.fillStyle = i % 2 ? '#d22b2b' : '#2a55c9';
      const x = ((i * 71) % 250) + o + 14 * Math.sin(s * 0.9 + i);
      const y = 22 + ((i * 47) % 100) + 8 * Math.cos(s * 1.1 + i * 2);
      g.fillRect(x, y, 5, 9);
    }
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(128 + 90 * Math.sin(s * 0.9) + o, 72 + 36 * Math.sin(s * 1.7), 2.6, 0, 7);
    g.fill();
  }

  sky(g, s) {
    const k = g.createLinearGradient(0, 0, 0, 144);
    k.addColorStop(0, '#2f74c4');
    k.addColorStop(1, '#a9d3ef');
    g.fillStyle = k;
    g.fillRect(0, 0, 256, 144);
    g.fillStyle = '#ffd34d';
    g.beginPath();
    g.arc(196, 44, 20 + Math.sin(s * 2), 0, 7);
    g.fill();
    g.fillStyle = '#6b7d92';
    g.beginPath();
    g.moveTo(0, 144);
    for (const [x, y] of [[0, 104], [50, 84], [104, 44], [122, 40], [164, 86], [256, 100], [256, 144]]) g.lineTo(x, y);
    g.fill();
    g.fillStyle = '#fff';
    for (let i = 0; i < 3; i++) {
      const x = ((s * 7 + i * 100) % 320) - 40;
      for (const [dx, dy, r] of [[0, 0, 11], [13, -5, 13], [27, 0, 10]]) {
        g.beginPath();
        g.arc(x + dx, 30 + i * 15 + dy, r, 0, 7);
        g.fill();
      }
    }
  }
}

import * as THREE from 'three';
import { B, BONES, PARENT } from './HeroRig.js';
import { PEOPLE } from '../config/tuning.js';

// The people of the town as real bodies: assets/people.bin (made by tools/people from MakeHuman's CC0 base mesh,
// photographs of skin, clothes and hair) holds twelve bodies and everything they can wear, all fitted to
// each of them. A look (CharacterModel.js) is put together from those pieces into one mesh: one draw call,
// one material for everybody, three levels of detail that share their vertices.
// Without the file (or on a browser that cannot unpack it) the modelled characters of CharacterModel.js stay.

const _c = new THREE.Color();
const _hsl = {};
let KIT = null;
let LOADING = null;
export const peopleReady = () => !!KIT;

function decodeBase64(s) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** Loads the pieces (the single-file game carries them inline as base64). Resolves to null when that fails. */
export function loadPeople(url = 'assets/people.bin') {
  if (KIT) return Promise.resolve(KIT);
  LOADING ||= (async () => {
    const g = typeof window !== 'undefined' ? window : globalThis;
    let buf;
    if (g.__NC_PEOPLE) {
      buf = decodeBase64(g.__NC_PEOPLE);
      g.__NC_PEOPLE = null;
    } else {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`people.bin ${res.status}`);
      buf = await res.arrayBuffer();
    }
    const kit = await readKit(buf);
    const bmp = (b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    [kit.albedo, kit.tilt] = await Promise.all(kit.pictures.map((p) => bmp(new Blob([p], { type: 'image/webp' }))));
    kit.pictures = null;
    KIT = kit;
    return kit;
  })().catch((e) => {
    console.warn('[people] the detailed bodies are unavailable, using the modelled ones:', e);
    LOADING = null;
    return null;
  });
  return LOADING;
}

/** For tests: the shapes without the pictures. */
export async function usePeople(buf) {
  KIT = await readKit(buf);
  return KIT;
}

async function readKit(buf) {
  const v = new DataView(buf);
  if (v.getUint32(0, false) !== 0x4e435031) throw new Error('people.bin: not the expected file');
  const len = [0, 1, 2, 3].map((i) => v.getUint32(4 + 4 * i, true));
  let at = 20;
  const cut = () => new Uint8Array(buf, at, len[0]);
  const meta = JSON.parse(new TextDecoder().decode(cut()));
  at += len[0];
  const geo = await new Response(new Blob([new Uint8Array(buf, at, len[1])]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  at += len[1];
  const pictures = [new Uint8Array(buf, at, len[2]), new Uint8Array(buf, at + len[2], len[3])];
  const parts = {};
  for (const [name, p] of Object.entries(meta.parts)) {
    const { n } = p;
    const part = {
      n,
      uv: new Uint16Array(geo, p.uv, 2 * n),
      si: new Uint8Array(geo, p.si, 4 * n),
      sw: new Uint8Array(geo, p.sw, 4 * n),
      slot: new Uint8Array(geo, p.slot, n),
      stuff: new Uint8Array(geo, p.stuff, n),
      zone: p.zone === undefined ? null : new Uint8Array(geo, p.zone, n),
      idx: p.idx.map(([o, c]) => new Uint16Array(geo, o, c)),
      pos: {},
      nrm: {},
    };
    let first = null;
    for (const [k, o] of Object.entries(p.pos)) {
      // Tenths of a millimetre, x then y then z, low bytes before the high ones; later bodies as differences from the first.
      const lo = new Uint8Array(geo, o, 6 * n);
      const q = new Int16Array(3 * n);
      for (let i = 0; i < 3 * n; i++) q[i] = lo[i] | (lo[3 * n + i] << 8);
      if (first) for (let i = 0; i < 3 * n; i++) q[i] += first[i];
      else first = q;
      part.pos[k] = q;
      part.nrm[k] = new Int8Array(geo, p.nrm[k], 3 * n);
    }
    parts[name] = part;
  }
  const cover = {};
  for (const [k, l] of Object.entries(meta.cover)) cover[k] = l.map(([o, c]) => new Uint16Array(geo, o, c));
  const under = {};
  for (const [k, o] of Object.entries(meta.under || {})) under[k] = new Uint8Array(geo, o, parts.skin.n);
  return { meta, parts, cover, under, pictures, cells: meta.cells, slots: meta.slots, joints: meta.joints };
}

// ------------------------------------------------------------------ who wears what
/** A number in 0..1 that belongs to a look (the same every time). */
function seedOf(look, k) {
  let h = 2166136261 ^ k;
  const s = `${look.skin}${look.hair}${look.topColor}${look.bottomColor}${look.build}${look.head}${look.nose}`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Which of the twelve bodies a look has. */
export function shapeOf(look) {
  if (look.shape && KIT.joints[look.shape]) return look.shape;
  const heavy = look.heavy || 0;
  const r = seedOf(look, 1);
  if (look.fem) {
    if (look.age >= 2) return 'f5';
    if (look.age >= 1) return heavy > 0.25 ? 'f4' : 'f3';
    return look.police ? 'f6' : heavy > 0.3 ? 'f2' : ['f1', 'f2', 'f6'][Math.floor(r * 3)];
  }
  if (look.age >= 2) return heavy > 0.12 || r < 0.35 ? 'm6' : 'm5';
  if (look.age >= 1) return heavy > 0.25 ? 'm4' : r < 0.25 ? 'm2' : 'm3';
  return heavy > 0.55 ? 'm4' : look.police || heavy > 0.1 || r < 0.4 ? 'm2' : 'm1';
}

const TROUSERS = new Set(['pants', 'chinos', 'scrubs', 'trunks']);
const HAIR_M = { short: 'short02', side: 'short04', curly: 'short01', afro: 'afro01', mohawk: 'short03', long: 'short03', messy: 'short01' };
const HAIR_F = { long: 'long01', ponytail: 'ponytail01', bun: 'ponytail01', bob: 'bob02', curly: 'bob02', afro: 'afro01', short: 'short03' };
const HATS = { cap: 'cap', beanie: 'beanie', hardhat: 'hardhat', police: 'police', sunhat: 'sunhat', helmet: 'helmet', headband: 'band', bandana: 'band', fedora: 'fedora' };
const SCARVES = ['#1b1c21', '#23283a', '#3a2430', '#4a5a52', '#7a6a58', '#8c3f4a', '#c9b79c', '#5b6f8a', '#b7a0a8', '#2f4a4a'];
const BAGS = ['#3a2618', '#1c1c20', '#5b3a22', '#2c3a4a', '#4b4f3a', '#6b2f2f'];
const MANTEAUS = ['#22242b', '#2e3444', '#4a4038', '#5d6b5a', '#7a4a4a', '#8a7a66', '#3d4a5e', '#6a5668', '#a89c88'];

/** Everyday colours: nothing as loud as a palette of a toy shop. */
function calm(hex, most = 0.62, light = 0.72) {
  _c.set(hex).getHSL(_hsl);
  // (Dark colours may be deep; light ones are pale.)
  return `#${_c.setHSL(_hsl.h, Math.min(_hsl.s, most * (1 - 0.35 * _hsl.l)), Math.min(_hsl.l, light + 0.2 * (1 - _hsl.s))).getHexString()}`;
}

/** A look as a list of pieces, colours and details. Everybody is dressed for a day in Tehran. */
export function dress(look) {
  const { fem } = look;
  const shape = shapeOf(look);
  const parts = ['skin', 'eyes'];
  const c = {
    top: look.topColor,
    bottom: look.bottomColor || '#2b3442',
    accent: look.accent || '#d8d8d2',
    shoe: look.shoeColor || '#222222',
    hair: look.hair || '#1d1713',
    hat: look.hatColor || '#22252b',
    leather: BAGS[Math.floor(seedOf(look, 7) * BAGS.length)],
    trim: '#16171a',
  };
  let scarf = false;
  const shoes = look.shoes === 'dress' || look.shoes === 'heels' ? 'dress_shoes' : 'shoes';
  if (fem) {
    const loose = ['tee', 'tank', 'polo', 'bikini', 'hawaiian', 'bare'].includes(look.top) && !look.jacket;
    scarf = look.hat === 'bandana' || look.police || (!look.hat && look.archetype !== 'gang' && look.archetype !== 'jogger' && seedOf(look, 2) < (look.age >= 2 ? 0.95 : look.age ? 0.75 : 0.5));
    if (loose && !(scarf && seedOf(look, 3) < 0.5)) parts.push('tee_f', 'jeans_f');
    else {
      parts.push('blouse', 'skirt', 'jeans_f');
      if (look.jacket) c.top = look.jacket;
      else if (loose) c.top = MANTEAUS[Math.floor(seedOf(look, 4) * MANTEAUS.length)];
      if (look.top === 'suit' || look.bottom === 'skirt') c.bottom = '#23262e';
    }
    if (scarf) {
      c.scarf = look.hat === 'bandana' && look.hatColor ? calm(look.hatColor, 0.5, 0.5) : look.police ? '#14161c' : SCARVES[Math.floor(seedOf(look, 5) * SCARVES.length)];
      parts.push('scarf');
    }
  } else {
    const legs = TROUSERS.has(look.bottom) ? 'trousers' : 'jeans';
    if (look.police) {
      parts.push('tucked');
    } else if (look.top === 'suit') {
      parts.push('suit', 'trousers');
    } else if (look.top === 'hivis') {
      // The yellow coat over the work clothes.
      parts.push('jacket', legs);
      c.top = look.accent;
      c.accent = look.topColor;
    } else if (look.jacket) {
      parts.push('jacket', legs);
      c.accent = look.topColor;
      c.top = look.jacket;
    } else if (look.top === 'dungarees') {
      parts.push('dungarees');
    } else if (look.top === 'shirt' || look.top === 'flannel' || look.top === 'hawaiian') {
      parts.push(look.top === 'shirt' && seedOf(look, 6) < 0.45 ? 'tucked' : 'shirt');
      if (parts.at(-1) !== 'tucked') parts.push(legs);
    } else if (look.sleeves === 'long' || look.top === 'cardigan' || look.top === 'hoodie') parts.push('sweater', legs);
    else parts.push('tee', legs);
  }
  parts.push(shoes);
  if (look.top !== 'hivis') {
    c.top = calm(c.top, look.police ? 0.46 : 0.62);
    c.accent = calm(c.accent);
  }
  c.bottom = calm(c.bottom, 0.42, 0.55);
  c.shoe = calm(c.shoe, 0.14, 0.78);
  if (!['hardhat', 'helmet'].includes(look.hat)) c.hat = calm(c.hat, 0.5, 0.7);
  const hat = scarf && look.hat === 'bandana' ? null : HATS[look.hat] || null;
  if (hat) parts.push(`hat_${hat}`);
  if (look.police) c.hat = '#16203a';
  if (!scarf) {
    const h = (fem ? HAIR_F : HAIR_M)[look.hairStyle];
    // (Under a helmet nothing shows.)
    if (h && hat !== 'helmet') parts.push(h);
  }
  const facial = !fem && { beard: 'beard', full: 'beard', mustache: 'mustache', goatee: 'goatee' }[look.facial];
  if (facial) parts.push('beard');
  if (look.glasses && hat !== 'helmet') parts.push(look.glasses === 'sun' ? 'sunglasses' : 'glasses');
  for (const a of look.acc || []) if (KIT.parts[`acc_${a}`]) parts.push(`acc_${a}`);
  return { shape, parts, colors: c, scarf, hat, facial, stubble: !fem && look.facial === 'stubble' ? 0.5 : facial ? 0.55 : 0, scalp: look.hairStyle === 'bald' ? 0 : look.hairStyle === 'buzz' ? 0.8 : 0.9, sunglasses: look.glasses === 'sun' };
}

// ------------------------------------------------------------------ putting them together
const lin = (hex) => {
  _c.set(hex);
  return [_c.r, _c.g, _c.b];
};
const step = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Degrees round the head, 0 = the nose, for a place across the picture of a face (tools/people: face_st). */
const TURN = Array.from({ length: 181 }, (_, d) => (0.84 * Math.tanh((2.2 * d) / 180)) / Math.tanh(2.2) + (0.16 * d) / 180);
function turnAt(s) {
  const x = Math.abs(s - 0.5) * 2;
  let d = 0;
  while (d < 180 && TURN[d + 1] < x) d++;
  return d < 180 ? d + (x - TURN[d]) / (TURN[d + 1] - TURN[d]) : 180;
}
const line = (x, xs, ys) => {
  let i = 0;
  while (i < xs.length - 2 && x > xs[i + 1]) i++;
  return ys[i] + (ys[i + 1] - ys[i]) * Math.min(1, Math.max(0, (x - xs[i]) / (xs[i + 1] - xs[i])));
};
/** Where the hair grows on the picture of a head (s round it, t down it). */
function scalpAt(s, t) {
  // (Not on the ears.)
  const e = Math.min(s, 1 - s);
  const ear = step(0.09, 0.1, e) * step(0.17, 0.158, e) * step(0.385, 0.41, t);
  const edge = line(turnAt(s), [0, 45, 58, 70, 77, 82, 101, 108, 122, 180], [0.115, 0.125, 0.17, 0.3, 0.38, 0.25, 0.25, 0.42, 0.62, 0.67]);
  return step(edge + 0.035, edge - 0.03, t) * (1 - ear);
}
/** ... and the beard. */
function jawAt(s, t) {
  const d = turnAt(s);
  const cheek = line(d, [0, 14, 26, 42, 58, 70, 80], [0.69, 0.69, 0.71, 0.63, 0.51, 0.39, 0.35]);
  const mouth = Math.hypot(d / 18, (t - 0.76) / 0.036);
  return step(cheek - 0.02, cheek + 0.05, t) * step(1.0, 0.94, t) * step(84, 74, d) * step(0.85, 1.3, mouth);
}

const BOUND = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6);
const BOX = new THREE.Box3(new THREE.Vector3(-1, -0.2, -1), new THREE.Vector3(1, 2.2, 1));

/** The meshes of a look, from near to far. */
export function composePerson(look) {
  const D = dress(look);
  const list = D.parts.map((name) => [name, KIT.parts[name]]).filter(([, p]) => p && p.pos[D.shape]);
  let n = 0;
  for (const [, p] of list) n += p.n;
  const pos = new Float32Array(3 * n);
  const nrm = new Int8Array(4 * n);
  const uv = new Uint16Array(2 * n);
  const si = new Uint8Array(4 * n);
  const sw = new Uint8Array(4 * n);
  const tint = new Uint8Array(4 * n);
  const [W, H] = KIT.meta.atlas;
  const J = KIT.joints[D.shape];
  const jy = (b) => J[3 * b + 1];
  // Colours: the pictures of clothes and hair are grey (half of full light), the skin is as photographed.
  const mean = KIT.meta.skin[D.shape];
  const col = D.colors;
  const to = (hex, k = 2) => lin(hex).map((v) => v * k);
  const want = lin(look.skin || '#e0a982');
  // (The palette is redder than people are: its lightness counts, its colour only in part.)
  const luma = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  const light = luma(want) / luma(mean);
  const skin = want.map((v, i) => Math.min(1.6, light * 0.6 + (v / mean[i]) * 0.4));
  const hair = to(col.hair, 2.2).map((v) => v + 0.012);
  const slots = {
    skin,
    top: to(col.top),
    bottom: to(col.bottom),
    accent: to(col.accent),
    shoe: to(col.shoe),
    hair,
    plain: [2, 2, 2],
    hat: to(col.hat),
    leather: to(col.leather),
    eye: [1, 1, 1],
    trim: to(col.trim),
    glass: D.sunglasses ? [0.02, 0.02, 0.022] : [0.05, 0.06, 0.07],
    frame: D.sunglasses ? [0.03, 0.03, 0.03] : [0.12, 0.1, 0.08],
  };
  const table = KIT.slots.map((s) => slots[s] || [1, 1, 1]);
  const enc = (v) => Math.min(255, Math.round(Math.sqrt(Math.max(0, v) / 2) * 255));
  const sex = look.fem ? 'f' : 'm';
  const pad = KIT.meta.pad;
  const cell = (name) => {
    const [x, y, w, h] = KIT.cells[name];
    return [(x + pad) / W, (y + pad) / H, (w - 2 * pad) / W, (h - 2 * pad) / H];
  };
  const zones = [cell(`face_${D.shape}`), cell(`body_${sex}`), cell(`hand_${sex}`)];
  const beard = D.facial ? cell(D.facial) : null;
  // The head: a little wider, longer, deeper than the next one's, the jaw too.
  const [hx, hy, hz, jaw] = look.head || [1, 1, 1, look.fem ? 0.79 : 0.85];
  const kx = 1 + (hx - 1) * 0.6;
  const ky = 1 + (hy - 1) * 0.6;
  const kz = 1 + (hz - 1) * 0.6;
  const kj = (jaw - (look.fem ? 0.79 : 0.85)) * 0.8;
  const eye = KIT.meta.eye[D.shape];
  const headY = eye[1];
  const neckY = jy(B.neck);
  const brim = headY + 0.03;
  const idx = [[], [], []];
  let o = 0;
  const covers = D.parts.filter((p) => KIT.cover[p] && p !== 'skirt');
  const coat = D.parts.includes('skirt');
  const tucks = covers.map((p) => KIT.under[p]).filter(Boolean);
  for (const [name, p] of list) {
    const P = p.pos[D.shape];
    const N = p.nrm[D.shape];
    const isHair = name !== 'beard' && KIT.slots[p.slot[0]] === 'hair';
    const isHat = name.startsWith('hat_');
    const over = isHat && D.scarf ? 1.09 : 1;
    const own = name === 'scarf' ? to(col.scarf) : null;
    for (let i = 0; i < p.n; i++) {
      const v = o + i;
      let x = P[i] * 1e-4;
      let y = P[p.n + i] * 1e-4;
      let z = P[2 * p.n + i] * 1e-4;
      let head = 0;
      for (let k = 0; k < 4; k++) {
        si[4 * v + k] = p.si[4 * i + k];
        sw[4 * v + k] = p.sw[4 * i + k];
        if (p.si[4 * i + k] === B.head) head += p.sw[4 * i + k] / 255;
      }
      if (head > 0) {
        if (isHair && D.hat && D.hat !== 'band' && y > brim - 0.035) {
          // Pressed flat under the hat.
          const k = 1 - 0.2 * step(brim - 0.035, brim + 0.005, y);
          x *= k;
          z = 0.02 + (z - 0.02) * k;
          y = Math.min(y, headY + 0.1);
        }
        if (isHair && D.hat && D.hat !== 'band' && z > 0.03 && y > headY - 0.075) {
          // No fringe over the eyes: it is tucked in.
          const k = step(0.03, 0.055, z) * step(headY - 0.075, headY - 0.04, y);
          y += (Math.max(y, brim + 0.03) - y) * k;
          x *= 1 - 0.12 * k;
          z -= 0.03 * k;
        }
        if (over !== 1) {
          x *= over;
          z = 0.02 + (z - 0.02) * over;
          y += 0.012;
        }
        const low = step(headY - 0.03, headY - 0.105, y) * step(neckY + 0.0, neckY + 0.05, y);
        x *= 1 + head * (kx - 1 + kj * low);
        y += head * (y - headY) * (ky - 1) * (y > headY ? 1 : 0.6);
        z += head * (z - 0.02) * (kz - 1);
      }
      if (name === 'skin') {
        // Under the clothes the skin is drawn in a little, or an arm shows through a sleeve with few corners.
        let u = 0;
        for (const c of tucks) u = Math.max(u, c[i]);
        if (u) {
          const k = (PEOPLE.tuck * u) / (255 * 127);
          x -= N[i] * k;
          y -= N[p.n + i] * k;
          z -= N[2 * p.n + i] * k;
        }
      }
      pos[3 * v] = x;
      pos[3 * v + 1] = y;
      pos[3 * v + 2] = z;
      nrm[4 * v] = N[i];
      nrm[4 * v + 1] = N[p.n + i];
      nrm[4 * v + 2] = N[2 * p.n + i];
      // uv: down the picture (its first row is v = 0).
      let s = p.uv[2 * i] / 65535;
      let t = 1 - p.uv[2 * i + 1] / 65535;
      let rgb = own || table[p.slot[i]];
      if (name === 'skin') {
        s = p.uv[2 * i] / 65535;
        t = p.uv[2 * i + 1] / 65535;
        const z0 = p.zone[i];
        if (!z0) {
          const a = scalpAt(s, t) * D.scalp;
          const b = jawAt(s, t) * D.stubble;
          if (a > 0 || b > 0) {
            const h = Math.max(a, b);
            rgb = rgb.map((c, k) => c * (1 - h) + (h * hair[k] * 0.9 + h * 0.06 * c) * 1.0);
          }
        }
        const c = zones[z0];
        s = c[0] + s * c[2];
        t = c[1] + t * c[3];
      } else if (name === 'beard') {
        s = beard[0] + s * beard[2];
        t = beard[1] + (p.uv[2 * i + 1] / 65535) * beard[3];
      }
      uv[2 * v] = Math.round(Math.min(1, Math.max(0, s)) * 65535);
      uv[2 * v + 1] = Math.round(Math.min(1, Math.max(0, t)) * 65535);
      tint[4 * v] = enc(rgb[0]);
      tint[4 * v + 1] = enc(rgb[1]);
      tint[4 * v + 2] = enc(rgb[2]);
      tint[4 * v + 3] = p.stuff[i];
    }
    for (let l = 0; l < 3; l++) {
      const src = p.idx[l];
      if (name === 'skin' && covers.length) {
        // Skin that no piece of clothing hides.
        let keep = KIT.cover[covers[0]][l];
        for (const c of covers.slice(1)) {
          const other = new Set(KIT.cover[c][l]);
          keep = keep.filter((k) => other.has(k));
        }
        for (const k of keep) idx[l].push(o + src[3 * k], o + src[3 * k + 1], o + src[3 * k + 2]);
      } else if (name === 'jeans_f' && coat) {
        for (const k of KIT.cover.skirt[l]) idx[l].push(o + src[3 * k], o + src[3 * k + 1], o + src[3 * k + 2]);
      } else for (let k = 0; k < src.length; k++) idx[l].push(o + src[k]);
    }
    o += p.n;
  }
  const at = {
    position: new THREE.BufferAttribute(pos, 3),
    normal: new THREE.BufferAttribute(nrm, 4, true),
    uv: new THREE.BufferAttribute(uv, 2, true),
    skinIndex: new THREE.BufferAttribute(si, 4),
    skinWeight: new THREE.BufferAttribute(sw, 4, true),
    tint: new THREE.BufferAttribute(tint, 4, true),
  };
  return idx.map((list3) => {
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(at)) g.setAttribute(k, a);
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(list3), 1));
    g.boundingSphere = BOUND.clone();
    g.boundingBox = BOX.clone();
    g.userData.real = D.shape;
    return g;
  });
}

// ------------------------------------------------------------------ the skeleton of each body
/** Sets the bones of a character's skeleton to a body: rest positions and inverse bind matrices. */
export function setSkeleton(mesh, shape) {
  const J = KIT.joints[shape];
  const { bones, boneInverses } = mesh.skeleton;
  const rest = mesh.userData.rest;
  for (let i = 0; i < BONES.length; i++) {
    const p = PARENT[i];
    rest[i].set(J[3 * i], J[3 * i + 1], J[3 * i + 2]);
    if (p >= 0) rest[i].sub(_p.fromArray(J, 3 * p));
    bones[i].position.copy(rest[i]);
    boneInverses[i].makeTranslation(-J[3 * i], -J[3 * i + 1], -J[3 * i + 2]);
  }
  mesh.userData.real = shape;
  mesh.userData.handY = J[3 * B.fingersL + 1] - J[3 * B.lowerArmL + 1] + PEOPLE.grip;
}
const _p = new THREE.Vector3();

// ------------------------------------------------------------------ the material they share
const LIGHT = /* glsl */ `
#if NUM_DIR_LIGHTS > 0
{
  float skin = smoothstep(0.75, 0.95, vTint.w);
  float hair = smoothstep(0.36, 0.48, vTint.w) * (1.0 - skin);
  float gloss = smoothstep(0.1, 0.25, vTint.w) * smoothstep(0.42, 0.3, vTint.w);
  float cloth = 1.0 - skin - hair - gloss;
  vec3 V = normalize(vViewPosition);
  vec3 L = directionalLights[0].direction;
  float nl = dot(normal, L);
  float edge = 1.0 - saturate(dot(normal, V));
  vec3 lit = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.02));
  float ndh = saturate(dot(normal, normalize(L + V)));
  // Skin: a dull shine, blood in the edge of the shadow. Hair: a gleam along the strands. Glass, visors, eyes: a sharp one.
  reflectedLight.directDiffuse += lit * (pow(ndh, 22.0) * 0.11 * skin + pow(ndh, 12.0) * 0.045 * hair + pow(ndh, 90.0) * 0.8 * gloss);
  reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.085, 0.016, 0.007) * skin * smoothstep(-0.45, 0.0, nl) * smoothstep(0.4, 0.0, nl);
  float k = 1.0 + cloth * 0.4 * edge * edge * edge;
  reflectedLight.directDiffuse *= k;
  reflectedLight.indirectDiffuse *= k;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.05, 0.03, 0.02) * skin * edge;
}
#endif`;

let MAT = null;
export function peopleMaterial() {
  if (MAT) return MAT;
  const tex = (img, srgb) => {
    const t = new THREE.Texture(img);
    t.flipY = false;
    t.premultiplyAlpha = false;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = PEOPLE.sharp;
    t.needsUpdate = true;
    return t;
  };
  MAT = new THREE.MeshLambertMaterial({ map: tex(KIT.albedo, true), normalMap: tex(KIT.tilt, false), normalScale: new THREE.Vector2(PEOPLE.relief, -PEOPLE.relief), side: THREE.DoubleSide, alphaTest: 0.45 });
  MAT.name = 'people';
  MAT.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 tint;\nvarying vec4 vTint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvTint = vec4(tint.rgb * tint.rgb * 2.0, tint.a);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vTint;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n\tdiffuseColor.rgb *= vTint.rgb;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LIGHT}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * mix(vec3(0.11), vec3(0.24, 0.19, 0.17), smoothstep(0.75, 0.95, vTint.w));');
  };
  MAT.customProgramCacheKey = () => 'nc-people';
  return MAT;
}

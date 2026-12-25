import * as THREE from 'three';
import { MeshBuilder, col } from './MeshBuilder.js';
import { TILE } from './Textures.js';
import { makeCircle } from '../physics/Collision.js';
import { CURB } from './CityLayout.js';
import { ROPE, siteOf, sitePoint } from './Sites.js';
import { hills } from './Wilds.js';
import { beam, glowing, lathe } from './Shapes.js';
import { rectPoly } from './CityBuilder.js';

// What stands out over the roofs or moves: the Milad tower (seen from all over town), the big wheel
// by the lake and the cable cars up to Tochal. What is on the ground belongs to the chunks like any
// other building (the `build...` functions, called by Landmarks.js); the rest is made once by
// `buildSky` and stays.

const Y = CURB;
const CONC = '#d9d6cc';

/** A mesh that stays loaded, made in the coordinates of a site. */
export function tallMesh(city, s, fn, { shadow = false } = {}) {
  const M = new MeshBuilder({ extra: { glow: 1 } });
  fn(M);
  const mesh = new THREE.Mesh(M.build(), city.mats.tall);
  mesh.position.set(s.x, 0, s.z);
  mesh.rotation.y = s.h;
  mesh.castShadow = shadow;
  city.group.add(mesh);
  return mesh;
}

// ---- The Milad tower -------------------------------------------------------------------------------------

export const MILAD = { shaft: 142, pod: 163, top: 205 };

export function buildMilad({ city, s, D, N }) {
  city.ground.flat(s.x0, s.z0, s.x1, s.z1, Y, col('#c9c4b8'), 6);
  // The round foyer at its foot.
  lathe(city.chunk(0, 0).marble, 0, 0, [[13, Y], [13, Y + 0.3], [12.4, Y + 0.3], [12.4, Y + 0.6]], 32, '#ddd8cc', { flat: true });
  const n = 16;
  const poly = Array.from({ length: n }, (_, i) => {
    const a = -(i / n) * Math.PI * 2;
    return [Math.cos(a) * 10.8, Math.sin(a) * 10.8];
  });
  city.facade(poly, Y, Y + 6.4, { tint: '#ffffff', upperTile: TILE.CURTAIN, floorH: 3.2, bayW: 4.2, roofTint: '#cfcbc0' });
  city.physics.addStatic(makeCircle(0, 0, 13, Y, Y + 0.3, 'static'));
  city.physics.addStatic(makeCircle(0, 0, 10.8, Y, Y + 60, 'building'));
  D.cylinder(0, Y + 6.4, 0, 11.5, 11.5, 0.5, 24, col('#eeeae0'));
  D.box(0, Y + 3.9, 12, 6.4, 0.3, 3, col('#eeeae0'), { bottom: true });
  city.sign(0, Y + 4.3, 13.55, 0, 1, 'lm_milad', 1.1, 6);
  for (const [x, z] of [[-9.6, 9.6], [9.6, 9.6], [-9.6, -9.6], [9.6, -9.6]]) {
    D.box(x, Y + 0.18, z, 0.7, 0.36, 0.7, col('#33383f'));
    N.box(x, Y + 0.38, z, 0.5, 0.03, 0.5, col('#fff0cf'));
    city.lightSpots.push([x, Y + 0.6, z, 1.6, 1.2, 1.05, 0.8]);
  }
  for (const k of [-1, 1]) {
    city.props.add('planter', k * 5.6, 12.9, 0);
    city.props.add('cypress', k * 12.4, 4, 0, { scale: 0.9 });
    city.props.add('cypress', k * 12.4, -4, 0, { scale: 0.9 });
  }
}

function miladSky(city) {
  const s = siteOf('milad');
  const { shaft: S, pod: P, top: T } = MILAD;
  tallMesh(city, s, (M) => {
    // An eight-sided shaft with deep grooves, wider at the foot.
    const n = 8;
    for (let i = 0; i < n; i++) {
      const [a, b, c] = [i, i + 0.5, i + 1].map((k) => (k / n) * Math.PI * 2);
      const R = (y) => 4.6 + 3.4 * Math.pow(1 - y / S, 2.4);
      const rows = 12;
      for (let j = 0; j < rows; j++) {
        const [y0, y1] = [(S * j) / rows, (S * (j + 1)) / rows];
        const p = (t, y, k) => [Math.cos(t) * R(y) * k, Y + y, Math.sin(t) * R(y) * k];
        const g = 1.0 - 0.55 * (j / rows);
        const out = '#e2dfd5';
        glowing(M, g, () => {
          M.quad(p(b, y0, 0.99), p(a, y0, 1), p(a, y1, 1), p(b, y1, 0.99), col(i % 2 ? CONC : out));
          M.quad(p(c, y0, 1), p(b, y0, 0.99), p(b, y1, 0.99), p(c, y1, 1), col(i % 2 ? CONC : out));
        });
        // A rib on every corner.
        const q = [Math.cos(a), Math.sin(a)];
        beam(M, [q[0] * R(y0) * 1.03, Y + y0, q[1] * R(y0) * 1.03], [q[0] * R(y1) * 1.03, Y + y1, q[1] * R(y1) * 1.03], 0.5, 0.5, '#efece2', 4, g);
      }
    }
    // The head: a basket that opens upwards, bands of windows, the ring of the gallery.
    const w = '#e9e7df';
    const g = '#4d7f96';
    lathe(M, 0, 0, [[4.4, Y + S - 7], [6.2, Y + S - 3.5], [10.6, Y + S + 0.5], [12.6, Y + S + 3]], 32, (i) => (i % 2 ? '#c9c6bc' : w), { glow: 0.9 });
    const r = [12.8, 13.6, 14.3, 14.6, 13.4, 11.2];
    for (let k = 0; k < r.length; k++) {
      const y = Y + S + 3 + k * 2.7;
      lathe(M, 0, 0, [[r[k], y], [r[k] + 0.35, y + 0.1], [r[k] + 0.35, y + 0.8], [r[k], y + 0.9]], 32, w, { glow: 0.8, flat: true });
      lathe(M, 0, 0, [[r[k], y + 0.9], [r[k], y + 2.7]], 32, (i) => (i % 4 === 0 ? '#e9e7df' : g), { glow: 1.9, flat: true });
      if (k) lathe(M, 0, 0, [[Math.max(r[k], r[k - 1]), y], [Math.min(r[k], r[k - 1]) - 0.4, y + 0.05]], 32, w, { glow: 0.5, flat: true });
    }
    lathe(M, 0, 0, [[11.2, Y + P - 3.8], [10.4, Y + P - 2.6], [6.4, Y + P - 0.6], [3.2, Y + P + 1.2], [2.2, Y + P + 4]], 32, (i) => (i % 2 ? '#d4d1c7' : w), { glow: 0.7 });
    // The mast.
    const mast = [2.1, 1.7, 1.3, 0.95, 0.6, 0.35];
    mast.forEach((q, k) => {
      const [y0, y1] = [P + 3 + ((T - P - 3) * k) / mast.length, P + 3 + ((T - P - 3) * (k + 1)) / mast.length];
      lathe(M, 0, 0, [[q, Y + y0], [q, Y + y1]], 8, k % 2 ? '#d8d5cc' : '#c8452f', { glow: 0.8 });
      lathe(M, 0, 0, [[q + 0.25, Y + y1 - 0.3], [q + 0.25, Y + y1]], 8, w, { glow: 0.8 });
    });
  });
  // Red lamps against aeroplanes: they blink and shine through any haze.
  const B = new MeshBuilder();
  for (const y of [MILAD.top + 0.6, (P + T) / 2 + 2]) B.box(0, Y + y, 0, 1.3, 1.3, 1.3, col('#ff2a20'), { bottom: true });
  for (let i = 0; i < 4; i++) B.box(Math.cos((i * Math.PI) / 2) * 14.9, Y + S + 12, Math.sin((i * Math.PI) / 2) * 14.9, 0.8, 0.8, 0.8, col('#ff2a20'), { bottom: true });
  const lamps = new THREE.Mesh(B.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  lamps.position.set(s.x, 0, s.z);
  city.group.add(lamps);
  city.landmarks.push({ x: s.x, y: MILAD.top, z: s.z, kind: 'milad' });
  city.animated.push({
    update(dt, t) {
      lamps.visible = city.mats.night.value > 0.25 && t % 1.7 < 0.95;
    },
  });
}

// ---- The big wheel ----------------------------------------------------------------------------------------------

const WHEEL = { y: 17.6, r: 14.6, n: 16 };

export function buildWheel({ city, s, M, D, N }) {
  city.ground.flat(s.x0, s.z0, s.x1, s.z1, Y, col('#c9b89a'), 6);
  D.box(0, Y + 0.25, 0, 15, 0.5, 6.4, col('#b4307a'), { topColor: col('#d9d2c4') });
  city.collideRect(-7.5, -3.2, 7.5, 3.2, 0.5, Y, 'static');
  D.box(-9.2, Y + 0.12, 0, 3.4, 0.24, 3, col('#d9d2c4'));
  city.collideRect(-10.9, -1.5, -7.5, 1.5, 0.24, Y, 'static');
  const hub = Y + WHEEL.y;
  for (const z of [-2.5, 2.5]) {
    for (const x of [-7, 7]) {
      beam(M, [x, Y + 0.4, z * 1.15], [0, hub, z * 0.8], 0.42, 0.28, '#f1efe8', 7, 1);
      city.physics.addStatic(makeCircle(x, z * 1.15, 0.5, Y, Y + 4, 'pole'));
    }
    beam(M, [-3.9, Y + 8, z * 0.97], [3.9, Y + 8, z * 0.97], 0.2, 0.2, '#f1efe8', 6, 1);
  }
  // The ticket booth and the name.
  const poly = rectPoly(-16, -2.4, -11.8, 2.4);
  city.facade(poly, Y, Y + 3, { tint: '#ffd6e6', upperTile: TILE.STORE, floorH: 3, bayW: 3 });
  city.collideRect(-16, -2.4, -11.8, 2.4, 3.2);
  D.box(-13.9, Y + 3.15, 0, 5.2, 0.3, 5.8, col('#b4307a'), { bottom: true });
  for (const k of [-1, 1]) city.sign(-13.9, Y + 3.35, k * 2.5, 0, k, 'lm_wheel', 1.1, 5.4);
  for (const x of [9.5, 12.5, 15.4]) {
    city.props.add('bench', x, 3.6, 0);
    N.cylinder(x, Y + 3.4, -3.8, 0.22, 0.22, 0.4, 8, col(['#ff9ad0', '#fff0a8', '#9ae6ff'][Math.round(x) % 3]));
    D.cylinder(x, Y, -3.8, 0.06, 0.08, 3.4, 6, col('#f1efe8'));
    city.physics.addStatic(makeCircle(x, -3.8, 0.12, Y, Y + 3.4, 'pole'));
  }
  city.lightSpots.push([0, Y + 3, 3, 3, 1.3, 0.6, 1]);
}

function wheelSky(city) {
  const s = siteOf('wheel');
  const { y, r, n } = WHEEL;
  const colours = ['#ff5a9e', '#ffc23d', '#3fc6e0', '#7ddc6a'];
  // The wheel itself, round its hub at (0, 0, 0).
  const mesh = tallMesh(city, s, (M) => {
    for (const z of [-1.5, 1.5]) {
      for (let i = 0; i < n * 2; i++) {
        const [a, b] = [(i / (n * 2)) * Math.PI * 2, ((i + 1) / (n * 2)) * Math.PI * 2];
        const p = (t, q) => [Math.cos(t) * q, Math.sin(t) * q, z];
        beam(M, p(a, r), p(b, r), 0.15, 0.15, colours[i % 4], 5, 2.4);
        beam(M, p(a, r * 0.86), p(b, r * 0.86), 0.09, 0.09, '#f1efe8', 4, 1.5);
        if (i % 2 === 0) beam(M, [0, 0, z], p(a, r), 0.1, 0.1, '#f1efe8', 4, 1.3);
      }
    }
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      beam(M, [Math.cos(a) * r, Math.sin(a) * r, -1.5], [Math.cos(a) * r, Math.sin(a) * r, 1.5], 0.09, 0.09, '#c9ced1', 4, 1);
    }
    beam(M, [0, 0, -2.4], [0, 0, 2.4], 0.7, 0.7, '#c9ced1', 10, 1);
  });
  mesh.position.y = Y + y;
  // Cabins hang straight whatever the wheel does.
  const K = new MeshBuilder({ extra: { glow: 1 } });
  glowing(K, 0.7, () => {
    K.box(0, -1.75, 0, 1.7, 0.9, 1.9, col('#ffffff'), { bottom: true });
    K.box(0, -0.35, 0, 1.9, 0.18, 2.1, col('#ffffff'), { bottom: true });
    for (const x of [-0.8, 0.8]) for (const z of [-0.88, 0.88]) K.box(x, -0.85, z, 0.08, 0.95, 0.08, col('#e8e8e8'));
    K.box(0, -0.13, 0, 0.16, 0.36, 0.16, col('#c9ced1'));
  });
  const cabins = new THREE.InstancedMesh(K.build(), city.mats.tall, n);
  cabins.frustumCulled = false;
  const at = new THREE.Matrix4();
  const site = new THREE.Matrix4().makeRotationY(s.h).setPosition(s.x, Y + y, s.z);
  for (let i = 0; i < n; i++) cabins.setColorAt(i, col(colours[i % 4]));
  city.group.add(cabins);
  let turn = 0;
  city.animated.push({
    update(dt, t, x, z) {
      const near = Math.hypot(x - s.x, z - s.z) < 420;
      cabins.visible = near;
      turn += dt * 0.09;
      if (!near) return;
      mesh.rotation.set(0, s.h, 0);
      mesh.rotateZ(turn);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + turn;
        at.makeRotationZ(Math.sin(t * 0.9 + i) * 0.05).setPosition(Math.cos(a) * r, Math.sin(a) * r, 0);
        cabins.setMatrixAt(i, at.premultiply(site));
      }
      cabins.instanceMatrix.needsUpdate = true;
    },
  });
}

// ---- The cable cars of Tochal -------------------------------------------------------------------------------------

/** Where the ropes hang: the head of every pylon in the coordinates of the map, station first. */
export function ropeLine() {
  const s = siteOf('telecabin');
  const [x0, z0] = sitePoint(s, 0, -4.5);
  // Up the slope towards the north. (No house stands under the rope, see housesOf.)
  return [[x0, Y + 8.4, z0], ...ROPE.map(([x, z, h]) => [x, hills(x, z, -620 - z) + h, z])];
}
const APART = 2.3; // half the distance between the rope up and the rope down

export function buildTelecabin({ city, s, M, D }) {
  city.ground.flat(s.x0, s.z0, s.x1, s.z1, Y, col('#b5ad9a'), 6);
  const poly = rectPoly(-9.5, -7.4, 9.5, 2.4);
  city.facade(poly, Y, Y + 5.6, { tint: '#ffffff', groundH: 5.6, groundTile: TILE.CURTAIN, upperTile: TILE.CURTAIN, floorH: 5.6, bayW: 4.4, front: (i) => i === 0, sideTile: TILE.PLASTER, sideGround: TILE.PLASTER });
  city.collideRect(-9.5, -7.4, 9.5, 2.4, 5.6);
  // A red roof that rises towards the mountain, open where the cabins leave.
  for (const x of [-9, 9]) for (const z of [-7, 2]) D.box(x, Y + 7.9, z, 0.4, 4.6, 0.4, col('#8f969c'));
  glowing(M, 0.8, () => {
    const roof = [[-10.4, Y + 9.2, 3.4], [10.4, Y + 9.2, 3.4], [10.4, Y + 11.8, -8.4], [-10.4, Y + 11.8, -8.4]];
    M.quad(...roof, col('#c8322b'));
    M.quad(...roof.slice().reverse(), col('#e9e2d4'));
    for (const x of [-10.4, 10.4]) M.box(x, Y + 10.4, -2.5, 0.25, 0.4, 12.2, col('#8f241f'), { rotX: 0.216 });
  });
  D.cylinder(0, Y + 7.7, -2.4, 2.4, 2.4, 0.4, 20, col('#e0b03a'));
  D.cylinder(0, Y + 5.6, -2.4, 0.4, 0.5, 2.2, 8, col('#4a5058'));
  D.box(0, Y + 4.4, 3.1, 19, 0.24, 1.8, col('#c8322b'), { bottom: true });
  city.sign(0, Y + 5.0, 2.5, 0, 1, 'lm_telecabin', 1.15, 9);
  for (const x of [-7, 7]) city.props.add('bench', x, 5.4, 0);
  for (const x of [-10.8, 10.8]) city.props.add('cypress', x, 5.6, 0, { scale: 0.9 });
}

function cableSky(city) {
  const line = ropeLine();
  const side = (i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    return [(b[2] - a[2]) / l, -(b[0] - a[0]) / l];
  };
  // The rope between two pylons hangs a little.
  const rope = (i, t, k) => {
    const [a, b] = [line[i], line[i + 1]];
    const [p, q] = [side(i), side(i + 1)];
    const m = (u, v) => u + (v - u) * t;
    return [m(a[0] + p[0] * APART * k, b[0] + q[0] * APART * k), m(a[1], b[1]) - 16 * t * (1 - t) * (i ? 0.35 : 0.4), m(a[2] + p[1] * APART * k, b[2] + q[1] * APART * k)];
  };
  tallMesh(city, { x: 0, z: 0, h: 0 }, (M) => {
    for (let i = 0; i < line.length - 1; i++) {
      for (const k of [-1, 1]) for (let j = 0; j < 6; j++) beam(M, rope(i, j / 6, k), rope(i, (j + 1) / 6, k), 0.07, 0.07, '#3a3f45', 3, 0.2);
    }
    line.slice(1).forEach(([x, y, z], i) => {
      const [px, pz] = side(i + 1);
      const foot = hills(x, z, -620 - z) - 3;
      beam(M, [x, foot, z], [x, y + 0.4, z], 0.75, 0.45, '#c9ced1', 8, 0.5);
      beam(M, [x - px * (APART + 0.6), y + 0.3, z - pz * (APART + 0.6)], [x + px * (APART + 0.6), y + 0.3, z + pz * (APART + 0.6)], 0.22, 0.22, '#c8322b', 6, 0.7);
    });
    // The upper station.
    const [x, y, z] = line.at(-1);
    glowing(M, 0.9, () => {
      M.box(x - 2, y - 6, z - 7, 16, 14, 11, col('#e9e2d4'));
      M.box(x - 2, y + 1.6, z - 7, 18, 1.2, 13, col('#c8322b'), { bottom: true });
    });
  });
  const K = new MeshBuilder({ extra: { glow: 1 } });
  glowing(K, 0.8, () => {
    K.box(0, -0.8, 0, 0.09, 1.7, 0.09, col('#5a6068'));
    K.box(0, -2.5, 0, 1.7, 1.9, 1.9, col('#ffffff'), { bottom: true });
    K.box(0, -2.2, 0, 1.76, 0.85, 1.96, col('#5f8ea2'));
    K.box(0, -1.5, 0, 1.8, 0.14, 2.0, col('#ffffff'));
  });
  const n = 14;
  const cabins = new THREE.InstancedMesh(K.build(), city.mats.tall, n);
  cabins.frustumCulled = false;
  for (let i = 0; i < n; i++) cabins.setColorAt(i, col(['#e0453a', '#f2c230', '#3f8fd0', '#ffffff'][i % 4]));
  city.group.add(cabins);
  const at = new THREE.Matrix4();
  const spans = line.length - 1;
  let run = 0;
  city.animated.push({
    update(dt, _t, x, z) {
      const near = Math.hypot(x - line[0][0], z - line[0][2]) < 520;
      cabins.visible = near;
      run = (run + dt * 0.009) % 1;
      if (!near) return;
      for (let i = 0; i < n; i++) {
        const q = ((i / n + run) % 1) * 2;
        const up = q < 1;
        const p = (up ? q : 2 - q) * spans;
        const k = Math.min(spans - 1, Math.floor(p));
        const [cx, cy, cz] = rope(k, p - k, up ? 1 : -1);
        const [sx, sz] = side(k);
        at.makeRotationY(Math.atan2(sz, -sx)).setPosition(cx, cy, cz);
        cabins.setMatrixAt(i, at);
      }
      cabins.instanceMatrix.needsUpdate = true;
    },
  });
}

/** Everything that stands above the city or moves over it. Made once. */
export function buildSky(city) {
  miladSky(city);
  wheelSky(city);
  cableSky(city);
}

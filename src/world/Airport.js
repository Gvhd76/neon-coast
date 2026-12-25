import { col } from './MeshBuilder.js';
import { TILE } from './Textures.js';
import { makeCircle } from '../physics/Collision.js';
import { CURB } from './CityLayout.js';
import { siteOf } from './Sites.js';
import { glowing, hull, lathe } from './Shapes.js';
import { rectPoly } from './CityBuilder.js';
import { tallMesh } from './SkyMarks.js';

// Mehrabad: the terminal, the runway with its apron, hangars, the control tower and the airliner that
// takes off, comes back and lands. (No airline: white and blue, without a name.)

const Y = CURB;
const STRIP = 12.5; // middle of the runway in the coordinates of its site
const HALF = 168; // half its length

/** An airliner about 25 m long. Its nose looks along +x, its wheels stand at y. */
export function airliner(M, x, y, z, h = 0) {
  const c = Math.cos(h);
  const s = Math.sin(h);
  /** (forward, up, to its right) to the frame. */
  const T = (f, u, r) => [x + f * c + r * s, y + u, z - f * s + r * c];
  const white = '#f4f6f7';
  const blue = '#2364a0';
  const up = 2.7;
  hull(M, T, [[-13, 0.15, up + 0.9], [-10.5, 0.75, up + 0.55], [-7, 1.35, up + 0.1], [-4, 1.5, up], [7.5, 1.5, up], [9.8, 1.3, up - 0.1], [11.4, 0.85, up - 0.3], [12.4, 0.12, up - 0.5]], 14, (i, j) => (i > 7 ? '#c3ccd2' : j < 2 ? blue : white), 0.7);
  /** A flat part: root and tip are [front, back, up, right]. */
  const wing = (a, b, t, color) => {
    const k = col(color);
    glowing(M, 0.6, () => {
      const P = (q, front, d) => T(front ? q[0] : q[1], q[2] + d, q[3]);
      const V = (d) => [P(a, true, d), P(a, false, d), P(b, false, d), P(b, true, d)];
      const [u, l] = [V(t), V(-t)];
      M.quad(...u, k);
      M.quad(...u.slice().reverse(), k);
      M.quad(...l, k);
      M.quad(...l.slice().reverse(), k);
    });
  };
  for (const q of [-1, 1]) {
    wing([3.4, -2.4, up - 0.8, q * 1.2], [-2.6, -4.2, up + 0.1, q * 12], 0.12, '#dfe5e8');
    wing([-9.6, -12.2, up + 0.8, q * 0.5], [-11.6, -12.8, up + 1, q * 4.4], 0.07, '#dfe5e8');
    // Engines.
    hull(M, (f, u, r) => T(f, u, r + q * 4.6), [[0.6, 0.3, up - 1.35], [1.2, 0.62, up - 1.4], [3.4, 0.8, up - 1.45], [3.8, 0.7, up - 1.45], [3.5, 0.1, up - 1.45]], 10, blue, 0.5);
  }
  // The fin.
  glowing(M, 0.8, () => {
    for (const d of [-0.1, 0.1]) {
      const v = [T(-8.6, up + 1, d), T(-12.4, up + 1, d), T(-13.2, up + 5, d), T(-11.8, up + 5, d)];
      M.quad(...v, col(blue));
      M.quad(...v.slice().reverse(), col(blue));
    }
  });
  const rot = h;
  const bx = (f, u, r, l, hh, w, k) => {
    const p = T(f, u, r);
    M.box(...p, l, hh, w, col(k), { rotY: rot, bottom: true });
  };
  // Windows, the cockpit, the doors, the wheels.
  for (const q of [-1, 1]) {
    for (let f = -6; f <= 7; f += 0.95) bx(f, up + 0.42, q * 1.44, 0.42, 0.42, 0.06, '#22303a');
    bx(10.5, up + 0.45, q * 0.55, 0.9, 0.36, 0.5, '#22303a');
    for (const f of [8.4, -7.2]) bx(f, up + 0.2, q * 1.36, 0.8, 1.4, 0.08, '#b9c4ca');
    bx(-1, 0.45, q * 2.1, 1.5, 0.9, 0.5, '#22252a');
    bx(-1, 1.4, q * 2.1, 0.25, 1.4, 0.25, '#8a9298');
  }
  bx(8.8, 0.4, 0, 0.8, 0.8, 0.5, '#22252a');
  bx(8.8, 1.2, 0, 0.2, 1.2, 0.2, '#8a9298');
}

export function buildTerminal({ city, s, M, D, N }) {
  const hw = s.w / 2;
  city.ground.flat(s.x0, s.z0, s.x1, s.z1, Y, col('#c9c6be'), 6);
  const part = (x0, z0, x1, z1, h) => {
    const poly = rectPoly(x0, z0, x1, z1);
    city.facade(poly, Y, Y + h, { tint: '#ffffff', upperTile: TILE.CURTAIN, floorH: 4, bayW: 5, roofTint: '#d5d8d8' });
    city.collideRect(x0, z0, x1, z1, h);
  };
  part(-hw + 0.5, -8.4, hw - 0.5, 4, 8);
  part(-14, -8.6, 14, 5, 12);
  // A roof like a wing over the whole front.
  glowing(M, 0.9, () => {
    const n = 12;
    const y = (t) => Y + 8.5 + 4.6 * Math.pow(Math.sin(t * Math.PI), 1.6);
    for (let i = 0; i < n; i++) {
      const [t0, t1] = [i / n, (i + 1) / n];
      const [x0, x1] = [-hw + t0 * s.w, -hw + t1 * s.w];
      const [y0, y1] = [y(t0), y(t1)];
      const top = [[x0, y0 + 0.6, 8.6], [x1, y1 + 0.6, 8.6], [x1, y1 + 0.2, -8.9], [x0, y0 + 0.2, -8.9]];
      M.quad(...top, col('#f1f2ef'));
      const low = [[x0, y0, 8.6], [x1, y1, 8.6], [x1, y1 - 0.2, -8.9], [x0, y0 - 0.2, -8.9]];
      M.quad(...low.reverse(), col('#e4e2da'));
      M.quad([x0, y0, 8.6], [x1, y1, 8.6], [x1, y1 + 0.6, 8.6], [x0, y0 + 0.6, 8.6], col('#ffffff'));
    }
    for (const x of [-33, -22, -11, 11, 22, 33]) {
      const t = (x + hw) / s.w;
      M.box(x, (Y + y(t)) / 2, 7.4, 0.5, y(t) - Y, 0.5, col('#f1f2ef'));
      city.physics.addStatic(makeCircle(x, 7.4, 0.35, Y, Y + 8, 'pole'));
    }
  });
  D.box(0, Y + 7.4, 5.4, 22, 2, 0.3, col('#1c4f8f'));
  city.sign(0, Y + 6.7, 5.6, 0, 1, 'lm_terminal', 1.5, 16);
  for (const x of [-30, -20, 20, 30]) {
    D.box(x, Y + 1.5, 4.1, 3.4, 3, 0.16, col('#2b3a44'));
    N.box(x, Y + 3.2, 4.2, 3.4, 0.16, 0.1, col('#dff1ff'));
    city.lightSpots.push([x, Y + 2, 5, 1.8, 0.9, 1, 1.2]);
  }
  for (const x of [-24, -12, 12, 24]) city.props.add('bench', x, 5.6, 0);
}

export function buildRunway({ city, M, D, N }) {
  const G = city.markings;
  const line = (x0, z0, x1, z1, color = '#f1f0e8') => G.flat(x0, z0, x1, z1, Y + 0.014, col(color));
  G.flat(-HALF - 4, STRIP - 13, HALF + 4, STRIP + 13, Y + 0.006, col('#474b50'));
  G.flat(-120, -27, 120, STRIP - 13, Y + 0.006, col('#8f9498'));
  for (let x = -HALF + 34; x < HALF - 34; x += 12) line(x, STRIP - 0.4, x + 7, STRIP + 0.4);
  for (const z of [STRIP - 11.6, STRIP + 11.3]) line(-HALF, z, HALF, z + 0.35);
  for (const k of [-1, 1]) {
    for (let i = -5; i <= 5; i++) if (i) line(Math.min(k * (HALF - 3), k * (HALF - 19)), STRIP + i * 1.9 - 0.6, Math.max(k * (HALF - 3), k * (HALF - 19)), STRIP + i * 1.9 + 0.6);
    for (const v of [-4.5, 4.5]) line(Math.min(k * 112, k * 126), STRIP + v - 1.1, Math.max(k * 112, k * 126), STRIP + v + 1.1);
  }
  line(-118, -4.2, 118, -3.9, '#e8b92e');
  for (const x of [-26, 14, 54]) line(x - 0.15, -26, x + 0.15, -4, '#e8b92e');
  for (let x = -HALF; x <= HALF; x += 16) {
    for (const z of [STRIP - 12.6, STRIP + 12.6]) {
      D.box(x, Y + 0.12, z, 0.3, 0.24, 0.3, col('#4a4f55'));
      N.box(x, Y + 0.28, z, 0.22, 0.1, 0.22, col(Math.abs(x) > HALF - 20 ? '#ff5a4a' : '#ffe9b0'));
    }
  }
  // Two airliners at their stands, nose towards the terminal.
  for (const x of [14, 54]) {
    airliner(M, x, Y, -14, Math.PI / 2);
    city.collideRect(x - 1.7, -26.6, x + 1.7, -1.4, 3.2, Y + 1.1, 'vehicle');
    city.collideRect(x - 12, -15, x + 12, -9.6, 0.6, Y + 1.8, 'vehicle');
    for (const [u, v] of [[0, -22.8], [-2.1, -13], [2.1, -13]]) city.physics.addStatic(makeCircle(x + u, v, 0.5, Y, Y + 1.4, 'vehicle'));
  }
  // Stairs on wheels and a train of luggage carts.
  for (let i = 0; i < 6; i++) D.box(31 - i * 0.55, Y + 0.3 + i * 0.36, -18, 0.6, 0.5 + i * 0.1, 1.7, col('#d9dde0'));
  for (let i = 0; i < 4; i++) {
    const x = 36 + i * 2.6;
    D.box(x, Y + 0.5, -6.2, 2.1, 0.3, 1.4, col('#e8b92e'));
    if (i) for (let k = 0; k < 3; k++) D.box(x - 0.6 + k * 0.6, Y + 0.9, -6.2, 0.5, 0.55, 1, col(['#7a3a2a', '#2f4f7a', '#3f6a4a'][(k + i) % 3]));
    else D.box(x, Y + 1.1, -6.2, 1, 1, 1.2, col('#f1efe8'));
    city.collideRect(x - 1.1, -6.9, x + 1.1, -5.5, 1.3, Y, 'vehicle');
  }
  // Two round hangars.
  for (const x of [-76, -47]) { // (west of them is the shooting range)
    const n = 10;
    const p = Array.from({ length: n + 1 }, (_, i) => [x - Math.cos((i / n) * Math.PI) * 13, Y + 3 + Math.sin((i / n) * Math.PI) * 8]);
    glowing(M, 0.6, () => {
      for (let i = 0; i < n; i++) {
        M.quad([p[i][0], p[i][1], -7], [p[i + 1][0], p[i + 1][1], -7], [p[i + 1][0], p[i + 1][1], -27], [p[i][0], p[i][1], -27], col(i % 2 ? '#c5ccd1' : '#b4bcc2'));
        for (const [z, f] of [[-7, true], [-27, false]]) {
          const q = [[p[i][0], Y, z], [p[i + 1][0], Y, z], [p[i + 1][0], p[i + 1][1], z], [p[i][0], p[i][1], z]];
          M.quad(...(f ? q : q.reverse()), col('#9aa4ab'));
        }
      }
      for (const k of [-1, 1]) {
        const q = [[x + k * 13, Y, k * -10 - 17], [x + k * 13, Y, k * 10 - 17], [x + k * 13, Y + 3, k * 10 - 17], [x + k * 13, Y + 3, k * -10 - 17]];
        M.quad(...q.reverse(), col('#a9b2b8'));
      }
    });
    D.box(x, Y + 3.9, -6.95, 18, 7.8, 0.12, col('#2c343b'));
    for (let u = -7.5; u <= 7.5; u += 3) D.box(x + u, Y + 3.9, -6.85, 0.14, 7.8, 0.1, col('#5a656d'));
    N.box(x, Y + 8.1, -6.8, 10, 0.2, 0.1, col('#dff1ff'));
    city.collideRect(x - 13, -27, x + 13, -7, 9);
  }
  // The control tower.
  const tx = 96;
  const tz = -19;
  lathe(M, tx, tz, [[2.6, Y], [2.1, Y + 8], [2, Y + 21], [3.6, Y + 23.6]], 12, (i) => (i % 3 ? '#e9e6dc' : '#d4d0c4'), { glow: 0.8 });
  lathe(M, tx, tz, [[3.6, Y + 23.6], [4.4, Y + 24.4]], 12, '#f1efe8', { glow: 0.8 });
  lathe(M, tx, tz, [[4.2, Y + 24.4], [4.9, Y + 27.4]], 12, '#6fa3b8', { glow: 1.5, flat: true });
  lathe(M, tx, tz, [[5.2, Y + 27.4], [5.2, Y + 27.9], [0, Y + 28.8]], 12, '#f1efe8', { glow: 0.8, flat: true });
  D.cylinder(tx, Y + 28.6, tz, 0.08, 0.12, 5, 6, col('#c8452f'));
  N.box(tx, Y + 33.6, tz, 0.4, 0.4, 0.4, col('#ff2a2a'));
  city.physics.addStatic(makeCircle(tx, tz, 2.6, Y, Y + 29, 'building'));
}

/** Where the airliner is `t` seconds into its round: along x (of the site), up, nose up, turn. */
const RUN = { wait: 14, roll: 15, climb: 26, away: 26, sink: 26, brake: 10, turn: 7, back: 34 };
export const FLIGHT = Object.values(RUN).reduce((a, b) => a + b, 0);
const SLOPE = 0.21; // of the way up and down: clear of the roofs beyond the runway
const DOWN = -98; // where it touches down
export function flight(t) {
  const L = HALF - 22; // of the way along the strip that it uses
  const v = 62; // when it leaves the ground, m/s along
  let q = t % FLIGHT;
  const step = (d) => {
    if (q < d) return q / d;
    q -= d;
    return -1;
  };
  const at = (x, y, pitch, turn, side = 0, seen = true) => ({ x, y, pitch, turn, side, seen });
  let k = step(RUN.wait);
  if (k >= 0) return at(-L, 0, 0, 0);
  k = step(RUN.roll);
  if (k >= 0) return at(-L + 230 * k ** 2.4, 0, k > 0.9 ? (k - 0.9) * 1.6 : 0, 0);
  k = step(RUN.climb);
  if (k >= 0) return at(-L + 230 + v * RUN.climb * k, SLOPE * v * RUN.climb * k ** 1.04, 0.16 + 0.1 * Math.min(1, k * 5), 0);
  k = step(RUN.away);
  if (k >= 0) return at(0, 900, 0, 0, 0, false);
  k = step(RUN.sink);
  if (k >= 0) return at(DOWN - v * RUN.sink * (1 - k), SLOPE * v * RUN.sink * (1 - k), 0.1 * k - 0.06, 0);
  k = step(RUN.brake);
  if (k >= 0) return at(DOWN + (L - DOWN) * (1 - (1 - k) ** 2.2), 0, 0.04 * Math.max(0, 1 - k * 7), 0);
  // It turns round at the end and rolls back.
  const ease = (u) => u * u * (3 - 2 * u);
  k = step(RUN.turn);
  if (k >= 0) return at(L, 0, 0, Math.PI * ease(k));
  k = step(RUN.back - RUN.turn);
  if (k >= 0) return at(L - 2 * L * ease(k), 0, 0, Math.PI);
  k = step(RUN.turn);
  return at(-L, 0, 0, Math.PI * (1 + ease(Math.max(0, k))));
}

/** The airliner that comes and goes. */
export function buildFlight(city) {
  const s = siteOf('runway');
  const mesh = tallMesh(city, s, (M) => airliner(M, 0, 0, 0), { shadow: true });
  let t = 3;
  city.animated.push({
    mesh,
    update(dt, _t, x, z) {
      // It does not set off while someone stands on the runway in its way.
      const dx = x - s.x;
      const dz = z - s.z;
      const along = dx * s.c - dz * s.s;
      const across = dx * s.s + dz * s.c;
      const blocked = Math.abs(along) < HALF + 20 && Math.abs(across - STRIP) < 15;
      const k = t % FLIGHT;
      if (!(blocked && (k < RUN.wait || (k > RUN.wait + RUN.roll + RUN.climb && k < RUN.wait + RUN.roll + RUN.climb + RUN.away)))) t += dt;
      const p = flight(t);
      mesh.visible = p.seen;
      if (!p.seen) return;
      mesh.position.set(s.x + p.x * s.c + STRIP * s.s, Y + p.y, s.z - p.x * s.s + STRIP * s.c);
      mesh.rotation.set(0, s.h + p.turn, p.pitch);
    },
  });
}

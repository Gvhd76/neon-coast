import * as THREE from 'three';
import { col } from '../world/MeshBuilder.js';
import { LENS_SURF } from './CarDetails.js';
import { bead, line, oval, pod, screenEdge, wipers } from './Classic.js';

// The finely modelled parts of every car but the classic saloon (which has its own, Classic.js):
// bars and frame of the grille, rims of the lamps, rubber round the screens, rain gutters, the
// pressed line along the sides, rubbing strips, wipers. Real shapes that catch the light, where the
// plain body has them drawn on.

const RUBBER = '#151517';
const TRIM = '#1b1c1f';
const LENS = new THREE.SphereGeometry(1, 22, 11);

/** T: tools of VehicleModels. */
export function fineParts(D, S, C, body, lights, caster, T) {
  const { PAINT, tint, creaseAt, CREASE } = T;
  const rubber = col(RUBBER);
  const trim = col(TRIM);
  const has = (n) => [].concat(D.extras || []).includes(n);
  const sides = [['l', 1], ['x', -1]];
  const only = 'cabin';
  const [dz0, dz1] = D.door;

  // Grille: bars standing in the dark opening, and the frame round it.
  const G = D.grille;
  if (G) {
    const gy = (G.y0 + G.y1) / 2;
    const gh = (G.y1 - G.y0) / 2;
    const bars = G.frame === '#c9ced4' ? col(G.frame) : col('#33363c');
    const n = G.count * (G.slats === 'h' ? 2 : 1) + 1;
    // (Bars end where the rounded opening does.)
    const reach = (r, s) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), G.n)), 1 / G.n) * r;
    // (And where lamps stand in it.)
    const lamps = !D.lamp.pod && (D.lamp.round || D.lamp.square) ? D.head.filter(([x]) => x < G.w).map(([x]) => x - D.lamp.rx - 0.035) : [];
    const most = Math.min(G.w, ...lamps);
    if (G.slats === 'h') for (let k = 1; k < n; k++) {
      const y = G.y0 + (2 * gh * k) / n;
      const x = Math.min(most, reach(G.w, (y - gy) / gh) - 0.006);
      bead(body, caster, 'f', line([-x, y], [x, y], 22), 0.0052, 0.018, bars, { segs: 4 });
    } else if (G.slats) for (let k = 1; k <= G.count; k++) {
      const x = -G.w + (2 * G.w * k) / (G.count + 1);
      const h = reach(gh, x / G.w) - 0.006;
      bead(body, caster, 'f', line([x, gy - h], [x, gy + h], 5), 0.0055, 0.019, bars, { segs: 4 });
    }
    bead(body, caster, 'f', oval(0, gy, G.w + 0.01, gh + 0.01, G.n, 72), G.frame ? 0.011 : 0.007, G.frame ? 0.025 : 0.018, G.frame ? col(G.frame) : trim, { closed: true, segs: 6 });
  }

  // Lamps: a rim round each unit, a clear dome before the bulb.
  const rim = (ax, x, y, P, sl, w, h) => {
    const path = oval(x, y, P.rx + 0.008, P.ry + 0.008, P.n, 44).map(([a, b]) => [a, b + sl * (a - x)]);
    bead(body, caster, ax, path, w, h, trim, { closed: true, segs: 5 });
  };
  if (!D.lamp.shape && !D.lamp.pod) for (const [x, y] of D.head) {
    const P = D.lamp;
    if (P.round || P.square) continue; // (units of their own)
    for (const sd of [1, -1]) {
      const sl = (P.slant || 0) * sd;
      rim('f', sd * x, y, P, sl, 0.007, 0.018);
      if (P.n >= 6 || P.twin) continue;
      const bx = sd * (x - P.rx * 0.3);
      const by = y + sl * (bx - sd * x);
      const h = caster.cast(caster.candidates('f', bx - 0.02, bx + 0.02, by - 0.02, by + 0.02, 'lower'), 'f', bx, by);
      if (!h) continue;
      const r = Math.min(P.rx * 0.24, P.ry * 0.56) * 1.35;
      body.cls = 3;
      bead(body, caster, 'f', oval(bx, by, r, r, 2, 22), 0.004, 0.025, col('#c4c9cf'), { closed: true, segs: 5 });
      body.cls = null;
    }
  }
  if (D.box?.kind !== 'smooth' && !D.tlamp.shape && !D.tlamp.shapes) for (const [x, y] of D.tail) for (const sd of [1, -1]) rim('r', sd * x, y, D.tlamp, 0, 0.0065, 0.022);
  if (D.fog) for (const sd of [1, -1]) {
    const x = sd * D.fog[0];
    bead(body, caster, 'f', oval(x, D.fog[1], 0.122, 0.042, 4, 36), 0.006, 0.013, trim, { closed: true, segs: 5 });
    const fx = sd * (D.fog[0] + 0.03);
    const h = caster.cast(caster.candidates('f', fx - 0.02, fx + 0.02, D.fog[1] - 0.02, D.fog[1] + 0.02, 'lower'), 'f', fx, D.fog[1]);
    if (!h) continue;
    bead(body, caster, 'f', oval(fx, D.fog[1], 0.037, 0.03, 2, 24), 0.004, 0.019, col('#8f949b'), { closed: true, segs: 5 });
    body.cls = LENS_SURF;
    body.add(LENS, new THREE.Matrix4().makeScale(0.034, 0.027, 0.014).setPosition(h.p[0], h.p[1], h.p[2] + 0.012), col('#aeb7c1'));
    body.cls = null;
  }

  // Along the sides: rubbing strip, pressed line (the front doors carry their own length of both).
  const along = (ax, a, b, yAt, w, h, color, segs) => {
    if (b - a < 0.05) return;
    bead(body, caster, ax, line([a, 0], [b, 0], Math.ceil((b - a) / 0.09)).map(([z]) => [z, yAt(z)]), w, h, color, { segs });
  };
  const st = D.strip;
  for (const [ax] of sides) {
    for (const [a, b] of [[S.zr + 0.2, dz0 - 0.006], [dz1 + 0.006, S.zf - 0.16]]) {
      // (Not across the wheel arches.)
      if (st && st.h < 0.06) along(ax, a, b, () => st.y, st.h / 2, 0.009, tint(st.color, 0.8), 6);
      if (T.creased) along(ax, Math.max(a, S.zr + S.crR + 0.05), Math.min(b, S.zf - S.crF - 0.05), (z) => creaseAt(S, z), CREASE.w, CREASE.h, PAINT, 4);
    }
  }

  // Rain gutters: up the windscreen pillar, along the roof and down behind the rear window.
  for (const [ax] of sides) {
    const rail = [];
    for (let i = 0; i <= 40; i++) {
      const z = C.zRB + 0.09 + ((C.zFB - C.zRB - 0.17) * i) / 40;
      rail.push([z, C.eave(z) + 0.012]);
    }
    bead(body, caster, ax, rail, 0.0075, 0.011, trim, { only, segs: 5 });
    // The seal under the side windows (those of the doors go with them).
    for (const [a, b] of [[C.zRB + 0.16, dz0 + 0.09], [dz1 + 0.01, C.zFB - 0.16]]) {
      if (b - a > 0.05) bead(body, caster, ax, line([a, 0], [b, 0], Math.ceil((b - a) / 0.07)).map(([z]) => [z, S.topLine(z) + 0.045]), 0.006, 0.007, rubber, { only, segs: 4 });
    }
  }
  // Rubber round the screens.
  bead(body, caster, 't', screenEdge(C, C.wsA, C.wsB), 0.007, 0.006, rubber, { closed: true, only, segs: 5 });
  if (D.rearGlass !== false && !D.rearNarrow) bead(body, caster, 't', screenEdge(C, C.rwA, C.rwB, C.rwK), 0.007, 0.006, rubber, { closed: true, only, segs: 5 });
  wipers(C, body, caster, trim);

  // The lip under the nose, on the bodies whose bumper is a part of it.
  if (!D.bar) {
    const y = S.bot(S.zf - 0.02) + 0.035;
    bead(body, caster, 'f', line([-D.W * 0.4, y], [D.W * 0.4, y], 26), 0.016, 0.022, trim, { segs: 6 });
  }
  // A grip over the number plate.
  if (D.plateR && D.bed === undefined && !has('van')) {
    const y = D.plateR + 0.1;
    const h = caster.cast(caster.candidates('r', -0.03, 0.03, y - 0.03, y + 0.03, 'lower'), 'r', 0, y);
    if (h) pod(body, [0, y, h.p[2] - 0.02], [0.3, 0.022, 0.03], has('muscle') || has('samand') ? col('#c9ced4') : trim, 5);
  }
}

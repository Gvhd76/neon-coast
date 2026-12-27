import { col } from '../world/MeshBuilder.js';

// What makes a body read as a real car from near by: the gaps round the bonnet, the boot and the
// bumpers, the recess and the lamps of the number plate, badges, reflectors, gutters, the aerial;
// and the lamps themselves, with a reflector behind a clear lens and red / amber / white segments.

/** Surface class of a lamp's lens: glossy glass that glows in its own colour at night. */
export const LENS_SURF = 10;

const SEAM = '#0e0f11';
const LENS = '#aeb8c3';
const RED = '#8a0e12';
const AMBER = '#d9690c';
const CLEAR = '#c9ced4';

/** One headlamp set into the nose. K: the drawing tools of VehicleModels. */
export function headLamp(K, body, lights, caster, P, sd, x, y) {
  const { decal, blob, rect } = K;
  const sl = (P.slant || 0) * sd;
  const square = P.n >= 6;
  decal(body, caster, 'f', blob(sd * x, y, P.rx + 0.022, P.ry + 0.02, P.n, sl), 20, 4, col('#17191c'), 0.005);
  body.cls = LENS_SURF;
  decal(body, caster, 'f', blob(sd * x, y, P.rx, P.ry, P.n, sl), 20, 4, col(square ? LENS : '#59626c'), 0.009);
  if (square) {
    // The indicator is the outer end of the same unit; the glass before the bulb is fluted.
    const a = x + P.rx * 0.62;
    const b = x + P.rx * 0.97;
    decal(body, caster, 'f', rect(sd * a, sd * b, y - P.ry * 0.9, y + P.ry * 0.9), 2, 3, col(AMBER), 0.0105);
    for (let k = 0; k < 6; k++) {
      const xx = x - P.rx * 0.82 + (P.rx * 1.36 * (k + 0.5)) / 6;
      decal(body, caster, 'f', rect(sd * xx - 0.0025, sd * xx + 0.0025, y - P.ry * 0.88, y + P.ry * 0.88), 1, 2, col('#8b959f'), 0.0105);
    }
  }
  body.cls = null;
  if (square) decal(body, caster, 'f', rect(sd * (x + P.rx * 0.6) - 0.003, sd * (x + P.rx * 0.6) + 0.003, y - P.ry, y + P.ry), 1, 3, col('#17191c'), 0.012);
  const bulb = (bx, rx, ry, n) => {
    body.cls = 3;
    decal(body, caster, 'f', blob(sd * bx, y, rx * 1.35, ry * 1.3, n, sl), 14, 2, col('#7c858f'), 0.0112);
    body.cls = null;
    decal(lights, caster, 'f', blob(sd * bx, y, rx, ry, n, sl), 14, 2, col('#fff6dc'), 0.0125);
  };
  if (P.twin) for (const k of [-0.55, 0.12]) bulb(x + P.rx * k, P.rx * 0.2, P.ry * 0.5, 4);
  else if (square) bulb(x - P.rx * 0.2, P.rx * 0.3, P.ry * 0.5, 4);
  else {
    // One projector towards the grille and a slim bright line under it, in a smoked housing.
    const r = Math.min(P.rx * 0.24, P.ry * 0.56);
    bulb(x - P.rx * 0.3, r, r, 2);
    decal(lights, caster, 'f', (u, v) => {
      const a = x - P.rx * 0.02 + P.rx * 0.66 * u;
      return [sd * a, y - P.ry * 0.34 + (v - 0.5) * P.ry * 0.16 + sl * (sd * a - sd * x)];
    }, 6, 1, col('#fff6dc'), 0.0115);
  }
}

/** One tail lamp: P.segs = [[from, to, colour]...] along its longer side (0 the top / the outer end). */
export function tailLamp(K, body, lights, brake, caster, P, sd, x, y) {
  const { decal, blob, rect } = K;
  const tall = P.ry > P.rx;
  const n = P.n;
  const k = n >= 6 ? 0.94 : n >= 3.5 ? 0.84 : 0.74; // (how much of the outline a straight segment may fill)
  decal(body, caster, 'r', blob(sd * x, y, P.rx + 0.016, P.ry + 0.016, n), 20, 4, col('#17191c'), 0.005);
  body.cls = LENS_SURF;
  decal(body, caster, 'r', blob(sd * x, y, P.rx, P.ry, n), 24, tall ? 9 : 4, col(RED), 0.009);
  const segs = P.segs || (P.rx < 0.09 && P.ry < 0.09 ? [] : tall ? [[0.06, 0.3, 'a'], [0.74, 0.94, 'w']] : [[0.04, 0.26, 'a'], [0.76, 0.96, 'w']]);
  for (const [a, b, c] of segs) {
    const color = col(c === 'a' ? AMBER : c === 'w' ? CLEAR : c === 's' ? '#2a0608' : RED);
    if (tall) decal(body, caster, 'r', rect(sd * (x - P.rx * k), sd * (x + P.rx * k), y + P.ry * (1 - 2 * b), y + P.ry * (1 - 2 * a)), 6, 6, color, 0.011);
    else decal(body, caster, 'r', rect(sd * (x + P.rx * (1 - 2 * b)), sd * (x + P.rx * (1 - 2 * a)), y - P.ry * k, y + P.ry * k), 3, 1, color, 0.011);
  }
  body.cls = null;
  // Thin dark webs between the segments.
  for (const [a, b] of segs) {
    for (const e of [a, b]) {
      if (e < 0.1 || e > 0.9) continue;
      const o = 1 - 2 * e;
      if (tall) decal(body, caster, 'r', rect(sd * x - P.rx * k, sd * x + P.rx * k, y + P.ry * o - 0.0025, y + P.ry * o + 0.0025), 2, 1, col('#17070a'), 0.0118);
      else decal(body, caster, 'r', rect(sd * (x + P.rx * o) - 0.0025, sd * (x + P.rx * o) + 0.0025, y - P.ry * k, y + P.ry * k), 1, 2, col('#17070a'), 0.0118);
    }
  }
  decal(lights, caster, 'r', blob(sd * x, y, P.rx * (tall ? 0.5 : 0.18), P.ry * (tall ? 0.16 : 0.5), 4), 12, 2, col('#a81518'), 0.012);
  decal(brake, caster, 'r', blob(sd * x, y, P.rx * 0.97, P.ry * 0.97, n), 20, 4, col('#ff1a1a'), 0.0135);
}

/** Gaps and small parts over the whole body. */
export function carDetails(K, D, S, C, body, caster) {
  const { decal, blob, rect, sideX, PAINT, paintF, CHROME, has } = K;
  const seam = col(SEAM);
  const w = 0.0055;
  const low = { only: 'lower' };
  const chrome = col(CHROME);
  const [tx, ty] = D.tail[0];
  const T = D.tlamp;
  const lidX = Math.max(0.3, tx - T.rx - 0.035);
  const barR = D.barR ? D.barR.y + D.barR.h / 2 + 0.012 : null;
  const barF = D.bar ? D.bar.y + D.bar.h / 2 + 0.012 : null;
  // Where a bumper in the colour of the body meets the wings.
  const lampLow = Math.min(...D.tail.map((t) => t[1])) - T.ry - 0.05;
  const cutR = barR ?? D.cutR ?? Math.max(lampLow, S.bot(S.zr + 0.02) + 0.13);
  const cutF = barF ?? D.cutF ?? D.head[0][1] - D.lamp.ry - 0.055;
  const boot = C && C.zRB - S.zr > 0.3 && D.bed === undefined;
  const van = has('van');
  const classic = D.fine && has('classic');

  const across = (ax, x0, x1, y) => decal(body, caster, ax, rect(x0, x1, y - w, y + w), 16, 1, seam, 0.005, low);
  const up = (ax, x, y0, y1, only = low) => decal(body, caster, ax, rect(x - w, x + w, y0, y1), 1, 6, seam, 0.005, only);
  const along = (z0, z1, xAt, n = 12) => decal(body, caster, 't', (u, v) => {
    const z = z0 + (z1 - z0) * v;
    return [xAt(z) + (u - 0.5) * 2 * w, z];
  }, 1, n, seam, 0.005, low);

  // Bonnet: down both sides, and across over the grille.
  const bz0 = C.zFB + 0.01;
  // (hood: [half its width in front, z in the middle, how far the corners lie back].)
  const H = D.hood;
  const bz1 = H ? H[1] - H[2] : S.zf - Math.max(0.11, S.crF * 0.42);
  const wide0 = S.shoulderX(bz0) - S.rsAt(bz0) - 0.03;
  const bonnetX = (z) => (H ? wide0 + (H[0] - wide0) * Math.max(0, (z - bz0) / (bz1 - bz0)) ** 1.6 : S.shoulderX(z) - S.rsAt(z) - 0.035 - 0.06 * Math.max(0, (z - bz0) / (bz1 - bz0)) ** 3);
  for (const sd of [1, -1]) along(bz0, bz1, (z) => sd * bonnetX(z), H ? 36 : 12);
  decal(body, caster, 't', (u, v) => {
    const x = u * 2 - 1;
    return [x * bonnetX(bz1), bz1 + (H ? H[2] * (1 - x * x) : 0) + (v - 0.5) * 2 * w];
  }, H ? 36 : 16, 1, seam, 0.005, low);
  // The black well in front of the windscreen, with its grille of slots.
  decal(body, caster, 't', (u, v) => {
    const z = C.zFB - 0.012 + 0.05 * v;
    return [(u * 2 - 1) * (bonnetX(bz0) - 0.03), z];
  }, 14, 2, col('#1a1c1f'), 0.004, low);

  // Boot lid, tailgate or drop side.
  if (D.lid) {
    // (An outline of its own: from the bumper up, [x, y]….)
    const L = D.lid;
    for (const sd of [1, -1]) {
      for (let i = 1; i < L.length; i++) {
        const [a, b] = [L[i - 1], L[i]];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const [nx, ny] = [((b[1] - a[1]) / l) * w, ((a[0] - b[0]) / l) * w];
        decal(body, caster, 'r', (u, v) => [sd * (a[0] + (b[0] - a[0]) * v + nx * (u * 2 - 1)), a[1] + (b[1] - a[1]) * v + ny * (u * 2 - 1)], 1, Math.ceil(l / 0.05), seam, 0.005, low);
      }
      if (boot) along(S.zr + 0.045, C.zRB + 0.02, () => sd * L[L.length - 1][0], 24);
    }
    across('r', -L[0][0], L[0][0], L[0][1]);
  } else if (boot) {
    const top = S.topLine(S.zr + 0.12) - 0.045;
    for (const sd of [1, -1]) {
      up('r', sd * lidX, cutR + 0.012, top);
      along(S.zr + 0.03, C.zRB + 0.02, (z) => sd * Math.min(S.shoulderX(z) - S.rsAt(z) - 0.03, lidX + (z - S.zr) * 1.4));
    }
    if (cutR + 0.03 < top) across('r', -lidX, lidX, cutR + 0.012);
  } else if (D.bed === undefined && !van) {
    // Hatch or estate: the gate reaches from the bumper to the roof.
    const top = S.topLine(S.zr + 0.05) - 0.03;
    for (const sd of [1, -1]) up('r', sd * lidX, cutR + 0.012, top);
    across('r', -lidX, lidX, cutR + 0.012);
  }

  // Bumpers in the body colour: the gap to the wings, right round to the wheel arch.
  if (!D.barR && !van && D.bed === undefined) {
    across('r', -D.W * 0.46, D.W * 0.46, cutR);
    for (const ax of ['l', 'x']) decal(body, caster, ax, rect(S.zr + 0.02, D.axles[1] - S.Ra - 0.02, cutR - w, cutR + w), 8, 1, seam, 0.005, low);
  }
  if (!D.bar) {
    const x0 = D.cutX ?? (D.grille && cutF < D.grille.y1 + 0.03 && cutF > D.grille.y0 - 0.03 ? D.grille.w + 0.04 : 0.02);
    for (const sd of [1, -1]) decal(body, caster, 'f', rect(sd * x0, sd * D.W * 0.46, cutF - w, cutF + w), 10, 1, seam, 0.005, low);
    for (const ax of ['l', 'x']) decal(body, caster, ax, rect(D.axles[0] + S.Ra + 0.02, S.zf - 0.02, cutF - w, cutF + w), 8, 1, seam, 0.005, low);
  }

  // Rolled lips of the wheel arches: true circles over the cut edge of the wings.
  for (const az of D.axles) {
    for (const [ax, sd] of [['l', 1], ['x', -1]]) {
      const n = 22;
      const ring = [];
      for (let i = 0; i <= n; i++) {
        const a = Math.PI * (0.02 + (0.96 * i) / n);
        const c = Math.cos(a);
        const q = Math.sin(a);
        const top = S.topLine(az) - 0.07;
        const at = (r) => [az + c * r + 0.0009, Math.min(top, S.R + q * r)];
        const h = sideX(caster, ax, ...at(S.Ra + 0.014)) || sideX(caster, ax, ...at(S.Ra + 0.03));
        if (!h || at(S.Ra)[1] < S.bot(az) - 0.02) {
          ring.push(null);
          continue;
        }
        const P = (r, dx) => { const [z, y] = at(r); return [h.p[0] + sd * dx, y, z]; };
        ring.push([P(S.Ra + 0.02, 0.003), P(S.Ra - 0.002, 0.009), P(S.Ra - 0.02, 0.005), P(S.Ra - 0.022, -0.09), c, q]);
      }
      const lip = D.rocker && D.rocker.rows > 0.2 ? col('#202226') : PAINT;
      for (let i = 0; i < n; i++) {
        const A = ring[i];
        const B = ring[i + 1];
        if (!A || !B) continue;
        const nrm = (R, k) => (k === 0 ? [sd, 0, 0] : k === 1 ? [sd * 0.9, -R[5] * 0.44, -R[4] * 0.44] : [sd * 0.5, -R[5] * 0.87, -R[4] * 0.87]);
        for (let k = 0; k < 2; k++) {
          body.triFacing(A[k], B[k], B[k + 1], lip, [sd, 0, 0], nrm(A, k), nrm(B, k), nrm(B, k + 1));
          body.triFacing(A[k], B[k + 1], A[k + 1], lip, [sd, 0, 0], nrm(A, k), nrm(B, k + 1), nrm(A, k + 1));
        }
        const inn = [0, -A[5], -A[4]];
        body.triFacing(A[2], B[2], B[3], col('#0b0c0d'), inn);
        body.triFacing(A[2], B[3], A[3], col('#0b0c0d'), inn);
      }
    }
  }

  // Red reflectors low on the tail.
  const ry = D.barR ? D.barR.y - D.barR.h / 2 - 0.03 : Math.max(S.bot(S.zr + 0.02) + 0.1, cutR - 0.17);
  if (!D.barR) {
    body.cls = LENS_SURF;
    for (const sd of [1, -1]) decal(body, caster, 'r', rect(sd * (D.W * 0.3), sd * (D.W * 0.39), ry - 0.014, ry + 0.014), 3, 1, col(RED), 0.008, low);
    body.cls = null;
  }

  // The plate sits in a shallow recess under a trim bar with its two lamps.
  if (D.plateR && !D.bed && !has('suv')) {
    if (!classic) decal(body, caster, 'r', blob(0, D.plateR, 0.315, 0.092, 8), 20, 3, paintF(0.62), 0.0035, low);
    const h = caster.cast(caster.candidates('r', -0.05, 0.05, D.plateR + 0.05, D.plateR + 0.12, 'lower'), 'r', 0, D.plateR + 0.088);
    if (h && D.plateR + 0.1 < cutR + 1) {
      const lid = van || D.plateR > 0.6 ? (has('classic') || has('samand') ? null : PAINT) : PAINT;
      if (lid) body.box([0, D.plateR + 0.09, h.p[2] - 0.01], [0.6, 0.026, 0.034], lid);
      for (const x of [-0.12, 0.12]) body.box([x, D.plateR + 0.073, h.p[2] - 0.014], [0.05, 0.01, 0.02], col('#d9dcd2'));
    }
  }

  // Badges: a small round emblem in the middle, and the model's name in bright letters.
  const disc = (ax, y, r) => {
    const h = caster.cast(caster.candidates(ax, -0.03, 0.03, y - 0.03, y + 0.03, 'lower'), ax, 0, y);
    if (!h) return;
    const f = ax === 'f' ? 1 : -1;
    body.cyl([0, y, h.p[2] + f * 0.008], r, 0.014, 'z', chrome, 14);
    body.cyl([0, y, h.p[2] + f * 0.013], r * 0.74, 0.008, 'z', col('#20242b'), 14);
    body.box([0, y, h.p[2] + f * 0.017], [r * 0.95, r * 0.26, 0.006], chrome, [0, 0, 0.5]);
  };
  if ((D.grille || D.badgeF) && D.badgeF !== false) disc('f', D.badgeF ?? (D.grille.y0 + D.grille.y1) / 2, 0.034);
  const by = boot || D.bed !== undefined ? Math.min(ty + T.ry * 0.7, S.topLine(S.zr + 0.1) - 0.1) : ty + T.ry * 0.5;
  if (!classic && D.badgeR !== false && !has('suv') && !has('van') && !has('muscle') && D.bed === undefined && Math.abs(by - (D.plateR || 0)) > 0.11) disc('r', by, 0.03);
  const word = (x0, y, n) => {
    let x = x0;
    for (let k = 0; k < n; k++) {
      const ww = [0.018, 0.024, 0.014, 0.022, 0.018, 0.026][k % 6];
      const p = rect(x, x - ww, y - 0.011, y + 0.011);
      if (k % 3 !== 2) decal(body, caster, 'r', p, 1, 1, chrome, 0.0075, low);
      else decal(body, caster, 'r', rect(x, x - ww, y - 0.011, y - 0.004), 1, 1, chrome, 0.0075, low);
      x -= ww + 0.007;
    }
  };
  if (!D.words && !D.tailPanel && !van && !has('suv') && D.bed === undefined && lidX > 0.42) {
    const y = Math.abs(by - (D.plateR || 0)) < 0.12 ? D.plateR : Math.min(by, ty);
    word(-lidX + 0.2, y, 5);
    word(lidX - 0.05, y, 3);
  }

  // Lock beside the near door's handle and on the boot; side repeaters on the front wings.
  for (const [ax, sd] of [['l', 1], ['x', -1]]) {
    const z = D.axles[0] - S.Ra - 0.09;
    const y = Math.min(S.topLine(z) - 0.17, D.strip ? 9 : 9);
    const h = z > D.door[1] + 0.03 && sideX(caster, ax, z, y);
    if (h) {
      body.cls = LENS_SURF;
      body.box([h.p[0] + sd * 0.004, h.p[1], h.p[2]], [0.014, 0.024, 0.055], col(AMBER));
      body.cls = null;
    }
  }

  // Rain gutters along the roof, and the aerial.
  if (C && !van) {
    const z0 = C.zRR + 0.02;
    const z1 = C.zFR - 0.02;
    for (const sd of [1, -1]) {
      decal(body, caster, 't', (u, v) => {
        const z = z0 + (z1 - z0) * v;
        return [sd * (C.wbAt(z) * (1 - D.cabinTaper) - 0.075) + (u - 0.5) * 0.013, z];
      }, 1, 10, col('#26282c'), 0.004, { only: 'cabin' });
    }
  }
  if (D.wheels === 'steel') {
    const z = D.axles[0] - 0.12;
    const x = -(S.shoulderX(z) - 0.07);
    body.cyl([x, S.topAt(z, x) + 0.012, z], 0.014, 0.03, 'y', seam, 6);
    body.box([x, S.topAt(z, x) + 0.36, z - 0.05], [0.006, 0.68, 0.006], col('#8f949b'), [-0.14, 0, 0]);
  }
}

/**
 * The load bed of a pickup as one pressed steel box standing on the body: sides, headboard and drop
 * gate from b.y0 up to b.y1, with ribs, hinges and latches. ('steel': the ribbed box of the blue
 * carrier, wider than the cab. 'smooth': sides that carry on the lines of the cab.)
 */
export function loadBed(K, D, S, body, near) {
  const { paintF, PAINT, has } = K;
  const b = D.box;
  const plastic = col('#232529');
  const dark = col('#101114');
  const x = b.x;
  const z0 = S.zr + b.z0;
  const z1 = D.bed - 0.035;
  const zm = (z0 + z1) / 2;
  const len = z1 - z0;
  const ym = (b.y0 + b.y1) / 2;
  const h = b.y1 - b.y0;
  const t = 0.05;
  const floor = S.topLine(zm);
  const steel = b.kind === 'steel';
  // Floor, with its boards or grooves.
  body.box([0, floor + 0.01, zm], [x * 2 - 0.06, 0.02, len - 0.04], col('#2a2c30'));
  if (near) for (let k = -3; k <= 3; k++) body.box([k * x * 0.25, floor + 0.022, zm], [0.05, 0.006, len - 0.12], col('#3a3d42'));
  // The step between cab and bed.
  if (near) body.box([0, floor - 0.02, D.bed - 0.015], [x * 1.9, 0.1, 0.03], dark);
  const rail = steel ? PAINT : plastic;
  for (const sd of [1, -1]) {
    body.box([sd * (x - t / 2), ym, zm], [t, h, len], PAINT);
    body.box([sd * (x - t / 2), b.y1 + 0.008, zm], [t + 0.03, 0.028, len + 0.01], rail);
    if (!near) continue;
    if (steel) {
      // Long pressed ribs between upright stakes, rope hooks under the edge.
      for (const k of [0.24, 0.5, 0.76]) body.box([sd * (x + 0.004), b.y0 + h * k, zm], [0.014, 0.035, len - 0.05], PAINT);
      const n = 5;
      for (let i = 0; i <= n; i++) body.box([sd * (x + 0.008), ym, z0 + 0.025 + ((len - 0.05) * i) / n], [0.022, h - 0.01, 0.042], paintF(0.94));
      for (let i = 0; i < n; i++) body.box([sd * (x + 0.012), b.y0 - 0.012, z0 + 0.025 + ((len - 0.05) * (i + 0.5)) / n], [0.012, 0.03, 0.02], dark);
      body.box([sd * (x + 0.02), b.y1 - 0.05, z0 + 0.03], [0.02, 0.07, 0.03], col('#8f949b'));
    } else {
      body.box([sd * (x - 0.004), b.y0 + 0.012, zm], [0.012, 0.012, len], paintF(0.45));
      body.box([sd * (x - 0.17), floor + 0.09, D.axles[1]], [0.26, 0.17, 0.95], plastic);
    }
  }
  if (!near && !steel) for (const sd of [1, -1]) body.box([sd * (x - 0.17), floor + 0.09, D.axles[1]], [0.26, 0.17, 0.95], plastic);
  body.box([0, ym + 0.03, z1 - 0.025], [x * 2 - 0.02, h + 0.06, 0.05], PAINT);
  // The drop gate hangs between the corner posts, or closes the whole end of the steel box.
  const gx = steel ? x - 0.02 : x - 0.17;
  const g0 = steel ? b.y0 : b.gate;
  body.box([0, (g0 + b.y1) / 2, z0 - 0.01], [gx * 2, b.y1 - g0, 0.055], PAINT);
  body.box([0, b.y1 + 0.008, z0 - 0.008], [gx * 2 + 0.02, 0.028, 0.075], rail);
  const zb = z0 - 0.0375;
  if (steel) {
    if (near) {
      for (const k of [0.24, 0.5, 0.76]) body.box([0, b.y0 + h * k, zb - 0.003], [gx * 2 - 0.1, 0.035, 0.014], PAINT);
      for (const k of [-1, -0.5, 0, 0.5, 1]) body.box([k * (gx - 0.03), ym, zb - 0.006], [0.045, h - 0.01, 0.02], paintF(0.94));
      for (const k of [-0.72, -0.24, 0.24, 0.72]) body.cyl([k * gx, b.y0 - 0.004, zb + 0.004], 0.016, 0.1, 'x', col('#5b6067'), 8);
      for (const sd of [1, -1]) body.box([sd * (gx - 0.05), b.y1 - 0.06, zb - 0.016], [0.08, 0.026, 0.02], col('#8f949b'));
    }
  } else {
    // Corner posts carry the tail lamps.
    for (const sd of [1, -1]) body.box([sd * (x - 0.085), (b.gate + b.y1) / 2, z0 - 0.008], [0.16, b.y1 - b.gate, 0.05], PAINT);
    if (near) {
      for (const sd of [1, -1]) body.box([sd * (gx + 0.003), (g0 + b.y1) / 2, zb + 0.004], [0.008, b.y1 - g0 - 0.02, 0.006], dark);
      body.box([0, g0 - 0.004, zb + 0.004], [gx * 2, 0.01, 0.006], dark);
      // Handle in its recess, and a pressed panel under it.
      body.box([0, b.y1 - 0.1, zb - 0.002], [0.3, 0.085, 0.008], dark);
      body.box([0, b.y1 - 0.092, zb - 0.01], [0.24, 0.036, 0.02], col('#8f949b'));
      const py = (g0 + b.y1 - 0.17) / 2;
      const ph = (b.y1 - 0.17 - g0) / 2 - 0.05;
      for (const s of [1, -1]) body.box([0, py + s * ph, zb - 0.002], [gx * 1.6, 0.012, 0.01], s > 0 ? paintF(0.7) : PAINT);
      for (const s of [1, -1]) body.box([s * gx * 0.8, py, zb - 0.002], [0.012, ph * 2, 0.01], paintF(0.8));
    }
  }
  if (near && has('vanet')) for (const sd of [1, -1]) body.box([sd * (x - 0.13), 0.5, D.axles[1] - 0.52], [0.24, 0.36, 0.012], col('#17181b')); // mud flaps
}

/** Upright lamp units on the corner posts of a smooth bed. */
export function postLamps(K, D, S, body, lights, brake, near) {
  const P = D.tlamp;
  const z = S.zr + D.box.z0 - 0.034;
  for (const [x, y] of D.tail) {
    for (const sd of [1, -1]) {
      const u = (g, y0, y1, dz, color, w = P.rx * 2) => g.box([sd * x, y + (y0 + y1) / 2, z - dz], [w, y1 - y0, 0.014], col(color));
      if (near) {
        u(body, -P.ry - 0.012, P.ry + 0.012, 0, '#17191c', P.rx * 2 + 0.024);
        body.cls = LENS_SURF;
        u(body, -P.ry * 0.2, P.ry, 0.006, RED);
        u(body, -P.ry * 0.6, -P.ry * 0.22, 0.006, CLEAR);
        u(body, -P.ry, -P.ry * 0.62, 0.006, AMBER);
        body.cls = null;
        u(lights, P.ry * 0.25, P.ry * 0.55, 0.008, '#a81518', P.rx);
      } else u(lights, -P.ry, P.ry, 0.004, '#5a0d0d');
      u(brake, -P.ry * 0.2, P.ry, 0.011, '#ff1a1a');
    }
  }
}

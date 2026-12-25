import { B } from './HeroRig.js';
import { MeshBuilder, circle, clamp, cross3, loft as sweep, lerp, nearest, norm3, rectProfile, regions, rgb, skinOf } from './HeroMesh.js';

// The hero's backpack: olive canvas with leather patches, two padded straps that lie on the
// shoulders and the chest of the body (and of whatever is worn over it), skinned to his spine.

const OLIVE = rgb('#565b43');
const DARK = rgb('#3f4331');
const LEATHER = rgb('#6d4526');
const METAL = rgb('#a8a294');
const STRAP = rgb('#2c3022');
const PAD = rgb('#474b38');

const CLOTH = [0.92, 0, 0, 0];
const HIDE = [0.62, 0, 0, 0];
const STEEL = [0.35, 0.9, 0, 0];

/** The pack hardly bends: the shoulder blades carry it, its foot goes a little with the back. */
const carried = (y) => {
  const k = clamp((1.2 - y) / 0.25, 0, 1) * 0.35;
  return { si: [B.spine3, B.spine2, 0, 0], sw: [1 - k, k, 0, 0] };
};

/** (Its faces look outwards when the profile runs the other way round.) */
const loft = (mb, path, closed, profile, ...rest) => sweep(mb, path, closed, [...profile].reverse(), ...rest);

const pw = (c, e) => Math.sign(c) * Math.abs(c) ** e;

/** A box with soft edges (a superellipsoid): middle, half sizes, how round (1 = an egg). */
function pouch(mb, [cx, cy, cz], [hx, hy, hz], col, { e = 0.32, nu = 24, nv = 10, gar = CLOTH, bulge = 0, tint = null } = {}) {
  const rows = [];
  for (let r = 0; r <= nv; r++) {
    // (The rows crowd towards the round edges.)
    const v = Math.PI * (r / nv - 0.5);
    const [cv, sv] = [Math.cos(v), Math.sin(v)];
    const row = [];
    for (let c = 0; c < nu; c++) {
      const u = (c / nu) * Math.PI * 2;
      const [cu, su] = [Math.cos(u), Math.sin(u)];
      const k = 1 + bulge * (1 - (sv < 0 ? 0 : sv));
      const p = [cx + hx * pw(cv, e) * pw(cu, e), cy + hy * pw(sv, e), cz + hz * k * pw(cv, e) * pw(su, e)];
      const n = [pw(cv, 2 - e) * pw(cu, 2 - e) / hx, pw(sv, 2 - e) / hy, pw(cv, 2 - e) * pw(su, 2 - e) / hz];
      row.push(mb.v(p, n, tint ? tint(p) : col, gar, carried(p[1])));
    }
    rows.push(row);
  }
  for (let r = 0; r < nv; r++) {
    for (let c = 0; c < nu; c++) {
      const d = (c + 1) % nu;
      const mid = mb.p.slice(3 * rows[r][c], 3 * rows[r][c] + 3);
      mb.quad(rows[r][c], rows[r][d], rows[r + 1][d], rows[r + 1][c], [mid[0] - cx, mid[1] - cy, mid[2] - cz]);
    }
  }
}

/** The outside of the trunk (arms left out) where a ray from outside first meets it. */
function trunk(body) {
  const rg = regions(body);
  const { idx, wid, wp } = body;
  const T = [];
  for (let t = 0; t < idx.length; t += 3) {
    const v = [wid[idx[t]], wid[idx[t + 1]], wid[idx[t + 2]]];
    if (v.some((k) => wp[3 * k + 1] < 0.98 || wp[3 * k + 1] > 1.56) || rg.arm(v[0]) + rg.arm(v[1]) + rg.arm(v[2]) > 1.5) continue;
    T.push(v.map((k) => [wp[3 * k], wp[3 * k + 1], wp[3 * k + 2]]));
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** Seen from `at` towards `out`: how far out the trunk reaches. */
  return (at, out) => {
    let far = -1;
    for (const [a, b, c] of T) {
      const e1 = sub(b, a);
      const e2 = sub(c, a);
      const h = cross3(out, e2);
      const det = dot(e1, h);
      if (Math.abs(det) < 1e-12) continue;
      const s = sub(at, a);
      const u = dot(s, h) / det;
      if (u < 0 || u > 1) continue;
      const q = cross3(s, e1);
      const v = dot(out, q) / det;
      if (v < 0 || u + v > 1) continue;
      const t = dot(e2, q) / det;
      if (t > far) far = t;
    }
    return far;
  };
}

/** ease: how far the clothes stand off the body (m). lod: fewer corners from 1 up. */
export function buildPack(body, ease = 0.006, lod = 0) {
  const mb = new MeshBuilder();
  const rg = regions(body);
  const out = trunk(body);
  const fine = lod < 1;
  const Z = -0.02;
  // It hangs from the shoulder blades, clear of the back below them.
  let back = 0;
  for (const x of [-0.09, -0.05, 0, 0.05, 0.09]) for (const y of [1.2, 1.28, 1.34]) back = Math.max(back, out([x, y, Z], [0, 0, -1]));
  const z0 = Z - back - ease + 0.004;
  const nu = fine ? 28 : 16;
  const nv = fine ? 12 : 8;
  const at = (x, y, d) => [x, y, z0 - d];
  // Main bag (lower part leather), lid, pockets.
  pouch(mb, at(0, 1.225, 0.072), [0.146, 0.205, 0.072], OLIVE, { nu, nv, bulge: 0.12, tint: (p) => (p[1] < 1.062 ? LEATHER : OLIVE) });
  pouch(mb, at(0, 1.405, 0.078), [0.152, 0.052, 0.084], DARK, { nu, nv: nv - 2, e: 0.42 });
  pouch(mb, at(0, 1.135, 0.156), [0.108, 0.082, 0.03], OLIVE, { nu: nu - 4, nv: nv - 2 });
  pouch(mb, at(0, 1.2, 0.172), [0.111, 0.03, 0.022], DARK, { nu: nu - 4, nv: nv - 4, e: 0.45 });
  for (const s of [-1, 1]) pouch(mb, at(s * 0.153, 1.125, 0.076), [0.028, 0.085, 0.052], OLIVE, { nu: nu - 8, nv: nv - 4, e: 0.45 });
  // A steel bottle in the left one.
  pouch(mb, at(0.158, 1.215, 0.076), [0.024, 0.075, 0.024], rgb('#3f6f86'), { nu: 12, nv: nv - 2, e: 0.6, gar: [0.35, 0.6, 0, 0] });
  pouch(mb, at(0.158, 1.293, 0.076), [0.015, 0.014, 0.015], rgb('#1c1e20'), { nu: 10, nv: 5, e: 0.6, gar: [0.5, 0, 0, 0] });
  // Leather straps from the lid down to the pocket, with their buckles.
  for (const s of [-1, 1]) {
    const path = [];
    for (const [y, d] of [[1.452, 0.07], [1.446, 0.125], [1.425, 0.16], [1.39, 0.167], [1.34, 0.16], [1.28, 0.159], [1.24, 0.174], [1.2, 0.197], [1.165, 0.194]]) path.push(at(s * 0.062, y, d));
    loft(mb, path, false, rectProfile(0.0028, 0.0095), LEATHER, HIDE, (i) => carried(path[i][1]), () => [0, 0.35, -1]);
    pouch(mb, at(s * 0.062, 1.305, 0.164), [0.014, 0.012, 0.0035], METAL, { nu: 10, nv: 5, gar: STEEL });
  }
  // The loop to lift it by.
  const loop = [];
  for (let k = 0; k <= 8; k++) {
    const a = (k / 8) * Math.PI;
    loop.push(at(Math.cos(a) * 0.035, 1.448 + Math.sin(a) * 0.028, 0.03));
  }
  loft(mb, loop, false, circle(0.005, 5), STRAP, CLOTH, () => carried(1.4));
  // Shoulder straps: over the shoulder, down the chest, under the arm and back to its foot.
  const own = (p) => skinOf(body, nearest(body, p, (v) => rg.arm(v) < 0.35 && rg.head(v) < 0.2 && rg.neck(v) < 0.6));
  const n = fine ? 30 : 18;
  for (const s of [-1, 1]) {
    const path = [];
    const ups = [];
    const half = [];
    const lay = (from, dir, wide, more = 0) => {
      const r = out(from, dir);
      if (r < 0) return;
      const k = r + ease + 0.004 + more;
      path.push([from[0] + dir[0] * k, from[1] + dir[1] * k, from[2] + dir[2] * k]);
      ups.push(dir);
      half.push(wide);
    };
    for (let i = 0; i <= n; i++) {
      // Round the shoulder, seen from the side.
      const u = i / n;
      const a = lerp(-0.35, Math.PI + 0.1, u);
      const x = s * lerp(0.074, 0.112, u);
      lay([x, 1.33, Z], [0, Math.sin(a), -Math.cos(a)], 1);
    }
    for (let i = 1; i <= n; i++) {
      // Down and round the ribs, seen from above.
      const u = i / n;
      const a = lerp(0.8, 2.35, u ** 1.25);
      const y = lerp(1.322, 1.075, Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.5));
      // (A shirt hangs from the chest and does not follow the ribs.)
      const hang = ease > 0.01 ? 0.03 * Math.sin(Math.min(1, u * 1.6) * Math.PI * 0.5) : 0;
      lay([0, y, Z], [s * Math.sin(a), 0, Math.cos(a)], lerp(1, 0.5, clamp(u * 2.2 - 0.4, 0, 1)), hang);
    }
    // Both ends go into the bag.
    path.unshift([s * 0.07, 1.4, z0 - 0.03]);
    ups.unshift([0, 0.6, -0.8]);
    half.unshift(1);
    path.push([s * 0.128, 1.066, z0 - 0.045]);
    ups.push(ups.at(-1));
    half.push(0.5);
    // (Laid cloth has no corners.)
    for (let pass = 0; pass < 3; pass++) {
      const old = path.map((p) => [...p]);
      for (let i = 1; i < path.length - 1; i++) {
        for (let k = 0; k < 3; k++) path[i][k] = old[i][k] * 0.5 + (old[i - 1][k] + old[i + 1][k]) * 0.25;
        // (...and does not sink in where it rounded one.)
        const lost = clamp((old[i][0] - path[i][0]) * ups[i][0] + (old[i][1] - path[i][1]) * ups[i][1] + (old[i][2] - path[i][2]) * ups[i][2], 0, 0.01);
        for (let k = 0; k < 3; k++) path[i][k] += ups[i][k] * lost;
      }
    }
    const skins = path.map((p, i) => (i < 2 || i > path.length - 3 ? carried(p[1]) : own(p)));
    const seg = [];
    for (let i = 0; i < path.length; i++) seg.push(half[i]);
    const wide = (p0, p1, prof, col, gar) => {
      const P = path.slice(p0, p1);
      loft(mb, P, false, prof, col, gar, (i) => skins[p0 + i], (i) => ups[p0 + i]);
    };
    // The wide padded half, then the webbing with its buckle.
    const cut = seg.findIndex((h, i) => i > n && h < 0.8);
    wide(0, cut + 1, padProfile(0.0058, 0.0245), PAD, CLOTH);
    wide(cut, path.length, rectProfile(0.0022, 0.0125), STRAP, CLOTH);
    const p = path[cut];
    pouch(mb, [p[0] + ups[cut][0] * 0.004, p[1], p[2] + ups[cut][2] * 0.004], [0.017, 0.014, 0.009], rgb('#17181a'), { nu: 10, nv: 5, gar: [0.45, 0, 0, 0] });
    for (let i = mb.s.length / 4 - 60; i < mb.s.length / 4; i++) for (let k = 0; k < 4; k++) (mb.s[4 * i + k] = skins[cut].si[k]), (mb.w[4 * i + k] = skins[cut].sw[k]);
  }
  return [mb.chunk()];
}

/** A flat pad with round edges: [out, across, normal]. */
function padProfile(h, w) {
  const pts = [];
  for (const [a, b] of [[1, -0.72], [1, 0], [1, 0.72], [0.35, 1], [-1, 0.9], [-1, -0.9], [0.35, -1]]) {
    const nrm = norm3([a > 0.9 ? 1 : a > 0 ? 0.45 : -1, Math.abs(b) > 0.95 ? Math.sign(b) : Math.abs(b) > 0.5 ? b * 0.45 : 0, 0]);
    pts.push([a * h, b * w, nrm[0], nrm[1]]);
  }
  return pts;
}

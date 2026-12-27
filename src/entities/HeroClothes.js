import { B } from './HeroRig.js';
import { MAT, MeshBuilder, circle, clamp, firmSkin, flags, lerp, loft, makeChunk, norm3, patUV, rectProfile, regions, rgb, rigid, scale3, sheet, skinOf, sstep } from './HeroMesh.js';
import { TOPS, JACKETS, measure, cutTrousers, cutTop, cutTie, VEST_CUT } from './HeroTailor.js';

// Clothes for the hero model, fitted to his body when he dresses.
//
// Trousers, shirts and jackets are cut as cloth of their own (HeroTailor.js). Shoes and hats are
// shells of the body itself: the body triangles they cover, pushed out along the surface normals,
// reshaped and smoothed, with a folded edge. Every shell vertex keeps the skin weights of the body
// vertex it came from; the body triangles hidden under opaque garments are dropped.
//
// Hard goods (belt buckle, cap visor, hat brims, glasses, watch, chain, tie) are small modelled
// meshes placed from the body's measurements.
//
// Units: the hero's rest pose in body units (feet at y = 0, facing +z, his left at +x).

// ------------------------------------------------------------------ distance along the surface
class Heap {
  constructor() {
    this.k = [];
    this.v = [];
  }
  get size() {
    return this.k.length;
  }
  push(key, val) {
    const k = this.k;
    const v = this.v;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p];
      v[i] = v[p];
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop() {
    const k = this.k;
    const v = this.v;
    const topK = k[0];
    const topV = v[0];
    const lk = k.pop();
    const lv = v.pop();
    if (k.length) {
      let i = 0;
      const n = k.length;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c];
        v[i] = v[c];
        i = c;
      }
      k[i] = lk;
      v[i] = lv;
    }
    this.lastKey = topK;
    return topV;
  }
}

/** Geodesic-ish distance (metres, along mesh edges) from the piece's boundary, capped at 1. */
function surfaceDistance(body, wl, loc, isB) {
  const { wp, adjS, adj } = body;
  const m = wl.length;
  const d = new Float32Array(m).fill(1);
  const h = new Heap();
  for (let i = 0; i < m; i++)
    if (isB[i]) {
      d[i] = 0;
      h.push(0, i);
    }
  while (h.size) {
    const i = h.pop();
    const di = h.lastKey;
    if (di > d[i]) continue;
    const w = wl[i];
    for (let k = adjS[w]; k < adjS[w + 1]; k++) {
      const u = adj[k];
      const j = loc[u];
      if (j < 0) continue;
      const nd = di + Math.hypot(wp[3 * u] - wp[3 * w], wp[3 * u + 1] - wp[3 * w + 1], wp[3 * u + 2] - wp[3 * w + 2]);
      if (nd < d[j]) {
        d[j] = nd;
        h.push(nd, j);
      }
    }
  }
  return d;
}

// ------------------------------------------------------------------ fabric shells
/** Where finished garment chunks go while an outfit is being built. */
let SINK = null;
/**
 * A garment shell over the welded body vertices marked in `inc`.
 * o: off(v, x, y, z, edge) ease along the normal; morph(v, q, k, edge) reshapes q[k..k+2];
 * smooth / smoothW(v, edge) / minOff; color(v); gar [rough, metal, fold, shade] or fn(v);
 * pat(v) -> [u, v, pattern, flags]; wall hem thickness (0 for none); cover (body mask to fill)
 * and hide (edge distance beyond which the body under it is hidden).
 */
function shellPiece(body, inc, o) {
  const { idx, wid, wp, wn, nw, adjS, adj } = body;
  const tris = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t];
    const b = idx[t + 1];
    const c = idx[t + 2];
    if (inc[wid[a]] && inc[wid[b]] && inc[wid[c]]) tris.push(a, b, c);
  }
  if (!tris.length) return null;
  const loc = new Int32Array(nw).fill(-1);
  const wl = [];
  for (let i = 0; i < tris.length; i++) {
    const w = wid[tris[i]];
    if (loc[w] < 0) {
      loc[w] = wl.length;
      wl.push(w);
    }
  }
  const m = wl.length;
  // Boundary (hem) edges: welded edges used by one triangle of the piece.
  const ec = new Map();
  const key = (a, b) => (a < b ? a * nw + b : b * nw + a);
  for (let t = 0; t < tris.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const k = key(wid[tris[t + e]], wid[tris[t + ((e + 1) % 3)]]);
      ec.set(k, (ec.get(k) || 0) + 1);
    }
  const bEdges = [];
  const isB = new Uint8Array(m);
  for (let t = 0; t < tris.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = tris[t + e];
      const b = tris[t + ((e + 1) % 3)];
      if (ec.get(key(wid[a], wid[b])) === 1) {
        bEdges.push(a, b);
        isB[loc[wid[a]]] = 1;
        isB[loc[wid[b]]] = 1;
      }
    }
  const dist = surfaceDistance(body, wl, loc, isB);
  // Ease, reshaping and smoothing on the welded surface (seam twins stay together).
  const q = new Float32Array(3 * m);
  for (let i = 0; i < m; i++) {
    const w = wl[i];
    const x = wp[3 * w];
    const y = wp[3 * w + 1];
    const z = wp[3 * w + 2];
    const off = o.off(w, x, y, z, dist[i]);
    q[3 * i] = x + wn[3 * w] * off;
    q[3 * i + 1] = y + wn[3 * w + 1] * off;
    q[3 * i + 2] = z + wn[3 * w + 2] * off;
    if (o.morph) o.morph(w, q, 3 * i, dist[i]);
  }
  // Straight hems: boundary vertices move (vertically) onto the garment's hem line.
  if (o.hem)
    for (let i = 0; i < m; i++) {
      if (!isB[i]) continue;
      const w = wl[i];
      const hy = o.hem(w, wp[3 * w + 1]);
      if (hy !== null && hy !== undefined) q[3 * i + 1] += hy - wp[3 * w + 1];
    }
  // Straight openings (a shirt's V, a jacket's front): boundary vertices move onto the line.
  const snap = () => {
    if (o.snap) for (let i = 0; i < m; i++) if (isB[i]) o.snap(wl[i], q, 3 * i);
  };
  snap();
  if (o.smooth) {
    const tmp = new Float32Array(3 * m);
    const sw = new Float32Array(m);
    for (let i = 0; i < m; i++) sw[i] = o.smoothW ? o.smoothW(wl[i], dist[i]) : 1;
    for (let it = 0; it < o.smooth; it++)
      for (const f of [0.5, -0.53]) {
        for (let i = 0; i < m; i++) {
          const w = wl[i];
          let sx = 0;
          let sy = 0;
          let sz = 0;
          let c = 0;
          for (let k = adjS[w]; k < adjS[w + 1]; k++) {
            const j = loc[adj[k]];
            if (j < 0) continue;
            sx += q[3 * j];
            sy += q[3 * j + 1];
            sz += q[3 * j + 2];
            c++;
          }
          const f2 = c ? f * sw[i] : 0;
          tmp[3 * i] = q[3 * i] + f2 * (sx / (c || 1) - q[3 * i]);
          tmp[3 * i + 1] = q[3 * i + 1] + f2 * (sy / (c || 1) - q[3 * i + 1]);
          tmp[3 * i + 2] = q[3 * i + 2] + f2 * (sz / (c || 1) - q[3 * i + 2]);
        }
        q.set(tmp);
      }
    // Relaxation: smooth where a shape was imposed (a toe box), re-imposing it each round, so
    // the vertices spread evenly over it instead of folding.
    if (o.relax) {
      const rw = new Float32Array(m);
      for (let i = 0; i < m; i++) rw[i] = o.relax.w(wl[i]);
      for (let r = 0; r < o.relax.rounds; r++) {
        for (let it = 0; it < o.relax.iters; it++) {
          for (let i = 0; i < m; i++) {
            const w = wl[i];
            let sx = 0;
            let sy = 0;
            let sz = 0;
            let c = 0;
            for (let k = adjS[w]; k < adjS[w + 1]; k++) {
              const j = loc[adj[k]];
              if (j < 0) continue;
              sx += q[3 * j];
              sy += q[3 * j + 1];
              sz += q[3 * j + 2];
              c++;
            }
            const f = c ? 0.7 * rw[i] : 0;
            tmp[3 * i] = q[3 * i] + f * (sx / (c || 1) - q[3 * i]);
            tmp[3 * i + 1] = q[3 * i + 1] + f * (sy / (c || 1) - q[3 * i + 1]);
            tmp[3 * i + 2] = q[3 * i + 2] + f * (sz / (c || 1) - q[3 * i + 2]);
          }
          q.set(tmp);
        }
        for (let i = 0; i < m; i++) if (rw[i] > 0) o.relax.fn(wl[i], q, 3 * i);
      }
    }
    snap();
    const mo = o.minOff ?? 0.003;
    for (let i = 0; i < m; i++) {
      const w = wl[i];
      if (o.relax && o.relax.w(w) > 0.05) continue;
      const d = (q[3 * i] - wp[3 * w]) * wn[3 * w] + (q[3 * i + 1] - wp[3 * w + 1]) * wn[3 * w + 1] + (q[3 * i + 2] - wp[3 * w + 2]) * wn[3 * w + 2];
      if (d < mo) {
        q[3 * i] += wn[3 * w] * (mo - d);
        q[3 * i + 1] += wn[3 * w + 1] * (mo - d);
        q[3 * i + 2] += wn[3 * w + 2] * (mo - d);
      }
    }
  }
  // Normals of the shell itself.
  const nq = new Float32Array(3 * m);
  for (let t = 0; t < tris.length; t += 3) {
    const a = loc[wid[tris[t]]];
    const b = loc[wid[tris[t + 1]]];
    const c = loc[wid[tris[t + 2]]];
    const ux = q[3 * b] - q[3 * a];
    const uy = q[3 * b + 1] - q[3 * a + 1];
    const uz = q[3 * b + 2] - q[3 * a + 2];
    const vx = q[3 * c] - q[3 * a];
    const vy = q[3 * c + 1] - q[3 * a + 1];
    const vz = q[3 * c + 2] - q[3 * a + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) {
      nq[3 * i] += nx;
      nq[3 * i + 1] += ny;
      nq[3 * i + 2] += nz;
    }
  }
  for (let i = 0; i < m; i++) {
    const l = Math.hypot(nq[3 * i], nq[3 * i + 1], nq[3 * i + 2]) || 1;
    nq[3 * i] /= l;
    nq[3 * i + 1] /= l;
    nq[3 * i + 2] /= l;
  }
  // GPU vertices: the body's own (with their UVs), plus four per hem edge for the folded hem.
  const out = new Map();
  const vlist = [];
  for (const v of tris)
    if (!out.has(v)) {
      out.set(v, vlist.length);
      vlist.push(v);
    }
  const wall = o.wall ?? 0.003;
  const nwall = wall > 0 ? bEdges.length / 2 : 0;
  const ch = makeChunk(vlist.length + 4 * nwall, tris.length + 6 * nwall, o.mat ?? MAT.cloth);
  const garOf = typeof o.gar === 'function' ? o.gar : () => o.gar;
  const put = (k, v, px, py, pz, nx, ny, nz, e) => {
    const w = wid[v];
    ch.pos[3 * k] = px;
    ch.pos[3 * k + 1] = py;
    ch.pos[3 * k + 2] = pz;
    ch.nrm[3 * k] = nx;
    ch.nrm[3 * k + 1] = ny;
    ch.nrm[3 * k + 2] = nz;
    ch.uv[2 * k] = body.U[2 * v];
    ch.uv[2 * k + 1] = body.U[2 * v + 1];
    for (let j = 0; j < 4; j++) {
      ch.si[4 * k + j] = body.SI[4 * v + j];
      ch.sw[4 * k + j] = body.SW[4 * v + j];
    }
    // Firm parts (a waistband, a belt) follow the pelvis instead of the skin under them.
    const ft = o.firm ? o.firm(w) : 0;
    if (ft > 0) firmSkin(ch, k, ft);
    const c = o.color(w, py);
    ch.col[3 * k] = c[0];
    ch.col[3 * k + 1] = c[1];
    ch.col[3 * k + 2] = c[2];
    const g = garOf(w, py);
    ch.gar.set(g, 4 * k);
    const p = o.pat(w);
    ch.pat[4 * k] = p[0];
    ch.pat[4 * k + 1] = p[1];
    ch.pat[4 * k + 2] = p[2] || 0;
    ch.pat[4 * k + 3] = p[3] || 0;
    ch.edge[k] = e;
  };
  for (let k = 0; k < vlist.length; k++) {
    const v = vlist[k];
    const i = loc[wid[v]];
    put(k, v, q[3 * i], q[3 * i + 1], q[3 * i + 2], nq[3 * i], nq[3 * i + 1], nq[3 * i + 2], o.edgeOf ? o.edgeOf(wid[v], dist[i]) : dist[i]);
  }
  for (let t = 0; t < tris.length; t++) ch.idx[t] = out.get(tris[t]);
  ch.ni = tris.length;
  // Folded hems: a strip from each hem edge inwards, facing out of the garment.
  let k = vlist.length;
  for (let e = 0; e < nwall; e++) {
    const a = bEdges[2 * e];
    const b = bEdges[2 * e + 1];
    const ia = loc[wid[a]];
    const ib = loc[wid[b]];
    const ex = q[3 * ib] - q[3 * ia];
    const ey = q[3 * ib + 1] - q[3 * ia + 1];
    const ez = q[3 * ib + 2] - q[3 * ia + 2];
    const mx = nq[3 * ia] + nq[3 * ib];
    const my = nq[3 * ia + 1] + nq[3 * ib + 1];
    const mz = nq[3 * ia + 2] + nq[3 * ib + 2];
    const ow = norm3([ey * mz - ez * my, ez * mx - ex * mz, ex * my - ey * mx]);
    const k0 = k;
    for (const [v, i, inward] of [
      [a, ia, 0],
      [b, ib, 0],
      [b, ib, 1],
      [a, ia, 1],
    ]) {
      const s = inward ? wall : 0;
      put(k++, v, q[3 * i] - nq[3 * i] * s, q[3 * i + 1] - nq[3 * i + 1] * s, q[3 * i + 2] - nq[3 * i + 2] * s, ow[0], ow[1], ow[2], 0);
    }
    // Wind the quad to face out of the garment.
    const P = ch.pos;
    const ux = P[3 * (k0 + 1)] - P[3 * k0];
    const uy = P[3 * (k0 + 1) + 1] - P[3 * k0 + 1];
    const uz = P[3 * (k0 + 1) + 2] - P[3 * k0 + 2];
    const vx = P[3 * (k0 + 3)] - P[3 * k0];
    const vy = P[3 * (k0 + 3) + 1] - P[3 * k0 + 1];
    const vz = P[3 * (k0 + 3) + 2] - P[3 * k0 + 2];
    const fx = uy * vz - uz * vy;
    const fy = uz * vx - ux * vz;
    const fz = ux * vy - uy * vx;
    const quad = fx * ow[0] + fy * ow[1] + fz * ow[2] >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const j of quad) ch.idx[ch.ni++] = k0 + j;
  }
  SINK?.(ch);
  if (o.cover) {
    const hd = o.hide ?? 0.012;
    for (let i = 0; i < m; i++) if (dist[i] > hd) o.cover[wl[i]] = 1;
  }
  return { chunk: ch, wl, loc, q, nq, isB, dist };
}

// ------------------------------------------------------------------ shoes
const SHOES = {
  boots: { top: 0.185, off: 0.0085, sole: 0.024, soleCol: '#1e1712', rough: 0.5, fold: 0.6, welt: 0.004, heel: 0.012, weltCol: () => rgb('#3a291c'), laces: true },
  sneakers: { top: 0.105, off: 0.009, sole: 0.03, soleCol: null, rough: 0.72, fold: 0.45, welt: 0.004, heel: 0.0, weltCol: (c) => scale3(c, 0.9), laces: true },
  dress: { top: 0.082, off: 0.0055, sole: 0.015, soleCol: '#141210', rough: 0.2, fold: 0.25, welt: 0.002, heel: 0.01, weltCol: (c) => c, laces: false },
};

/**
 * The forefoot's cross-sections (per side, 1 cm slices along z): centre, half width, top and the
 * toes' reach, so a shoe can wrap the toes in one rounded toe box instead of following each toe.
 */
function forefoot(body, rg, side) {
  const { wp, nw } = body;
  const z0 = 0.04;
  const n = 20;
  const lo = new Float32Array(n).fill(9);
  const hi = new Float32Array(n).fill(-9);
  const top = new Float32Array(n);
  let tip = 0;
  for (let v = 0; v < nw; v++) {
    const x = wp[3 * v];
    if (Math.sign(x) !== side || rg.foot(v) < 0.3) continue;
    const z = wp[3 * v + 2];
    tip = Math.max(tip, z);
    const k = Math.floor((z - z0) / 0.01);
    if (k < 0 || k >= n) continue;
    lo[k] = Math.min(lo[k], x);
    hi[k] = Math.max(hi[k], x);
    top[k] = Math.max(top[k], wp[3 * v + 1]);
  }
  // Fill gaps and smooth; the toe box is no narrower than the ball of the foot until the tip.
  for (let k = 1; k < n; k++)
    if (lo[k] > 8) {
      lo[k] = lo[k - 1];
      hi[k] = hi[k - 1];
      top[k] = top[k - 1];
    }
  const at = (z) => {
    const f = clamp((z - z0) / 0.01 - 0.5, 0, n - 1.001);
    const k = Math.floor(f);
    const u = f - k;
    const L = (a) => lerp(a[k], a[k + 1], u);
    return { xc: (L(lo) + L(hi)) / 2, hw: (L(hi) - L(lo)) / 2, top: L(top) };
  };
  return { at, tip };
}

function shoes(C) {
  const { body, rg, look } = C;
  if (look.shoes === 'sandals') return sandals(C);
  const S = SHOES[look.shoes];
  if (!S) return;
  const { wp, wn, nw, J } = body;
  const inc = new Uint8Array(nw);
  for (let v = 0; v < nw; v++) {
    const y = wp[3 * v + 1];
    if (y < S.top && rg.arm(v) < 0.3 && (rg.foot(v) > 0.05 || rg.toe(v) > 0.05 || rg.leg(v) > 0.5)) inc[v] = 1;
  }
  // A closed shoe hides the whole foot, whatever the shell's distance from its opening says
  // (coarser levels of detail have few vertices between the toes and the ankle).
  for (let v = 0; v < nw; v++) if (wp[3 * v + 1] < S.top - 0.03 && rg.foot(v) + rg.toe(v) > 0.3) C.cover[v] = 1;
  // Low shoes are worn with dark socks.
  if (look.shoes === 'dress') {
    const leg = new Uint8Array(nw);
    for (let v = 0; v < nw; v++) if (wp[3 * v + 1] > 0.045 && wp[3 * v + 1] < 0.2 && rg.foot(v) + rg.leg(v) > 0.4 && rg.arm(v) < 0.3) leg[v] = 1;
    shellPiece(body, leg, { off: (v, x, y) => lerp(-0.004, 0.0015, sstep(S.top - 0.016, S.top - 0.002, y)), smooth: 0, color: () => rgb('#17181c'), gar: () => [0.95, 0.4, 0.2, 0], pat: () => [0, 0, 0, 0], wall: 0.001, cover: C.cover, hide: 0.004 });
  }
  const FF = { 1: forefoot(body, rg, 1), '-1': forefoot(body, rg, -1) };
  const dress = look.shoes === 'dress';
  const upper = rgb(look.shoeColor);
  const lum = upper[0] * 0.3 + upper[1] * 0.6 + upper[2] * 0.1;
  const soleCol = S.soleCol ? rgb(S.soleCol) : rgb(lum > 0.5 ? '#d9d8d2' : '#efeee9');
  // Toe box: a last shape around the forefoot (a super-ellipse in section, flat under the
  // sole, rounding off to the tip), so the shoe covers the toes in one smooth cap.
  const toeT = (v) => sstep(0.075, 0.12, wp[3 * v + 2]) * clamp(rg.foot(v) * 1.5, 0, 1);
  const toeBox = (v, q, k) => {
    const t = toeT(v);
    if (t <= 0) return;
    const ff = FF[wp[3 * v] > 0 ? 1 : -1];
    const z = wp[3 * v + 2];
    const ball = ff.at(0.13);
    const c = ff.at(Math.min(z, 0.13));
    const hw = Math.max(c.hw, ball.hw * 0.92) + S.off + 0.002;
    const tp = Math.max(c.top, 0.05) + S.off;
    const bot = -0.002;
    const yc = (tp + bot) / 2;
    const hh = (tp - bot) / 2;
    const Rz = dress ? 0.11 : 0.085;
    const zc = ff.tip + S.off + (dress ? 0.016 : 0.004) - Rz;
    const dx = q[k] - c.xc;
    const dy = q[k + 1] - yc;
    const dz = Math.max(0, q[k + 2] - zc);
    const ey = dy < 0 ? 7 : 2.4;
    const rho = (Math.abs(dx / hw) ** 2.4 + Math.abs(dy / hh) ** ey + (dz / Rz) ** 2.4) ** (1 / 2.4);
    if (rho > 1e-4) {
      q[k] = lerp(q[k], c.xc + dx / rho, t);
      q[k + 1] = lerp(q[k + 1], yc + dy / rho, t);
      if (dz > 0) q[k + 2] = lerp(q[k + 2], zc + dz / rho, t);
    }
  };
  const upperShell = shellPiece(body, inc, {
    off: (v, x, y) => S.off + (look.shoes === 'boots' ? 0.006 * sstep(0.09, 0.17, y) : 0),
    morph: (v, q, k) => {
      const x = wp[3 * v];
      const y = wp[3 * v + 1];
      const z = wp[3 * v + 2];
      const nx = wn[3 * v];
      const ny = wn[3 * v + 1];
      const nz = wn[3 * v + 2];
      const side = x > 0 ? 1 : -1;
      const ff = FF[side];
      toeBox(v, q, k);
      // Welt: the sole sticks out a little around the foot; flat underneath.
      if (y < S.sole + 0.004) {
        const h = Math.hypot(nx, nz) || 1;
        const tw = sstep(S.sole + 0.004, S.sole - 0.004, y);
        q[k] += (nx / h) * S.welt * tw;
        q[k + 2] += (nz / h) * S.welt * tw;
      }
      if (ny < -0.55) q[k + 1] = Math.min(q[k + 1], -0.002);
    },
    smooth: 6,
    smoothW: () => 0.35,
    relax: { rounds: 5, iters: 6, w: (v) => clamp(toeT(v) * 1.2, 0, 1), fn: toeBox },
    minOff: 0.004,
    color: () => upper,
    gar: () => [S.rough, 0, S.fold, 0],
    pat: () => [0, 0, S.laces ? 19 : 20, 0],
    wall: 0.003,
    cover: C.cover,
    hide: 0.008,
  });
  if (!upperShell) return;
  // Across the shoe from its middle line, and along it from the toe up the instep and the shaft: laces,
  // toe cap and side seams are drawn from these (shoeColor in HeroModel.js). Taken from the shoe itself,
  // not from the toes inside it.
  const { chunk } = upperShell;
  for (let k = 0; k < chunk.pos.length / 3; k++) {
    const [x, y, z] = chunk.pos.subarray(3 * k, 3 * k + 3);
    const L = x > 0;
    const F = J[L ? B.footL : B.footR];
    const T = J[L ? B.toeL : B.toeR];
    chunk.pat[4 * k] = x - lerp(F[0], T[0], clamp((z - F[2]) / (T[2] - F[2]), 0, 1)) + 0.004 * (L ? 1 : -1);
    chunk.pat[4 * k + 1] = z - F[2] - y;
  }
  for (const side of [1, -1]) sole(C, S, upperShell, side, soleCol);
}

/**
 * The sole: a slab of its own under the shoe, cut along the shoe's outline a little outside it, with a
 * heel, a hollow under the arch and a toe that springs up.
 */
function sole(C, S, shell, side, col) {
  const { q, wl } = shell;
  const { J } = C.body;
  const F = J[side > 0 ? B.footL : B.footR];
  const T = J[side > 0 ? B.toeL : B.toeR];
  let z0 = 9;
  let z1 = -9;
  const low = [];
  for (let i = 0; i < wl.length; i++) {
    if (q[3 * i] * side <= 0 || q[3 * i + 1] > S.sole + 0.016) continue;
    low.push(i);
    z0 = Math.min(z0, q[3 * i + 2]);
    z1 = Math.max(z1, q[3 * i + 2]);
  }
  if (low.length < 12) return;
  const n = 26;
  const lo = new Float32Array(n).fill(9);
  const hi = new Float32Array(n).fill(-9);
  const zAt = (k) => lerp(z0, z1, 0.5 - 0.5 * Math.cos((k / (n - 1)) * Math.PI)); // (closer together at the ends)
  for (const i of low) {
    const u = Math.acos(clamp(1 - (2 * (q[3 * i + 2] - z0)) / (z1 - z0), -1, 1)) / Math.PI;
    const k = Math.round(u * (n - 1));
    for (let j = Math.max(0, k - 1); j <= Math.min(n - 1, k + 1); j++) {
      if (Math.abs(zAt(j) - q[3 * i + 2]) > 0.009) continue;
      lo[j] = Math.min(lo[j], q[3 * i]);
      hi[j] = Math.max(hi[j], q[3 * i]);
    }
  }
  // Slices without a vertex take their neighbours' width; then a round, even outline.
  for (let pass = 0; pass < n; pass++)
    for (let k = 0; k < n; k++)
      if (lo[k] > 8) {
        const a = [k - 1, k + 1].filter((j) => j >= 0 && j < n && lo[j] < 8);
        if (!a.length) continue;
        lo[k] = a.reduce((s, j) => s + lo[j], 0) / a.length;
        hi[k] = a.reduce((s, j) => s + hi[j], 0) / a.length;
      }
  for (let it = 0; it < 3; it++) {
    const l = lo.slice();
    const h = hi.slice();
    for (let k = 1; k < n - 1; k++) {
      lo[k] = (l[k - 1] + 2 * l[k] + l[k + 1]) / 4;
      hi[k] = (h[k - 1] + 2 * h[k] + h[k + 1]) / 4;
    }
  }
  // The outline: heel to toe up the outer side, back down the inner one; round at both ends.
  const cap = (k) => {
    const d = Math.min(zAt(k) - z0, z1 - zAt(k));
    return Math.sqrt(clamp(1 - (1 - clamp(d / 0.03, 0, 1)) ** 2, 0, 1));
  };
  const out = [];
  const add = (k, s) => {
    const c = (lo[k] + hi[k]) / 2;
    out.push([c + s * ((hi[k] - lo[k]) / 2) * lerp(0.35, 1, cap(k)), zAt(k)]);
  };
  for (let k = 0; k < n; k++) add(k, 1);
  for (let k = n - 1; k >= 0; k--) add(k, -1);
  const m = out.length;
  const nor = out.map((_, i) => {
    const a = out[(i + m - 1) % m];
    const b = out[(i + 1) % m];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  });
  const heelEnd = F[2] + 0.02;
  const bottom = (z) => {
    const arch = S.heel * sstep(heelEnd - 0.002, heelEnd + 0.006, z) * (1 - sstep(heelEnd + 0.035, T[2] - 0.035, z));
    return -0.002 + arch + 0.009 * sstep(z1 - 0.055, z1 + 0.01, z);
  };
  const w = S.welt + 0.0015;
  // [how far out, height (0 bottom .. 1 top), normal out, normal up]
  const prof = [[w - 0.004, 0, 0.3, -1], [w - 0.0015, 0.08, 1, -0.3], [w, 0.5, 1, 0], [w, 0.86, 1, 0.2], [w - 0.0014, 1, 0.4, 1], [-0.006, 1.02, 0, 1]];
  const mb = new MeshBuilder();
  const top = S.sole;
  const skin = (z) => {
    const t = sstep(T[2] - 0.025, T[2] + 0.025, z);
    return { si: [side > 0 ? B.footL : B.footR, side > 0 ? B.toeL : B.toeR, 0, 0], sw: [1 - t, t, 0, 0] };
  };
  const rings = out.map(([x, z], i) => {
    const b = bottom(z);
    const [nx, nz] = nor[i];
    return prof.map(([o, h, no, nu]) =>
      mb.v([x + nx * o, lerp(b, top + 0.006 * sstep(z1 - 0.05, z1, z), h), z + nz * o], [nx * no, nu, nz * no], h > 0.8 ? S.weltCol(col) : col, [0.88, 0, 0, 0], skin(z)),
    );
  });
  for (let i = 0; i < m; i++) {
    const a = rings[i];
    const b = rings[(i + 1) % m];
    const [nx, nz] = nor[i];
    for (let j = 0; j < prof.length - 1; j++) mb.quad(a[j], b[j], b[j + 1], a[j + 1], [nx * prof[j][2] + 1e-6, prof[j][3] + prof[j + 1][3], nz * prof[j][2]]);
  }
  // Underneath: straight across from the outer to the inner side.
  const under = out.map(([x, z], i) => mb.v([x + nor[i][0] * (w - 0.004), bottom(z), z + nor[i][1] * (w - 0.004)], [0, -1, 0], scale3(col, 0.7), [0.95, 0, 0, 0], skin(z)));
  for (let k = 0; k < n - 1; k++) mb.quad(under[k], under[k + 1], under[m - 2 - k], under[m - 1 - k], [0, -1, 0]);
  // And across the top: a coarse shoe may leave a gap at its tip.
  for (let k = 0; k < n - 1; k++) mb.quad(rings[k][5], rings[k + 1][5], rings[m - 2 - k][5], rings[m - 1 - k][5], [0, 1, 0]);
  C.add(mb.chunk());
}

function sandals(C) {
  const { body, rg, look } = C;
  const { wp, wn, nw, J } = body;
  const col = rgb(look.shoeColor);
  const sole = new Uint8Array(nw);
  const strap = new Uint8Array(nw);
  for (let v = 0; v < nw; v++) {
    if (rg.foot(v) < 0.3 && rg.leg(v) < 0.5) continue;
    const y = wp[3 * v + 1];
    const z = wp[3 * v + 2];
    const T = J[wp[3 * v] > 0 ? B.toeL : B.toeR];
    if (rg.foot(v) > 0.3 && wn[3 * v + 1] < -0.3) sole[v] = 1;
    const fore = rg.foot(v) + rg.toe(v) > 0.4 && wn[3 * v + 1] > 0.15 && z > T[2] - 0.045 && z < T[2] - 0.018;
    const ankle = y > 0.068 && y < 0.092;
    if (fore || ankle) strap[v] = 1;
  }
  shellPiece(body, sole, {
    off: () => 0.011,
    morph: (v, q, k) => {
      q[k + 1] = Math.min(q[k + 1], -0.002);
    },
    color: () => scale3(col, 0.7),
    gar: [0.85, 0, 0.2, 0],
    pat: () => [0, 0, 0, 0],
    wall: 0.012,
  });
  shellPiece(body, strap, {
    off: () => 0.0035,
    color: () => col,
    gar: [0.55, 0, 0.3, 0],
    pat: (v) => [wp[3 * v], wp[3 * v + 1], 0, flags(3)],
    wall: 0.0028,
  });
}

// ------------------------------------------------------------------ dressing
/** Trousers, shirt and jacket, cut by the tailor from the inside out, so each layer clears the last. */
function dress(C) {
  const { look } = C;
  const jacket = look.top === 'suit' ? JACKETS.suit : look.jacket ? JACKETS[String(look.jacket).toLowerCase()] || JACKETS['#1d1d1f'] : null;
  const layers = [];
  if (look.top === 'suit') layers.push({ T: { ...TOPS.shirt, vee: [1.424, 0.42] }, color: rgb('#eef1f4'), tie: true });
  else if (look.top && look.top !== 'bare' && TOPS[look.top]) {
    const T = TOPS[look.top];
    if (T.under && !jacket) layers.push({ T: TOPS[T.under.top], color: rgb(T.under.topColor) });
    // Under a jacket an open shirt is worn closed.
    const base = T.open && jacket ? { ...TOPS.shirt, pat: T.pat } : T;
    layers.push({ T: base, color: rgb(look.topColor) });
  }
  if (jacket) layers.push({ T: jacket, color: look.top === 'suit' ? rgb(look.topColor || '#1b1c20') : rgb(look.jacket), jacket: true });
  // The first closed layer hides the waistband.
  const closed = layers.find((l) => !l.T.open && !l.T.lapel);
  const line = closed ? closed.T.hem + 0.024 + (closed.T.tail || 0) * 0.7 : 9;
  const tr = cutTrousers(C, closed ? (x, y) => y > line : null);
  const over = [];
  if (tr) over.push({ tube: tr.pelvis, gap: 0.016 });
  layers.forEach((l, i) => {
    const outer = layers[i + 1];
    const name = l.jacket ? 'jacket' : outer && !outer.jacket ? 'undershirt' : 'top';
    // What the layer above covers is left out (sleeves, back, sides).
    const lapel = outer?.T.lapel;
    const drop = outer ? (x, y, z, part) => part === 1 || part === 2 || (y > outer.T.hem + 0.05 + (outer.T.tail || 0) && (z < (y > 1.42 ? -9 : 0.02) || Math.abs(x) > (lapel ? (y > 1.28 ? 0.2 : 0.13) : y > 1.36 ? 0.13 : 0.115))) : null;
    const g = cutTop(C, l.T, { color: l.color, name, over: over.slice().reverse(), drop });
    if (l.tie) cutTie(C, g.G, name);
    over.push({ tube: g.trunk, gap: 0.008 });
  });
}

// ------------------------------------------------------------------ hats
/** Head cross-section at height y: radius per angle bin around (0, cz). */
function section(body, rg, y, cz, bins = 36, band = 0.008) {
  const { wp, nw } = body;
  const r = new Float32Array(bins);
  for (let v = 0; v < nw; v++) {
    if (rg.head(v) < 0.5 || Math.abs(wp[3 * v + 1] - y) > band) continue;
    const dx = wp[3 * v];
    const dz = wp[3 * v + 2] - cz;
    const a = Math.atan2(dx, dz);
    const k = Math.floor(((a + Math.PI) / (2 * Math.PI)) * bins) % bins;
    r[k] = Math.max(r[k], Math.hypot(dx, dz));
  }
  // Fill empty bins and smooth.
  for (let it = 0; it < 3; it++) {
    const t = r.slice();
    for (let k = 0; k < bins; k++) {
      const a = t[(k + bins - 1) % bins];
      const b = t[(k + 1) % bins];
      r[k] = t[k] ? (t[k] * 2 + (a || t[k]) + (b || t[k])) / 4 : (a + b) / 2;
    }
  }
  return (ang) => {
    const f = (((ang + Math.PI) / (2 * Math.PI)) * bins) % bins;
    const k = Math.floor(f);
    const u = f - k;
    return lerp(r[k], r[(k + 1) % bins], u);
  };
}

function hats(C) {
  const { body, rg, look, lm } = C;
  if (!look.hat) return;
  const { wp, nw } = body;
  const hz = (lm.headMin[2] + lm.headMax[2]) / 2 - 0.02;
  const col = rgb(look.hatColor || '#202020');
  const kind = look.hat;
  const cut = { cap: [1.668, 1.71], beanie: [1.632, 1.698], fedora: [1.674, 1.706] }[kind];
  if (!cut) return;
  const zB = lm.headMin[2];
  const zF = lm.headMax[2] - 0.035;
  const yCut = (z) => lerp(cut[0], cut[1], clamp((z - zB) / (zF - zB), 0, 1));
  const inc = new Uint8Array(nw);
  for (let v = 0; v < nw; v++) if (rg.head(v) > 0.6 && wp[3 * v + 1] > yCut(wp[3 * v + 2])) inc[v] = 1;
  const top = lm.top;
  const off = { cap: 0.012, beanie: 0.015, fedora: 0.013 }[kind];
  const piece = shellPiece(body, inc, {
    off: (v, x, y, z, d) => {
      let o = off;
      if (kind === 'cap') o += 0.01 * sstep(top - 0.05, top, y);
      if (kind === 'beanie') o += 0.012 * sstep(top - 0.04, top, y) * sstep(0.06, -0.02, z) + (d < 0.034 ? 0.004 : 0);
      return o;
    },
    morph:
      kind === 'fedora'
        ? (v, q, k) => {
            const y = wp[3 * v + 1];
            const x = wp[3 * v];
            const up = 0.04 * sstep(top - 0.05, top - 0.01, y);
            q[k + 1] += up - 0.012 * Math.exp(-((x / 0.022) ** 2)) * sstep(top - 0.02, top, y);
          }
        : null,
    smooth: 10,
    minOff: off * 0.8,
    color: (v) => (kind === 'fedora' && wp[3 * v + 1] < yCut(wp[3 * v + 2]) + 0.022 ? rgb('#17130f') : col),
    gar: [kind === 'fedora' ? 0.75 : 0.88, 0, 0.25, 0],
    pat: (v) => [Math.atan2(wp[3 * v], wp[3 * v + 2] - hz) * 0.09, wp[3 * v + 1], kind === 'beanie' ? 3 : 0, flags(kind === 'beanie' ? 0 : 3, 0, kind === 'beanie' ? 1 : 0)],
    wall: 0.003,
    cover: C.cover,
    hide: 0.006,
  });
  if (!piece) return;
  const head = rigid(B.head);
  const mb = new MeshBuilder();
  const g = [kind === 'fedora' ? 0.75 : 0.85, 0, 0, 0];
  if (kind === 'cap') {
    // Visor: curved, a little down at the sides.
    const yb = cut[1] - 0.004;
    const R = section(body, rg, yb, hz, 36, 0.01);
    const span = 0.86;
    sheet(
      mb,
      16,
      5,
      (s, t) => {
        const a = (s * 2 - 1) * span;
        const r0 = R(a) + off + 0.002;
        const len = 0.072 * Math.cos(a * 1.62) ** 0.6;
        const r = r0 + len * t;
        const dip = 0.016 * t * t * Math.cos(a) ** 2 + 0.01 * (Math.abs(a) / span) ** 2 * t;
        return [Math.sin(a) * r, yb - dip - 0.006 * t, hz + Math.cos(a) * r];
      },
      0.004,
      () => col,
      g,
      () => head,
      [0, 1, 0],
    );
    // The band over the visor: it closes the front, where the crown follows the coarse mesh of the head.
    const R1 = section(body, rg, yb + 0.018, hz, 36, 0.01);
    const R2 = section(body, rg, yb + 0.034, hz, 36, 0.01);
    sheet(
      mb,
      20,
      4,
      (s, t) => {
        const a = (s * 2 - 1) * 1.29;
        const r = (t < 0.5 ? lerp(R(a), R1(a), t * 2) : lerp(R1(a), R2(a), t * 2 - 1)) + off + 0.0022 - 0.003 * sstep(0.75, 1, t);
        return [Math.sin(a) * r, yb - 0.002 + 0.036 * t, hz + Math.cos(a) * r];
      },
      0.002,
      () => col,
      g,
      () => head,
      null,
    );
    // Button on top.
    const tp = [0, top + off + 0.012, (lm.headMin[2] + lm.headMax[2]) / 2 - 0.012];
    sheet(
      mb,
      8,
      3,
      (s, t) => {
        const a = s * Math.PI * 2;
        const r = 0.0065 * Math.cos((t * Math.PI) / 2);
        return [tp[0] + Math.sin(a) * r, tp[1] + 0.004 * Math.sin((t * Math.PI) / 2), tp[2] + Math.cos(a) * r];
      },
      0.001,
      () => col,
      g,
      () => head,
      null,
    );
  }
  if (kind === 'fedora') {
    const yb = cut[1] - 0.008;
    const R = section(body, rg, yb, hz, 36, 0.012);
    sheet(
      mb,
      40,
      4,
      (s, t) => {
        const a = -Math.PI + s * 2 * Math.PI;
        const r0 = R(a) + off + 0.003;
        const w = 0.05 + 0.01 * Math.cos(a) ** 2;
        const r = r0 + w * t;
        // Brim snapped down at the front, curled up at the sides.
        const curl = 0.014 * Math.sin(a) ** 2 * t * t - 0.008 * Math.max(0, Math.cos(a)) * t * t;
        return [Math.sin(a) * r, yb + curl + (yCut(hz + Math.cos(a) * r0) - cut[1]) * 0.6, hz + Math.cos(a) * r];
      },
      0.004,
      () => col,
      g,
      () => head,
      [0, 1, 0],
    );
  }
  C.add(mb.chunk());
}

// ------------------------------------------------------------------ glasses, watch, chain
/** How far the face reaches: forwards at (x, y), and sideways at (y, z), measured on its own mesh. */
function faceReach(body, lm) {
  const P = [];
  for (let v = 0; v < body.nw; v++) {
    const y = body.wp[3 * v + 1];
    if (Math.abs(y - lm.eyeL[1]) < 0.07) P.push([Math.abs(body.wp[3 * v]), y, body.wp[3 * v + 2]]);
  }
  // The outermost skin within `r` of a place, or else the nearest there is.
  const reach = (i, j, k, a, b, r) => {
    let most = -Infinity;
    let near = Infinity;
    let there = 0;
    for (const p of P) {
      const d = (p[i] - a) ** 2 + (p[j] - b) ** 2;
      if (d < r * r) most = Math.max(most, p[k]);
      else if (d < near && p[k] > 0.02) {
        near = d;
        there = p[k];
      }
    }
    return most > -Infinity ? most : there;
  };
  return { front: (x, y) => reach(0, 1, 2, Math.abs(x), y, 0.006), side: (y, z) => reach(1, 2, 0, y, z, 0.01) };
}

function glasses(C) {
  const { look, lm } = C;
  if (!look.glasses) return;
  const head = rigid(B.head);
  const sun = look.glasses === 'sun';
  const mb = new MeshBuilder();
  const glass = new MeshBuilder(MAT.glass);
  const frameCol = rgb(sun ? '#121212' : '#8a6a3a');
  const g = sun ? [0.35, 0, 0, 0] : [0.3, 1, 0, 0];
  const face = (C.face ??= faceReach(C.fit, lm));
  const thick = sun ? 0.0016 : 0.0013;
  // One lens, on the left side of the face: its rim as [x, y] round its middle.
  const K = 28;
  const mx = lm.eyeL[0] * 1.03;
  const my = lm.eyeL[1] - (sun ? 0.0035 : 0.004);
  const rim = [];
  for (let k = 0; k < K; k++) {
    const a = (k / K) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    if (sun) {
      // Soft trapezoid, wider at the top, cut away beside the nose.
      const px = Math.sign(c) * Math.abs(c) ** 0.62;
      const py = Math.sign(s) * Math.abs(s) ** 0.66;
      rim.push([px * (0.0245 + 0.0022 * py) + (px < 0 && py < 0 ? 0.0035 * px * py : 0), py * 0.0185]);
    } else rim.push([c * 0.0212, s * 0.0202]);
  }
  // They follow the face: the outer edge goes back round it, the lower one comes in to the cheeks.
  const dz = (x, y) => -(Math.max(0, x - 0.012) ** 2) * 3.4 + y * 0.16;
  // As far back as nose, brows, cheeks and lashes let them go.
  let z0 = Math.max(lm.eyeL[2] + 0.021, face.front(0.001, my + 0.006) - 0.001 - dz(0.001, 0.006));
  for (const [x, y] of rim) z0 = Math.max(z0, face.front(mx + x, my + y) + thick - dz(mx + x, y));
  const at = (x, y, sg) => [x * sg, my + y, z0 + dz(x, y)];
  for (const sg of [1, -1]) {
    const o = rim.map(([x, y]) => at(mx + x, y, sg));
    const c = at(mx, 0, sg);
    loft(mb, o, true, sun ? rectProfile(0.0021, 0.0015) : circle(0.0009, 6), frameCol, g, () => head, () => [0, 0, 1]);
    // Lens: a fan.
    const tint = rgb(sun ? '#0c0f12' : '#5d666e');
    const ci = glass.v(c, [0, 0, 1], tint, [0.05, 0, 0, 0], head);
    const ring = o.map((p) => glass.v(p, [0, 0, 1], tint, [0.05, 0, 0, 0], head));
    // Fan triangles facing forward (the right lens's outline runs the other way round).
    for (let k = 0; k < K; k++) {
      if (sg > 0) glass.tri(ci, ring[k], ring[(k + 1) % K]);
      else glass.tri(ci, ring[(k + 1) % K], ring[k]);
    }
    // The arm: from the hinge along the temple, over the top of the ear and down behind it.
    const hinge = at(mx + (sun ? 0.0255 : 0.0212), sun ? 0.01 : 0.004, 1);
    const ear = lm.earZ ?? 0.022;
    const arm = [hinge];
    for (const f of [0.12, 0.4, 0.7, 1]) {
      const z = lerp(hinge[2], ear, f);
      const y = lerp(hinge[1], my + 0.012, f);
      arm.push([Math.max(face.side(y, z) + 0.0016, f < 0.3 ? hinge[0] + 0.0012 : 0), y, z]);
    }
    arm.push([arm[4][0] - 0.001, my - 0.004, ear - 0.013]);
    loft(mb, arm.map(([x, y, z]) => [x * sg, y, z]), false, sun ? rectProfile(0.003, 0.0011) : circle(0.0009, 5), frameCol, g, () => head, () => [0, 1, 0]);
  }
  // Bridge over the nose.
  const bx = mx - (sun ? 0.0235 : 0.0205);
  const by = sun ? 0.006 : 0.005;
  const mid = at(0, by + 0.0035, 1);
  mid[2] = Math.max(mid[2], face.front(0, my + by + 0.0035) + 0.0012);
  loft(mb, [at(bx, by, 1), mid, at(bx, by, -1)], false, circle(sun ? 0.0017 : 0.001, 5), frameCol, g, () => head);
  C.add(mb.chunk());
  C.add(glass.chunk());
}

function watch(C) {
  const { body, rg } = C;
  const { wp, nw, J } = body;
  const y0 = J[B.handL][1] + 0.03;
  const cand = [];
  for (let v = 0; v < nw; v++) {
    if (wp[3 * v] < 0.12 || Math.abs(wp[3 * v + 1] - y0) > 0.006) continue;
    if (rg.w(v, B.lowerArmL) + rg.w(v, B.handL) < 0.6) continue;
    cand.push(v);
  }
  if (cand.length < 6) return;
  let cx = 0;
  let cz = 0;
  for (const v of cand) {
    cx += wp[3 * v];
    cz += wp[3 * v + 2];
  }
  cx /= cand.length;
  cz /= cand.length;
  const K = 24;
  const rad = new Float32Array(K);
  const own = new Int32Array(K).fill(cand[0]);
  for (const v of cand) {
    const a = Math.atan2(wp[3 * v] - cx, wp[3 * v + 2] - cz);
    const k = Math.floor(((a + Math.PI) / (2 * Math.PI)) * K) % K;
    const r = Math.hypot(wp[3 * v] - cx, wp[3 * v + 2] - cz);
    if (r > rad[k]) {
      rad[k] = r;
      own[k] = v;
    }
  }
  for (let k = 0; k < K; k++) if (!rad[k]) rad[k] = (rad[(k + K - 1) % K] + rad[(k + 1) % K]) / 2 || 0.03;
  const mb = new MeshBuilder();
  const band = rgb('#2a2522');
  const steel = rgb('#c2c7cc');
  const path = [];
  const hints = [];
  for (let k = 0; k < K; k++) {
    const a = -Math.PI + ((k + 0.5) / K) * 2 * Math.PI;
    const r = rad[k] + 0.0035;
    path.push([cx + Math.sin(a) * r, y0, cz + Math.cos(a) * r]);
    hints.push([Math.sin(a), 0, Math.cos(a)]);
  }
  loft(mb, path, true, rectProfile(0.0016, 0.009), band, [0.6, 0, 0, 0], (i) => skinOf(body, own[i]), (i) => hints[i]);
  // Case on the back of the wrist (his left arm hangs palm in: the back of the hand faces out).
  const ka = Math.floor(((Math.PI / 2 + Math.PI) / (2 * Math.PI)) * K) % K;
  const skin = skinOf(body, own[ka]);
  const rc = rad[ka] + 0.008;
  const cc = [cx + rc, y0, cz];
  const ring = [];
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * Math.PI * 2;
    ring.push([cc[0], cc[1] + Math.cos(a) * 0.016, cc[2] + Math.sin(a) * 0.016]);
  }
  loft(mb, ring, true, rectProfile(0.004, 0.003), steel, [0.25, 1, 0, 0], () => skin, () => [1, 0, 0]);
  const dial = rgb('#1b2230');
  const c0 = mb.v([cc[0] + 0.003, cc[1], cc[2]], [1, 0, 0], dial, [0.25, 0, 0, 0], skin);
  const rim = ring.map((p) => mb.v([p[0] + 0.003, p[1] * 0.9 + cc[1] * 0.1, p[2] * 0.9 + cc[2] * 0.1], [1, 0, 0], dial, [0.25, 0, 0, 0], skin));
  for (let k = 0; k < rim.length; k++) mb.quad(c0, rim[k], rim[(k + 1) % rim.length], c0, [1, 0, 0]);
  C.add(mb.chunk());
}

function chain(C) {
  const { body, rg } = C;
  const { wp, nw, J } = body;
  const nz = J[B.neck][2];
  const K = 40;
  const rad = new Float32Array(K);
  const own = new Int32Array(K).fill(-1);
  const yAt = (a) => 1.418 + 0.07 * (1 - Math.cos(a)) * 0.5;
  for (let v = 0; v < nw; v++) {
    if (rg.arm(v) > 0.3 || rg.head(v) > 0.3) continue;
    const x = wp[3 * v];
    const y = wp[3 * v + 1];
    const z = wp[3 * v + 2];
    if (y < 1.38 || y > 1.52) continue;
    const a = Math.atan2(x, z - nz);
    if (Math.abs(y - yAt(a)) > 0.007) continue;
    const k = Math.floor(((a + Math.PI) / (2 * Math.PI)) * K) % K;
    const r = Math.hypot(x, z - nz);
    if (r > rad[k]) {
      rad[k] = r;
      own[k] = v;
    }
  }
  for (let k = 0; k < K; k++) if (own[k] < 0) return;
  const path = [];
  for (let k = 0; k < K; k++) {
    const a = -Math.PI + ((k + 0.5) / K) * 2 * Math.PI;
    const r = rad[k] + 0.0042;
    path.push([Math.sin(a) * r, yAt(a), nz + Math.cos(a) * r]);
  }
  const mb = new MeshBuilder();
  loft(mb, path, true, circle(0.0026, 6), rgb('#d4af37'), [0.28, 1, 0, 0], (i) => skinOf(body, own[i]));
  C.add(mb.chunk());
}

/**
 * Everything the hero wears with this look, fitted to the body. Returns the garment chunks and
 * the mask of welded body vertices hidden under cloth.
 */
/** Detail of the cut by the hero's level of detail. */
const DETAIL = [0.8, 0.52, 0.4];

/** What the vest goes over: the ease of the outermost layer (0 = bare, 1 = shirt, 2 = jacket). */
export const vestSize = (look) => (look.jacket || look.top === 'suit' || look.top === 'hoodie' ? 2 : look.top && look.top !== 'bare' ? 1 : 0);

/** The bulletproof vest by itself, so that it can be put on without cutting all the clothes anew. */
export function buildVest(body, look, lod = 0, fit = body) {
  const rg = regions(body);
  const C = { body, rg, fit, M: measure(fit, regions(fit)), skin: measure(body, rg), q: DETAIL[lod], look, cover: new Uint8Array(body.nw), firm: new Float32Array(body.nw), garments: {} };
  C.put = (name, ch) => ch && ch.ni && (C.garments[name] ??= []).push(ch);
  C.add = (ch) => C.put('vest', ch);
  const more = [0, 0.008, 0.018][vestSize(look)];
  cutTop(C, { ...VEST_CUT, ease: VEST_CUT.ease.map((e) => e + more) }, { color: rgb(VEST_CUT.color), name: 'vest' });
  return C.garments.vest;
}

/** Everything he wears: chunks by garment, and the skin it hides. */
export function buildOutfit(body, look, lm, lod = 0, fit = body) {
  const rg = regions(body);
  // Garments are fitted to one (lighter) body at every level of detail.
  const C = { body, rg, fit, M: measure(fit, regions(fit)), skin: measure(body, rg), q: DETAIL[lod], look, lm, cover: new Uint8Array(body.nw), firm: new Float32Array(body.nw), garments: {}, now: 'extras' };
  C.put = (name, ch) => ch && ch.ni && (C.garments[name] ??= []).push(ch);
  C.add = (ch) => C.put(C.now, ch);
  SINK = C.add;
  try {
    dress(C);
    C.now = 'shoes';
    shoes(C);
    C.now = 'hat';
    hats(C);
    C.now = 'extras';
    glasses(C);
    const acc = look.acc || [];
    if (acc.includes('watch')) watch(C);
    if (acc.includes('chain')) chain(C);
  } finally {
    SINK = null;
  }
  return { garments: C.garments, cover: C.cover, firm: C.firm };
}

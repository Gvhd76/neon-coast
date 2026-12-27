import * as THREE from 'three';
import { IMPACT, MARKS } from '../config/weapons.js';
import { surfaceAt, groundHeightAt } from '../world/CityLayout.js';
import { BulletMarks } from '../fx/BulletMarks.js';

// What a bullet does to the thing it lands on: finds out what that is made of and where exactly its
// surface is, then throws up what belongs to it (sparks, dust, shards, splinters, earth) and leaves
// a mark.

/** Things in the street and what they are made of (Props.js); anything else there is metal. */
const PROP_MAT = {
  tree: 'wood', chenar: 'wood', cypress: 'wood', bush: 'wood', bench: 'wood', lounger: 'wood', lifeguard: 'wood', umbrella: 'wood',
  planter: 'concrete', rock: 'concrete',
};
/** Leaves, and poles thinner than the mark. */
const NO_MARK = new Set(['bush', 'cypress', 'umbrella']);
const TAG_MAT = { rail: 'metal', prop: 'metal', pond: 'water' };
const GROUND_MAT = { asphalt: 'asphalt', concrete: 'concrete', grass: 'soil', dirt: 'soil', forest: 'soil', sand: 'sand', wood: 'wood', water: 'water', gravel: 'sand' };

const _inv = new THREE.Matrix4();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _n = new THREE.Vector3();
const HIT = { t: 0, x: 0, y: 0, z: 0 };

/**
 * Where the line from o along d (both in the frame of the geometry, any length) first meets a
 * triangle with `from` < t < `to`: { t, x, y, z } with its normal, or null. Plain and exact.
 */
export function rayGeometry(geo, o, d, from, to) {
  const P = geo.attributes.position.array;
  const I = geo.index?.array;
  const n = Math.min(I ? I.length : geo.attributes.position.count, geo.drawRange.start + geo.drawRange.count);
  // The stretch of the line that counts, as a box: most triangles are nowhere near it.
  const ax = o.x + d.x * from;
  const ay = o.y + d.y * from;
  const az = o.z + d.z * from;
  const bx = o.x + d.x * to;
  const by = o.y + d.y * to;
  const bz = o.z + d.z * to;
  const x0 = Math.min(ax, bx);
  const x1 = Math.max(ax, bx);
  const y0 = Math.min(ay, by);
  const y1 = Math.max(ay, by);
  const z0 = Math.min(az, bz);
  const z1 = Math.max(az, bz);
  let best = to;
  let found = null;
  for (let i = 0; i < n; i += 3) {
    const a = (I ? I[i] : i) * 3;
    const b = (I ? I[i + 1] : i + 1) * 3;
    const c = (I ? I[i + 2] : i + 2) * 3;
    const pz = P[a + 2];
    const qz = P[b + 2];
    const rz = P[c + 2];
    if ((pz < z0 && qz < z0 && rz < z0) || (pz > z1 && qz > z1 && rz > z1)) continue;
    const px = P[a];
    const qx = P[b];
    const rx = P[c];
    if ((px < x0 && qx < x0 && rx < x0) || (px > x1 && qx > x1 && rx > x1)) continue;
    const py = P[a + 1];
    const qy = P[b + 1];
    const ry = P[c + 1];
    if ((py < y0 && qy < y0 && ry < y0) || (py > y1 && qy > y1 && ry > y1)) continue;
    const ex = qx - px;
    const ey = qy - py;
    const ez = qz - pz;
    const fx = rx - px;
    const fy = ry - py;
    const fz = rz - pz;
    const nx = ey * fz - ez * fy;
    const ny = ez * fx - ex * fz;
    const nz = ex * fy - ey * fx;
    const den = nx * d.x + ny * d.y + nz * d.z;
    if (Math.abs(den) < 1e-12) continue;
    const t = (nx * (px - o.x) + ny * (py - o.y) + nz * (pz - o.z)) / den;
    if (t < from || t >= best) continue;
    // Inside the triangle?
    const gx = o.x + d.x * t - px;
    const gy = o.y + d.y * t - py;
    const gz = o.z + d.z * t - pz;
    const nn = nx * nx + ny * ny + nz * nz;
    const u = ((gy * fz - gz * fy) * nx + (gz * fx - gx * fz) * ny + (gx * fy - gy * fx) * nz) / nn;
    const v = ((ey * gz - ez * gy) * nx + (ez * gx - ex * gz) * ny + (ex * gy - ey * gx) * nz) / nn;
    if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
    best = t;
    found = HIT;
    const s = (den > 0 ? -1 : 1) / Math.sqrt(nn);
    found.t = t;
    found.x = nx * s;
    found.y = ny * s;
    found.z = nz * s;
  }
  return found;
}

/** The way out of a solid (box or cylinder) at a point on it. */
export function solidNormal(c, x, y, z, out) {
  const top = Math.abs(y - c.yMax);
  if (c.kind === 1) {
    const dx = x - c.x;
    const dz = z - c.z;
    const l = Math.hypot(dx, dz) || 1;
    if (top < Math.abs(l - c.r)) return out.set(0, 1, 0);
    return out.set(dx / l, 0, dz / l);
  }
  const rx = x - c.x;
  const rz = z - c.z;
  const u = rx * c.c - rz * c.s;
  const v = rx * c.s + rz * c.c;
  const du = Math.abs(c.hx - Math.abs(u));
  const dv = Math.abs(c.hz - Math.abs(v));
  if (top < du && top < dv) return out.set(0, 1, 0);
  const su = Math.sign(u) || 1;
  const sv = Math.sign(v) || 1;
  return du < dv ? out.set(c.c * su, 0, -c.s * su) : out.set(c.s * sv, 0, c.c * sv);
}

export class Impacts {
  constructor(game) {
    this.game = game;
    this.marks = new BulletMarks(game.scene, game.settings.level);
    this.owners = new WeakMap(); // mesh or prop -> what the marks on it hold on to
    this.last = null; // what the last bullet met (for the tests)
    game.bus.on('quality', () => this.marks.setLevel(game.settings.level));
  }

  /** One of the meshes of a car, as something marks can sit on. */
  ownerOf(v, mesh) {
    let o = this.owners.get(mesh);
    if (o && o.fixed === v.fixed) return o;
    const marks = this.marks;
    o = {
      fixed: v.fixed,
      time: -1,
      matrixWorld: mesh.matrixWorld,
      alive() {
        if (!v.active || v.fixed !== this.fixed) return false;
        if (this.time !== marks.time) mesh.updateWorldMatrix(true, false);
        this.time = marks.time;
        return true;
      },
    };
    this.owners.set(mesh, o);
    return o;
  }

  /** Something in the street. */
  propOwner(rec) {
    let o = this.owners.get(rec);
    if (!o) this.owners.set(rec, (o = { matrixWorld: new THREE.Matrix4().fromArray(rec.matrix), alive: () => !rec.broken }));
    return o;
  }

  /** The exact place on a mesh near `t` metres along the line; fills _n (world) and returns t, or -1. */
  onMesh(geo, matrix, ox, oy, oz, dx, dy, dz, t, slack) {
    _inv.copy(matrix).invert();
    _o.set(ox, oy, oz).applyMatrix4(_inv);
    _d.set(dx, dy, dz);
    const k = _d.transformDirection(_inv) && 1 / matrix.getMaxScaleOnAxis();
    _d.multiplyScalar(k);
    const h = rayGeometry(geo, _o, _d, Math.max(0, t - slack), t + slack);
    if (!h) return -1;
    _n.set(h.x, h.y, h.z).transformDirection(matrix);
    return h.t;
  }

  /**
   * A bullet that flew from o along the unit direction d ends in `hit` (CombatSystem.trace), which is
   * nobody's body. k: which pellet of the shot (the sounds are for the first).
   */
  land(hit, ox, oy, oz, dx, dy, dz, byPlayer, k = 0) {
    const g = this.game;
    const cam = g.camera.position;
    const away = Math.hypot(hit.x - cam.x, hit.z - cam.z);
    if (away > (byPlayer ? 260 : MARKS.near * 1.5)) return null;
    let mat = 'concrete';
    let t = hit.t;
    let on = null;
    let mark = away < (byPlayer ? 260 : MARKS.near);
    if (hit.vehicle) {
      mat = 'metal';
      const v = hit.vehicle;
      let found = -1;
      for (const m of [v.bodyMesh, v.doorMesh, v.doorPivotR?.visible ? v.doorMeshR : null]) {
        if (!m?.visible || found >= 0) continue;
        m.updateWorldMatrix(true, false);
        found = this.onMesh(m.geometry, m.matrixWorld, ox, oy, oz, dx, dy, dz, t, 0.9);
        if (found >= 0) on = this.ownerOf(v, m === v.doorMeshR || (m === v.bodyMesh && v.onShutDoor?.(ox + dx * found, oy + dy * found, oz + dz * found)) ? v.doorPivotR : m);
      }
      if (found >= 0) t = found;
      else {
        mark = false;
        _n.set(-dx, 0.2, -dz).normalize();
      }
    } else if (hit.solid) {
      const c = hit.solid;
      const F = c.tag === 'building' ? g.world.city.facades?.hit(ox, oy, oz, dx, dy, dz, t) : null;
      if (F) {
        mat = F.mat;
        t = F.t;
        _n.set(F.nx, 0, F.nz);
      } else {
        const T = c.prop && g.world.props.types[c.prop.type];
        mat = c.mat || (c.prop ? PROP_MAT[c.prop.type] || 'metal' : TAG_MAT[c.tag] || 'concrete');
        solidNormal(c, hit.x, hit.y, hit.z, _n);
        if (T) {
          const at = this.onMesh(T.parts[0].geo, this.propOwner(c.prop).matrixWorld, ox, oy, oz, dx, dy, dz, t, 1);
          if (at >= 0) {
            t = at;
            on = this.propOwner(c.prop);
          } else mark = false;
          if (NO_MARK.has(c.prop.type)) mark = false;
        } else if (c.tag === 'prop' || c.kind === 1) mark = false; // (what one sees there is another shape)
      }
    } else {
      mat = GROUND_MAT[surfaceAt(hit.x, hit.z)] || 'soil';
      const y = groundHeightAt(hit.x, hit.z);
      _n.set(y - groundHeightAt(hit.x + 0.4, hit.z), 0.4, y - groundHeightAt(hit.x, hit.z + 0.4));
      // (At a kerb this is a step, not a slope.)
      if (_n.y < 0.2 * Math.hypot(_n.x, _n.z)) _n.set(0, 1, 0);
      _n.normalize();
    }
    const x = ox + dx * t;
    const y = oy + dy * t;
    const z = oz + dz * t;
    const M = IMPACT[mat];
    // Away from the surface, and a little on in the direction of the shot.
    const b = dx * _n.x + dy * _n.y + dz * _n.z;
    const vx = _n.x * 1.5 + (dx - _n.x * b) * 0.8;
    const vy = _n.y * 1.5 + (dy - _n.y * b) * 0.8;
    const vz = _n.z * 1.5 + (dz - _n.z * b) * 0.8;
    // (The pellets of a shotgun share the bits between them.)
    for (const [kind, n] of M.bits) if (k < 3) g.fx?.burst(kind, x + _n.x * 0.03, y + _n.y * 0.03, z + _n.z * 0.03, n, { vx, vy, vz, spread: 0.6, jitter: 0.04, color: M.color, far: away });
    if (M.mark && mark) this.marks.add(M.mark, x, y, z, _n, M.size, on);
    if (M.sound && k === 0) g.audio?.play(M.sound, x, z, mat === 'glass' ? 0.55 : 1);
    this.last = { mat, x, y, z, nx: _n.x, ny: _n.y, nz: _n.z, mark, on };
    return this.last;
  }

  update(dt) {
    this.marks.update(dt);
  }

  clear() {
    this.marks.clear();
  }
}

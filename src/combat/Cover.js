import { clamp } from '../core/math.js';
import { waterDepthAt } from '../world/CityLayout.js';
import { pointInCollider, pointInOBB } from '../physics/Collision.js';
import { heightAt } from '../vehicles/Shell.js';
import { COVER, NPC_COVER } from '../config/weapons.js';

// Places to hide: one side of something solid (a wall, a car, a tall kerb, a crate). The player, the
// police and the crooks all use the same ones.
//
// A face is a side of such a thing: the middle of it (cx, cz), which way it looks (nx, nz: towards
// whoever hides there), the way along it (tx, tz: to the right for somebody facing it) and half its
// width. A place on it is `u` metres along from the middle. Big round things (a fountain, a
// boulder) have one face that goes all the way round.

const LIST = [];
const NEAR = [];
const FACES = [];
const PT = { x: 0, z: 0, nx: 0, nz: 0 };
const MIN_HALF = 0.24;

function sides(src, box, top, base, vehicle, out) {
  const { c, s, hx, hz, x, z } = box;
  for (let k = 0; k < 4; k++) {
    const sg = k & 1 ? -1 : 1;
    const nx = (k < 2 ? c : s) * sg;
    const nz = (k < 2 ? -s : c) * sg;
    const deep = k < 2 ? hx : hz;
    const half = k < 2 ? hz : hx;
    if (half < MIN_HALF) continue;
    out.push({ src, k, vehicle, x: vehicle ? vehicle.x : x, z: vehicle ? vehicle.z : z, cx: x + nx * deep, cz: z + nz * deep, nx, nz, tx: nz, tz: -nx, half, deep: deep * 2, top, base, r: 0 });
  }
}

function round(c, out, px, pz) {
  const l = Math.hypot(px - c.x, pz - c.z) || 1;
  const nx = (px - c.x) / l;
  const nz = (pz - c.z) / l;
  // A thin one is as good as a box turned to face whoever comes.
  if (c.r < 1.3) out.push({ src: c, k: 0, vehicle: null, x: c.x, z: c.z, cx: c.x + nx * c.r, cz: c.z + nz * c.r, nx, nz, tx: nz, tz: -nx, half: c.r, deep: c.r * 2, top: c.yMax, base: c.yMin, r: 0 });
  else out.push({ src: c, k: 0, vehicle: null, x: c.x, z: c.z, cx: c.x + nx * c.r, cz: c.z + nz * c.r, nx, nz, tx: nz, tz: -nx, half: Math.PI * c.r, deep: c.r * 2, top: c.yMax, base: c.yMin, r: c.r });
}

/** The place u metres along a face, `gap` off the surface: { x, z, nx, nz }. */
export function placeOn(f, u, gap = COVER.gap, out = PT) {
  if (f.r) {
    const a = Math.atan2(f.nx, f.nz) + u / f.r;
    out.nx = Math.sin(a);
    out.nz = Math.cos(a);
    out.x = f.x + out.nx * (f.r + gap);
    out.z = f.z + out.nz * (f.r + gap);
    return out;
  }
  out.nx = f.nx;
  out.nz = f.nz;
  out.x = f.cx + f.tx * u + f.nx * gap;
  out.z = f.cz + f.tz * u + f.nz * gap;
  return out;
}

/** How high the cover is at u, above y. */
export function topAt(f, u, y) {
  const v = f.vehicle;
  if (!v) return f.top - y;
  // (From its front or its back the whole car is in the way.)
  if (f.k > 1) return v.y + v.height - y;
  return v.y + heightAt(v, f.k === 0 ? -u : u) - y;
}

/** Does one stand behind it (or crouch)? */
export const isTall = (top) => top >= COVER.tall;

export class Covers {
  constructor(game) {
    this.game = game;
    this.held = new Map(); // who -> { x, z, until }
  }

  // ------------------------------------------------------------------ whose place is whose
  hold(who, x, z, now, seconds = 1.5) {
    const h = this.held.get(who);
    if (h) (h.x = x), (h.z = z), (h.until = now + seconds);
    else this.held.set(who, { x, z, until: now + seconds });
  }

  drop(who) {
    this.held.delete(who);
  }

  taken(who, x, z, now) {
    for (const [w, h] of this.held) {
      if (h.until < now) this.held.delete(w);
      else if (w !== who && Math.hypot(h.x - x, h.z - z) < NPC_COVER.apart) return true;
    }
    return false;
  }

  reset() {
    this.held.clear();
  }

  // ------------------------------------------------------------------ what there is
  /** Every face within `reach` of a point, for somebody whose feet are at y. */
  faces(x, z, y, reach, out = []) {
    out.length = 0;
    const g = this.game;
    for (const c of g.physics.queryStatic(x - reach, z - reach, x + reach, z + reach, LIST)) {
      if (c.noCharacter || (c.noRay && !c.stops) || c.yMin > y + 0.5 || c.yMax < y + COVER.low) continue;
      if (c.kind === 0) sides(c, c, c.yMax, c.yMin, null, out);
      else if (c.r >= 0.4) round(c, out, x, z);
    }
    for (const v of g.vehicles.near(x, z, reach + 3, NEAR)) {
      if (v.speed > 0.6 || v.bike || v.driver === 'player' || Math.abs(v.y - y) > 1) continue;
      sides(v, v.box, v.y + v.height, v.y, v, out);
    }
    return out;
  }

  /** Is there room for a body at this place (nothing solid but the cover itself)? */
  free(x, z, y, f, r = 0.26) {
    if (waterDepthAt(x, z) > 0.6) return false;
    for (const c of this.game.physics.queryStatic(x - 0.5, z - 0.5, x + 0.5, z + 0.5, LIST)) {
      if (c === f?.src || c.noCharacter || c.yMax < y + 0.4 || c.yMin > y + 1.5) continue;
      if (pointInCollider(c, x, z, r)) return false;
    }
    for (const v of this.game.vehicles.list) {
      if (!v.active || v === f?.vehicle || Math.abs(v.x - x) > 5 || Math.abs(v.z - z) > 5) continue;
      if (pointInOBB(v.box, x, z, r)) return false;
    }
    return true;
  }

  /** Is the face still where it was? */
  stands(f) {
    const v = f.vehicle;
    if (v) return v.active && v.speed < 1 && Math.hypot(v.x - f.x, v.z - f.z) < 0.25 && v.driver !== 'player';
    return !f.src.disabled;
  }

  /**
   * Where the surface goes on past an end (dir +1: to the right): { f, u } on the next face of the
   * same wall, or null.
   */
  onward(f, dir, y) {
    if (f.r) return null;
    const px = f.cx + f.tx * dir * (f.half + 0.3);
    const pz = f.cz + f.tz * dir * (f.half + 0.3);
    const tall = isTall(topAt(f, dir * f.half, y));
    for (const o of this.faces(px, pz, y, 0.6, FACES)) {
      if (o.src === f.src || o.r || o.nx * f.nx + o.nz * f.nz < 0.98) continue;
      const off = (px - o.cx) * o.nx + (pz - o.cz) * o.nz;
      const u = (px - o.cx) * o.tx + (pz - o.cz) * o.tz;
      if (Math.abs(off) > 0.3 || Math.abs(u) > o.half + 0.2 || isTall(topAt(o, u, y)) !== tall) continue;
      return { f: o, u };
    }
    return null;
  }

  /** Can one look (and shoot) round this end? Not when the wall goes on or a corner is in the way. */
  open(f, dir, y) {
    if (f.r) return false;
    if (this.onward(f, dir, y)) return false;
    const a = placeOn(f, dir * (f.half + 0.45), COVER.gap, {});
    if (!this.free(a.x, a.z, y, f, 0.2)) return false;
    // (In front of the wall as well, where the gun will be.)
    const b = placeOn(f, dir * (f.half + 0.45), -0.35, {});
    return this.free(b.x, b.z, y, f, 0.1);
  }

  /**
   * The nearest cover to a point: { f, u, x, z, top, tall, d } or null. `not`: a face to leave out;
   * (hx, hz): a direction that is preferred.
   */
  nearest(x, z, y, { reach = COVER.reach, not = null, hx = 0, hz = 0, who = null, now = 0 } = {}) {
    let best = null;
    let least = Infinity;
    for (const f of this.faces(x, z, y, reach + 0.5)) {
      if (not && f.src === not.src) continue;
      const dx = x - f.cx;
      const dz = z - f.cz;
      if (f.r ? false : dx * f.nx + dz * f.nz < 0.05) continue; // (behind this side of it)
      const lim = Math.max(0, f.half - COVER.end);
      const u = f.r ? 0 : clamp(dx * f.tx + dz * f.tz, -lim, lim);
      const p = placeOn(f, u, COVER.gap, {});
      const d = Math.hypot(p.x - x, p.z - z);
      if (d > reach) continue;
      const top = topAt(f, u, y);
      if (top < COVER.low) continue;
      const l = d || 1;
      const score = d - (hx || hz ? (((p.x - x) * hx + (p.z - z) * hz) / l) * Math.min(1, d) * 0.6 : 0);
      if (score >= least || !this.free(p.x, p.z, y, f) || (who && this.taken(who, p.x, p.z, now))) continue;
      least = score;
      best = { f, u, x: p.x, z: p.z, top, tall: isTall(top), d };
    }
    return best;
  }

  /**
   * A place for one of the people of the game to fight `from` out of: near `ch`, with the cover
   * between the two, free, and nobody else's: { f, u, x, z, tall, end, v, ... } or null. `end`: the
   * side a tall one is looked round (+1 right, -1 left).
   */
  spot(who, ch, from, now, reach = NPC_COVER.reach) {
    const y = ch.y;
    const list = [];
    for (const f of this.faces(ch.x, ch.z, y, reach)) {
      const l = Math.hypot(from.x - f.cx, from.z - f.cz);
      if (l < 3) continue;
      const add = (u, tall, end) => {
        const p = placeOn(f, u, COVER.gap, {});
        const d = Math.hypot(p.x - ch.x, p.z - ch.z);
        if (d > reach) return;
        const away = Math.hypot(from.x - p.x, from.z - p.z) || 1;
        // The enemy has to be on the other side of it.
        const facing = -((from.x - p.x) * p.nx + (from.z - p.z) * p.nz) / away;
        if (facing < (tall ? 0.35 : 0.6) || away < 4) return;
        list.push({ f, u, x: p.x, z: p.z, nx: p.nx, nz: p.nz, tall, end, v: f.vehicle, d, cost: d + (1 - facing) * 4 + Math.max(0, away - 22) * 0.3 });
      };
      if (f.r) {
        // The far side of something round, seen from the enemy.
        const a = Math.atan2(f.x - from.x, f.z - from.z) - Math.atan2(f.nx, f.nz);
        const u = Math.atan2(Math.sin(a), Math.cos(a)) * f.r;
        if (!isTall(topAt(f, 0, y))) for (const du of [0, -1.1, 1.1]) add(u + du, false, 0);
        continue;
      }
      if ((from.x - f.cx) * f.nx + (from.z - f.cz) * f.nz > 0) continue;
      const lim = f.half - COVER.end;
      if (lim < 0) add(0, isTall(topAt(f, 0, y)), 0);
      else {
        const at = clamp((ch.x - f.cx) * f.tx + (ch.z - f.cz) * f.tz, -lim, lim);
        for (const e of [-1, 1]) if (isTall(topAt(f, e * lim, y)) && Math.abs(e * lim - at) < reach) add(e * lim, true, e);
        for (let i = -2; i <= 2; i++) {
          const u = clamp(at + i * 1.15, -lim, lim);
          if (!isTall(topAt(f, u, y))) add(u, false, 0);
        }
      }
    }
    list.sort((a, b) => a.cost - b.cost);
    let tries = 0;
    for (const s of list) {
      if (tries >= 6) break;
      const top = topAt(s.f, s.u, y);
      if (top < Math.max(COVER.low, 0.75) || this.taken(who, s.x, s.z, now) || !this.free(s.x, s.z, y, s.f)) continue;
      tries++;
      if (s.tall && !(s.end && this.open(s.f, s.end, y))) continue;
      // (Not on the other side of a wall.)
      if (s.d > 1.2 && !this.game.physics.lineOfSight(ch.x, y + 1.2, ch.z, s.x, y + 1.2, s.z)) continue;
      s.top = top;
      return s;
    }
    return null;
  }

  /** Is a spot found earlier still good against an enemy at `from`? */
  good(s, from) {
    if (!this.stands(s.f)) return false;
    const l = Math.hypot(from.x - s.x, from.z - s.z) || 1;
    return -((from.x - s.x) * s.nx + (from.z - s.z) * s.nz) / l > 0.2 && l > 2.5;
  }
}

import { steerTo, steerBack, speedControl, obstacleAhead, sideFree, crossingAhead } from '../ai/Driver.js';
import { atSpeed } from './Track.js';
import { groundHeightAt } from '../world/CityLayout.js';
import { clamp, damp, wrapAngle } from '../core/math.js';
import { PILOT } from '../config/tuning.js';

const A = { x: 0, z: 0, h: 0 };
const B = { x: 0, z: 0, h: 0 };

/**
 * Drives one vehicle of a mission along a Track: keeps to the line, brakes for the corners, goes
 * round what is in the way and gets itself out when it is stuck. What it is after (racing, fleeing,
 * keeping its place in a convoy) is decided by whoever owns it, through `drive({ max, side })`.
 */
export class Pilot {
  /**
   * o.lat, o.brake, o.top: how hard it corners and brakes (m/s²), its top speed.
   * o.polite: waits for people and for whatever crosses its way. o.dodge: goes round slower cars.
   */
  constructor(game, v, track, s = 0, o = {}) {
    this.game = game;
    this.kind = 'racer';
    this.v = v;
    this.track = track;
    this.s = s;
    this.o = { lat: 7, brake: 6, top: 20, polite: false, dodge: true, press: 1.6, ...o };
    this.list = track.speeds(this.o.lat, this.o.brake, this.o.top);
    this.off = 0; // metres left of the line
    this.side = 0; // which way round the thing ahead
    this.sideT = 0;
    this.stuck = 0;
    this.back = 0;
    this.lost = 0;
    this.leaveBe = null; // (vehicle) => true for one it stays behind instead of going round
    v.ai = this;
    v.driver = this;
    v.reservedBy = this;
  }

  /** Can it still drive? */
  get ok() {
    return this.v.active && !this.v.wrecked && this.v.ai === this;
  }

  get left() {
    return this.track.length - this.s;
  }

  /**
   * One step. max: the speed its owner wants; side: metres to keep left (+) or right (-) of the
   * line; ignore: a vehicle it does not mind being close to.
   */
  drive(dt, { max = this.o.top, side = 0, ignore = null } = {}) {
    if (!this.ok) return;
    const { v, track, game: g, o } = this;
    this.s = track.find(v.x, v.z, this.s, 12 + v.speed);
    this.beside = track.off;
    let want = Math.min(max, atSpeed(this.list, this.s + 2 + v.speed * 0.25));

    // What is ahead?
    const cars = g.vehicles.list;
    const people = o.polite ? g.traffic?.people?.() : null;
    const ob = obstacleAhead(v, cars, people, 9 + v.speed * 1.5, 1.7);
    let round = 0;
    this.sideT -= dt;
    if (ob && ob.other !== ignore) {
      const w = ob.other;
      const along = (w.vx || 0) * Math.sin(v.h) + (w.vz || 0) * Math.cos(v.h);
      if (o.dodge && w.halfWidth && !this.leaveBe?.(w) && along < Math.max(want - 1, 1.5)) {
        if (this.sideT <= 0 || !this.side) {
          this.side = this.way(w, cars);
          this.sideT = this.side ? 1.3 : 0.25;
        }
      }
      // As fast as it can still stop behind it, unless there is room to go past.
      const room = Math.max(0, ob.gap - (v.bike ? 1.2 : 2));
      const safe = Math.max(0, along) + Math.sqrt(2 * o.brake * 0.75 * room);
      const past = this.side && Math.abs(this.off - this.side) < 1.2;
      if (!past || ob.gap < 1.5) want = Math.min(want, safe);
      this.behind = w;
    } else {
      this.behind = null;
      if (this.sideT < -0.4) this.side = 0;
    }
    round = this.side;
    if (o.polite) {
      const c = crossingAhead(v, cars, 1.6) || (people && crossingAhead(v, people, 1.6));
      if (c && c.other !== ignore) want = Math.min(want, 2.5);
    }

    // Stuck: back up, then try again; for good and out of sight: put back on the way.
    if (want > 3 && v.speed < 0.8) this.stuck += dt;
    else this.stuck = Math.max(0, this.stuck - dt * 1.5);
    const astray = this.beside > 14 || Math.abs(wrapAngle(track.at(this.s, A).h - v.h)) > 2.2;
    this.lost = (want > 3 && v.speed < 1.5) || astray ? this.lost + dt : Math.max(0, this.lost - dt * 2);
    if (this.lost > PILOT.lost && !g.isVisible(v.x, 1, v.z, 3) && this.putBack()) return;
    if (this.stuck > PILOT.stuck) {
      this.stuck = 0;
      this.back = 1.1;
      this.side = this.side ? -this.side : 0;
    }

    this.off = damp(this.off, round || side, 3.2, dt);
    const look = 4.5 + v.speed * 0.42;
    track.at(this.s + look, B);
    const x = B.x + Math.cos(B.h) * this.off;
    const z = B.z - Math.sin(B.h) * this.off;
    if (this.back > 0) {
      this.back -= dt;
      if (v.bike) {
        // (Motorcycles hardly go backwards: turned on the spot instead.)
        v.h += clamp(wrapAngle(Math.atan2(x - v.x, z - v.z) - v.h), -2 * dt, 2 * dt);
      } else {
        v.handbrake = false;
        v.throttle = 0;
        v.brake = 1;
        v.steer = steerBack(v, x, z);
        return;
      }
    }
    this.want = want;
    speedControl(v, want, o.press);
    v.steer = steerTo(v, x, z, 2.5);
  }

  /** Left (+) or right (-) of the car ahead: where there is road, and nobody. 0 = neither. */
  way(w, cars) {
    const { v } = this;
    const fx = Math.sin(v.h);
    const fz = Math.cos(v.h);
    const lat = (w.x - v.x) * fz - (w.z - v.z) * fx; // where it is, left of us
    const need = v.halfWidth + (w.halfWidth || 0.4) + 0.75;
    let best = 0;
    let least = 99;
    for (const sd of [1, -1]) {
      const move = lat + sd * need;
      const off = this.off + move;
      if (Math.abs(off) > PILOT.widest) continue;
      if (!v.bike && this.onKerb(off)) continue;
      if (!sideFree(v, move, cars, 14 + v.speed * 0.8, 2, w)) continue;
      const cost = Math.abs(off) + (sd < 0 ? 0.6 : 0); // rather on the left
      if (cost < least) (least = cost), (best = off || 0.01);
    }
    return best;
  }

  onKerb(off) {
    this.track.at(this.s + 8, B);
    const wide = off + Math.sign(off) * this.v.halfWidth;
    return groundHeightAt(B.x + Math.cos(B.h) * wide, B.z - Math.sin(B.h) * wide) > 0.05;
  }

  /** Onto the way again, a little further on, where nobody is looking. */
  putBack(s = this.s + 4) {
    const { v, game: g } = this;
    this.track.at(s, A);
    if (g.isVisible(A.x, 1, A.z, 3) || !g.vehicles.isClear(A.x, A.z, 5)) return false;
    v.place(A.x, A.z, A.h);
    v.vx = v.vz = v.w = 0;
    this.s = s;
    this.lost = this.stuck = this.back = this.off = this.side = 0;
    return true;
  }

  /** Stand still. */
  hold() {
    speedControl(this.v, 0);
    this.v.steer = 0;
  }

  /** Just another car from here on (its mission looks after removing it). */
  release() {
    const { v } = this;
    if (v.ai !== this) return;
    v.ai = null;
    if (v.driver === this) v.driver = null;
    v.reservedBy = null;
    v.horn = false;
  }
}

/**
 * Goes after the player's car, by the streets while it is far and straight at it when near.
 * o.keep: does not want to hit anybody, but stays this many metres behind (the police with the player).
 */
export class Hunter {
  constructor(game, v, o = {}) {
    this.game = game;
    this.kind = 'racer';
    this.v = v;
    this.o = { top: 24, brake: 6, ...o };
    this.routeT = 0;
    this.pts = [];
    this.stuck = 0;
    this.back = 0;
    this.rest = 0;
    this.t = 0;
    v.ai = this;
    v.driver = this;
    v.reservedBy = this;
  }

  get ok() {
    return this.v.active && !this.v.wrecked && this.v.ai === this;
  }

  drive(dt, target) {
    if (!this.ok) return;
    const { v, game: g, o } = this;
    this.t += dt;
    this.rest -= dt;
    const d = Math.hypot(target.x - v.x, target.z - v.z);
    const speed = target.speed || 0;
    this.d = d;
    let x;
    let z;
    let want;
    const { keep } = o;
    if (keep && d < 26 && g.physics.lineOfSight(v.x, 1.4, v.z, target.x, 1.4, target.z)) {
      // The place behind it; up to the car itself while still far from there.
      const h = target.h ?? target.ch?.heading ?? v.h;
      const k = Math.min(keep, d) * 0.6;
      x = target.x - Math.sin(h) * k;
      z = target.z - Math.cos(h) * k;
      want = Math.max(0, speed + (d - keep) * 0.55);
      if (d < keep + 1.5 && speed < 1.5) want = 0;
    } else if (d < 26 && g.physics.lineOfSight(v.x, 1.4, v.z, target.x, 1.4, target.z)) {
      // Beside it and into it, then drop back for a moment.
      const lead = clamp(d / Math.max(8, v.speed), 0, 0.8);
      x = target.x + (target.vx || 0) * lead;
      z = target.z + (target.vz || 0) * lead;
      want = this.rest > 0 ? speed - 3 : speed + 3 + d * 0.3;
    } else {
      this.routeT -= dt;
      if (this.routeT <= 0) {
        this.routeT = 1.4;
        this.pts = g.world.roads.route(v.x, v.z, target.x, target.z, v.h);
      }
      while (this.pts.length > 1 && Math.hypot(this.pts[0][0] - v.x, this.pts[0][1] - v.z) < 5 + v.speed * 0.45) this.pts.shift();
      [x, z] = this.pts[0] || [target.x, target.z];
      const [fx, fz] = this.pts[1] || [x, z];
      const turn = Math.abs(wrapAngle(Math.atan2(fx - v.x, fz - v.z) - v.h));
      want = turn > 0.5 ? 9 : Math.min(o.top, speed + 8);
    }
    want = Math.min(want, o.top);
    const ob = obstacleAhead(v, g.vehicles.list, null, 10 + v.speed, 1.7);
    if (ob && ob.other !== target && ob.gap < 5 + v.speed * 0.5) {
      const w = ob.other;
      const sd = (w.x - v.x) * Math.cos(v.h) - (w.z - v.z) * Math.sin(v.h) > 0 ? -1 : 1;
      x += Math.cos(v.h) * 3.4 * sd;
      z -= Math.sin(v.h) * 3.4 * sd;
      want = Math.min(want, 4 + ob.gap);
    }
    if (want > 3 && v.speed < 0.8) this.stuck += dt;
    else this.stuck = Math.max(0, this.stuck - dt);
    if (this.stuck > PILOT.stuck) {
      this.stuck = 0;
      this.back = 1.1;
    }
    if (this.back > 0) {
      this.back -= dt;
      v.handbrake = false;
      v.throttle = 0;
      v.brake = 1;
      v.steer = steerBack(v, x, z);
      return;
    }
    speedControl(v, want, 1.5);
    v.steer = steerTo(v, x, z, 2.5);
  }

  /** It has just rammed them: let go for a while. */
  hit() {
    this.rest = 2.4;
  }

  hold() {
    speedControl(this.v, 0);
    this.v.steer = 0;
  }

  release() {
    Pilot.prototype.release.call(this);
  }
}

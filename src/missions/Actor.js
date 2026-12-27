import * as THREE from 'three';
import { randomAppearance, prepareLook } from '../entities/CharacterModel.js';
import { RNG, clamp, damp, dampAngle, lerp, wrapAngle } from '../core/math.js';
import { CAST } from './data/people.js';
import { doorSwing, ENTRY, moveToSeat } from '../entities/CarEntry.js';

const EDGE = new THREE.Vector3();
const looks = {};

/** The look of someone from the story (data/people.js), modelled once. */
export function castLook(id) {
  if (!looks[id]) {
    const { who, seed, fem, ...over } = CAST[id];
    // The generator decides whether it is a man or a woman: try seeds until it fits.
    let look = null;
    for (let s = seed; !look || look.fem !== fem; s++) {
      const rng = new RNG(s * 7919);
      look = randomAppearance(() => rng.next(), {}, who);
    }
    looks[id] = Object.assign(look, over);
  }
  return looks[id];
}

/** Whoever gives the jobs, while the game loads; the others when their mission starts. */
export function prepareStoryCast(ids) {
  for (const id of ids) prepareLook(castLook(id));
}


/**
 * Someone with a part in a mission: a passenger, a customer, whoever gives the job. They come from
 * the pool of pedestrians (as its `agent`, like the people of the street quarrels) and go back to
 * being an ordinary passer-by when their part is over.
 */
export class Actor {
  /** who: an id from data/people.js, or a look made elsewhere. */
  constructor(game, who, x, z, h = 0) {
    this.game = game;
    this.story = true;
    this.name = who;
    const peds = game.peds;
    const p = peds.obtain(x, z, false, typeof who === 'string' ? castLook(who) : who);
    this.ped = p;
    p.agent = this;
    p.state = 'chaos';
    p.phone = false;
    p.ch.teleport(x, z, h);
    this.act = 'stand';
    this.gesture = null;
    this.look = null; // whom to face: { x, z }
    this.home = { x, z, h };
    this.t = 0;
    this.v = null;
    this.hurt = false;
    this.out = false;
  }

  get ch() {
    return this.ped?.ch;
  }

  /** Still able to play their part? */
  get ok() {
    return !!this.ped && !this.out && this.ped.state !== 'dead';
  }

  // ------------------------------------------------------------------ on the pavement
  /** Called by the pedestrian system while they stand or walk: the speed they want. */
  steer(p, dt) {
    const ch = p.ch;
    const S = ch.animState;
    this.t += dt;
    S.mode = 'locomotion';
    S.gesture = null;
    p.faceH = undefined;
    if (this.act === 'walk') {
      if (Math.hypot(this.goal.x - ch.x, this.goal.z - ch.z) > this.goal.stop) return this.go(p, this.goal.x, this.goal.z, this.goal.speed);
      this.act = 'stand';
      this.t = 0;
      if (this.after) {
        const f = this.after;
        this.after = null;
        f();
        return [0, 0];
      }
    }
    if (this.act === 'board') {
      const v = this.v;
      const at = this.door(v);
      if (Math.hypot(at.x - ch.x, at.z - ch.z) < 0.45 || this.t > 11) {
        this.sitDown();
        return [0, 0];
      }
      // (The driver may still be rolling: wait for the car to stand.)
      if (v.speed < 2.5) return this.go(p, at.x, at.z, 1.9);
      this.look = v;
      this.t -= dt;
    }
    if (this.look) p.faceH = Math.atan2(this.look.x - ch.x, this.look.z - ch.z);
    else p.faceH = this.home.h;
    if (this.gesture === 'wave') S.gesture = Math.sin(this.t * 0.9) > -0.35 ? 'wave' : null;
    else S.gesture = this.gesture;
    return [0, 0];
  }

  go(p, x, z, speed) {
    const c = this.game.chaos;
    const w = c.roundCars(p.ch, x, z);
    const dx = w.x - p.ch.x;
    const dz = w.z - p.ch.z;
    const d = Math.hypot(dx, dz) || 1;
    return c.around(p, (dx / d) * speed, (dz / d) * speed);
  }

  walkTo(x, z, speed = 1.5, stop = 0.5, after = null) {
    this.act = 'walk';
    this.t = 0;
    this.goal = { x, z, speed, stop };
    this.after = after;
  }

  // ------------------------------------------------------------------ in the car
  /** Where to stand to open the front door on the passenger's side: { x, z }. */
  door(v, out = {}) {
    return v.groundPoint(-v.info.doorFoot[0], v.info.doorFoot[1], out);
  }

  board(v) {
    this.v = v;
    this.act = 'board';
    this.look = v;
    this.t = 0;
  }

  get seated() {
    return this.act === 'sit';
  }

  sitDown() {
    const { game, ped, v } = this;
    const L = game.peds.list;
    L.splice(L.indexOf(ped), 1); // the pavement has nothing to do with them any more
    game.peds.riding++;
    this.act = v.bike ? 'in' : 'open';
    this.t = 0;
    v.beside = this;
    ped.ch.animState.side = -1;
    ped.ch.animState.gesture = null;
    ped.ch.animState.low = v.info.sitLow || 0;
    ped.ch.vx = ped.ch.vz = 0;
  }

  /** In the car, or on the way in or out of it. */
  get riding() {
    return this.act === 'open' || this.act === 'in' || this.act === 'shut' || this.act === 'sit' || this.act === 'unlatch' || this.act === 'out';
  }

  /** One of the steps with a hand on the passenger's door. Returns true when it is done. */
  stepDoor(dt) {
    const { ped, v, game } = this;
    const ch = ped.ch;
    const S = ch.animState;
    const D = v.doorR;
    const ease = (x) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
    S.speed = 0;
    S.reachHand = 'R';
    this.at ||= new THREE.Vector3();
    if (this.act === 'open') {
      const at = this.door(v);
      const swing = doorSwing(this.t / ENTRY.open);
      ch.x = damp(ch.x, at.x, 12, dt);
      ch.z = damp(ch.z, at.z, 12, dt);
      ch.heading = dampAngle(ch.heading, v.rh + Math.PI / 2 - 0.2 - 0.4 * swing, 11, dt);
      S.mode = 'locomotion';
      S.reachAt = v.doorHandle(false, this.at, -1).lerp(v.doorEdge(EDGE, -1), ease((swing - 0.45) / 0.55));
      S.reachK = ease(this.t / 0.17);
      if (swing > 0) {
        if (D.held === null) game.audio?.play('door-open', v.x, v.z);
        D.held = D.target = Math.max(D.open, swing);
      }
      this.from = ch.heading;
      if (this.t < ENTRY.open) return false;
      S.reachK = 0;
      return true;
    }
    const [sx, sy, sz] = v.info.seat;
    ch.syncSeat(v, -sx, sy, sz);
    S.mode = 'sit';
    S.passenger = true;
    S.car = v;
    const shut = this.act === 'shut';
    const u = clamp(this.t / (shut ? ENTRY.shut : ENTRY.unlatch), 0, 1);
    S.reachAt = v.doorHandle(true, this.at, -1);
    S.reachK = shut ? ease(u / 0.22) * (1 - ease((u - 0.72) / 0.26)) : ease(u / 0.32) * (1 - ease((u - 0.7) / 0.3));
    S.pull = shut ? ease(u / 0.25) * (1 - ease((u - 0.5) / 0.4)) : ease(u / 0.4) * (1 - ease((u - 0.65) / 0.35));
    if (shut) {
      const c = ease((u - 0.1) / 0.62);
      if (c >= 1 && D.held > 0) game.audio?.play('door', v.x, v.z);
      D.held = ENTRY.ajar * (1 - c * c);
    } else {
      const swing = ease((u - 0.35) / 0.65);
      if (swing > 0) {
        if (D.held === null) game.audio?.play('door-open', v.x, v.z);
        D.held = D.target = swing;
      }
    }
    if (u < 1) return false;
    S.reachK = S.pull = 0;
    if (shut) {
      D.held = null;
      D.target = 0;
    }
    return true;
  }

  /** Out of the car and on foot again; `after` when they stand on the pavement. */
  alight(after) {
    if (this.act !== 'sit' && this.act !== 'in' && this.act !== 'open' && this.act !== 'shut') return;
    this.after = after;
    if (this.act === 'open') return this.standUp(); // (had only just got the door open)
    this.act = this.v.bike || this.act === 'in' ? 'out' : 'unlatch';
    this.t = 0;
  }

  /** After the cars have moved: keep a seated passenger in the seat. */
  lateUpdate(dt) {
    if (!this.riding) return;
    const { ped, v } = this;
    const ch = ped.ch;
    const S = ch.animState;
    this.t += dt;
    if (this.act === 'open' || this.act === 'shut' || this.act === 'unlatch') {
      const was = this.act;
      if (this.stepDoor(dt)) {
        this.act = was === 'open' ? 'in' : was === 'shut' ? 'sit' : 'out';
        this.t = 0;
      }
      ch.group.visible = true;
      if (was === 'open') ch.sync(dt);
      ch.animate(dt);
      return;
    }
    const k = this.act === 'sit' ? 1 : clamp(this.t / (this.act === 'in' ? ENTRY.in : ENTRY.out), 0, 1);
    const [sx, sy, sz] = v.info.seat;
    ch.syncSeat(v, -sx, sy, sz);
    S.speed = 0;
    if (this.act === 'sit') {
      S.mode = 'sit';
      S.passenger = true;
      S.car = v;
    } else {
      const inside = this.act === 'in' ? k : 1 - k;
      // (Getting in they face the car, getting out ahead and a little away from it.)
      const facing = this.act === 'in' ? v.rh + wrapAngle((this.from ?? v.rh + Math.PI / 2) - v.rh) : v.rh - 0.5;
      moveToSeat(ch, v, -1, inside, -v.info.doorFoot[0], v.info.doorFoot[1], facing, !v.bike);
      if (!v.bike && this.act === 'in') v.doorR.held = v.doorR.target = lerp(1, ENTRY.ajar, clamp((k - 0.86) / 0.14, 0, 1));
      S.mode = this.act === 'in' ? 'enter' : 'exit';
      S.passenger = false;
      S.t = k;
      if (this.act === 'out') {
        // The feet come down where they will stand; the car comes up on its springs.
        const at = this.door(v);
        ch.anim.standAt(at.x, at.z, facing);
        if (!v.bike && !this.sat && k > 0.4) v.rollV += 0.14;
      } else if (!v.bike && !this.sat && k > 0.6) v.rollV -= 0.14;
      this.sat = k > (this.act === 'out' ? 0.4 : 0.6);
      if (k >= 1 && this.act === 'in') {
        this.act = v.bike ? 'sit' : 'shut';
        this.t = 0;
      } else if (k >= 1) {
        this.standUp();
        return;
      }
    }
    ch.group.visible = true;
    ch.animate(dt);
  }

  standUp() {
    const { game, ped, v } = this;
    const at = this.door(v);
    const S = ped.ch.animState;
    S.passenger = false;
    S.mode = 'locomotion';
    S.reachK = S.pull = 0;
    // The door falls shut behind them.
    const D = v.doorR;
    if (D.target > 0) this.game.audio?.play('door', v.x, v.z);
    D.held = null;
    D.target = 0;
    v.beside = null;
    ped.ch.teleport(at.x, at.z, v.h - 0.5);
    game.peds.list.push(ped);
    game.peds.riding--;
    ped.state = 'chaos';
    this.act = 'stand';
    this.look = null;
    this.home.h = v.h - Math.PI / 2;
    this.v = null;
    this.t = 0;
    const f = this.after;
    this.after = null;
    f?.();
  }

  // ------------------------------------------------------------------ the end
  /** Told by the ChaosSystem, which looks after everyone with an `agent`. */
  onHurt(amount, dead, byPlayer) {
    this.hurt = true;
    if (byPlayer) this.game.peds.reportAttack(this.ped, dead);
    if (dead) this.out = true;
  }

  /** Their part is over: from here on just someone walking home. */
  letGo() {
    const p = this.ped;
    if (!p) return;
    if (this.riding) this.standUp();
    this.ped = null;
    p.agent = null;
    if (p.active && p.state === 'chaos') this.game.peds.resume(p);
  }

  /** Gone at once (a retry, or the game was reset). */
  remove() {
    const p = this.ped;
    if (!p) return;
    this.after = null;
    if (this.riding) this.standUp();
    this.ped = null;
    p.agent = null;
    if (p.active) this.game.peds.release(p);
  }
}

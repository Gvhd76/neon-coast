import { randomAppearance, prepareLook } from '../entities/CharacterModel.js';
import { RNG, clamp } from '../core/math.js';
import { CAST } from './data/people.js';
import { ENTRY, moveToSeat } from '../entities/CarEntry.js';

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
  /** The front door on the passenger's side: { x, z }. */
  door(v, out = {}) {
    return v.groundPoint(-(v.halfWidth + 0.5), v.info.seat[2] + 0.1, out);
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
    this.act = 'in';
    this.t = 0;
    this.from = { x: ped.ch.x, z: ped.ch.z };
    ped.ch.animState.side = -1;
    ped.ch.animState.gesture = null;
    ped.ch.animState.low = v.info.sitLow || 0;
    game.audio?.play('door', v.x, v.z);
  }

  /** Out of the car and on foot again; `after` when they stand on the pavement. */
  alight(after) {
    if (this.act !== 'sit' && this.act !== 'in') return;
    this.act = 'out';
    this.t = 0;
    this.after = after;
    this.game.audio?.play('door', this.v.x, this.v.z);
  }

  /** After the cars have moved: keep a seated passenger in the seat. */
  lateUpdate(dt) {
    if (this.act !== 'in' && this.act !== 'sit' && this.act !== 'out') return;
    const { ped, v } = this;
    const ch = ped.ch;
    const S = ch.animState;
    this.t += dt;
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
      moveToSeat(ch, v, -1, inside, -(v.halfWidth + 0.5), v.info.seat[2] + 0.1, this.act === 'in' ? v.rh + Math.PI / 2 : v.rh - Math.PI / 2, false);
      S.mode = this.act === 'in' ? 'enter' : 'exit';
      S.passenger = false;
      S.t = k;
      if (k >= 1 && this.act === 'in') {
        this.act = 'sit';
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
    ped.ch.teleport(at.x, at.z, v.h - Math.PI / 2);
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
    if (this.act === 'in' || this.act === 'sit' || this.act === 'out') this.standUp();
    this.ped = null;
    p.agent = null;
    if (p.active && p.state === 'chaos') this.game.peds.resume(p);
  }

  /** Gone at once (a retry, or the game was reset). */
  remove() {
    const p = this.ped;
    if (!p) return;
    this.after = null;
    if (this.act === 'in' || this.act === 'sit' || this.act === 'out') this.standUp();
    this.ped = null;
    p.agent = null;
    if (p.active) this.game.peds.release(p);
  }
}

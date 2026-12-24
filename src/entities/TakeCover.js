import { clamp, dampAngle, wrapAngle } from '../core/math.js';
import { placeOn, topAt, isTall } from '../combat/Cover.js';
import { COVER } from '../config/weapons.js';
import { FOOT } from '../config/tuning.js';

const P = {};
const LEAN = 0.5; // how far the body is turned out from the wall while waiting (rad)

/**
 * The player behind cover (Cover.js). `on` holds the face they are at, how far along it (u), and
 * what they are up to: hidden, leaning out to aim (over the top or round an end), or holding just
 * the gun out to fire blindly. The rest of the game still sees somebody on foot.
 */
export class TakeCover {
  constructor(player) {
    this.p = player;
    this.on = null;
    this.run = null; // on the way to a place: { spot, t, speed, stuck }
    this.next = null; // what the button would do now: a spot
    this.lookT = 0;
    this.hand = { x: 0, z: 0 }; // where the gun is held out to
  }

  get game() {
    return this.p.game;
  }

  get covers() {
    return this.game.combat.covers;
  }

  // ------------------------------------------------------------------ in and out
  /** What there is to hide behind (or to change to), for the button. A few times a second. */
  look(dt, dx, dz, mag) {
    this.lookT -= dt;
    if (this.lookT > 0) return;
    this.lookT = 0.12;
    const { ch } = this.p;
    if (!this.game.combat || !ch.grounded || this.run) this.next = null;
    else if (this.on) this.next = mag > 0.35 ? this.other(dx, dz) : null;
    else this.next = this.covers.nearest(ch.x, ch.z, ch.y, { hx: Math.sin(ch.heading), hz: Math.cos(ch.heading) });
  }

  /** Another cover that way, near enough to run to. */
  other(dx, dz) {
    const { ch } = this.p;
    const { f } = this.on;
    const C = this.covers;
    let best = null;
    let least = Infinity;
    for (const o of C.faces(ch.x, ch.z, ch.y, COVER.hop)) {
      if (o.src === f.src && o.k === f.k) continue;
      // (Cover from the same side as now, if possible.)
      const same = o.nx * this.on.nx + o.nz * this.on.nz;
      if (same < -0.3) continue;
      const lim = Math.max(0, o.half - COVER.end);
      const at = o.r ? 0 : clamp((ch.x - o.cx) * o.tx + (ch.z - o.cz) * o.tz, -lim, lim);
      const q = placeOn(o, at, COVER.gap, {});
      const d = Math.hypot(q.x - ch.x, q.z - ch.z);
      if (d < 0.7 || d > COVER.hop) continue;
      const dot = ((q.x - ch.x) * dx + (q.z - ch.z) * dz) / d;
      const top = topAt(o, at, ch.y);
      const score = d * (1.8 - dot) + (1 - same) * 2.5;
      if (dot < 0.72 || top < COVER.low || score > least || !C.free(q.x, q.z, ch.y, o)) continue;
      // (The other pieces of the same wall are reached by just walking on.)
      if (same > 0.98 && Math.abs((q.x - ch.x) * this.on.nx + (q.z - ch.z) * this.on.nz) < 0.3 && d < 1.2) continue;
      least = score;
      best = { f: o, u: at, x: q.x, z: q.z, top, tall: isTall(top), d };
    }
    return best;
  }

  /** The button: get behind the nearest cover, change to the next one, or leave. */
  press() {
    const s = this.next;
    if (this.on) {
      if (s) this.go(s, COVER.hopSpeed);
      else this.leave();
    } else if (s) this.go(s, COVER.snap);
  }

  go(spot, speed) {
    this.on = null;
    this.run = { spot, speed, t: 0, stuck: 0 };
    this.next = null;
  }

  /** Behind it now. */
  settle(spot) {
    const { ch } = this.p;
    const at = placeOn(spot.f, spot.u);
    // Facing the way they came from, more or less.
    const along = Math.sin(ch.heading) * at.nz * 1 - Math.cos(ch.heading) * at.nx;
    this.on = { f: spot.f, u: spot.u, nx: at.nx, nz: at.nz, tx: at.nz, tz: -at.nx, top: spot.top, tall: spot.tall, side: along >= 0 ? 1 : -1, out: 0, mode: null, dir: 0, back: 0, blind: null, rise: 0, moving: 0, ends: [false, false], endT: 0 };
    this.run = null;
    this.game.audio?.play('step-hard', undefined, undefined, 0.35);
  }

  leave() {
    this.on = this.run = this.next = null;
    this.lookT = 0.25;
  }

  // ------------------------------------------------------------------ every frame
  /**
   * Takes over the walking while there is a cover (true). (dx, dz) and mag: where the stick points
   * in the world; aimed: the gun is being aimed (the player's aimHeading holds where).
   */
  update(dt, input, dx, dz, mag) {
    const { p } = this;
    const { ch } = p;
    const s = ch.animState;
    s.blindAt = null;
    this.look(dt, dx, dz, mag);
    if (input.pressed('cover')) this.press();
    if (!this.on && !this.run) return false;
    const { combat } = this.game;
    // Running, jumping, hitting out: that is the end of hiding.
    if (input.pressed('jump') || (input.held('sprint') && mag > 0.3 && !combat.aiming) || (input.pressed('attack') && combat.weapon.kind !== 'gun') || !ch.grounded) {
      this.leave();
      return false;
    }
    if (this.run) return this.running(dt, dx, dz, mag);
    const K = this.on;
    const C = this.covers;
    if (!C.stands(K.f)) {
      this.leave();
      return false;
    }
    const aimed = combat.aiming;
    // Pulling the stick away from the wall.
    const away = (dx * K.nx + dz * K.nz) * mag;
    K.back = away > COVER.leave[0] ? K.back + dt : 0;
    if (K.back > COVER.leave[1]) {
      this.leave();
      return false;
    }
    this.lookRound(dt, K);
    const along = (dx * K.tx + dz * K.tz) * mag;
    const want = !aimed && combat.blind;
    this.choose(K, aimed, want);
    const blind = want && !!K.blind;
    // Out, and back again when the aim is let go.
    const out = aimed && K.mode ? 1 : 0;
    K.out += clamp(out - K.out, -dt * 5.5, dt * 5);
    if (!out && K.out <= 0 && !blind) K.mode = null;
    // Along the wall.
    K.moving = 0;
    const lim = Math.max(0, K.f.half - COVER.end);
    if (!blind && (!aimed || K.mode === 'over' || K.mode === 'free') && Math.abs(along) > 0.12) {
      const v = along * COVER.speed[this.low ? 1 : 0] * (aimed ? 0.55 : 1);
      if (!aimed) K.side = Math.sign(along);
      const to = K.u + v * dt;
      if (K.f.r) (K.u = to), (K.moving = v);
      else if (Math.abs(to) <= lim || Math.abs(to) < Math.abs(K.u)) (K.u = to), (K.moving = v);
      else {
        const on = C.onward(K.f, Math.sign(v), ch.y);
        if (on && Math.abs(to) < K.f.half + 0.3) {
          if (Math.abs(to) >= K.f.half) Object.assign(K, { f: on.f, u: on.u - Math.sign(v) * 0.3, endT: 0 });
          else K.u = to;
          K.moving = v;
        } else K.u = clamp(to, -lim, lim);
      }
    }
    K.top = topAt(K.f, clamp(K.u, -K.f.half, K.f.half), ch.y);
    K.tall = isTall(K.top);
    // Where the body goes: along the wall, or past the end of it.
    let u = K.u;
    let gap = COVER.gap;
    const end = K.dir * K.f.half;
    if (K.mode === 'side' && (out || K.out > 0)) {
      K.u = clamp(K.u + clamp(end - K.dir * COVER.end - K.u, -dt * 3.5, dt * 3.5), -K.f.half, K.f.half);
      u = out ? end + K.dir * (COVER.peek[K.dir > 0 ? 0 : 1] + this.further(K)) : end - K.dir * COVER.end;
    } else if (blind && K.blind.dir) u = end - K.dir * 0.24;
    if (K.mode === 'over' && out && K.f.vehicle) gap += 0.06;
    const at = placeOn(K.f, u, gap, P);
    K.nx = at.nx;
    K.nz = at.nz;
    K.tx = at.nz;
    K.tz = -at.nx;
    const ex = at.x - ch.x;
    const ez = at.z - ch.z;
    const most = K.mode === 'side' || blind ? 2.9 : Math.max(1.4, Math.abs(K.moving) + 1);
    const l = Math.hypot(ex, ez) || 1;
    const v = Math.min(most, l * 9);
    const vx = (ex / l) * v;
    const vz = (ez / l) * v;
    p.pace = 0;
    p.physicsStep(dt, vx, vz, 18);
    // Something in the way along the wall: stay in front of it.
    if (l > 0.45 && !out && !blind) {
      const q = clamp((ch.x - K.f.cx) * K.f.tx + (ch.z - K.f.cz) * K.f.tz, -lim, lim);
      if (!K.f.r) K.u = q;
      if (l > 1.6) {
        this.leave();
        return false;
      }
    }
    this.pose(dt, K, aimed, blind);
    return true;
  }

  /** Crouching behind it. */
  get low() {
    return this.on ? !this.on.tall || this.p.crouched : false;
  }

  /** Which ends can be looked round (asked a few times a second). */
  lookRound(dt, K) {
    if ((K.endT -= dt) > 0) return;
    K.endT = 0.3;
    const y = this.p.ch.y;
    for (const [i, dir] of [[0, 1], [1, -1]]) K.ends[i] = !K.f.r && K.f.half - dir * K.u < COVER.toEnd + 0.6 && this.covers.open(K.f, dir, y);
  }

  /** The end (+1 right, -1 left) in reach to look round, 0 if none. h: where one looks. */
  endNear(K, reach, h = this.game.camRig.yaw) {
    // (Rather the one on the side one looks to: from the other the wall is in the way.)
    const right = Math.sin(h) * K.tx + Math.cos(h) * K.tz;
    let best = 0;
    let least = Infinity;
    for (const [i, dir] of [[0, 1], [1, -1]]) {
      if (!K.ends[i]) continue;
      const d = K.f.half - dir * K.u;
      const cost = d - (dir === K.side ? 0.2 : 0) + Math.max(0, -dir * right) * 1.8;
      if (d < reach && cost < least) (least = cost), (best = dir);
    }
    return best;
  }

  /** How to get a shot from here: over the top, round an end, or (nothing else) just standing there. */
  choose(K, aimed, blind) {
    const h = aimed ? this.game.camRig.aimYaw : this.game.camRig.yaw;
    const into = -(Math.sin(h) * K.nx + Math.cos(h) * K.nz);
    if (blind) {
      const dir = this.endNear(K, K.tall ? COVER.toEnd : COVER.end + 0.3, h);
      K.blind = into < 0.1 ? null : dir ? { dir } : K.tall ? null : { dir: 0 };
      if (K.blind) K.dir = dir;
    } else K.blind = null;
    if (!aimed) return;
    // (Turning right round changes one's mind; so does walking to an end.)
    const dir = this.endNear(K, K.tall ? COVER.toEnd : COVER.end + 0.3, h);
    const wide = -(Math.sin(h) * K.tx + Math.cos(h) * K.tz) * K.dir > 0.8; // (looking far across the wall)
    const want = into < (K.mode === 'free' ? 0.15 : -0.05) ? 'free' : dir ? 'side' : K.tall ? 'free' : 'over';
    if (!K.mode || (want === 'free') !== (K.mode === 'free') || (K.mode === 'side' && (!dir || (dir !== K.dir && wide)))) {
      if (K.mode !== want || (K.mode === 'side' && K.dir !== dir)) K.out = 0;
      K.mode = want;
      K.dir = want === 'side' ? dir : 0;
      if (dir && want === 'side') K.side = dir;
    }
  }

  /** Aiming back across the wall takes more room beyond the end of it. */
  further(K) {
    const h = this.game.camRig.aimYaw;
    const into = -(Math.sin(h) * K.nx + Math.cos(h) * K.nz);
    const across = -(Math.sin(h) * K.tx + Math.cos(h) * K.tz) * K.dir;
    return across > 0 ? clamp((across / Math.max(0.2, into)) * (Math.min(1.1, K.f.deep) + COVER.gap - 0.5), 0, 0.4) : 0;
  }

  pose(dt, K, aimed, blind) {
    const { ch } = this.p;
    const s = ch.animState;
    const prev = ch.heading;
    const turned = this.p.aimHeading !== null;
    if (turned) ch.heading = dampAngle(ch.heading, this.p.aimHeading ?? ch.heading, FOOT.aimTurn, dt);
    else {
      const a = Math.abs(K.moving) > 0.2 ? 0.12 : LEAN;
      const c = Math.cos(a) * K.side;
      const n = Math.sin(a);
      ch.heading = dampAngle(ch.heading, Math.atan2(K.tx * c + K.nx * n, K.tz * c + K.nz * n), 10, dt);
    }
    // How low: well down behind it, up as far as it takes to shoot over it, or half way at an end.
    const low = this.low;
    let crouch = low ? 1 : 0;
    let tuck = low && !K.tall ? clamp((1.32 - K.top) / 0.3, 0, 1) : 0;
    if (aimed && K.mode === 'over') {
      crouch = overCrouch(K.top);
      s.tipTo = overTip(K.top);
      tuck = 0;
    } else if (aimed) tuck = 0;
    s.crouchTo = crouch;
    s.tuckTo = tuck;
    s.coverTo = turned ? 0 : 1;
    // Leaning out round the end.
    s.leanTo = K.mode === 'side' && aimed ? K.dir : 0;
    if (blind) {
      // Where the gun goes: just past the end, or just over the top (character's frame).
      const y = K.blind.dir ? (low ? 0.86 : 1.34) : K.top + 0.15;
      const d = K.blind.dir;
      const q = placeOn(K.f, d ? d * (K.f.half + 0.17) : K.u, d ? 0.2 : 0.16, {});
      this.hand.x = q.x;
      this.hand.z = q.z;
      const x = q.x - ch.x;
      const z = q.z - ch.z;
      const c = Math.cos(ch.heading);
      const n = Math.sin(ch.heading);
      const sc = ch.mesh.scale.x || 1;
      s.blindAt = { x: (x * c - z * n) / sc, y: y / sc, z: (x * n + z * c) / sc };
    }
    s.mode = 'locomotion';
    const v = ch.horizontalSpeed;
    s.speed = v;
    s.vy = 0;
    s.height = 0;
    s.prep = 0;
    s.turn = clamp(wrapAngle(ch.heading - prev) / Math.max(dt, 1e-3) / 6, -1, 1);
    if (v > 0.25) {
      const c = Math.cos(ch.heading);
      const n = Math.sin(ch.heading);
      s.moveX = (ch.vx * c - ch.vz * n) / v;
      s.moveZ = (ch.vx * n + ch.vz * c) / v;
    } else (s.moveX = 0), (s.moveZ = 1);
  }

  /** On the way to a cover, near or across the open. */
  running(dt, dx, dz, mag) {
    const { p, run } = this;
    const { ch } = p;
    const { spot } = run;
    const ex = spot.x - ch.x;
    const ez = spot.z - ch.z;
    const d = Math.hypot(ex, ez) || 1e-3;
    run.t += dt;
    // The stick the other way calls it off.
    if (!this.covers.stands(spot.f) || run.t > 3 || run.stuck > 0.5 || (mag > 0.6 && run.t > 0.25 && (dx * ex + dz * ez) / d < -0.5)) {
      this.leave();
      return false;
    }
    if (d < 0.12 || (d < 0.3 && run.t > 0.5)) {
      this.settle(spot);
      return this.update(dt, NONE, 0, 0, 0);
    }
    const x0 = ch.x;
    const z0 = ch.z;
    const v = Math.min(run.speed, Math.max(1.2, d * 6));
    p.physicsStep(dt, (ex / d) * v, (ez / d) * v, 14);
    run.stuck = Math.hypot(ch.x - x0, ch.z - z0) < 0.3 * dt * v ? run.stuck + dt : 0;
    if (d > 0.6 && !this.game.combat.aiming) ch.heading = dampAngle(ch.heading, Math.atan2(ex, ez), 11, dt);
    const s = ch.animState;
    s.mode = 'locomotion';
    s.speed = ch.horizontalSpeed;
    s.moveX = 0;
    s.moveZ = 1;
    if (d < 0.6 && ch.horizontalSpeed > 0.25) {
      const c = Math.cos(ch.heading);
      const n = Math.sin(ch.heading);
      s.moveX = (ch.vx * c - ch.vz * n) / ch.horizontalSpeed;
      s.moveZ = (ch.vx * n + ch.vz * c) / ch.horizontalSpeed;
    }
    s.crouchTo = p.crouched || (!spot.tall && d < 1.6) ? 1 : 0;
    p.pace = ch.horizontalSpeed;
    (p.goX = ex / d), (p.goZ = ez / d);
    return true;
  }

  /** Far enough out to shoot (always, away from any cover)? */
  get ready() {
    const K = this.on;
    return !this.run && (!K || !K.mode || K.mode === 'free' || K.out > 0.75);
  }

  /** Leaning on it, or round it, while aiming. */
  get leaning() {
    return !!this.on?.mode && this.on.mode !== 'free';
  }

  /** From where one would shoot: { x, z }. */
  eye() {
    const K = this.on;
    const { ch } = this.p;
    if (!K) return ch;
    const dir = this.endNear(K, K.tall ? COVER.toEnd : COVER.end + 0.3);
    return dir ? placeOn(K.f, dir * (K.f.half + 0.3), COVER.gap, {}) : ch;
  }

  /** Which shoulder the camera looks over (+1 right). */
  get shoulder() {
    const K = this.on;
    if (!K) return 1;
    if (K.mode === 'side') return K.dir;
    if (K.mode) return 1;
    return this.endNear(K, 1.2) || K.side;
  }
}

/** No buttons pressed. */
const NONE = { pressed: () => false, held: () => false };

/** How far one stays down (1: fully crouched) to shoot over something `top` high. */
export const overCrouch = (top) => clamp((1.24 - top) / 0.4, 0, 1);
/** ... and how far up on the toes (0..1) for the roof of a tall car. */
export const overTip = (top) => clamp((top - 1.42) / 0.12, 0, 1);

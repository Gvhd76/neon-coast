import * as THREE from 'three';
import { Character } from './Character.js';
import { PLAYER_LOOK } from './CharacterModel.js';
import { HeroMood } from './HeroMood.js';
import { setHeroDetail } from './HeroModel.js';
import { clamp, damp, dampAngle, lerp, wrapAngle } from '../core/math.js';
import { rideFeet } from './RidePose.js';
import { doorSwing, ENTRY, moveToSeat } from './CarEntry.js';
import { groundHeightAt, waterDepthAt } from '../world/CityLayout.js';
import { pointInCollider, pointInOBB } from '../physics/Collision.js';
import { FOOT, MELEE, VEST } from '../config/tuning.js';
import { CROUCH } from '../config/weapons.js';
import { TakeCover } from './TakeCover.js';

const { walk: WALK, sprint: SPRINT, jump: JUMP_V } = FOOT;
const JOG = FOOT.jog[1];
const _pt = { x: 0, z: 0 };
const _seat = new THREE.Vector3();
const _seat2 = new THREE.Vector3();
const _near = [];
const _mat = new THREE.Matrix4();
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

const ENTER_PATIENCE = 7; // seconds of walking to a car before giving up

/**
 * Player controller: on-foot movement, the enter/exit vehicle sequence (walk to the door,
 * open it, pull out a driver if needed, sit down, close it), driving input mapping and
 * knock-down / death states.
 */
export class Player {
  constructor(game) {
    this.game = game;
    this.ch = new Character(game.scene, PLAYER_LOOK, { shadow: true, lod: game.settings?.preset?.heroLod || 0 });
    this.ch.anim.footstep = (speed) => game.audio?.footstep(speed, this.ch.x, this.ch.z);
    this.state = 'foot';
    this.phase = '';
    this.t = 0;
    this.vehicle = null;
    this.target = null;
    this.health = 100;
    this.maxHealth = 100;
    this.armor = 0; // what the bulletproof vest can still take
    this.steerIn = 0; // smoothed steering input
    this.stamina = 1;
    this.downTimer = 0;
    this.invulnerable = 0;
    this.lastHurt = 0;
    this.aimHeading = null; // set by the combat system while aiming / fighting
    this.lunge = 0; // forward step towards a melee target
    this.crouched = false;
    this.hide = new TakeCover(this); // behind cover
    this.mind = new HeroMood(game);
  }

  get x() {
    return this.vehicle && this.state === 'drive' ? this.vehicle.x : this.ch.x;
  }
  get z() {
    return this.vehicle && this.state === 'drive' ? this.vehicle.z : this.ch.z;
  }
  get inVehicle() {
    return this.state === 'drive' || this.state === 'enter' || this.state === 'exit';
  }
  /** The vehicle they are in. (Walking up to one counts as `inVehicle` already, but there is none yet.) */
  get ride() {
    return this.inVehicle ? this.vehicle : null;
  }
  get driving() {
    return this.state === 'drive' ? this.vehicle : null;
  }
  get alive() {
    return this.state !== 'dead';
  }

  spawn(x, z, heading) {
    this.state = 'foot';
    this.aimHeading = null;
    this.lunge = 0;
    this.standUp();
    this.vehicle = null;
    this.target = null;
    this.ch.detach();
    this.ch.ignoreVehicle = null;
    this.ch.teleport(x, z, heading);
    this.ch.setVisible(true);
    this.ch.animState.mode = 'locomotion';
    this.invulnerable = 2;
  }

  /** source: 'gun' (a bullet where the vest is), 'limb' or 'head' (where it is not), 'melee', ... */
  hurt(amount, source = '', dx = 0, dz = 0, zone = null) {
    if (this.state === 'dead' || this.invulnerable > 0 || this.game.godMode) return;
    // The vest takes its share of bullets, blasts and blows, until it is worn out.
    const share = this.armor > 0 ? VEST.stops[source] || 0 : 0;
    if (share > 0) {
      const taken = Math.min(this.armor, amount * share);
      this.armor -= taken;
      amount -= taken;
      if (source === 'gun') this.game.audio?.play('plate', this.x, this.z, 0.8);
      if (this.armor < 0.5) this.setArmor(0, true);
    }
    this.health = Math.max(0, this.health - amount);
    this.lastHurt = performance.now();
    this.game.bus.emit('hurt', { amount, source });
    if (this.health <= 0) {
      const shot = zone && this.state === 'foot';
      this.die();
      if (shot) this.ch.fall(dx, dz, { zone });
    }
  }

  /** Puts a vest on (or takes it off): `n` is what it can still stop. */
  setArmor(n, broken = false) {
    this.armor = Math.max(0, Math.min(VEST.max, n));
    this.ch.wearVest?.(this.armor > 0);
    if (broken) this.game.bus.emit('vest-gone');
  }

  heal(amount) {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  die() {
    if (this.vehicle) {
      const v = this.vehicle;
      v.driver = null;
      v.throttle = 0;
      v.fall?.();
      this.vehicle = null;
      this.ch.detach();
      const p = this.clearSpot(v);
      this.ch.teleport(p.x, p.z, v.h);
    }
    this.state = 'dead';
    this.standUp();
    this.t = 0;
    this.ch.vx = this.ch.vz = 0;
    this.game.bus.emit('player-dead');
  }

  surrender() {
    if (this.state === 'drive' || this.state === 'enter' || this.state === 'exit') this.forceExitVehicle();
    this.state = 'busted';
    this.standUp();
    this.t = 0;
    this.ch.vx = this.ch.vz = 0;
  }

  /** Knock the player down with an impulse (hit by a car, bailing out). */
  knock(vx, vz, vy = 3) {
    if (this.state === 'dead') return;
    if (this.inVehicle) return;
    this.state = 'knocked';
    this.standUp();
    this.t = 0;
    this.ch.vx = vx;
    this.ch.vz = vz;
    this.ch.vy = vy;
    this.ch.grounded = false;
    this.downTimer = 0;
  }

  update(dt, input, camYaw) {
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    this.t += dt;
    const ch = this.ch;
    ch.animState.gripL = ch.animState.rim = null;
    if (this.state !== 'foot') this.standUp();
    switch (this.state) {
      case 'foot':
        this.updateFoot(dt, input, camYaw);
        break;
      case 'enter':
        this.updateEnter(dt);
        break;
      case 'drive':
        this.updateDrive(dt, input);
        break;
      case 'exit':
        this.updateExit(dt);
        break;
      case 'knocked':
        this.updateKnocked(dt);
        break;
      case 'dead':
        ch.animState.mode = 'dead';
        this.physicsStep(dt, 0, 0, 4);
        break;
      case 'busted':
        ch.animState.mode = 'surrender';
        this.physicsStep(dt, 0, 0, 8);
        break;
      default:
        break;
    }
    // Slow regeneration up to 60 % when not hurt recently.
    if (this.state !== 'dead' && this.health < 60 && performance.now() - this.lastHurt > 8000) this.health = Math.min(60, this.health + dt * 1.5);
    if (this.shutDoor) this.updateDoor(dt);
    if (ch.mesh.userData.hero) {
      // Behind the glass of a car the full model is wasted (unless the camera sits there too).
      const lod = this.game.settings.preset.heroLod || 0;
      setHeroDetail(ch.mesh, ch.look, ch.attached && !ch.attached.bike && !this.game.camRig?.cockpitOn ? lod + 1 : lod);
    }
    this.mind.update(dt);
    ch.animate(dt);
    if (!ch.attached) ch.sync(dt);
  }

  physicsStep(dt, tvx, tvz, accel) {
    const ch = this.ch;
    ch.vx = damp(ch.vx, tvx, accel, dt);
    ch.vz = damp(ch.vz, tvz, accel, dt);
    this.game.physics.moveCharacter(ch, dt);
    this.game.physics.collideCharacterVehicles(ch);
  }

  updateFoot(dt, input, camYaw) {
    const ch = this.ch;
    const { home } = this.game;
    if (home?.holds(dt, input)) return;
    const mv = input.move();
    const fx = Math.sin(camYaw);
    const fz = Math.cos(camYaw);
    const rx = -Math.cos(camYaw);
    const rz = Math.sin(camYaw);
    let dx = fx * mv.y + rx * mv.x;
    let dz = fz * mv.y + rz * mv.x;
    const mag = clamp(Math.hypot(mv.x, mv.y), 0, 1);
    if (mag > 0.01) {
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
    }
    if (input.pressed('crouch') && ch.grounded) this.crouch(!this.crouched);
    if (input.pressed('enter') && !home?.on && this.tryEnter()) return;
    if (!home?.on && this.hide.update(dt, input, dx, dz, mag)) {
      this.stamina = clamp(this.stamina + dt * 0.2, 0, 1);
      this.jumpPrep = this.jumpAsk = 0;
      this.fitHeight();
      return;
    }
    const aiming = this.aimHeading !== null && this.aimHeading !== undefined;
    // Running or jumping, one gets up.
    const rise = this.crouched && input.pressed('jump');
    if (this.crouched && ((input.held('sprint') && mag > 0.2 && !aiming) || rise)) this.crouch(false);
    const low = this.crouched;
    const sprinting = !aiming && !low && input.held('sprint') && mag > 0.2 && this.stamina > 0.05;
    // Walking or jogging, nothing in between: a stride that is half of each looks like neither.
    const [up, down] = FOOT.jogAt;
    this.jogging = mag > (this.jogging ? down : up);
    let speed = 0;
    if (sprinting) speed = SPRINT;
    else if (this.jogging) speed = lerp(FOOT.jog[0], JOG, clamp((mag - down) / 0.27, 0, 1));
    else if (mag >= 0.08) speed = lerp(WALK[0], WALK[1], mag / up);
    if (aiming) speed = Math.min(speed, FOOT.aim); // strafe while aiming
    if (low) speed *= CROUCH.speed;
    this.stamina = clamp(this.stamina + (sprinting ? -dt * 0.09 : dt * 0.2), 0, 1);
    const depth = waterDepthAt(ch.x, ch.z);
    if (depth > 0.25) speed *= 0.5;
    const prev = ch.heading;
    // Turning has a little weight to it (wider arcs when sprinting); aiming turns sharply.
    const pace = ch.horizontalSpeed;
    if (aiming) ch.heading = dampAngle(ch.heading, this.aimHeading, FOOT.aimTurn, dt);
    else if (speed > 0) ch.heading = dampAngle(ch.heading, Math.atan2(dx, dz), ch.grounded ? FOOT.turn[pace > 5 ? 2 : pace > 2.4 ? 1 : 0] : 4, dt);
    // They go where they look: round a corner in an arc, and slower the sharper it is.
    let to = speed;
    if (speed > 0 && !aiming) {
      const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - ch.heading));
      to *= 1 - 0.6 * clamp((off - 0.5) / 1.6, 0, 1);
      const k = clamp(1.25 - off, 0, 1); // (nearly straight: exactly where the stick points)
      dx = lerp(Math.sin(ch.heading), dx, k);
      dz = lerp(Math.cos(ch.heading), dz, k);
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
    }
    // Speed is built up and taken off, not switched.
    if (ch.grounded) {
      const now = Math.min(this.pace || 0, pace + 1.2); // (walls take it away)
      this.pace = now < to ? Math.min(to, now + FOOT.gain[0] * dt) : Math.max(to, now - FOOT.gain[1] * dt);
    }
    if (speed > 0) (this.goX = dx), (this.goZ = dz);
    let vx = (this.goX || 0) * this.pace;
    let vz = (this.goZ || 0) * this.pace;
    if (this.lunge > 0) {
      vx += Math.sin(ch.heading) * this.lunge;
      vz += Math.cos(ch.heading) * this.lunge;
    }
    // Out of the way of a blow: one quick step where the stick points, or back.
    const D = MELEE.dodge;
    if (this.dodge) {
      const u = (this.dodge.t += dt) / D.dur;
      if (u >= 1 || !ch.grounded) (this.dodge = null), (this.dodgeT = D.again);
      else {
        const v = D.speed * Math.cos((u * Math.PI) / 2);
        vx = this.dodge.x * v;
        vz = this.dodge.z * v;
      }
    } else if (this.dodgeT > 0) this.dodgeT -= dt;
    else if (aiming && !low && ch.grounded && input.pressed('jump') && this.game.combat?.fighting) {
      const h = ch.heading;
      this.dodge = { t: 0, x: mag > 0.2 ? dx : -Math.sin(h), z: mag > 0.2 ? dz : -Math.cos(h) };
      this.game.audio?.play('swish', ch.x, ch.z);
    }
    const st = ch.animState;
    st.dodge = this.dodge ? Math.max(0.001, this.dodge.t / D.dur) : 0;
    if (this.dodge) {
      const h = ch.heading;
      st.dodgeX = this.dodge.x * Math.cos(h) - this.dodge.z * Math.sin(h);
      st.dodgeZ = this.dodge.x * Math.sin(h) + this.dodge.z * Math.cos(h);
    }
    const flying = !ch.grounded;
    const sink = ch.vy;
    this.physicsStep(dt, vx, vz, ch.grounded ? (aiming ? 12 : 16) : 2.5);
    // A short crouch before take-off (anticipation), then the jump.
    if (flying && ch.grounded && sink < -2) this.game.audio?.play('land', undefined, undefined, clamp(-sink / 9, 0.3, 1.2));
    this.jumpAsk = input.pressed('jump') && !low && !rise && !this.dodge ? FOOT.jumpEarly : Math.max(0, (this.jumpAsk || 0) - dt);
    if (this.jumpAsk > 0 && ch.grounded && !(this.jumpPrep > 0)) {
      this.jumpAsk = 0;
      this.jumpPrep = this.jumpLen = lerp(FOOT.jumpPrep[0], FOOT.jumpPrep[1], clamp((pace - 1) / 2, 0, 1));
    }
    if (this.jumpPrep > 0) {
      this.jumpPrep -= dt;
      if (!ch.grounded) this.jumpPrep = 0;
      else if (this.jumpPrep <= 0) {
        this.jumpPrep = 0;
        ch.vy = JUMP_V;
        ch.grounded = false;
        this.game.audio?.play('jump');
      }
    }
    ch.animState.prep = this.jumpPrep > 0 ? Math.sin((1 - this.jumpPrep / this.jumpLen) * Math.PI * 0.5) : 0;
    ch.animState.crouchTo = low ? 1 : 0;
    this.fitHeight();
    ch.animState.mode = ch.grounded ? 'locomotion' : 'air';
    ch.animState.speed = ch.horizontalSpeed;
    ch.animState.vy = ch.vy;
    ch.animState.height = ch.y - (ch.floor ?? ch.y);
    ch.animState.turn = clamp(wrapAngle(ch.heading - prev) / Math.max(dt, 1e-3) / 6, -1, 1);
    // Walking direction relative to the facing, for strafing legs while aiming.
    const sv = ch.horizontalSpeed;
    if (aiming && sv > 0.3) {
      const h = ch.heading;
      const ux = ch.vx / sv;
      const uz = ch.vz / sv;
      ch.animState.moveX = ux * Math.cos(h) - uz * Math.sin(h);
      ch.animState.moveZ = ux * Math.sin(h) + uz * Math.cos(h);
    } else {
      ch.animState.moveX = 0;
      ch.animState.moveZ = 1;
    }
  }

  /** Down on the haunches, or up again (if there is room). */
  crouch(on) {
    if (!on && this.crouched && !this.headroom()) return;
    if (on !== this.crouched && this.state === 'foot') this.game.audio?.play('step-hard', undefined, undefined, 0.25);
    this.crouched = on;
  }

  /** Is there nothing over the head of somebody crouching here? */
  headroom() {
    const { ch } = this;
    for (const c of this.game.physics.queryStatic(ch.x - 0.4, ch.z - 0.4, ch.x + 0.4, ch.z + 0.4, _near)) {
      if (c.noCharacter || c.yMin < ch.y + CROUCH.height - 0.05 || c.yMin > ch.y + 1.8) continue;
      if (pointInCollider(c, ch.x, ch.z, ch.radius * 0.8)) return false;
    }
    return true;
  }

  /** On their feet, away from any cover. */
  standUp() {
    this.crouched = false;
    if (this.hide.on || this.hide.run || this.hide.next) this.hide.leave();
    this.ch.height = 1.8;
  }

  /** The collider is as high as the body. */
  fitHeight() {
    this.ch.height = this.crouched || (this.hide.on && this.hide.low) ? CROUCH.height : 1.8;
  }

  tryEnter() {
    const v = this.game.vehicles.nearestEnterable(this.ch.x, this.ch.z, 6.5);
    if (!v) return false;
    this.standUp(); // (out from behind the cover as well)
    this.target = v;
    this.state = 'enter';
    this.phase = 'approach';
    this.t = 0;
    this.stuckT = 0;
    this.ghost = this.sat = this.shut = false;
    // The door on this side of the car, or the other one when a wall or a car is in the way of it.
    // (Whoever sits at the wheel or beside it: by the driver's door.)
    this.side = !v.bike && !v.driver && !v.beside && this.ownSide(v) < 0 ? -1 : 1;
    if (!v.beside && !this.doorFree(v, this.side) && this.doorFree(v, -this.side)) this.side = -this.side;
    // A motorcycle has no doors: get on from whichever side is nearer.
    if (v.bike) {
      const lx = (this.ch.x - v.x) * Math.cos(v.h) - (this.ch.z - v.z) * Math.sin(v.h);
      this.side = lx >= 0 ? 1 : -1;
      if (!this.placeFree(v, ...this.sidePoint(v))) this.side = -this.side;
    }
    // Going round the car: by whichever end is nearer.
    const c = Math.cos(v.h);
    const s = Math.sin(v.h);
    const dx = this.ch.x - v.x;
    const dz = this.ch.z - v.z;
    this.roundEnd = dx * s + dz * c + this.sidePoint(v)[1] * 0.5 >= 0 ? 1 : -1;
    v.reservedBy = this;
    // How low and reclined this car's seat is (the seated pose follows it).
    this.ch.animState.low = v.info.sitLow || 0;
    return true;
  }

  updateEnter(dt) {
    const ch = this.ch;
    const v = this.target;
    if (!v || v.wrecked || !v.active || (this.phase === 'approach' && v.speed > 4)) {
      this.cancelEnter();
      return;
    }
    const side = this.side;
    const bike = !!v.bike;
    // Looking at the car from outside the door; along a motorcycle, ready to swing a leg over.
    const facing = bike && !(v.driver && v.driver !== 'player') && this.phase !== 'jack' ? v.h : v.h - (side * Math.PI) / 2;
    const S = ch.animState;
    const [fx, fz] = this.sidePoint(v);
    if (this.phase === 'approach') {
      // An empty car that is being pushed along would be walked after for ever: hold it, and in the
      // end give up.
      if (!v.driver) {
        v.brake = 1;
        v.handbrake = true;
      }
      if (this.t > ENTER_PATIENCE) {
        this.cancelEnter();
        return;
      }
      // Walk to the door, round the end of the car when coming from the other side.
      const c = Math.cos(v.h);
      const s = Math.sin(v.h);
      const lx = (ch.x - v.x) * c - (ch.z - v.z) * s;
      const lz = (ch.x - v.x) * s + (ch.z - v.z) * c;
      const out = v.halfWidth + 0.5;
      const endZ = this.roundEnd * (v.halfLength + 0.55);
      let gx = fx;
      let gz = fz;
      let last = true;
      if (lx * side < v.halfWidth + 0.2) {
        last = false;
        if (Math.abs(lz) < v.halfLength + 0.3) {
          gx = Math.abs(lx) > v.halfWidth ? lx : -side * out;
          if (Math.abs(lx) < out - 0.05) gx = -side * out;
          gz = endZ;
        } else {
          gx = side * out;
          gz = endZ;
        }
      }
      v.groundPoint(gx, gz, _pt);
      const dx = _pt.x - ch.x;
      const dz = _pt.z - ch.z;
      const d = Math.hypot(dx, dz) || 1e-3;
      if (last && d < 0.3) {
        this.phase = 'open';
        this.t = 0;
        ch.vx = ch.vz = 0;
        v.brake = 1;
        v.handbrake = true;
        if (bike) {
          this.lifting = v.fallen;
          v.holding = true;
          v.settled = 0;
          v.standUp();
        }
        return;
      }
      const sp = last ? Math.min(JOG, d * 4 + 1) : JOG;
      ch.heading = dampAngle(ch.heading, Math.atan2(dx, dz), 12, dt);
      ch.ignoreVehicle = null;
      const px = ch.x;
      const pz = ch.z;
      if (this.ghost) {
        // Something is wedged in the way: walk on regardless rather than jumping there.
        ch.vx = (dx / d) * sp;
        ch.vz = (dz / d) * sp;
        ch.x += ch.vx * dt;
        ch.z += ch.vz * dt;
        ch.y = groundHeightAt(ch.x, ch.z);
      } else this.physicsStep(dt, (dx / d) * sp, (dz / d) * sp, 14);
      this.stuckT = Math.hypot(ch.x - px, ch.z - pz) < 0.6 * dt ? this.stuckT + dt : Math.max(0, this.stuckT - dt);
      if (this.stuckT > 0.45 || this.t > 5) this.ghost = true;
      S.mode = 'locomotion';
      S.speed = ch.horizontalSpeed;
      S.moveX = 0;
      S.moveZ = 1;
      return;
    }
    S.side = side;
    if (this.phase === 'open') {
      // Square up to the door, take the handle and swing it open, giving it room.
      const T = bike ? (this.lifting ? 0.65 : 0.22) : ENTRY.open;
      const swing = bike ? 0 : doorSwing(this.t / T);
      v.groundPoint(fx, fz, _pt);
      ch.x = damp(ch.x, _pt.x, 12, dt);
      ch.z = damp(ch.z, _pt.z, 12, dt);
      ch.heading = dampAngle(ch.heading, facing + (bike ? 0 : side * (0.2 + 0.4 * swing)), 11, dt);
      S.mode = 'locomotion';
      S.speed = 0;
      ch.vx = ch.vz = 0;
      if (bike) {
        // Hands to the bars (bending down for it when it lies on its side).
        if (this.lifting) this.reachDoor(v, false, ease(this.t / 0.3), side > 0 ? 'R' : 'L');
      } else {
        // The hand goes with the handle, then over to the top of the door.
        const door = v.doorOn(side);
        this.reachDoor(v, false, ease(this.t / 0.17), side > 0 ? 'L' : 'R', side);
        S.reachAt.lerp(v.doorEdge(_seat, side), ease((swing - 0.45) / 0.55));
        if (swing > 0) {
          if (door.held === null) this.game.audio?.play('door-open', v.x, v.z);
          door.held = door.target = Math.max(door.open, swing);
        }
      }
      if (this.t > T) {
        this.t = 0;
        S.reachK = 0;
        if (v.driver && v.driver !== 'player') {
          this.phase = 'jack';
          this.game.onCarjack(v);
        } else this.phase = 'in';
        this.fromH = ch.heading;
      }
    } else if (this.phase === 'jack') {
      ch.heading = this.fromH = dampAngle(ch.heading, facing, 14, dt);
      ch.animState.mode = 'punch';
      ch.animState.speed = 0;
      ch.animState.t = this.t / 0.6;
      if (this.t > 0.65) {
        this.phase = 'in';
        this.t = 0;
      }
    } else if (this.phase === 'in') {
      const k = clamp(this.t / (bike ? 0.72 : ENTRY.in), 0, 1);
      this.seatPath(v, k, fx, fz, this.fromH);
      ch.animState.mode = 'enter';
      ch.animState.t = k;
      if (!bike) {
        // The door comes along with the last leg, and the springs take the weight.
        const door = v.doorOn(side);
        door.held = door.target = lerp(1, ENTRY.ajar, ease((k - 0.86) / 0.14));
        if (k > 0.62 && !this.sat) {
          this.sat = true;
          v.rollV += 0.16 * side;
        }
      }
      this.rideState(v, k);
      if (k >= 1) {
        this.phase = 'close';
        this.t = 0;
        v.driver = 'player';
        v.handbrake = false;
        v.brake = 0;
        this.vehicle = v;
        ch.attachTo(v);
        this.game.onEnteredVehicle(v);
      }
    } else if (this.phase === 'close') {
      // (From the passenger's side: over to the wheel once that door is on its way.)
      const far = side < 0 && !bike;
      this.slideOver(v, far ? 1 - ease((this.t - ENTRY.shut * 0.75) / ENTRY.slide) : 0);
      // Pull the door shut; the car is already theirs to drive.
      const door = bike ? null : v.doorOn(side);
      if (door) {
        const u = clamp(this.t / ENTRY.shut, 0, 1);
        const c = ease((u - 0.1) / 0.62);
        S.pull = ease(u / 0.25) * (1 - ease((u - 0.5) / 0.4));
        this.reachDoor(v, true, ease(u / 0.22) * (1 - ease((u - 0.72) / 0.26)), side > 0 ? 'L' : 'R', side);
        door.held = ENTRY.ajar * (1 - c * c);
        if (c >= 1 && !this.shut) {
          this.shut = true;
          v.rollV -= 0.07;
          this.game.audio?.play('door', v.x, v.z);
        }
      }
      if (this.t > (door ? ENTRY.shut + (far ? ENTRY.slide - 0.1 : 0) : 0.1)) {
        this.state = 'drive';
        this.target = null;
        S.reachK = S.pull = 0;
        S.passenger = false;
        this.letDoors(v);
      }
    }
    if (this.phase !== 'approach' && this.phase !== 'in' && this.phase !== 'close') ch.sync(dt);
  }

  /** The place to stand for the side in use, in the car's frame. */
  sidePoint(v) {
    return [this.side * v.info.doorFoot[0], v.info.doorFoot[1]];
  }

  /** Is there room to stand at the front door of this side? */
  doorFree(v, side) {
    return this.placeFree(v, side * v.info.doorFoot[0], v.info.doorFoot[1]);
  }

  /** Which side of the car they are on, clearly beside it: 1 the driver's, -1 the other, 0 neither. */
  ownSide(v) {
    const c = Math.cos(v.h);
    const s = Math.sin(v.h);
    const lx = (this.ch.x - v.x) * c - (this.ch.z - v.z) * s;
    const lz = (this.ch.x - v.x) * s + (this.ch.z - v.z) * c;
    return Math.abs(lx) > v.halfWidth * 0.8 && Math.abs(lz) < v.halfLength + 1 ? Math.sign(lx) : 0;
  }

  /** Nobody holds the doors of a car any more: they fall shut. */
  letDoors(v) {
    for (const d of [v.doorL, v.doorR]) {
      d.target = 0;
      d.held = null;
    }
  }

  /** Where to put someone taken out of a vehicle at once: beside, behind or in front of it. */
  clearSpot(v) {
    const [dx, dz] = v.info.doorStand;
    const end = v.halfLength + 0.6;
    for (const [lx, lz, side] of [[dx, dz, 1], [-dx, dz, -1], [0, -end, 0], [0, end, 0]]) {
      if (!this.placeFree(v, lx, lz)) continue;
      const p = v.groundPoint(lx, lz, { x: 0, z: 0 });
      // (Not on the far side of a fence or a wall.)
      if (!this.game.physics.lineOfSight(v.x, v.y + 1, v.z, p.x, v.y + 1, p.z)) continue;
      return { x: p.x, z: p.z, side };
    }
    return { x: v.x, z: v.z, side: 0 };
  }

  /** Can someone stand at this point of the car's frame (no wall, car or deep water there)? */
  placeFree(v, lx, lz) {
    const p = v.groundPoint(lx, lz, { x: 0, z: 0 });
    if (waterDepthAt(p.x, p.z) > 0.8) return false;
    const y = v.y;
    for (const c of this.game.physics.queryStatic(p.x - 1, p.z - 1, p.x + 1, p.z + 1, _near)) {
      if (c.noCharacter || c.disabled || c.yMax < y + 0.5 || c.yMin > y + 1.7) continue;
      if (pointInCollider(c, p.x, p.z, 0.3)) return false;
    }
    for (const o of this.game.vehicles.list) {
      if (o !== v && o.active && Math.abs(o.x - p.x) < 5 && Math.abs(o.z - p.z) < 5 && pointInOBB(o.box, p.x, p.z, 0.28)) return false;
    }
    return true;
  }

  /**
   * Between standing by the vehicle (k = 0) and sitting on it (k = 1). Cars: CarEntry.js. On to a
   * motorcycle the hips go across as they come down.
   */
  seatPath(v, k, fx, fz, facing) {
    const ch = this.ch;
    if (!v.bike) {
      moveToSeat(ch, v, this.side, k, fx, fz, facing, true);
      return;
    }
    const [sx, sy, sz] = v.info.seat;
    const e = ease(k);
    // A hand's breadth forward along the opening first, then across into the seat.
    const lx = lerp(fx, sx, ease((k - 0.12) / 0.88));
    const lz = lerp(fz, sz, ease(k / 0.75));
    v.localToWorld(lx, 0, lz, _seat);
    const seatY = v.localToWorld(sx, sy, sz, _seat2).y;
    ch.x = _seat.x;
    ch.z = _seat.z;
    const ground = groundHeightAt(ch.x, ch.z);
    ch.y = ch.visY = lerp(ground, seatY, ease((k - 0.2) / 0.7));
    ch.heading = facing + wrapAngle(v.rh - facing) * e;
    ch.vx = ch.vz = ch.vy = 0;
    ch.group.position.set(ch.x, ch.y, ch.z);
    ch.group.rotation.set(0, ch.heading, 0);
  }

  /** Seated, whatever the vehicle: behind a wheel, or astride with hands on the bars. */
  seatPose(v) {
    this.ch.animState.mode = v.bike ? 'ride' : 'sit';
    this.rideState(v, 1);
    this.holdWheel(v);
  }

  /**
   * Motorcycles: tell the animator how this one is ridden and where the feet are, k of the way
   * into the saddle (in the character's own frame). Clears it for cars.
   */
  rideState(v, k) {
    const S = this.ch.animState;
    S.ride = v.bike ? v.info.ride : null;
    if (!v.bike) return;
    const L = (S.footL ||= new THREE.Vector3());
    const Rr = (S.footR ||= new THREE.Vector3());
    rideFeet(v.info, k, this.side || 1, v.footDown, L, Rr);
    if (k >= 1) {
      const [sx, sy, sz] = v.info.seat;
      for (const f of [L, Rr]) f.set(f.x - sx, f.y - sy, f.z - sz);
      return;
    }
    // Getting on or off: from the bike's frame to that of the moving character.
    const g = this.ch.group;
    _mat.compose(g.position, g.quaternion, g.scale).invert().multiply(v.root.matrixWorld);
    L.applyMatrix4(_mat);
    Rr.applyMatrix4(_mat);
    S.gripL = this._gripL || (this._gripL = new THREE.Vector3());
    S.gripR = this._gripR || (this._gripR = new THREE.Vector3());
    v.wheelGrips(S.gripL, S.gripR);
    S.gripL.applyMatrix4(_mat);
    S.gripR.applyMatrix4(_mat);
  }

  /** Point the hand at the door handle for this frame (k = how far it has got there). */
  reachDoor(v, inside, k, hand, side = 1) {
    const st = this.ch.animState;
    st.reachAt = v.doorHandle(inside, this._reach || (this._reach = new THREE.Vector3()), side);
    st.reachK = k;
    st.reachHand = hand;
  }

  /** Put the player straight into the driver's seat (mission vehicles). */
  warpInto(v) {
    if (this.vehicle || this.target) this.forceExitVehicle();
    this.state = 'drive';
    this.target = null;
    this.vehicle = v;
    v.driver = 'player';
    v.ai = null;
    v.reservedBy = null;
    v.handbrake = false;
    v.brake = 0;
    this.letDoors(v);
    this.ch.animState.passenger = false;
    v.setDriverVisible?.(false);
    if (v.bike) v.standUp();
    this.side = 1;
    this.ch.ignoreVehicle = null;
    this.ch.attachTo(v);
    this.ch.setVisible(true);
    this.seatSync();
    this.seatPose(v);
    this.ch.animState.low = v.info.sitLow || 0;
    this.game.onEnteredVehicle(v);
  }

  cancelEnter() {
    if (this.target) {
      this.letDoors(this.target);
      this.target.reservedBy = null;
      this.target.holding = false;
      this.target.settled = 0;
    }
    this.target = null;
    this.state = 'foot';
    this.ch.animState.reachK = this.ch.animState.pull = 0;
  }

  /** In the seat; this.over: how far over on the passenger's one (0 at the wheel .. 1). */
  seatSync() {
    const v = this.vehicle;
    const over = this.state === 'drive' ? 0 : this.over || 0;
    const [sx, sy, sz] = v.info.seat;
    this.ch.syncSeat(v, sx * (1 - 2 * over), sy + 0.07 * Math.sin(Math.PI * over), sz);
  }

  /** Between the two front seats: hands on the thighs until the wheel is in reach. */
  slideOver(v, over) {
    this.over = over;
    this.seatSync();
    this.seatPose(v);
    const S = this.ch.animState;
    S.passenger = over > 0.25;
    if (S.passenger) S.gripL = null;
  }

  updateDrive(dt, input) {
    const v = this.vehicle;
    if (!v) {
      this.state = 'foot';
      return;
    }
    if (this.locked) {
      // Held on the start line (race countdown). (Braking on when it stands would be reverse gear.)
      v.throttle = 0;
      v.brake = v.forward > 0.3 ? 1 : 0;
      v.handbrake = true;
      v.steer = 0;
      this.seatSync();
      this.seatPose(v);
      return;
    }
    const gas = Math.max(input.held('gas') ? 1 : 0, input.axis('gas'));
    const brk = Math.max(input.held('brake') ? 1 : 0, input.axis('brake'));
    v.throttle = gas;
    v.brake = brk;
    // Steering: arrow buttons / keys are digital, so they ramp in (a tap is a small correction,
    // holding gives full lock in ~0.3 s) and spring back to centre quickly. The joystick is analog.
    // At speed the arrows give less lock and ramp in more slowly, so a held arrow carves a
    // smooth line on the coast road instead of snapping the car sideways.
    // In a slide (handbrake or a held drift) the arrows give full lock at once, for quick
    // counter-steering.
    const digital = (input.held('right') ? 1 : 0) - (input.held('left') ? 1 : 0);
    const sliding = input.held('handbrake') || (v.drift || 0) > 0.2;
    const hi = sliding ? 0 : clamp((Math.abs(v.forward || 0) - 8) / 26, 0, 1);
    const target = digital ? digital * (1 - 0.2 * hi) : clamp(input.joy.x, -1, 1);
    const back = target === 0 || target * this.steerIn < 0;
    const rate = back ? (sliding ? 11 : 8) : digital ? (sliding ? 6.5 : 3.9 - 0.8 * hi) : 14;
    this.steerIn += clamp(target - this.steerIn, -rate * dt, rate * dt);
    v.steer = this.steerIn;
    v.assist = !!this.game.settings.get('driveAssist');
    v.handbrake = input.held('handbrake');
    // In a police car the horn button toggles the siren.
    if (v.police) {
      v.horn = false;
      if (input.pressed('horn')) v.siren = !v.siren;
    } else v.horn = input.held('horn');
    this.seatSync();
    this.ch.animState.steer = v.steerCur;
    this.ch.animState.car = v; // (how it brakes and corners shows in the body)
    this.seatPose(v);
    if (input.pressed('enter')) this.exitVehicle();
  }

  /** Hands on the steering wheel: grip points relative to the seat (the character's frame). */
  holdWheel(v) {
    const st = this.ch.animState;
    if (!st.gripL) {
      st.gripL = this._gripL || (this._gripL = new THREE.Vector3());
      st.gripR = this._gripR || (this._gripR = new THREE.Vector3());
    }
    if (!v.wheelGrips(st.gripL, st.gripR)) {
      st.gripL = st.rim = null;
      return;
    }
    const [sx, sy, sz] = v.info.seat;
    // How the wheel is turned, and the gear stick when the right hand goes over to it.
    st.rim = v.bike ? null : v.wheelTurn((this._rim ||= new THREE.Quaternion()));
    const live = this.game.cabin;
    const G = (st.gear ||= { k: 0, at: new THREE.Vector3() });
    G.k = live?.car === v ? live.hand : 0;
    if (G.k > 0) G.at.copy(live.knob).sub(_seat.fromArray(v.info.seat));
    st.gripL.x -= sx;
    st.gripL.y -= sy;
    st.gripL.z -= sz;
    st.gripR.x -= sx;
    st.gripR.y -= sy;
    st.gripR.z -= sz;
  }

  exitVehicle() {
    const v = this.vehicle;
    if (!v) return;
    if (v.speed > 9) {
      // Bail out of a moving car, on the side with room.
      const p = this.clearSpot(v);
      v.driver = null;
      v.throttle = 0;
      v.brake = 0;
      v.steer = 0;
      v.handbrake = false;
      v.horn = false;
      this.vehicle = null;
      this.ch.detach();
      this.ch.teleport(p.x, p.z, v.h - Math.PI / 2, v.y);
      const out = 3.5 * p.side;
      const lx = Math.cos(v.h);
      const lz = -Math.sin(v.h);
      this.ch.ignoreVehicle = v;
      v.fall?.();
      this.knock(v.vx * 0.55 + lx * out, v.vz * 0.55 + lz * out, 3.5);
      this.hurt(Math.min(25, v.speed * 0.6), 'bail');
      this.game.onExitedVehicle(v, true);
      return;
    }
    this.over = 0;
    this.state = 'exit';
    this.phase = 'open';
    this.t = 0;
    this.sat = false;
    v.throttle = 0;
    v.brake = 1;
    v.handbrake = true;
    v.horn = false;
    // Out of the driver's door, or the other one when that is up against something.
    // (Not over the lap of a passenger.)
    this.side = 1;
    let free = this.placeFree(v, ...this.sidePoint(v));
    if (!free && !v.beside) {
      this.side = -1;
      free = this.placeFree(v, ...this.sidePoint(v));
      if (!free) this.side = 1;
    }
    this.walled = !free; // hemmed in on both sides
    this.opened = false;
  }

  /** Thrown off a motorcycle in a crash, with the speed it had. */
  throwOff(vx, vz, vy) {
    const v = this.vehicle;
    if (!v || this.state !== 'drive') return;
    v.driver = null;
    v.horn = v.handbrake = false;
    v.throttle = v.brake = v.steer = 0;
    this.vehicle = null;
    this.ch.detach();
    this.ch.teleport(v.x, v.z, v.h, v.y + 0.35);
    this.ch.ignoreVehicle = v;
    this.ch.animState.ride = null;
    this.state = 'foot';
    this.knock(vx, vz, vy);
    this.game.onExitedVehicle(v, true);
  }

  forceExitVehicle() {
    const v = this.vehicle || this.target;
    if (v) {
      v.driver = null;
      this.letDoors(v);
      v.throttle = 0;
      v.handbrake = true;
      const p = this.clearSpot(v);
      this.ch.detach();
      this.ch.teleport(p.x, p.z, v.h - Math.PI / 2, v.y);
      v.holding = false;
      v.settled = 0;
      this.game.onExitedVehicle(v, false);
    }
    this.vehicle = null;
    this.target = null;
    this.state = 'foot';
    this.ch.animState.reachK = this.ch.animState.pull = 0;
    this.ch.animState.passenger = false;
  }

  updateExit(dt) {
    const v = this.vehicle;
    const ch = this.ch;
    const S = ch.animState;
    v.throttle = 0;
    v.brake = 1;
    v.handbrake = true;
    const side = this.side;
    // Stand up looking ahead and a little out, away from the car.
    const facing = v.bike ? v.rh : v.rh + side * 0.5;
    v.holding = true;
    const [fx, fz] = this.sidePoint(v);
    if (this.phase === 'open') {
      const door = this.walled || v.bike ? null : v.doorOn(side);
      // (By the passenger's door: over to that seat first.)
      const far = door && side < 0;
      const t = this.t - (far ? ENTRY.slide : 0);
      this.slideOver(v, far ? ease(this.t / ENTRY.slide) : 0);
      S.side = side;
      if (door && t > 0) {
        // The hand finds the latch and pushes the door out ahead of the leg.
        const u = t / ENTRY.unlatch;
        const swing = ease((u - 0.35) / 0.65);
        this.reachDoor(v, true, ease(u / 0.32) * (1 - ease((u - 0.7) / 0.3)), side > 0 ? 'L' : 'R', side);
        S.pull = ease(u / 0.4) * (1 - ease((u - 0.65) / 0.35));
        if (swing > 0) {
          if (!this.opened) {
            this.opened = true;
            this.game.audio?.play('door-open', v.x, v.z);
          }
          door.held = door.target = swing;
        }
      }
      // Wait for the car to roll to a stop first.
      if (t > (door ? ENTRY.unlatch : 0.15) && (v.speed < 1.2 || t > 1.6)) {
        S.reachK = S.pull = 0;
        S.passenger = false;
        if (this.walled) {
          this.leaveByEnd(v);
          return;
        }
        this.phase = 'out';
        this.t = 0;
        ch.heading = v.rh;
      }
    } else if (this.phase === 'out') {
      const k = clamp(this.t / (v.bike ? 0.68 : ENTRY.out), 0, 1);
      if (!v.bike && k > 0.4 && !this.sat) {
        this.sat = true;
        v.rollV -= 0.14 * side;
      }
      this.seatPath(v, 1 - k, fx, fz, facing);
      // The feet come down where they will stand.
      v.groundPoint(fx, fz, _pt);
      ch.anim.standAt(_pt.x, _pt.z, facing);
      S.mode = 'exit';
      S.t = k;
      S.side = side;
      this.rideState(v, 1 - k);
      if (k >= 1) {
        ch.detach();
        ch.teleport(_pt.x, _pt.z, facing, groundHeightAt(_pt.x, _pt.z));
        this.finishExit(v);
      }
    }
  }

  /** Doors blocked on both sides: climb out over the end with room. */
  leaveByEnd(v) {
    const z = v.halfLength + 0.6;
    const lz = this.placeFree(v, 0, -z) || !this.placeFree(v, 0, z) ? -z : z;
    v.groundPoint(0, lz, _pt);
    this.ch.detach();
    this.ch.teleport(_pt.x, _pt.z, lz < 0 ? v.h + Math.PI : v.h);
    this.finishExit(v);
  }

  finishExit(v) {
    const ch = this.ch;
    v.driver = null;
    v.holding = false;
    v.settled = 0;
    v.doorL.held = v.doorR.held = null;
    ch.animState.ride = null;
    this.vehicle = null;
    this.phase = '';
    this.game.onExitedVehicle(v, false);
    this.state = 'foot';
    ch.animState.mode = 'locomotion';
    ch.animState.speed = 0;
    ch.animState.reachK = 0;
    this.shutDoor = !v.bike && v.doorOn(this.side).target ? { v, side: this.side, t: 0 } : null;
  }

  /** After stepping out: push the door shut behind them (it swings to by itself if they run). */
  updateDoor(dt) {
    const d = this.shutDoor;
    const st = this.ch.animState;
    d.t += dt;
    const near = this.state === 'foot' && this.ch.horizontalSpeed < 1 && d.v.active;
    const door = d.v.doorOn(d.side);
    if (near) this.reachDoor(d.v, false, ease(d.t / 0.18) * (1 - ease((d.t - 0.42) / 0.2)), d.side > 0 ? 'L' : 'R', d.side);
    else st.reachK = 0;
    if (d.t > (near ? 0.2 : 0.05) && door.target) {
      door.target = 0;
      this.game.audio?.play('door', d.v.x, d.v.z);
    }
    if (d.t > 0.65) {
      st.reachK = 0;
      this.shutDoor = null;
    }
  }

  updateKnocked(dt) {
    const ch = this.ch;
    if (!ch.grounded) {
      ch.animState.mode = 'knocked';
      ch.animState.spin = this.t * 2;
      this.game.physics.moveCharacter(ch, dt);
      ch.vx *= 1 - dt * 0.3;
      ch.vz *= 1 - dt * 0.3;
      if (this.t > 3) ch.grounded = true;
    } else {
      ch.animState.mode = 'down';
      this.downTimer += dt;
      this.physicsStep(dt, 0, 0, 5);
      if (this.downTimer > 1.3) {
        ch.ignoreVehicle = null;
        this.state = 'foot';
        ch.animState.mode = 'locomotion';
      }
    }
  }
}

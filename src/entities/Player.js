import * as THREE from 'three';
import { Character } from './Character.js';
import { PLAYER_LOOK } from './CharacterModel.js';
import { clamp, damp, dampAngle, lerp, wrapAngle } from '../core/math.js';
import { waterDepthAt } from '../world/CityLayout.js';

const WALK = 1.7;
const JOG = 4.4;
const SPRINT = 7.2;
const JUMP_V = 6.4;
const JUMP_PREP = 0.1; // seconds of crouch before leaving the ground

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
    this.steerIn = 0; // smoothed steering input
    this.stamina = 1;
    this.downTimer = 0;
    this.invulnerable = 0;
    this.lastHurt = 0;
    this.aimHeading = null; // set by the combat system while aiming / fighting
    this.lunge = 0; // forward step towards a melee target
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
    this.vehicle = null;
    this.target = null;
    this.ch.detach();
    this.ch.ignoreVehicle = null;
    this.ch.teleport(x, z, heading);
    this.ch.setVisible(true);
    this.ch.animState.mode = 'locomotion';
    this.invulnerable = 2;
  }

  hurt(amount, source = '') {
    if (this.state === 'dead' || this.invulnerable > 0 || this.game.godMode) return;
    this.health = Math.max(0, this.health - amount);
    this.lastHurt = performance.now();
    this.game.bus.emit('hurt', { amount, source });
    if (this.health <= 0) this.die();
  }

  heal(amount) {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  die() {
    if (this.vehicle) {
      const v = this.vehicle;
      v.driver = null;
      v.throttle = 0;
      this.vehicle = null;
      this.ch.detach();
      const p = v.doorStandPoint();
      this.ch.teleport(p.x, p.z, v.h);
    }
    this.state = 'dead';
    this.t = 0;
    this.ch.vx = this.ch.vz = 0;
    this.game.bus.emit('player-dead');
  }

  surrender() {
    if (this.state === 'drive' || this.state === 'enter' || this.state === 'exit') this.forceExitVehicle();
    this.state = 'busted';
    this.t = 0;
    this.ch.vx = this.ch.vz = 0;
  }

  /** Knock the player down with an impulse (hit by a car, bailing out). */
  knock(vx, vz, vy = 3) {
    if (this.state === 'dead') return;
    if (this.inVehicle) return;
    this.state = 'knocked';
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
    ch.animState.gripL = null;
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
    const mv = input.move();
    const fx = Math.sin(camYaw);
    const fz = Math.cos(camYaw);
    const rx = -Math.cos(camYaw);
    const rz = Math.sin(camYaw);
    let dx = fx * mv.y + rx * mv.x;
    let dz = fz * mv.y + rz * mv.x;
    const mag = clamp(Math.hypot(mv.x, mv.y), 0, 1);
    const aiming = this.aimHeading !== null && this.aimHeading !== undefined;
    const sprinting = !aiming && input.held('sprint') && mag > 0.2 && this.stamina > 0.05;
    let speed = mag < 0.08 ? 0 : sprinting ? SPRINT : mag > 0.68 ? JOG : WALK + (mag / 0.68) * (JOG - WALK) * 0.5;
    if (aiming) speed = Math.min(speed, 2.1); // strafe while aiming
    this.stamina = clamp(this.stamina + (sprinting ? -dt * 0.09 : dt * 0.2), 0, 1);
    const depth = waterDepthAt(ch.x, ch.z);
    if (depth > 0.25) speed *= 0.5;
    if (mag > 0.01) {
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
    }
    const prev = ch.heading;
    // Turning has a little weight to it (wider arcs when sprinting); aiming turns sharply.
    if (aiming) ch.heading = dampAngle(ch.heading, this.aimHeading, 20, dt);
    else if (speed > 0) ch.heading = dampAngle(ch.heading, Math.atan2(dx, dz), sprinting ? 6.5 : 9, dt);
    let vx = dx * speed;
    let vz = dz * speed;
    if (this.lunge > 0) {
      vx += Math.sin(ch.heading) * this.lunge;
      vz += Math.cos(ch.heading) * this.lunge;
    }
    this.physicsStep(dt, vx, vz, ch.grounded ? (aiming ? 12 : speed > ch.horizontalSpeed ? 8 : 10) : 2.5);
    // A short crouch before take-off (anticipation), then the jump.
    if (input.pressed('jump') && ch.grounded && !(this.jumpPrep > 0)) this.jumpPrep = JUMP_PREP;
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
    ch.animState.prep = this.jumpPrep > 0 ? Math.sin((1 - this.jumpPrep / JUMP_PREP) * Math.PI * 0.5) : 0;
    ch.animState.mode = ch.grounded ? 'locomotion' : 'air';
    ch.animState.speed = ch.horizontalSpeed;
    ch.animState.vy = ch.vy;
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
    if (input.pressed('enter')) this.tryEnter();
  }

  tryEnter() {
    const v = this.game.vehicles.nearestEnterable(this.ch.x, this.ch.z, 6.5);
    if (!v) return false;
    this.target = v;
    this.state = 'enter';
    this.phase = 'approach';
    this.t = 0;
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
    const facing = v.h - Math.PI / 2;
    if (this.phase === 'approach') {
      const p = v.doorStandPoint();
      const dx = p.x - ch.x;
      const dz = p.z - ch.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.25 || this.t > 2.4) {
        ch.teleport(p.x, p.z, ch.heading, ch.y);
        this.phase = 'open';
        this.t = 0;
        v.doorTarget = 1;
        v.brake = 1;
        v.handbrake = true;
        this.game.audio?.play('door', v.x, v.z);
      } else {
        const sp = Math.min(JOG, d * 4 + 1);
        ch.heading = dampAngle(ch.heading, Math.atan2(dx, dz), 12, dt);
        ch.ignoreVehicle = null;
        this.physicsStep(dt, (dx / d) * sp, (dz / d) * sp, 14);
        ch.animState.mode = 'locomotion';
        ch.animState.speed = ch.horizontalSpeed;
      }
      return;
    }
    ch.heading = dampAngle(ch.heading, facing, 14, dt);
    if (this.phase === 'open') {
      ch.animState.mode = 'enter';
      ch.animState.t = 0;
      ch.vx = ch.vz = 0;
      if (this.t > 0.38) {
        this.t = 0;
        if (v.driver && v.driver !== 'player') {
          this.phase = 'jack';
          this.game.onCarjack(v);
        } else this.phase = 'in';
      }
    } else if (this.phase === 'jack') {
      ch.animState.mode = 'punch';
      ch.animState.t = this.t / 0.6;
      if (this.t > 0.65) {
        this.phase = 'in';
        this.t = 0;
      }
    } else if (this.phase === 'in') {
      const k = clamp(this.t / 0.6, 0, 1);
      const p = v.doorStandPoint();
      const [sx, sy, sz] = v.info.seat;
      const seat = v.localToWorld(sx, sy, sz);
      ch.x = lerp(p.x, seat.x, k);
      ch.z = lerp(p.z, seat.z, k);
      ch.y = lerp(v.y + 0.0, seat.y, k);
      ch.visY = ch.y;
      ch.heading = lerp(facing, facing + Math.PI / 2, k);
      ch.animState.mode = 'enter';
      ch.animState.t = k;
      ch.group.position.set(ch.x, ch.y, ch.z);
      ch.group.rotation.set(0, ch.heading, 0);
      if (k >= 1) {
        this.phase = 'close';
        this.t = 0;
        v.doorTarget = 0;
        v.driver = 'player';
        v.handbrake = false;
        v.brake = 0;
        this.vehicle = v;
        ch.attachTo(v);
        this.game.onEnteredVehicle(v);
      }
    } else if (this.phase === 'close') {
      this.seatSync();
      ch.animState.mode = 'sit';
      if (this.t > 0.25) {
        this.state = 'drive';
        this.target = null;
        this.game.audio?.play('door', v.x, v.z);
      }
    }
    if (this.phase !== 'approach' && this.phase !== 'in' && this.phase !== 'close') ch.sync(dt);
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
    v.doorTarget = 0;
    v.setDriverVisible?.(false);
    this.ch.ignoreVehicle = null;
    this.ch.attachTo(v);
    this.ch.setVisible(true);
    this.seatSync();
    this.ch.animState.mode = 'sit';
    this.ch.animState.low = v.info.sitLow || 0;
    this.game.onEnteredVehicle(v);
  }

  cancelEnter() {
    if (this.target) {
      this.target.doorTarget = 0;
      this.target.reservedBy = null;
    }
    this.target = null;
    this.state = 'foot';
  }

  seatSync() {
    const v = this.vehicle;
    const [sx, sy, sz] = v.info.seat;
    this.ch.syncSeat(v, sx, sy, sz);
  }

  updateDrive(dt, input) {
    const v = this.vehicle;
    if (!v) {
      this.state = 'foot';
      return;
    }
    if (this.locked) {
      // Held on the start line (race countdown).
      v.throttle = 0;
      v.brake = 1;
      v.handbrake = true;
      v.steer = 0;
      this.seatSync();
      this.ch.animState.mode = 'sit';
      this.holdWheel(v);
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
    this.ch.animState.mode = 'sit';
    this.ch.animState.steer = v.steerCur;
    this.holdWheel(v);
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
      st.gripL = null;
      return;
    }
    const [sx, sy, sz] = v.info.seat;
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
      // Bail out of a moving car.
      const p = v.doorStandPoint();
      v.driver = null;
      v.throttle = 0;
      v.brake = 0;
      v.steer = 0;
      v.handbrake = false;
      v.horn = false;
      this.vehicle = null;
      this.ch.detach();
      this.ch.teleport(p.x, p.z, v.h - Math.PI / 2, v.y);
      const out = 3.5;
      const lx = Math.cos(v.h);
      const lz = -Math.sin(v.h);
      this.ch.ignoreVehicle = v;
      this.knock(v.vx * 0.55 + lx * out, v.vz * 0.55 + lz * out, 3.5);
      this.hurt(Math.min(25, v.speed * 0.6), 'bail');
      this.game.onExitedVehicle(v, true);
      return;
    }
    this.state = 'exit';
    this.phase = 'open';
    this.t = 0;
    v.doorTarget = 1;
    v.throttle = 0;
    v.brake = 1;
    v.handbrake = true;
    v.horn = false;
    this.game.audio?.play('door', v.x, v.z);
  }

  forceExitVehicle() {
    const v = this.vehicle || this.target;
    if (v) {
      v.driver = null;
      v.doorTarget = 0;
      v.throttle = 0;
      v.handbrake = true;
      const p = v.doorStandPoint();
      this.ch.detach();
      this.ch.teleport(p.x, p.z, v.h - Math.PI / 2, v.y);
      this.game.onExitedVehicle(v, false);
    }
    this.vehicle = null;
    this.target = null;
    this.state = 'foot';
  }

  updateExit(dt) {
    const v = this.vehicle;
    const ch = this.ch;
    const facing = v.h - Math.PI / 2;
    v.throttle = 0;
    v.brake = 1;
    v.handbrake = true;
    if (this.phase === 'open') {
      this.seatSync();
      ch.animState.mode = 'sit';
      if (this.t > 0.3) {
        this.phase = 'out';
        this.t = 0;
      }
    } else if (this.phase === 'out') {
      const k = clamp(this.t / 0.55, 0, 1);
      const p = v.doorStandPoint();
      const [sx, sy, sz] = v.info.seat;
      const seat = v.localToWorld(sx, sy, sz);
      ch.x = lerp(seat.x, p.x, k);
      ch.z = lerp(seat.z, p.z, k);
      ch.y = lerp(seat.y, v.y, k);
      ch.heading = lerp(facing + Math.PI / 2, facing, k);
      ch.group.position.set(ch.x, ch.y, ch.z);
      ch.group.rotation.set(0, ch.heading, 0);
      ch.animState.mode = 'exit';
      ch.animState.t = k;
      if (k >= 1) {
        this.phase = 'close';
        this.t = 0;
        ch.detach();
        ch.teleport(p.x, p.z, facing + Math.PI, v.y);
        v.driver = null;
        v.doorTarget = 0;
        this.vehicle = null;
        this.game.onExitedVehicle(v, false);
        this.state = 'foot';
        ch.animState.mode = 'locomotion';
        this.game.audio?.play('door', v.x, v.z);
      }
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

import * as THREE from 'three';
import { VEHICLES } from './VehicleCatalog.js';
import { getVehicleGeometry, addCarSurfaces, carGlassMaterial, CAR_FX, STEER_R, STEER_TILT } from './VehicleModels.js';
import { makeOBB, setOBB } from '../physics/Collision.js';
import { groundHeightAt, surfaceAt } from '../world/CityLayout.js';
import { clamp, damp, wrapAngle } from '../core/math.js';

const SURFACE = {
  asphalt: { grip: 1, speed: 1, drag: 0 },
  concrete: { grip: 0.95, speed: 1, drag: 0 },
  wood: { grip: 0.9, speed: 1, drag: 0.1 },
  grass: { grip: 0.7, speed: 0.75, drag: 0.6 },
  sand: { grip: 0.55, speed: 0.6, drag: 1.2 },
  water: { grip: 0.4, speed: 0.3, drag: 3 },
};

let NEXT_ID = 1;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _v = new THREE.Vector3();
const _gq = new THREE.Quaternion();
const _gz = new THREE.Vector3(0, 0, 1);
/** Steering-wheel turn per unit of steering (about 45° at full lock: hands stay near ten to two). */
const WHEEL_TURN = 0.8;
/** Time the drive is cut while the automatic box changes up (s). */
const SHIFT_TIME = 0.17;
/** Engine torque against engine speed (fraction of the redline): flat low down, a peak in the
 *  middle and a fall towards the limiter. Divided by its mean, so tuned accelerations hold. */
const torqueAt = (r) => (0.6 + 1.1 * r - r * r) / 0.85;

/**
 * A drivable vehicle. The same class is used by the player, traffic, police and racers:
 * drivers only set throttle / brake / steer / handbrake.
 */
export class Vehicle {
  constructor(sys, model, color, opts = {}) {
    this.id = NEXT_ID++;
    this.sys = sys; // VehicleSystem (materials, wheels, glow)
    this.model = model;
    this.spec = VEHICLES[model];
    this.color = color || this.spec.colors[Math.floor(Math.random() * this.spec.colors.length)];
    this.geo = getVehicleGeometry(model, this.color);
    const info = this.geo.info;
    this.info = info;
    this.halfLength = info.L / 2;
    this.halfWidth = info.W / 2;
    this.height = info.H;
    this.mass = this.spec.mass;
    this.inertia = (this.mass * (info.W * info.W + info.L * info.L)) / 12;
    this.x = opts.x || 0;
    this.z = opts.z || 0;
    this.h = opts.heading || 0;
    this.y = groundHeightAt(this.x, this.z);
    this.vx = 0;
    this.vz = 0;
    this.w = 0;
    this.speed = 0;
    this.forward = 0;
    this.lateral = 0;
    this.slip = 0;
    this.spinTimer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.steer = 0;
    this.steerCur = 0;
    this.assist = false; // player driving assist (set every frame by Player)
    this.drift = 0; // 1 while a handbrake slide is being held on the throttle, fading to 0
    this.handbrake = false;
    this.horn = false;
    this.rpm = this.spec.engine.idle;
    this.gear = 1;
    this.engR = 0; // engine speed as a fraction of the redline
    this.shiftT = 0;
    this.shiftUp = false;
    // Road speed at the redline in each forward gear: short low gears, longer high ones.
    const nG = this.spec.engine.gears;
    this.gearTops = Array.from({ length: nG }, (_, i) => this.spec.maxSpeed * Math.pow((i + 1) / nG, 0.75));
    this.health = 1000;
    this.fuel = opts.fuel ?? 0.6 + Math.random() * 0.4;
    this.burning = 0;
    this.wrecked = false;
    this.driver = null; // 'player' | npc record
    this.ai = null;
    this.active = true;
    this.police = !!this.spec.police;
    this.siren = false;
    this.lightsOn = false;
    this.doorOpen = 0;
    this.doorTarget = 0;
    this.pitch = 0;
    this.roll = 0;
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.prevForward = 0;
    this.wheelSpin = 0;
    this.lastImpact = 0;
    this.persistent = !!opts.persistent;
    this.sleeping = false;
    this.wake = 0;
    this.settled = 0;
    this.box = makeOBB(this.x, this.z, this.halfWidth, this.halfLength, this.h, this.y, this.y + this.height, 'vehicle');
    this.box.data = this;
    this.buildVisual(opts.npcDriver);
  }

  buildVisual(npcDriver) {
    const M = this.sys.mats;
    this.root = new THREE.Group();
    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);
    this.bodyMesh = new THREE.Mesh(this.geo.body, M.paint);
    this.bodyMesh.castShadow = true;
    this.bodyMesh.receiveShadow = true;
    this.bodyGroup.add(this.bodyMesh);
    // Clear cabin glass (the interior shows through); far LOD keeps it opaque in farMesh.
    this.glassMesh = new THREE.Mesh(this.geo.glass, M.glass);
    this.glassMesh.renderOrder = 1;
    this.bodyGroup.add(this.glassMesh);
    // Steering wheel on its own pivot: tilted with the column, turned with the steering.
    if (this.geo.steer) {
      this.steerPivot = new THREE.Group();
      this.steerPivot.position.set(...this.geo.wheelAt);
      this.steerPivot.rotation.x = STEER_TILT;
      this.steerMesh = new THREE.Mesh(this.geo.steer, M.paint);
      this.steerPivot.add(this.steerMesh);
      this.bodyGroup.add(this.steerPivot);
    }
    this.driverMesh = new THREE.Mesh(this.geo.driver, M.paint);
    this.driverMesh.visible = !!npcDriver;
    this.bodyGroup.add(this.driverMesh);
    this.npcVisible = !!npcDriver;
    // Far LOD: everything static in one mesh.
    this.farMesh = new THREE.Mesh(npcDriver ? this.geo.farDriver : this.geo.far, M.paint);
    this.farMesh.visible = false;
    this.bodyGroup.add(this.farMesh);
    this.near = true;
    this.doorPivot = new THREE.Group();
    this.doorPivot.position.set(this.info.hinge[0], 0, this.info.hinge[1]);
    this.doorMesh = new THREE.Mesh(this.geo.door, M.paint);
    this.doorMesh.castShadow = true;
    this.doorPivot.add(this.doorMesh);
    this.bodyGroup.add(this.doorPivot);
    this.lightsMesh = new THREE.Mesh(this.geo.lights, M.lights);
    this.bodyGroup.add(this.lightsMesh);
    this.brakeMesh = new THREE.Mesh(this.geo.brake, M.brake);
    this.brakeMesh.visible = false;
    this.bodyGroup.add(this.brakeMesh);
    if (this.geo.lightbarRed) {
      this.barRed = new THREE.Mesh(this.geo.lightbarRed, M.redOff);
      this.barBlue = new THREE.Mesh(this.geo.lightbarBlue, M.blueOff);
      this.bodyGroup.add(this.barRed, this.barBlue);
    }
    // Headlight pool on the road at night.
    this.pool = new THREE.Mesh(this.sys.poolGeo, M.headPool);
    this.pool.position.set(0, 0.06, this.info.front + 5);
    this.pool.visible = false;
    this.root.add(this.pool);
    this.wheelSlots = this.sys.allocWheels(4);
    this.sys.scene.add(this.root);
    this.syncVisual(0);
  }

  setDriverVisible(v) {
    this.npcVisible = v;
    this.driverMesh.visible = v && this.near;
    this.farMesh.geometry = v ? this.geo.farDriver : this.geo.far;
  }

  /** New paint job (respray): swap to the geometry set of that colour. */
  setPaint(color) {
    this.color = color;
    this.geo = getVehicleGeometry(this.model, color);
    this.bodyMesh.geometry = this.geo.body;
    this.glassMesh.geometry = this.geo.glass;
    this.doorMesh.geometry = this.geo.door;
    this.driverMesh.geometry = this.geo.driver;
    this.lightsMesh.geometry = this.geo.lights;
    this.brakeMesh.geometry = this.geo.brake;
    this.farMesh.geometry = this.npcVisible ? this.geo.farDriver : this.geo.far;
  }

  get bodyMaterialBurnt() {
    return this.bodyMesh.material === this.sys.mats.burnt;
  }

  syncBox() {
    setOBB(this.box, this.x, this.z, this.h);
    this.box.yMin = this.y;
    this.box.yMax = this.y + this.height;
  }

  /** Physics integration (called on fixed sub-steps before collision resolution). */
  update(dt) {
    // Parked cars at rest sleep until something pushes them or a driver gets in.
    if (this.wake > 0) this.wake -= dt;
    else if (!this.driver && this.throttle === 0 && this.vx * this.vx + this.vz * this.vz < 0.0025 && Math.abs(this.w) < 0.02) {
      if (!this.sleeping) {
        this.vx = this.vz = this.w = 0;
        this.speed = this.forward = this.lateral = 0;
        this.sleeping = true;
      }
      return;
    }
    this.sleeping = false;
    const s = this.spec;
    const sinH = Math.sin(this.h);
    const cosH = Math.cos(this.h);
    let vF = this.vx * sinH + this.vz * cosH;
    let vL = -this.vx * cosH + this.vz * sinH;
    const surf = SURFACE[this.surface || 'asphalt'] || SURFACE.asphalt;
    const engineOn = !this.wrecked && this.fuel > 0;
    let throttle = engineOn ? this.throttle : 0;
    const brake = this.brake;

    let accel = 0;
    const top = s.maxSpeed * surf.speed;
    if (throttle > 0) {
      if (vF < -0.5) accel += s.brake * throttle;
      else accel += s.accel * throttle * Math.max(0, 1 - Math.pow(Math.max(0, vF) / top, 2)) * this.gearbox(vF, throttle, dt);
    } else this.gearbox(vF, 0, dt);
    if (brake > 0) {
      if (vF > 0.5) accel -= s.brake * brake;
      else if (engineOn) accel -= s.accel * 0.6 * brake * Math.max(0, 1 - Math.max(0, -vF) / s.maxReverse);
    }
    // Rolling resistance and aero drag.
    const resist = 0.35 + surf.drag + 0.0011 * vF * vF * (2000 / this.mass);
    if (Math.abs(vF) > 0.01) accel -= Math.sign(vF) * resist;
    if (this.handbrake) accel -= Math.sign(vF) * 6.5;
    // Drift: the handbrake breaks the rear loose; once it is let go the slide carries on while
    // the car is still sideways and the gas is down (grip comes back gradually and the arrows set
    // the angle), and ends when the driver lifts, straightens up or the car would spin.
    const slipNow = Math.atan2(Math.abs(vL), Math.abs(vF) + 0.5);
    if (this.handbrake && vF > 5) this.drift = 1;
    else if (this.drift > 0) {
      const hold = throttle > 0.4 && vF > 4 && slipNow > 0.1 && slipNow < 1.05;
      this.drift = Math.max(0, this.drift - dt * (hold ? 0.35 : 3));
    }
    const dr = this.handbrake ? 0 : this.drift;
    // Tyres scrub speed in a corner, so lifting mid-turn settles the car (less so in a held
    // drift, where the throttle keeps the car moving sideways).
    accel -= Math.sign(vF) * Math.min(Math.abs(this.w) * Math.abs(vF) * 0.1, 4) * (1 - 0.6 * dr);
    const prevSign = Math.sign(vF);
    vF += accel * dt;
    // Do not let friction alone push the car backwards.
    if (throttle === 0 && (brake === 0 || prevSign > 0) && prevSign !== 0 && Math.sign(vF) !== prevSign) vF = 0;

    // Lateral grip, force-limited, lower with the handbrake (drift) and on loose surfaces.
    // Driving assist (player only, off while the handbrake is held so drifts still work):
    // extra grip while the car slides, no power oversteer, gentler steering at speed.
    const assist = this.assist && this.driver === 'player' && !this.handbrake && dr < 0.35;
    let grip = (this.handbrake ? s.driftGrip : s.grip + (s.driftGrip * 2.2 - s.grip) * dr * 0.85) * surf.grip;
    let maxLat = s.maxLat * surf.grip * (this.handbrake ? 0.45 : 1 - 0.4 * dr);
    if (assist) {
      const sliding = Math.min(1, Math.abs(vL) / 3);
      grip *= 1 + 0.6 * sliding;
      maxLat *= 1.18 + 0.25 * sliding;
    }
    if (!assist && s.powerOversteer && throttle > 0.85 && Math.abs(this.steerCur) > 0.4 && vF > 7 && vF < 30) {
      grip *= 0.55;
      maxLat *= 0.75;
    }
    const latDec = Math.min(Math.abs(vL) * grip, maxLat) * dt;
    vL -= Math.sign(vL) * Math.min(Math.abs(vL), latDec);

    // Steering produces a target yaw rate.
    // Steering is a little calmer at speed, so small corrections on a fast straight stay small.
    const sp = Math.abs(vF);
    this.steerCur = damp(this.steerCur, this.steer, this.handbrake ? 10 : 7 - Math.min(2.5, sp * 0.05), dt);
    const low = Math.min(1, sp / 4.5);
    const falloff = 1 / (1 + sp * (s.steerFalloff + (assist ? 0.016 : 0)));
    let targetW = -this.steerCur * s.turnRate * low * falloff * (vF >= -0.1 ? 1 : -1);
    if (this.handbrake && sp > 4) targetW *= 1.7;
    else if (dr > 0) targetW *= 1 + 0.45 * dr;
    // Assist also keeps the yaw rate within what the tyres can hold (no snap spins).
    if (assist && sp > 8) {
      const maxW = (maxLat * 1.1) / sp;
      targetW = clamp(targetW, -maxW, maxW);
    }
    // Stability control: when the tail steps out (beyond normal cornering slip), yaw the nose
    // toward the direction of travel so slides catch themselves instead of spinning.
    if (assist && vF > 5) {
      const slip = Math.atan2(-vL, vF);
      const over = Math.max(0, Math.abs(slip) - 0.07);
      targetW += Math.sign(slip) * over * 2.2 * Math.min(1, sp / 10);
    }
    let authority = this.spinTimer > 0 ? 1.2 : this.handbrake ? 5 : assist ? 7 : 9;
    if (dr > 0 && this.spinTimer <= 0) authority += (4.5 - authority) * dr;
    this.w += (targetW - this.w) * (1 - Math.exp(-authority * dt));
    this.spinTimer = Math.max(0, this.spinTimer - dt);

    this.vx = vF * sinH - vL * cosH;
    this.vz = vF * cosH + vL * sinH;
    this.h = wrapAngle(this.h + this.w * dt);
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.forward = vF;
    this.lateral = vL;
    this.speed = Math.hypot(this.vx, this.vz);
    this.slip = Math.atan2(Math.abs(vL), Math.abs(vF) + 0.5);
    this.syncBox();
  }

  /**
   * Automatic gearbox: picks the gear from road speed and throttle (light throttle changes up
   * early, full throttle holds to the redline, a stab of throttle kicks down), works out
   * engine speed and returns the drive factor from the torque curve and the shift cut.
   */
  gearbox(vF, throttle, dt) {
    const s = this.spec;
    const tops = this.gearTops;
    const n = tops.length;
    this.shiftT = Math.max(0, this.shiftT - dt);
    if (vF < -0.5 || (this.gear < 0 && vF < 0.3 && throttle === 0)) {
      this.gear = -1;
      this.engR = 0.25 + 0.6 * clamp(-vF / s.maxReverse, 0, 1);
      return 1;
    }
    let g = Math.max(1, this.gear);
    const v = Math.max(0, vF);
    const up = 0.5 + 0.45 * throttle;
    if (this.shiftT === 0) {
      if (g < n && v / tops[g - 1] > up) {
        g++;
        this.shiftT = SHIFT_TIME;
        this.shiftUp = true;
      } else if (g > 1 && v / tops[g - 2] < (throttle > 0.9 ? 0.8 : up - 0.22)) {
        g--;
        this.shiftT = SHIFT_TIME * 0.6;
        this.shiftUp = false;
      }
    }
    this.gear = g;
    let r = v / tops[g - 1];
    // Pulling away the converter slips: the engine spins up before the car does.
    if (g === 1 && throttle > 0) r = Math.max(r, 0.28 + 0.3 * throttle);
    this.engR = Math.min(r, 1.02);
    return torqueAt(this.engR) * (this.shiftT > 0 && this.shiftUp ? 0.3 : 1);
  }

  /** Once per frame after physics: ground following, engine state, visuals. */
  postUpdate(dt, night, time) {
    const s = this.spec;
    this.surface = surfaceAt(this.x, this.z);
    // Sample ground at the four corners for pitch/roll over curbs and ramps.
    const sinH = Math.sin(this.h);
    const cosH = Math.cos(this.h);
    const fl = this.halfLength * 0.75;
    const wl = this.halfWidth * 0.8;
    const gF = groundHeightAt(this.x + sinH * fl, this.z + cosH * fl);
    const gB = groundHeightAt(this.x - sinH * fl, this.z - cosH * fl);
    const gL = groundHeightAt(this.x + cosH * wl, this.z - sinH * wl);
    const gR = groundHeightAt(this.x - cosH * wl, this.z + sinH * wl);
    const gy = Math.max((gF + gB) / 2, (gL + gR) / 2, groundHeightAt(this.x, this.z) - 0.02);
    this.y = damp(this.y, gy, 16, dt);
    this.pitch = damp(this.pitch, Math.atan2(gB - gF, fl * 2), 10, dt);
    this.roll = damp(this.roll, Math.atan2(gL - gR, wl * 2), 10, dt);
    // Body motion from acceleration (weight transfer).
    const aLong = (this.forward - this.prevForward) / Math.max(dt, 1e-3);
    this.prevForward = this.forward;
    const aLat = this.forward * this.w;
    this.bodyPitch = damp(this.bodyPitch, clamp(-aLong * s.pitch, -0.07, 0.07), 6, dt);
    this.bodyRoll = damp(this.bodyRoll, clamp(aLat * s.roll, -0.09, 0.09), 6, dt);

    // Engine speed (for audio and the tachometer) follows the gearbox; it drops quickly on an
    // upshift and blips on a downshift. Gear and engine speed come from gearbox().
    const eng = s.engine;
    if (this.sleeping) this.engR = 0;
    const target = Math.max(eng.idle, eng.redline * this.engR);
    this.rpm = damp(this.rpm, this.wrecked || this.fuel <= 0 ? 0 : target, this.shiftT > 0 ? 16 : 10, dt);

    // Door animation.
    this.doorOpen = damp(this.doorOpen, this.doorTarget, 9, dt);
    this.doorPivot.rotation.y = -this.doorOpen * 1.15;

    // Lights.
    this.lightsOn = night > 0.35 || this.police;
    const braking = (this.brake > 0.1 && this.forward > 0.3) || this.handbrake;
    if (braking) {
      this.brakeMesh.visible = true;
      this.brakeMesh.material = this.sys.mats.brake;
    } else if (night > 0.35 && this.driver) {
      this.brakeMesh.visible = true;
      this.brakeMesh.material = this.sys.mats.tail;
    } else this.brakeMesh.visible = false;
    this.pool.visible = night > 0.3 && !!this.driver && !this.wrecked;
    if (this.barRed) {
      const on = this.siren && !this.wrecked;
      const ph = Math.floor(time * 6) % 2;
      this.barRed.material = on && ph ? this.sys.mats.redOn : this.sys.mats.redOff;
      this.barBlue.material = on && !ph ? this.sys.mats.blueOn : this.sys.mats.blueOff;
    }
    this.wheelSpin += (this.forward / this.info.wheelR) * dt;
    this.syncVisual(dt);
  }

  syncVisual() {
    this.root.position.set(this.x, this.y, this.z);
    _e.set(this.pitch, this.h, this.roll, 'YXZ');
    this.root.quaternion.setFromEuler(_e);
    this.bodyGroup.rotation.set(this.bodyPitch, 0, this.bodyRoll);
    this.bodyGroup.position.y = 0;
    // NPC drivers' arms are part of their mesh, so only the player's wheel turns.
    if (this.steerMesh) this.steerMesh.rotation.z = this.driver === 'player' ? this.steerCur * WHEEL_TURN : 0;
    this.root.updateMatrixWorld();
    // Wheels (instanced).
    const info = this.info;
    for (let i = 0; i < 4; i++) {
      const wd = info.wheels[i];
      const steerA = wd.front ? this.steerCur * -0.45 : 0;
      _e.set(this.wheelSpin, steerA, 0, 'YXZ');
      _q.setFromEuler(_e);
      _v.set(wd.x, info.wheelR, wd.z);
      _m.compose(_v, _q, new THREE.Vector3(info.wheelW, info.wheelR, info.wheelR));
      _m.premultiply(this.root.matrixWorld);
      if (this.nearSlots && this.nearSlots[i] >= 0) this.sys.setWheelNear(this.nearSlots[i], _m);
      else this.sys.setWheel(this.wheelSlots[i], _m);
    }
  }

  /**
   * Where the driver's hands hold the steering wheel, in the car's local frame (left hand near
   * "ten to three", right hand opposite), following the wheel as it turns.
   */
  wheelGrips(outL, outR) {
    const at = this.geo.wheelAt;
    if (!at) return false;
    const a = this.driver === 'player' ? this.steerCur * WHEEL_TURN : 0;
    _e.set(STEER_TILT, 0, 0, 'XYZ');
    _q.setFromEuler(_e);
    _gq.setFromAxisAngle(_gz, a);
    const r = STEER_R + 0.005;
    for (const [out, sd] of [[outL, 1], [outR, -1]]) {
      const ang = sd > 0 ? 0.22 : Math.PI - 0.22; // a little above the horizontal
      out.set(Math.cos(ang) * r, Math.sin(ang) * r, -0.035).applyQuaternion(_gq).applyQuaternion(_q);
      out.x += at[0];
      out.y += at[1];
      out.z += at[2];
    }
    _e.set(0, 0, 0, 'YXZ');
    return true;
  }

  /** World position of a local point (x right is -x local here: local +x is the car's left side). */
  localToWorld(lx, ly, lz, out = new THREE.Vector3()) {
    return out.set(lx, ly, lz).applyMatrix4(this.root.matrixWorld);
  }

  doorStandPoint() {
    const [lx, lz] = this.info.doorStand;
    const c = Math.cos(this.h);
    const s = Math.sin(this.h);
    return { x: this.x + lx * c + lz * s, z: this.z - lx * s + lz * c };
  }

  damage(amount) {
    if (this.wrecked) return;
    this.health = Math.max(0, this.health - amount);
    if (this.health < 120 && !this.burning) this.burning = 0.001;
  }

  setWrecked() {
    this.wrecked = true;
    this.burning = 0;
    this.health = 0;
    this.siren = false;
    this.bodyMesh.material = this.sys.mats.burnt;
    this.doorMesh.material = this.sys.mats.burnt;
    this.farMesh.material = this.sys.mats.burnt;
    if (this.steerMesh) this.steerMesh.material = this.sys.mats.burnt;
    this.glassMesh.visible = false;
    this.setDriverVisible(false);
    this.throttle = 0;
  }

  setVisible(v) {
    this.root.visible = v;
    if (!v) {
      for (const s of this.wheelSlots) this.sys.hideWheel(s);
      if (this.nearSlots) for (const s of this.nearSlots) this.sys.hideWheelNear(s);
    } else this.syncVisual();
  }

  /** Near: separate body, door, lights and driver. Far: one merged mesh, no shadow. */
  setDetail(near) {
    this.near = near;
    this.bodyMesh.visible = near;
    this.glassMesh.visible = near && !this.wrecked;
    this.doorMesh.visible = near;
    this.lightsMesh.visible = near;
    if (this.steerPivot) this.steerPivot.visible = near;
    this.driverMesh.visible = near && this.npcVisible;
    this.farMesh.visible = !near;
    this.bodyMesh.castShadow = near;
    // Nearby cars use the detailed wheel mesh (its own compact slot range).
    if (near && !this.nearSlots) {
      this.nearSlots = this.sys.allocNearWheels(4);
      for (const s of this.wheelSlots) this.sys.hideWheel(s);
    } else if (!near && this.nearSlots) {
      this.sys.freeNearWheels(this.nearSlots);
      this.nearSlots = null;
    }
    if (this.root.visible) this.syncVisual();
  }

  dispose() {
    this.sys.scene.remove(this.root);
    this.sys.freeWheels(this.wheelSlots);
    if (this.nearSlots) this.sys.freeNearWheels(this.nearSlots);
    this.nearSlots = null;
    this.active = false;
  }
}

/** Shared resources for all vehicles: materials, instanced wheels. */
export class VehicleSystem {
  constructor(scene, materials, quality, wheelGeo, wheelGeoNear = null) {
    this.scene = scene;
    const reflect = quality.reflections;
    // Clear-coated metallic paint, tinted glass and chrome where reflections are on.
    const paint = reflect
      ? addCarSurfaces(
          quality.post
            ? new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.15 })
            : new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.3, envMapIntensity: 1.15 }),
          true,
        )
      : new THREE.MeshLambertMaterial({ vertexColors: true });
    this.mats = {
      paint,
      glass: carGlassMaterial(reflect),
      burnt: new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x2a2a2a }),
      lights: new THREE.MeshBasicMaterial({ vertexColors: true }),
      brake: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.2, 2.2, 2.2) }),
      tail: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(0.9, 0.9, 0.9) }),
      redOn: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.2, 0.25) }),
      redOff: new THREE.MeshBasicMaterial({ color: 0x501014 }),
      blueOn: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.5, 3.2) }),
      blueOff: new THREE.MeshBasicMaterial({ color: 0x101a50 }),
      headPool: new THREE.MeshBasicMaterial({
        map: materials.tex.glow,
        color: 0xfff0cc,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -8,
      }),
    };
    const pg = new THREE.PlaneGeometry(7, 12);
    pg.rotateX(-Math.PI / 2);
    this.poolGeo = pg;
    this.capacity = 240;
    const wheelMat = reflect
      ? addCarSurfaces(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.4, envMapIntensity: 1.0 }))
      : new THREE.MeshLambertMaterial({ vertexColors: true });
    this.wheels = new THREE.InstancedMesh(wheelGeo, wheelMat, this.capacity);
    this.wheels.castShadow = true;
    this.wheels.frustumCulled = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.capacity; i++) this.wheels.setMatrixAt(i, zero);
    this.free = [];
    for (let i = this.capacity - 1; i >= 0; i--) this.free.push(i);
    scene.add(this.wheels);
    this.zero = zero;
    this.top = 0;
    // Detailed wheels for cars within the detail distance; drawn count follows the used slots.
    this.nearCap = 64;
    this.wheelsNear = new THREE.InstancedMesh(wheelGeoNear || wheelGeo, this.wheels.material, this.nearCap);
    this.wheelsNear.castShadow = true;
    this.wheelsNear.frustumCulled = false;
    for (let i = 0; i < this.nearCap; i++) this.wheelsNear.setMatrixAt(i, zero);
    this.wheelsNear.count = 0;
    this.nearFree = [];
    for (let i = this.nearCap - 1; i >= 0; i--) this.nearFree.push(i);
    this.nearUsed = new Uint8Array(this.nearCap);
    scene.add(this.wheelsNear);
  }

  allocNearWheels(n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const s = this.nearFree.length ? this.nearFree.pop() : -1;
      if (s >= 0) this.nearUsed[s] = 1;
      out.push(s);
    }
    this.fitNear();
    return out;
  }

  freeNearWheels(slots) {
    for (const s of slots) {
      if (s < 0) continue;
      this.wheelsNear.setMatrixAt(s, this.zero);
      this.nearUsed[s] = 0;
      this.nearFree.push(s);
    }
    // Keep low slots handed out first so the drawn range stays compact.
    this.nearFree.sort((a, b) => b - a);
    this.wheelsNear.instanceMatrix.needsUpdate = true;
    this.fitNear();
  }

  fitNear() {
    let c = this.nearCap;
    while (c > 0 && !this.nearUsed[c - 1]) c--;
    this.wheelsNear.count = c;
  }

  setWheelNear(slot, m) {
    if (slot < 0) return;
    this.wheelsNear.setMatrixAt(slot, m);
    this.wheelsNear.instanceMatrix.needsUpdate = true;
  }

  hideWheelNear(slot) {
    if (slot < 0) return;
    this.wheelsNear.setMatrixAt(slot, this.zero);
    this.wheelsNear.instanceMatrix.needsUpdate = true;
  }

  setEnvMap(tex) {
    for (const m of [this.mats.paint, this.mats.glass, this.wheels.material]) {
      if (!m.isMeshStandardMaterial) continue;
      const first = !m.envMap;
      m.envMap = tex;
      if (first) m.needsUpdate = true;
    }
  }

  /** Rain falling now (0..1), how wet things are (0..1) and the clock, for water on the cars. */
  setWeather(rain, wet, time) {
    CAR_FX.uRain.value = rain;
    CAR_FX.uWet.value = wet;
    CAR_FX.uTime.value = time % 1000;
  }

  allocWheels(n) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(this.free.length ? this.free.pop() : -1);
    for (const s of out) if (s >= 0) this.top = Math.max(this.top, s + 1);
    this.wheels.count = this.top;
    return out;
  }

  freeWheels(slots) {
    for (const s of slots) {
      if (s < 0) continue;
      this.wheels.setMatrixAt(s, this.zero);
      this.free.push(s);
    }
    this.wheels.instanceMatrix.needsUpdate = true;
  }

  setWheel(slot, m) {
    if (slot < 0) return;
    this.wheels.setMatrixAt(slot, m);
    this.wheels.instanceMatrix.needsUpdate = true;
  }

  hideWheel(slot) {
    if (slot < 0) return;
    this.wheels.setMatrixAt(slot, this.zero);
    this.wheels.instanceMatrix.needsUpdate = true;
  }
}

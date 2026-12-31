import { upgradedSpec } from './Upgrades.js';
import * as THREE from 'three';
import { show } from '../fx/Mirror.js';
import { PlateSet } from './Plates.js';
import { beamGeometry, hideNear } from '../world/Materials.js';
import { VEHICLES } from './VehicleCatalog.js';
import { leaveFine, takeFine } from './FineCars.js';
import { glassWithout, PANES } from './Shell.js';
import { peopleMaterial, peopleReady } from '../entities/People.js';
import { driverGeometry, driverLook } from './Riders.js';
import { getVehicleGeometry, addCarSurfaces, carGlassMaterial, CAR_FX, STEER_R, STEER_TILT } from './VehicleModels.js';
import { makeOBB, setOBB } from '../physics/Collision.js';
import { groundHeightAt, surfaceAt, FOREST } from '../world/CityLayout.js';
import { clamp, damp, lerp, wrapAngle } from '../core/math.js';
import { DRIVING as D, SURFACES, FOREST_LOOK } from '../config/tuning.js';

let NEXT_ID = 1;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _v = new THREE.Vector3();
const _gq = new THREE.Quaternion();
const _gz = new THREE.Vector3(0, 0, 1);
const _s = new THREE.Vector3();
/** Steering-wheel turn per unit of steering (about 45° at full lock: hands stay near ten to two). */
const WHEEL_TURN = 0.8;
/** Engine torque against engine speed (fraction of the redline): flat low down, a peak in the
 *  middle and a fall towards the limiter. Divided by its mean, so tuned accelerations hold. */
const torqueAt = (r) => (0.6 + 1.1 * r - r * r) / 0.85;

/**
 * A drivable vehicle. The same class is used by the player, traffic, police and racers:
 * drivers only set throttle / brake / steer / handbrake.
 */
const DOOR_SWING = 1.15; // rad, wide open

export class Vehicle {
  constructor(sys, model, color, opts = {}) {
    this.id = NEXT_ID++;
    this.sys = sys; // VehicleSystem (materials, wheels, glow)
    this.model = model;
    this.spec = VEHICLES[model];
    this.color = color || this.spec.colors[Math.floor(Math.random() * this.spec.colors.length)];
    this.geo = this.geometryFor(this.color);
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
    this.gas = 0; // pedals as the engine and brakes feel them (they answer with a short lag)
    this.brk = 0;
    this.spin = 0; // driven wheels breaking loose under power, 0..1
    this.lock = 0; // rear wheels locked by the handbrake, 0..1
    this.beta = 0; // drift angle, signed (nose left of the direction of travel is positive)
    this.course = 0; // direction of travel
    this.turn = 0; // how fast the direction of travel turns (rad/s)
    this.aLong = 0; // acceleration along the car, for the body motion
    this.aLat = 0;
    // Position at the previous physics step and the one drawn, blended between the last two
    // steps, so motion is even on screens that do not run at exactly 60 frames a second.
    this.px = this.rx = this.x;
    this.pz = this.rz = this.z;
    this.ph = this.rh = this.h;
    this.drift = 0; // 1 while a handbrake slide is being held on the throttle, fading to 0
    this.handbrake = false;
    this.horn = false;
    this.rpm = this.spec.engine.idle;
    this.gear = 1;
    this.engR = 0; // engine speed as a fraction of the redline
    this.shiftT = 0;
    this.shiftUp = false;
    // Road speed at the redline in each forward gear: short low gears, longer high ones.
    this.setGears();
    this.health = 1000;
    this.fuel = opts.fuel ?? 0.6 + Math.random() * 0.4;
    this.burning = 0;
    this.wrecked = false;
    this.driver = null; // 'player' | npc record
    this.ai = null;
    this.active = true;
    this.police = !!this.spec.police;
    this.siren = false;
    this.frail = 1; // share of the damage it takes (cars of a mission take less)
    this.lightsOn = false;
    // The front doors. open: how far (0..1); target: where the springs take it; held: a hand is on
    // it and moves it (null: nobody's).
    this.doorL = { open: 0, target: 0, held: null };
    this.doorR = { open: 0, target: 0, held: null };
    this.skin = this.geo; // the bodywork being drawn: plain, or finely modelled from close by
    this.pitch = 0;
    this.roll = 0;
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.pitchV = 0;
    this.rollV = 0;
    this.wheelSpin = 0; // front wheels
    this.wheelSpinR = 0; // rear wheels: they lock under the handbrake and spin up under power
    this.lastImpact = 0;
    this.panes = 0; // the windows shot out so far, one bit each (Shell.js)
    this.fixed = 0; // how often it was made good again
    this.persistent = !!opts.persistent;
    this.sleeping = false;
    this.wake = 0;
    this.settled = 0;
    this.box = makeOBB(this.x, this.z, this.halfWidth, this.halfLength, this.h, this.y, this.y + this.height, 'vehicle');
    this.box.data = this;
    this.buildVisual(opts.npcDriver);
  }

  /** The front door on a side: 1 the driver's, -1 the passenger's. */
  doorOn(side) {
    return side < 0 ? this.doorR : this.doorL;
  }

  /** Meshes for this model in a colour (motorcycles have their own builder). */
  geometryFor(color) {
    return getVehicleGeometry(this.model, color);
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
    // Seats, dashboard and the rest of the inside, for looking at from close by.
    if (this.geo.cabin) {
      this.cabinMesh = new THREE.Mesh(this.geo.cabin, M.paint);
      this.cabinMesh.receiveShadow = true;
      this.cabinMesh.visible = false;
      this.bodyGroup.add(this.cabinMesh);
    }
    this.driverIdx = Math.floor(Math.random() * 997);
    this.driverMesh = new THREE.Mesh(this.geo.driver, M.paint);
    this.driverMesh.visible = !!npcDriver;
    this.bodyGroup.add(this.driverMesh);
    this.npcVisible = !!npcDriver;
    this.syncDriver();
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
    // The passenger's door is the driver's in a mirror, with its window. It is only drawn while it is
    // open: shut, it is a part of the body (see skinOf in VehicleModels.js).
    this.doorPivotR = new THREE.Group();
    this.doorPivotR.position.set(-this.info.hinge[0], 0, this.info.hinge[1]);
    this.doorMeshR = new THREE.Mesh(this.geo.door, M.paint);
    this.doorMeshR.scale.x = -1;
    this.doorMeshR.castShadow = true;
    this.paneMesh = new THREE.Mesh(this.geo.pane, M.glass);
    this.paneMesh.renderOrder = 1;
    this.doorPivotR.add(this.doorMeshR, this.paneMesh);
    this.doorPivotR.visible = false;
    this.bodyGroup.add(this.doorPivotR);
    this.lightsMesh = new THREE.Mesh(this.geo.lights, M.lights);
    this.bodyGroup.add(this.lightsMesh);
    this.brakeMesh = new THREE.Mesh(this.geo.brake, M.brake);
    this.brakeMesh.visible = false;
    this.bodyGroup.add(this.brakeMesh);
    // The other lamps of the modelled cars: reversing lamp, turn signals (left, right), lit headlamps.
    this.signals = null;
    this.turn = 0; // 1 left, -1 right: which way the driver is signalling
    this.turnHeld = 0;
    if (this.geo.reverse) {
      this.signals = [['reverse', M.head, 1], ['blink', M.blink, 1], ['blink', M.blink, -1], ['glare', M.head, 1]].map(([k, mat, s]) => {
        const m = new THREE.Mesh(this.geo[k], mat);
        m.name = k;
        m.scale.x = s;
        m.visible = false;
        this.bodyGroup.add(m);
        return m;
      });
    }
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
    this.beam = new THREE.Mesh(this.sys.beamGeo, M.beams);
    this.beam.position.set(0, 0.68, this.info.front - 0.05);
    this.beam.visible = false;
    this.root.add(this.beam);
    this.wheelSet = this.sys.wheelSet(this.info.wheelKind);
    this.wheelSlots = this.wheelSet.alloc(4);
    for (const m of [this.bodyMesh, this.doorMesh, this.lightsMesh, this.brakeMesh, this.farMesh, this.glassMesh, this.doorMeshR, this.paneMesh]) if (m) show(m);
    this.sys.scene.add(this.root);
    this.syncVisual(0);
  }

  /** The traffic's driver: one of the town's people baked at this wheel. */
  syncDriver() {
    const real = this.geo.wheelAt && peopleReady();
    if (!this.npcVisible || !real || this.driverMesh.geometry.userData.real) return;
    this.driverMesh.geometry = driverGeometry(this.model, this.info, { at: this.geo.wheelAt, tilt: STEER_TILT, r: STEER_R }, this.driverIdx, !!this.geo.lightbarRed);
    this.driverMesh.material = peopleMaterial();
  }

  /** What the driver looks like (whoever gets out is the same person). */
  get riderLook() {
    return this.driverMesh.geometry.userData.real ? driverLook(this.model, this.driverIdx, !!this.geo.lightbarRed) : null;
  }

  setDriverVisible(v) {
    this.npcVisible = v;
    this.syncDriver();
    this.driverMesh.visible = v && this.near;
    this.farMesh.geometry = v ? this.geo.farDriver : this.geo.far;
  }

  /** New paint job (respray): swap to the geometry set of that colour. */
  /** Put the car somewhere else, standing still. */
  place(x, z, h) {
    this.x = this.px = this.rx = x;
    this.z = this.pz = this.rz = z;
    this.h = this.ph = this.rh = h;
    this.y = groundHeightAt(x, z);
    this.vx = this.vz = this.w = 0;
    this.speed = this.forward = this.drift = 0;
    this.syncBox();
  }

  setGears() {
    const nG = this.spec.engine.gears;
    this.gearTops = Array.from({ length: nG }, (_, i) => this.spec.maxSpeed * Math.pow((i + 1) / nG, 0.75));
  }

  /** Fit engine, brake and tyre upgrades ({ engine, brakes, tyres } levels, see Upgrades.js). */
  setUpgrades(levels) {
    this.spec = upgradedSpec(this.model, levels);
    this.setGears();
  }

  setPaint(color) {
    this.dropFine();
    this.color = color;
    this.geo = this.geometryFor(color);
    this.wear(this.geo);
    if (!this.driverMesh.geometry.userData.real) this.driverMesh.geometry = this.geo.driver;
    this.farMesh.geometry = this.npcVisible ? this.geo.farDriver : this.geo.far;
  }

  get bodyMaterialBurnt() {
    return this.bodyMesh.material === this.sys.mats.burnt;
  }

  /** Remember where the car is before a physics step, for blending what is drawn. */
  keepPose() {
    this.px = this.x;
    this.pz = this.z;
    this.ph = this.h;
  }

  /** Pose to draw: `a` of the way from the previous physics step to the latest one. */
  blendPose(a) {
    const dx = this.x - this.px;
    const dz = this.z - this.pz;
    if (this.sleeping || dx * dx + dz * dz > 9) {
      // At rest, or moved by a mission or respawn: no blending across the jump.
      this.keepPose();
      a = 1;
    }
    this.rx = this.px + (this.x - this.px) * a;
    this.rz = this.pz + (this.z - this.pz) * a;
    this.rh = this.ph + wrapAngle(this.h - this.ph) * a;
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
    let surf = SURFACES[this.surface || 'asphalt'] || SURFACES.asphalt;
    if (s.offroad) surf = this.offroad(surf, s.offroad);
    const vF0 = vF;
    const engineOn = !this.wrecked && this.fuel > 0;
    // Pedals: a short lag, so weight moves over instead of jumping.
    this.gas = damp(this.gas, engineOn ? this.throttle : 0, this.throttle > this.gas ? D.throttleRate : 14, dt);
    this.brk = damp(this.brk, this.brake, this.brake > this.brk ? D.brakeRate : 18, dt);
    if (this.gas < 0.004) this.gas = 0;
    if (this.brk < 0.004) this.brk = 0;
    const throttle = this.gas;
    const brake = this.brk;
    const wet = this.sys?.wetness || 0;
    const mu = surf.grip * (1 - D.wetGripLoss * wet); // tyre grip here and now

    let accel = 0;
    this.spin = 0;
    const top = s.maxSpeed * surf.speed;
    if (throttle > 0) {
      if (vF < -0.5) accel += s.brake * mu * throttle;
      else {
        // Full pull up to the "punch" speed, then the engine's power is the limit.
        const v = Math.max(0, vF);
        let pull = s.accel * throttle * Math.min(1, s.punch / Math.max(v, 0.1)) ** 0.8 * Math.max(0, 1 - (v / top) ** 3) * this.gearbox(vF, throttle, dt);
        // The driven tyres can only pass on so much: on wet or loose ground they spin.
        const hold = s.maxLat * mu * D.tractionShare;
        if (pull > hold) {
          this.spin = Math.min(1, (pull / hold - 1) * 2.5);
          pull = hold * (1 - 0.15 * this.spin);
        }
        accel += pull;
      }
    } else {
      this.gearbox(vF, 0, dt);
      if (vF > 1.5) accel -= D.engineBrake;
    }
    let braking = 0; // share of the tyre grip used by the brakes
    if (brake > 0) {
      if (vF > 0.5) {
        accel -= s.brake * mu * brake;
        braking = brake;
      } else if (engineOn) accel -= s.accel * 0.75 * brake * Math.max(0, 1 - Math.max(0, -vF) / s.maxReverse);
    }
    // Rolling resistance and aero drag.
    const resist = D.rolling + surf.drag + D.airDrag * vF * vF * (2000 / (s.dragMass || this.mass));
    if (Math.abs(vF) > 0.01) accel -= Math.sign(vF) * resist;
    if (this.handbrake) accel -= Math.sign(vF) * D.handbrakeDecel * mu;
    this.lock = damp(this.lock, this.handbrake && Math.abs(vF) > 0.3 ? 1 : 0, 14, dt);
    // Drift: the handbrake breaks the rear loose. Once it is let go the slide carries on while
    // the car is still sideways and the gas is down: the steering picks the angle (see below),
    // and lifting off or steering out of it brings the grip back.
    const beta = Math.atan2(vL, Math.max(vF, 0.5));
    if (this.handbrake && vF > D.driftMinSpeed) this.drift = 1;
    else if (this.drift > 0) {
      const hold = this.throttle > 0.4 && vF > 4 && Math.abs(beta) > 0.1;
      this.drift = Math.max(0, this.drift - dt * (hold ? D.driftHold : D.driftRelease));
    }
    const sliding = this.drift > 0 && Math.abs(vF) > 3;
    const dr = this.drift;
    // Tyres scrub speed in a corner, so lifting mid-turn settles the car (less so in a held
    // drift, where the throttle keeps the car moving sideways).
    accel -= Math.sign(vF) * Math.min(Math.abs(this.w) * Math.abs(vF) * 0.07, 3) * (1 - 0.6 * dr);
    // Uphill the car labours, downhill it runs (only out in the hills).
    if (this.x > FOREST.x0 && Math.abs(vF) > 1) accel += 9.8 * FOREST_LOOK.hillPull * Math.sin(this.pitch);
    const prevSign = Math.sign(vF);
    vF += accel * dt;
    // Do not let friction alone push the car backwards.
    if (this.throttle === 0 && (this.brake === 0 || prevSign > 0) && prevSign !== 0 && Math.sign(vF) !== prevSign) vF = 0;

    // Lateral grip, force-limited: less with the rear loose, on wet or loose ground, and while
    // the brakes use up part of the tyre (so braking in the middle of a bend runs wide).
    // Driving assist (player only, off in a slide): holds the car within what the tyres can do.
    const assist = this.assist && this.driver === 'player' && dr < 0.35;
    let grip = lerp(s.grip, this.handbrake ? s.driftGrip : s.driftGrip * 2, dr) * mu;
    let maxLat = s.maxLat * mu * (this.handbrake ? D.handbrakeLat : lerp(1, D.driftLat, dr));
    maxLat *= Math.sqrt(1 - (D.gripCircle * braking) ** 2);
    if (assist) {
      const slide = Math.min(1, Math.abs(vL) / 3);
      grip *= 1 + 0.6 * slide;
      maxLat *= D.assistLat + 0.2 * slide;
    }
    if (!assist && s.powerOversteer && throttle > 0.85 && Math.abs(this.steerCur) > 0.4 && vF > 7 && vF < 30) {
      grip *= 0.6;
      maxLat *= 0.8;
    }
    const v0 = Math.hypot(vF, vL);
    vL -= Math.sign(vL) * Math.min(Math.abs(vL), Math.min(Math.abs(vL) * grip, maxLat) * dt);
    if (sliding && !this.handbrake && throttle > 0.3) {
      // Held on the gas, a drift bends the car's path without bleeding all its speed.
      const v1 = Math.hypot(vF, vL);
      const k = v1 > 1 ? 1 + ((v0 - v1) / v1) * D.driftKeepSpeed * dr * throttle : 1;
      if (k > 1) {
        vF *= k;
        vL *= k;
      }
    }

    // Steering produces a target yaw rate, calmer at speed so small corrections stay small.
    const sp = Math.abs(vF);
    this.steerCur = damp(this.steerCur, this.steer, sliding ? 11 : 7.5 - Math.min(3.5, sp * 0.08), dt);
    const low = Math.min(1, sp / 4.5);
    const falloff = 1 / (1 + sp * (s.steerFalloff + (assist ? D.assistSteerFalloff : 0)));
    let targetW = -this.steerCur * s.turnRate * low * falloff * (vF >= -0.1 ? 1 : -1);
    // Tyres that cannot hold the line push wide instead of spinning the car on the spot.
    if (sp > 6 && !sliding) {
      const maxW = (maxLat * (assist ? 1.02 : 1.2)) / sp;
      targetW = clamp(targetW, -maxW, maxW);
    }
    // Stability control: when the tail steps out (beyond normal cornering slip), yaw the nose
    // toward the direction of travel so slides catch themselves instead of spinning.
    if (assist && vF > 5) {
      const over = Math.max(0, Math.abs(beta) - 0.07);
      targetW -= Math.sign(beta) * over * D.assistCatch * Math.min(1, sp / 10);
    }
    let authority = this.spinTimer > 0 ? 1.2 : assist ? 7 : 8;
    if (sliding && vF > 3) {
      // In a slide the arrows choose the drift angle: into the turn opens it, letting go holds
      // a moderate angle, steering out closes it. The car turns with its own path and settles on
      // that angle, so it neither snaps round nor straightens by surprise.
      let dir = Math.abs(beta) > 0.06 ? Math.sign(beta) : 0;
      if (!dir && Math.abs(this.steerCur) > 0.15) dir = -Math.sign(this.steerCur);
      const into = -this.steerCur * dir;
      const want = dir * (into >= 0 ? D.driftAngle + D.driftAngleSteer * into : D.driftAngle * Math.max(-0.2, 1 + 3 * into));
      const follow = dir ? clamp(this.turn + (want - beta) * D.driftFollow, -3, 3) : targetW;
      targetW = lerp(targetW, follow, Math.min(1, dr * 1.4));
      if (this.spinTimer <= 0) authority = 8;
    }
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
    this.beta = Math.atan2(vL, Math.max(vF, 0.5));
    this.slip = Math.atan2(Math.abs(vL), Math.abs(vF) + 0.5);
    // Direction of travel and how fast it turns (the car's real cornering).
    if (this.speed > 2) {
      const c = Math.atan2(this.vx, this.vz);
      this.turn = damp(this.turn, clamp(wrapAngle(c - this.course) / dt, -4, 4), 18, dt);
      this.course = c;
    } else {
      this.course = this.h;
      this.turn = 0;
    }
    this.aLong = damp(this.aLong, clamp((vF - vF0) / dt, -30, 30), 16, dt);
    this.aLat = this.turn * this.speed;
    this.syncBox();
  }

  /** Loose ground under knobbly tyres: part of what it costs comes back. */
  offroad(surf, k) {
    const o = this._surf || (this._surf = {});
    o.grip = surf.grip + (1 - surf.grip) * k;
    o.speed = surf.speed + (1 - surf.speed) * k;
    o.drag = surf.drag * (1 - k);
    return o;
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
        this.shiftT = D.shiftTime;
        this.shiftUp = true;
      } else if (g > 1 && v / tops[g - 2] < (throttle > 0.9 ? 0.8 : up - 0.22)) {
        g--;
        this.shiftT = D.shiftTime * 0.6;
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
    // On a hillside the car keeps up with the ground instead of sinking into the slope at speed.
    if (this.x > FOREST.x0) this.y += clamp(((gF - gB) / (fl * 2)) * this.forward * dt, -0.6, 0.6);
    this.y = damp(this.y, gy, 16, dt);
    this.pitch = damp(this.pitch, Math.atan2(gB - gF, fl * 2), 10, dt);
    this.roll = damp(this.roll, Math.atan2(gL - gR, wl * 2), 10, dt);
    // Body motion: the springs answer to braking, acceleration and cornering, with a little
    // overshoot, so the weight of the car shows.
    const bd = Math.min(dt, 1 / 30);
    const c2 = 2 * D.bodyDamping * Math.sqrt(D.bodyStiffness);
    const wantP = this.sleeping ? 0 : clamp(-this.aLong * s.pitch, -D.maxPitch, D.maxPitch);
    const wantR = this.sleeping ? 0 : clamp(this.aLat * s.roll, -D.maxRoll, D.maxRoll);
    this.pitchV += ((wantP - this.bodyPitch) * D.bodyStiffness - this.pitchV * c2) * bd;
    this.bodyPitch += this.pitchV * bd;
    this.rollV += ((wantR - this.bodyRoll) * D.bodyStiffness - this.rollV * c2) * bd;
    this.bodyRoll += this.rollV * bd;

    // Engine speed (for audio and the tachometer) follows the gearbox; it drops quickly on an
    // upshift and blips on a downshift. Gear and engine speed come from gearbox().
    const eng = s.engine;
    if (this.sleeping) this.engR = 0;
    const target = Math.max(eng.idle, eng.redline * this.engR);
    this.rpm = damp(this.rpm, this.wrecked || this.fuel <= 0 ? 0 : target, this.shiftT > 0 ? 16 : 10, dt);

    // Door animation.
    for (const d of [this.doorL, this.doorR]) d.open = d.held === null ? damp(d.open, d.target, 9, dt) : d.held;
    this.doorPivot.rotation.y = -this.doorL.open * DOOR_SWING;
    if (this.doorPivotR) {
      this.doorPivotR.rotation.y = this.doorR.open * DOOR_SWING;
      if (this.doorR.open > 0.004 !== this.doorPivotR.visible) this.showDoor();
    }

    // Lights.
    this.lightsOn = night > 0.35 || this.police;
    const braking = (this.brake > 0.1 && this.forward > 0.3) || (this.handbrake && !!this.driver);
    if (braking) {
      this.brakeMesh.visible = true;
      this.brakeMesh.material = this.sys.mats.brake;
    } else if (night > 0.35 && this.driver) {
      this.brakeMesh.visible = true;
      this.brakeMesh.material = this.sys.mats.tail;
    } else this.brakeMesh.visible = false;
    const lit = night > 0.3 && !!this.driver && !this.wrecked;
    this.pool.visible = lit;
    if (this.beam) this.beam.visible = lit && this.near && this.sys.beams;
    if (this.signals) this.syncSignals(dt, time, lit);
    if (this.barRed) {
      const on = this.siren && !this.wrecked;
      const ph = Math.floor(time * 6) % 2;
      this.barRed.material = on && ph ? this.sys.mats.redOn : this.sys.mats.redOff;
      this.barBlue.material = on && !ph ? this.sys.mats.blueOn : this.sys.mats.blueOff;
    }
    const roll = (this.forward / this.info.wheelR) * dt;
    this.wheelSpin += roll;
    this.wheelSpinR += roll * (1 - this.lock) + this.spin * 28 * dt;
    this.syncVisual(dt);
  }

  /** Reversing lamp, turn signals and headlamps, each by itself. */
  syncSignals(dt, time, lit) {
    const [reverse, left, right, glare] = this.signals;
    const alive = !!this.driver && !this.wrecked && this.near;
    // (In reverse from the moment it backs under its own power until it stops, or the other pedal is pressed.)
    if (this.forward > -0.15 || this.throttle > 0) this.backing = false;
    else if (this.forward < -0.3 && this.brake > 0) this.backing = true;
    reverse.visible = alive && !!this.backing;
    glare.visible = lit && this.near;
    // One signals while turning in at a corner, and a moment longer.
    const v = Math.abs(this.forward);
    const s = v > 0.8 && v < 11 && Math.abs(this.steerCur) > 0.45 ? Math.sign(-this.steerCur) : 0;
    if (s) this.turnHeld = 0.9;
    else this.turnHeld -= dt;
    if (s) this.turn = s;
    else if (this.turnHeld < 0) this.turn = 0;
    const on = alive && time % 0.7 < 0.38;
    left.visible = on && this.turn > 0;
    right.visible = on && this.turn < 0;
  }

  syncVisual() {
    this.root.position.set(this.rx, this.y, this.rz);
    _e.set(this.pitch, this.rh, this.roll, 'YXZ');
    this.root.quaternion.setFromEuler(_e);
    this.bodyGroup.rotation.set(this.bodyPitch, 0, this.bodyRoll);
    this.bodyGroup.position.y = 0;
    // NPC drivers' arms are part of their mesh, so only the player's wheel turns.
    if (this.steerMesh) this.steerMesh.rotation.z = this.driver === 'player' ? this.steerCur * WHEEL_TURN : 0;
    this.root.updateMatrixWorld();
    // Wheels (instanced).
    const info = this.info;
    // In a slide the front wheels point where the car is going (opposite lock).
    const steerA = lerp(this.steerCur * -0.45, clamp(this.steerCur * -0.12 - this.beta, -0.62, 0.62), Math.min(1, this.drift * 1.3));
    for (let i = 0; i < 4; i++) {
      const wd = info.wheels[i];
      const turned = info.oneFaced && wd.x < 0; // (the modelled wheels have an outer side)
      _e.set((wd.front ? this.wheelSpin : this.wheelSpinR) * (turned ? -1 : 1), (wd.front ? steerA : 0) + (turned ? Math.PI : 0), 0, 'YXZ');
      _q.setFromEuler(_e);
      _v.set(wd.x, info.wheelR, wd.z);
      _m.compose(_v, _q, _s.set(wd.w || info.wheelW, info.wheelR, info.wheelR));
      _m.premultiply(this.root.matrixWorld);
      this.setWheel(i, _m);
    }
    if (this.plateSlots) this.sys.plates.place(this.plateSlots, this.bodyGroup.matrixWorld);
  }

  setWheel(i, m) {
    if (this.nearSlots && this.nearSlots[i] >= 0) this.nearSet.setNear(this.nearSlots[i], m);
    else this.wheelSet.set(this.wheelSlots[i], m);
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
    const r = STEER_R;
    for (const [out, sd] of [[outL, 1], [outR, -1]]) {
      const ang = sd > 0 ? 0.22 : Math.PI - 0.22; // a little above the horizontal
      out.set(Math.cos(ang) * r, Math.sin(ang) * r, 0).applyQuaternion(_gq).applyQuaternion(_q);
      out.x += at[0];
      out.y += at[1];
      out.z += at[2];
    }
    _e.set(0, 0, 0, 'YXZ');
    return true;
  }

  /** How the steering wheel is tilted and turned (car frame; x to the left, z ahead). */
  wheelTurn(q) {
    _gq.setFromAxisAngle(_gz, this.driver === 'player' ? this.steerCur * WHEEL_TURN : 0);
    _e.set(STEER_TILT, 0, 0, 'XYZ');
    q.setFromEuler(_e).multiply(_gq);
    _e.set(0, 0, 0, 'YXZ');
    return q;
  }

  /** World position of a local point (x right is -x local here: local +x is the car's left side). */
  localToWorld(lx, ly, lz, out = new THREE.Vector3()) {
    return out.set(lx, ly, lz).applyMatrix4(this.root.matrixWorld);
  }

  /** World position of the handle of a front door: outside, or the pull on the inside. */
  doorHandle(inside, out, side = 1) {
    const len = this.info.doorLen;
    // (Room for the hand itself between the wrist and the door's skin.)
    out.set(side * (inside ? (side > 0 ? -0.12 : -0.3) : 0.03), this.info.yBase + (this.height - this.info.yBase) * 0.45, inside ? -len * 0.5 : -len + 0.14);
    return out.applyMatrix4((side < 0 ? this.doorPivotR : this.doorPivot).matrixWorld);
  }

  /** World position of the top edge of a front door, where a hand rests while getting in. */
  doorEdge(out, side = 1) {
    out.set(side * -0.02, this.info.door[3] + 0.03, -this.info.doorLen * 0.62);
    return out.applyMatrix4((side < 0 ? this.doorPivotR : this.doorPivot).matrixWorld);
  }

  /** Is a point (in the world) on the passenger's door while that is a part of the body? */
  onShutDoor(x, y, z) {
    const c = Math.cos(this.h);
    const s = Math.sin(this.h);
    const lx = (x - this.x) * c - (z - this.z) * s;
    const lz = (x - this.x) * s + (z - this.z) * c;
    const [dz0, dz1, dy0, dy1] = this.info.door;
    return !this.doorPivotR.visible && lx < -this.info.halfW * 0.7 && lz > dz0 && lz < dz1 && y - this.y > dy0 && y - this.y < dy1 + 0.1;
  }

  /** World position on the ground of a point given in the car's frame. */
  groundPoint(lx, lz, out) {
    const c = Math.cos(this.h);
    const s = Math.sin(this.h);
    out.x = this.x + lx * c + lz * s;
    out.z = this.z - lx * s + lz * c;
    return out;
  }

  doorStandPoint() {
    const [lx, lz] = this.info.doorStand;
    const c = Math.cos(this.h);
    const s = Math.sin(this.h);
    return { x: this.x + lx * c + lz * s, z: this.z - lx * s + lz * c };
  }

  damage(amount) {
    if (this.wrecked) return;
    this.health = Math.max(0, this.health - amount * this.frail);
    if (this.health < 120 && !this.burning) this.burning = 0.001;
  }

  /** A window (one of PANES) is shot out. False: it was gone already. */
  breakPane(k) {
    if (this.panes & (1 << k) || this.wrecked || this.bike) return false;
    this.panes |= 1 << k;
    this.showGlass();
    return true;
  }

  /** New windows. */
  fixGlass() {
    this.panes = 0;
    this.fixed++; // (and no more bullet holes)
    this.showGlass();
  }

  showGlass() {
    if (!this.geo.glass) return;
    this.glassMesh.geometry = glassWithout(this.doorPivotR.visible ? this.skin.glassOpen : this.skin.glass, this.panes);
    this.paneMesh.visible = !this.wrecked && !(this.panes & (1 << PANES.right));
    this.glassMesh.visible = this.near && !this.wrecked && this.panes !== PANES.all;
  }

  setWrecked() {
    this.wrecked = true;
    this.burning = 0;
    this.health = 0;
    this.siren = false;
    this.bodyMesh.material = this.sys.mats.burnt;
    this.doorMesh.material = this.sys.mats.burnt;
    this.doorMeshR.material = this.sys.mats.burnt;
    this.paneMesh.visible = false;
    this.farMesh.material = this.sys.mats.burnt;
    if (this.steerMesh) this.steerMesh.material = this.sys.mats.burnt;
    if (this.cabinMesh) this.cabinMesh.material = this.sys.mats.burnt;
    this.glassMesh.visible = false;
    this.setDriverVisible(false);
    this.throttle = 0;
  }

  setVisible(v) {
    this.root.visible = v;
    if (!v) {
      for (const s of this.wheelSlots) this.wheelSet.hide(s);
      if (this.nearSlots) for (const s of this.nearSlots) this.wheelSet.hideNear(s);
      if (this.plateSlots) this.sys.plates.hide(this.plateSlots);
    } else this.syncVisual();
  }

  /** From close by the finely modelled bodywork is drawn, once there is one (see FineCars.js). */
  setClose(close) {
    this.close = close;
    if (!close) return void (this.fine && (this.dropFine(), this.wear(this.geo)));
    if (this.fine || this.wrecked) return;
    this.fine = takeFine(this.model, this.color);
    if (this.fine) this.wear(this.fine);
  }

  dropFine() {
    if (this.fine) leaveFine(this.model, this.color);
    this.fine = null;
  }

  /** Put on a set of bodywork (geo, or the fine one). */
  wear(skin) {
    this.skin = skin;
    // (The two differ by a hair in where the skin of the door is.)
    const dx = skin.hingeX - this.info.hinge[0];
    this.doorMesh.geometry = this.doorMeshR.geometry = skin.door;
    this.doorMesh.position.x = dx;
    this.doorMeshR.position.x = -dx;
    this.paneMesh.geometry = skin.pane;
    this.paneMesh.position.x = -dx;
    this.lightsMesh.geometry = skin.lights;
    this.brakeMesh.geometry = skin.brake;
    if (this.signals) for (const m of this.signals) m.geometry = skin[m.name];
    if (this.info.oneFaced && this.nearSlots) {
      this.nearWheels(true);
      this.syncVisual();
    }
    this.showDoor();
  }

  /** The passenger's door: shut a part of the body, open a mesh of its own. */
  showDoor() {
    const open = this.doorR.open > 0.004;
    this.doorPivotR.visible = open && this.near;
    this.bodyMesh.geometry = this.doorPivotR.visible ? this.skin.bodyOpen : this.skin.body;
    this.showGlass();
  }

  /** Near: separate body, door, lights and driver. Far: one merged mesh, no shadow. */

  setDetail(near) {
    this.near = near;
    this.bodyMesh.visible = near;
    this.glassMesh.visible = near && !this.wrecked && this.panes !== PANES.all;
    this.doorMesh.visible = near;
    this.showDoor();
    this.lightsMesh.visible = near;
    if (this.steerPivot) this.steerPivot.visible = near;
    this.driverMesh.visible = near && this.npcVisible;
    this.farMesh.visible = !near;
    this.bodyMesh.castShadow = near;
    // Nearby cars use the detailed wheel mesh (its own compact slot range).
    this.nearWheels(near);
    if (this.root.visible) this.syncVisual();
  }

  /** Whether the furniture inside is drawn. */
  setCabin(on) {
    if (this.cabinMesh && this.cabinMesh.visible !== on) this.cabinMesh.visible = on;
  }

  nearWheels(near) {
    if (near && !this.plateSlots) this.plateSlots = this.sys.plates.alloc(this);
    else if (!near) this.freePlates();
    // (A modelled car has finer wheels to go with its finest body.)
    const set = this.fine && this.info.oneFaced ? this.sys.wheelSet(`${this.info.wheelKind}!`) : this.wheelSet;
    if (this.nearSlots && (!near || this.nearSet !== set)) {
      this.nearSet.freeNear(this.nearSlots);
      this.nearSlots = null;
    }
    if (near && !this.nearSlots) {
      this.nearSet = set;
      this.nearSlots = set.allocNear(this.wheelSlots.length);
      for (const s of this.wheelSlots) this.wheelSet.hide(s);
    }
  }

  freePlates() {
    if (this.plateSlots) this.sys.plates.free(this.plateSlots);
    this.plateSlots = null;
  }

  dispose() {
    this.dropFine();
    this.freePlates();
    this.sys.scene.remove(this.root);
    this.wheelSet.free(this.wheelSlots);
    if (this.nearSlots) this.nearSet.freeNear(this.nearSlots);
    this.nearSlots = null;
    this.active = false;
  }
}

/** Shared resources for all vehicles: materials, instanced wheels. */
export class VehicleSystem {
  constructor(scene, materials, quality, wheelGeos) {
    this.scene = scene;
    const reflect = quality.reflections;
    // Clear-coated metallic paint, tinted glass and chrome where reflections are on.
    const paint = reflect
      ? addCarSurfaces(
          quality.post
            ? new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.2 })
            : new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.3, envMapIntensity: 1.15 }),
          true,
        )
      : new THREE.MeshLambertMaterial({ vertexColors: true });
    // Shadows of the skin, not of the floor alone: that lies so near the street that they came out in stripes.
    paint.shadowSide = THREE.DoubleSide;
    this.mats = {
      paint,
      glass: carGlassMaterial(reflect),
      burnt: new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x2a2a2a }),
      lights: new THREE.MeshBasicMaterial({ vertexColors: true }),
      brake: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.2, 2.2, 2.2) }),
      tail: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(0.9, 0.9, 0.9) }),
      head: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.4, 2.4, 2.4) }),
      blink: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2, 2, 2), side: THREE.DoubleSide }),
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
    hideNear(this.mats.headPool, materials.poolFrom);
    this.mats.beams = materials.beams;
    this.beams = !!quality.beams;
    const cone = (x) => ({ x, y: 0, z: 0, r0: 0.1, r1: 1.7, len: 11, color: [0.95, 0.9, 0.78] });
    this.beamGeo = beamGeometry([cone(-0.62), cone(0.62)], false);
    const pg = new THREE.PlaneGeometry(7, 12);
    pg.rotateX(-Math.PI / 2);
    this.poolGeo = pg;
    this.wheelMat = reflect
      ? addCarSurfaces(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.4, envMapIntensity: 1.0 }))
      : new THREE.MeshLambertMaterial({ vertexColors: true });
    this.wheelGeos = wheelGeos;
    this.sets = {};
    this.plates = new PlateSet(scene);
  }

  /** Instanced wheels of one kind (alloy, steel, wire, ...), made when first needed. */
  wheelSet(kind) {
    return this.sets[kind] || (this.sets[kind] = new WheelSet(this.scene, this.wheelMat, ...this.wheelGeos[kind]));
  }

  setEnvMap(tex) {
    for (const m of [this.mats.paint, this.mats.glass, this.wheelMat]) {
      if (!m.isMeshStandardMaterial) continue;
      const first = !m.envMap;
      m.envMap = tex;
      if (first) m.needsUpdate = true;
    }
  }

  /** Lamp glass is grey by day and bright once the lights come on. */
  setNight(night) {
    CAR_FX.uNight.value = Math.min(1, Math.max(0, (night - 0.15) * 2));
    this.mats.lights.color.setScalar(0.62 + 0.5 * Math.min(1, Math.max(0, (night - 0.15) * 3)));
  }

  /** Rain falling now (0..1), how wet things are (0..1) and the clock, for water on the cars. */
  setWeather(rain, wet, time) {
    this.wetness = wet; // tyres have less grip on wet roads
    CAR_FX.uRain.value = rain;
    CAR_FX.uWet.value = wet;
    CAR_FX.uTime.value = time % 1000;
  }
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** One kind of wheel: an instanced mesh for distant vehicles and a detailed one for near ones. */
class WheelSet {
  constructor(scene, material, geoNear, geoFar) {
    this.capacity = 240;
    this.wheels = new THREE.InstancedMesh(geoFar, material, this.capacity);
    this.wheels.castShadow = false; // far cars only: the near ones have their own wheels below
    this.wheels.frustumCulled = false;
    for (let i = 0; i < this.capacity; i++) this.wheels.setMatrixAt(i, ZERO);
    this.wheels.count = 0;
    this.spare = [];
    for (let i = this.capacity - 1; i >= 0; i--) this.spare.push(i);
    this.top = 0;
    // Detailed wheels for vehicles within the detail distance; drawn count follows the used slots.
    this.nearCap = 64;
    this.near = new THREE.InstancedMesh(geoNear, material, this.nearCap);
    this.near.castShadow = true;
    this.near.frustumCulled = false;
    for (let i = 0; i < this.nearCap; i++) this.near.setMatrixAt(i, ZERO);
    this.near.count = 0;
    this.nearFree = [];
    for (let i = this.nearCap - 1; i >= 0; i--) this.nearFree.push(i);
    this.nearUsed = new Uint8Array(this.nearCap);
    show(this.wheels);
    show(this.near);
    scene.add(this.wheels, this.near);
  }

  alloc(n) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(this.spare.length ? this.spare.pop() : -1);
    for (const s of out) if (s >= 0) this.top = Math.max(this.top, s + 1);
    this.wheels.count = this.top;
    return out;
  }

  free(slots) {
    for (const s of slots) {
      if (s < 0) continue;
      this.wheels.setMatrixAt(s, ZERO);
      this.spare.push(s);
    }
    this.wheels.instanceMatrix.needsUpdate = true;
  }

  set(slot, m) {
    if (slot < 0) return;
    this.wheels.setMatrixAt(slot, m);
    this.wheels.instanceMatrix.needsUpdate = true;
  }

  hide(slot) {
    this.set(slot, ZERO);
  }

  allocNear(n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const s = this.nearFree.length ? this.nearFree.pop() : -1;
      if (s >= 0) this.nearUsed[s] = 1;
      out.push(s);
    }
    this.fit();
    return out;
  }

  freeNear(slots) {
    for (const s of slots) {
      if (s < 0) continue;
      this.near.setMatrixAt(s, ZERO);
      this.nearUsed[s] = 0;
      this.nearFree.push(s);
    }
    // Keep low slots handed out first so the drawn range stays compact.
    this.nearFree.sort((a, b) => b - a);
    this.near.instanceMatrix.needsUpdate = true;
    this.fit();
  }

  fit() {
    let c = this.nearCap;
    while (c > 0 && !this.nearUsed[c - 1]) c--;
    this.near.count = c;
  }

  setNear(slot, m) {
    if (slot < 0) return;
    this.near.setMatrixAt(slot, m);
    this.near.instanceMatrix.needsUpdate = true;
  }

  hideNear(slot) {
    this.setNear(slot, ZERO);
  }
}

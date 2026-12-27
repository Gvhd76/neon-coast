import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, wrapAngle } from '../core/math.js';
import { groundHeightAt } from '../world/CityLayout.js';
import { segmentVsObb } from '../physics/Collision.js';
import { B } from '../entities/CharacterModel.js';
import { CAMERA as C, FOOT } from '../config/tuning.js';
import { COVER, CROUCH } from '../config/weapons.js';

const _cm = new THREE.Matrix4();
const _cv = new THREE.Vector3();
const _cq = new THREE.Quaternion();
const _ce = new THREE.Euler(0, 0, 0, 'YXZ');
const TINY = new THREE.Vector3(0.001, 0.001, 0.001);
const ONE = new THREE.Vector3(1, 1, 1);

/**
 * Third-person camera: orbit on foot (drag to look, auto-follow when walking),
 * chase camera in vehicles (follows the velocity direction so drifts look great),
 * collision with buildings, speed-based FOV and impact shake. Also a menu orbit.
 */
export class CameraRig {
  constructor(camera, physics, settings) {
    this.camera = camera;
    this.physics = physics;
    this.settings = settings;
    this.yaw = Math.PI;
    this.pitch = C.footPitch;
    this.dist = C.foot;
    this.target = new THREE.Vector3();
    this.pos = new THREE.Vector3(0, 10, 10);
    this.lookOffset = 0;
    this.pitchOffset = 0;
    this.idle = 0;
    this.shakeAmt = 0;
    this.fov = 62;
    this.mode = 'foot';
    this.far = false;
    this.cockpit = false; // in-car view from the driver's seat (driving only)
    this.cockpitOn = false; // the cockpit view is showing this frame
    this.hiddenHead = null; // character whose head is hidden for the cockpit view
    this.menuT = 0;
    this.initialized = false;
    // Aim mode (over the shoulder / through a scope).
    this.aimMode = false;
    this.aimScope = false;
    this.aimFov = 50;
    this.aimYaw = 0;
    this.aimPitch = 0;
    this.aimHelp = null; // where the aim assist draws to (see CombatSystem.assist)
    this.aimManual = false; // the player dragged this frame
    this.aimBlend = 1;
    this.scopeIn = 0;
    this.recoilDebt = 0;
    this.blendT = 0; // smooth hand-over back to the orbit camera
    this.smoothPos = new THREE.Vector3();
    this.pull = 1; // share of the wanted distance left free by walls (eased)
    this.lag = 0; // the car gets away a little under power and closes in under braking
    this.off = new THREE.Vector3(); // eases the look-at point between the hero and a car
    this.subject = null;
    this.room = null; // indoors: { y0, y1, dist }, floor, ceiling and how far back one may go
    this.low = 0; // how far down the hero is (0..1, eased)
    this.shoulder = 1; // over which shoulder one looks (+1 right, -1 left, eased)
    this.over = C.footSide; // the same with the usual view past his shoulder (m)
    this.aside = 0; // how far the view moves over to see past the end of a cover
  }

  /** How far the view is raised above the horizon (rad). */
  get lookUp() {
    return this.aimMode ? this.aimPitch : 0.08 - this.pitch;
  }

  enterAim(scope, fov = 50) {
    if (!this.aimMode) {
      this.aimYaw = this.yaw;
      this.aimPitch = clamp(-this.pitch * 0.45 + 0.08, -0.6, 0.5);
      this.aimBlend = 0;
    }
    this.aimMode = true;
    this.aimScope = scope;
    this.aimFov = scope ? 13 : fov;
    this.recoilDebt = 0;
  }

  exitAim() {
    if (!this.aimMode) return;
    this.aimMode = false;
    this.aimHelp = null;
    this.yaw = this.aimYaw;
    this.pitch = clamp(C.footPitch - this.aimPitch * 0.8, -0.3, 1.15);
    this.idle = 0;
    this.blendT = 0.3;
    this.smoothPos.copy(this.camera.position);
  }

  /** Recoil: the view climbs and drifts a little, then mostly settles back. */
  kick(a) {
    this.aimPitch += a;
    this.aimYaw += (Math.random() - 0.5) * a * 0.6;
    this.recoilDebt += a * 0.7;
  }

  updateAim(dt, player, look, sens) {
    const ch = player.ch;
    const L = this.aimHelp;
    const zoom = (this.camera.fov / 62) * (L ? L.slow : 1);
    this.aimManual = Math.abs(look.x) + Math.abs(look.y) > 1.5;
    this.aimYaw = wrapAngle(this.aimYaw - look.x * 0.0048 * sens * zoom);
    this.aimPitch = clamp(this.aimPitch - look.y * 0.0042 * sens * zoom, -1.05, 1.25);
    const hs = ch.look?.height || 1;
    const ex = ch.x;
    const ey = ch.visY + 1.56 * hs - this.low * CROUCH.camera;
    const ez = ch.z;
    if (L) {
      // (Never against the thumb: while it drags, only the target's own movement is followed.)
      this.aimYaw = wrapAngle(this.aimYaw + L.turn * dt);
      if (!this.aimManual) {
        this.aimYaw = dampAngle(this.aimYaw, L.yaw, L.pull, dt);
        if (L.pitch !== null) this.aimPitch = damp(this.aimPitch, L.pitch, L.pull, dt);
      }
    }
    if (this.recoilDebt > 0) {
      const r = this.recoilDebt * Math.min(1, dt * 6);
      this.aimPitch -= r;
      this.recoilDebt -= r;
    }
    this.yaw = this.aimYaw;
    this.scopeIn = this.aimScope ? Math.min(1, this.scopeIn + dt * 6) : 0;
    const cp = Math.cos(this.aimPitch);
    const fx = Math.sin(this.aimYaw) * cp;
    const fy = Math.sin(this.aimPitch);
    const fz = Math.cos(this.aimYaw) * cp;
    const rx = -Math.cos(this.aimYaw);
    const rz = Math.sin(this.aimYaw);
    let px;
    let py;
    let pz;
    if (this.aimScope && this.scopeIn > 0.5) {
      px = ex + fx * 0.25;
      py = ey + 0.04 + fy * 0.25;
      pz = ez + fz * 0.25;
    } else {
      const back = 1.75;
      const side = 0.55 * this.shoulder;
      px = ex + rx * side - fx * back;
      py = ey + 0.14 - fy * back * 0.8;
      pz = ez + rz * side - fz * back;
      // Pull in against walls (from just over the shoulder).
      const sx = ex + rx * 0.3 * this.shoulder;
      const sz = ez + rz * 0.3 * this.shoulder;
      const t = this.physics.raycast(sx, ey, sz, px, py, pz, 1.4);
      if (t < 1) {
        const k = Math.max(0.05, t - 0.12);
        px = sx + (px - sx) * k;
        py = ey + (py - ey) * k;
        pz = sz + (pz - sz) * k;
      }
      py = Math.max(py, groundHeightAt(px, pz) + 0.3);
    }
    this.aimBlend = Math.min(1, this.aimBlend + dt * 5);
    if (this.aimBlend < 1) {
      const k = 1 - Math.exp(-18 * dt);
      this.pos.x = lerp(this.pos.x, px, k);
      this.pos.y = lerp(this.pos.y, py, k);
      this.pos.z = lerp(this.pos.z, pz, k);
    } else this.pos.set(px, py, pz);
    if (this.shakeAmt > 0.001) {
      const sh = this.shakeAmt * (this.aimScope ? 0.03 : 0.12);
      this.pos.x += (Math.random() - 0.5) * sh;
      this.pos.y += (Math.random() - 0.5) * sh;
      this.shakeAmt = damp(this.shakeAmt, 0, 8, dt);
    }
    this.target.set(ex, ey, ez);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.pos.x + fx * 20, this.pos.y + fy * 20, this.pos.z + fz * 20);
    this.fov = damp(this.fov, this.aimScope && this.scopeIn > 0.5 ? this.aimFov : this.aimScope ? 40 : this.aimFov, 12, dt);
    if (Math.abs(this.camera.fov - this.fov) > 0.05) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  shake(a) {
    this.shakeAmt = Math.min(1.2, this.shakeAmt + a);
  }

  snapBehind(heading) {
    this.yaw = heading;
    this.lookOffset = 0;
    this.initialized = false;
  }

  /**
   * Camera button. Driving: close chase -> far chase -> driver's seat -> close chase.
   * On foot and on a motorcycle: close / far.
   */
  toggleFar(bike = false) {
    if (this.mode === 'vehicle' && !bike) {
      if (this.cockpit) this.cockpit = false;
      else if (this.far) {
        this.far = false;
        this.cockpit = true;
      } else this.far = true;
    } else this.far = !this.far;
    this.settings.set('cameraFar', this.far);
    this.settings.set('cameraCockpit', this.cockpit);
  }

  /** Hide (or restore) a character's head: the camera sits inside it in the cockpit view. */
  hideHead(ch) {
    // (The mesh can be rebuilt while hidden: a new outfit or model detail.)
    if (this.hiddenHead === ch && (!ch || this.hiddenMesh === ch.mesh)) return;
    if (this.hiddenHead) this.hiddenHead.mesh.skeleton.bones[B.head].scale.copy(ONE);
    this.hiddenHead = ch;
    this.hiddenMesh = ch ? ch.mesh : null;
    if (ch) ch.mesh.skeleton.bones[B.head].scale.copy(TINY);
  }

  /**
   * Driver's-seat view: at the hero's eyes, looking out through the windscreen, moving with the
   * body as it pitches and rolls. Drag to look around; the view settles back ahead when idle.
   */
  updateCockpit(dt, player, v, look, sens, manual) {
    this.mode = 'vehicle';
    this.cockpitOn = true;
    const ch = player.ch;
    this.lookOffset = clamp(this.lookOffset - look.x * 0.006 * sens, -2.4, 2.4);
    this.pitchOffset = clamp(this.pitchOffset + look.y * 0.004 * sens, -0.45, 0.6);
    if (this.idle > 1.2) {
      this.lookOffset = damp(this.lookOffset, 0, 3, dt);
      this.pitchOffset = damp(this.pitchOffset, 0, 3, dt);
    }
    // Head position in the seat frame (both matrices from the same, last, render), then through
    // this frame's car transform so the view never lags behind a fast car.
    const head = ch.mesh.skeleton.bones[B.head];
    _cm.copy(ch.group.matrixWorld).invert().multiply(head.matrixWorld);
    _cv.setFromMatrixPosition(_cm);
    if (!(_cv.y > 0.3 && _cv.y < 2)) _cv.set(0, 0.62, 0.02); // not rendered yet
    const hs = ch.look?.height || 1;
    const [sx, sy, sz] = v.info.seat;
    _cv.x += sx;
    // (A little ahead of the eyes and below them: more of the road, less of the roof lining.)
    _cv.y += sy + 0.005 * hs;
    _cv.z += sz + 0.12 * hs;
    v.bodyGroup.updateMatrixWorld();
    _cv.applyMatrix4(v.bodyGroup.matrixWorld);
    this.pos.copy(_cv);
    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt * 0.05;
      this.pos.x += (Math.random() - 0.5) * s;
      this.pos.y += (Math.random() - 0.5) * s;
      this.pos.z += (Math.random() - 0.5) * s;
      this.shakeAmt = damp(this.shakeAmt, 0, 6, dt);
    }
    // Look a little into the turn, as drivers do.
    this.turnLook = damp(this.turnLook || 0, -v.steerCur * 0.16 * clamp(v.speed / 8, 0, 1), 4, dt);
    v.bodyGroup.getWorldQuaternion(_cq);
    _ce.set(-0.15 - this.pitchOffset, Math.PI + this.lookOffset + this.turnLook, 0, 'YXZ');
    this.camera.quaternion.copy(_cq).multiply(new THREE.Quaternion().setFromEuler(_ce));
    this.camera.position.copy(this.pos);
    this.yaw = wrapAngle(v.h + this.lookOffset);
    this.target.copy(this.pos);
    this.dist = 0.5;
    this.initialized = false; // the chase view snaps in place when it comes back
    this.blendT = 0;
    this.fov = damp(this.fov, 70 + clamp(v.speed * 0.22, 0, 12), 3, dt);
    if (Math.abs(this.camera.fov - this.fov) > 0.05) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
    void manual;
  }

  /**
   * Share (0..1) of the way from the look-at point to the wanted camera position that is clear
   * of walls for the whole near plane, not just the line down the middle.
   */
  freeShare(dx, dy, dz, reach) {
    const T = this.target;
    const h = Math.hypot(dx, dz) || 1;
    const sx = (-dz / h) * C.wallMargin;
    const sz = (dx / h) * C.wallMargin;
    let t = 1;
    // Cast a little beyond the camera, so it stops short of the wall.
    const ext = 1 + C.wallMargin / reach;
    for (let k = -1; k <= 1; k++) {
      // The side rays fan out from the subject: a wall right beside it does not count.
      const hit = this.physics.raycast(T.x, T.y, T.z, T.x + dx * ext + sx * k, T.y + dy * ext, T.z + dz * ext + sz * k, 1.4);
      if (hit < 1) t = Math.min(t, hit * ext - C.wallMargin / reach);
    }
    return clamp(t, 0.06, 1);
  }

  updateMenu(dt, center) {
    this.menuT += dt;
    const a = this.menuT * 0.045 + 0.8;
    const r = 85;
    this.pos.set(center.x + Math.cos(a) * r, 34 + Math.sin(this.menuT * 0.1) * 6, center.z + Math.sin(a) * r);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(center.x, 10, center.z);
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
    this.initialized = false;
  }

  /** Follows the hero down into a crouch, and changes shoulders at the ends of a cover. */
  stance(dt, player) {
    const s = player.ch.animState;
    const foot = player.state === 'foot';
    const { hide } = player;
    this.low = damp(this.low, foot ? s.crouch : 0, 7, dt);
    this.shoulder = damp(this.shoulder, foot && hide.on ? hide.shoulder : 1, COVER.shoulder, dt);
    this.aside = damp(this.aside, foot && hide.on && !this.aimMode ? hide.shoulder * 0.42 : 0, 4, dt);
  }

  update(dt, player, input) {
    const sens = this.settings.get('sensitivity');
    const look = input.consumeLook();
    this.stance(dt, player);
    if (this.aimMode && player.state === 'foot') {
      this.updateAim(dt, player, look, sens);
      return;
    }
    this.aimManual = false;
    const v = player.driving || (player.state === 'enter' && player.phase !== 'approach' ? player.target : null) || (player.state === 'exit' ? player.vehicle : null);
    const manual = Math.abs(look.x) + Math.abs(look.y) > 0.5;
    this.idle = manual ? 0 : this.idle + dt;
    const inSeat = this.cockpit && player.state === 'drive' && v && v.steerPivot && !v.wrecked;
    this.hideHead(inSeat ? player.ch : null);
    // The seat view needs a close near plane (roof lining and pillars are a few cm away).
    const near = inSeat ? 0.06 : 0.3;
    if (this.camera.near !== near) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
    if (inSeat) {
      this.updateCockpit(dt, player, v, look, sens, manual);
      return;
    }
    if (this.cockpitOn) {
      // Leaving the seat view: start the chase view behind the car.
      this.cockpitOn = false;
      this.lookOffset = 0;
      this.pitchOffset = 0;
    }
    let tx;
    let ty;
    let tz;
    let desiredFov = C.fovFoot;
    if (v) {
      this.mode = 'vehicle';
      this.lookOffset = wrapAngle(this.lookOffset - look.x * 0.006 * sens);
      this.pitchOffset = clamp(this.pitchOffset + look.y * 0.004 * sens, -0.15, 0.6);
      if (this.idle > 1.2) {
        this.lookOffset = dampAngle(this.lookOffset, 0, 3, dt);
        this.pitchOffset = damp(this.pitchOffset, 0, 3, dt);
      }
      const sp = v.speed;
      let base = v.h;
      // Follow the direction of travel (most of the way), so drifts are seen from the side.
      if (v.forward > 3) base = v.h + wrapAngle(Math.atan2(v.vx, v.vz) - v.h) * 0.8 * clamp((v.forward - 3) / 4, 0, 1);
      this.yaw = this.initialized ? dampAngle(this.yaw, base + this.lookOffset, manual ? 12 : C.yawFollow, dt) : base;
      const far = this.far;
      // Low, close chase view (the far view sits higher and further back).
      const len = v.bike ? 2.7 : v.info.L; // (a rider is taller than the machine is long)
      const tall = v.bike ? 1.5 : v.height;
      const baseDist = far ? (len * 0.95 + 3.6) * 1.5 : len * 0.72 + 2.5;
      this.lag = damp(this.lag, clamp(v.aLong * C.accelBack, -0.45, 0.55), 3.5, dt);
      this.dist = damp(this.dist, baseDist + sp * C.speedBack * (far ? 1.6 : 1), 3, dt);
      this.pitch = damp(this.pitch, (far ? 0.3 : 0.13) + this.pitchOffset, 5, dt);
      tx = v.rx;
      ty = v.y + tall * (far ? 0.75 : 0.62) + (far ? 0.55 : 0.42);
      tz = v.rz;
      const fk = clamp(sp / C.fovSpeedAt, 0, 1);
      desiredFov = C.fovDrive + C.fovSpeed * fk * (1.35 - 0.35 * fk);
    } else {
      this.mode = 'foot';
      this.yaw = wrapAngle(this.yaw - look.x * 0.006 * sens);
      this.pitch = clamp(this.pitch + look.y * 0.0045 * sens, -0.3, 1.15);
      const ch = player.ch;
      const moving = ch.horizontalSpeed > 1.2;
      // (Behind cover the view stays put, so that left on the stick stays left.)
      if (moving && this.idle > 1.4 && !player.hide.on && !player.hide.run) this.yaw = dampAngle(this.yaw, ch.heading, 1.3, dt);
      const run = clamp((ch.horizontalSpeed - 3) / (FOOT.sprint - 3), 0, 1);
      this.dist = damp(this.dist, this.room ? this.room.dist : (this.far ? C.footFar : C.foot) + C.footRun * run, 4, dt);
      // Past his shoulder, so that he does not stand in front of where he is going. (Behind cover:
      // moved over to the side one would look round.)
      const side = C.footSide * clamp(this.camera.aspect / 1.4, 0.25, 1); // (less on a phone held upright)
      const over = clamp(this.aside + (player.hide.on ? 0 : side), -0.45, 0.45);
      this.over = damp(this.over, player.state === 'foot' ? over : 0, 5, dt);
      tx = ch.x - Math.cos(this.yaw) * this.over;
      ty = ch.visY + C.footHeight - this.low * CROUCH.camera;
      tz = ch.z + Math.sin(this.yaw) * this.over;
      if (player.state === 'dead' || player.state === 'busted') {
        this.yaw += dt * 0.25;
        this.dist = damp(this.dist, 7.5, 1.5, dt);
        this.pitch = damp(this.pitch, 0.55, 1.5, dt);
      }
    }
    const subject = v || player;
    // A jump to somewhere else (respawn, garage, test): cut there instead of flying through walls.
    if (this.initialized && Math.hypot(this.target.x - tx, this.target.z - tz) > 7) {
      this.initialized = false;
      this.blendT = 0;
    }
    if (!this.initialized) {
      this.target.set(tx, ty, tz);
      this.off.set(0, 0, 0);
      this.subject = subject;
      this.pull = 1;
      this.lag = 0;
    } else if (v) {
      // Locked to the car, so it sits rock steady on screen; getting in or out eases across.
      if (this.subject !== subject) this.off.set(this.target.x - tx, 0, this.target.z - tz);
      this.off.multiplyScalar(Math.exp(-5 * dt));
      this.target.x = tx + this.off.x;
      this.target.y = damp(this.target.y, ty, 10, dt);
      this.target.z = tz + this.off.z;
    } else {
      this.target.x = damp(this.target.x, tx, 18, dt);
      this.target.y = damp(this.target.y, ty, 10, dt);
      this.target.z = damp(this.target.z, tz, 18, dt);
    }
    this.subject = subject;
    const cp = Math.cos(this.pitch);
    const reach = this.dist + (v ? this.lag : 0);
    let dx = -Math.sin(this.yaw) * cp * reach;
    let dz = -Math.cos(this.yaw) * cp * reach;
    let dy = Math.sin(this.pitch) * reach;
    // Pull in when a building is in the way: at once when needed, easing out again afterwards.
    const free = this.freeShare(dx, dy, dz, reach);
    if (!this.initialized || free < this.pull) this.pull = free;
    else this.pull = Math.min(free, damp(this.pull, 1, C.wallEaseOut, dt) + 0.02 * dt);
    this.initialized = true;
    dx *= this.pull;
    dy *= this.pull;
    dz *= this.pull;
    this.pos.set(this.target.x + dx, this.target.y + dy, this.target.z + dz);
    // Cars between the player and the camera: lift the camera over their roofs instead of
    // clipping through the bodywork.
    let lift = 0;
    for (const o of this.physics.vehicles) {
      if (o === v || !o.active || Math.abs(o.x - this.target.x) > 12 || Math.abs(o.z - this.target.z) > 12) continue;
      const tHit = segmentVsObb(this.target.x, this.target.z, dx, dz, o.box, 0.35);
      if (tHit <= 1) lift = Math.max(lift, o.y + o.height + 0.45);
    }
    this.lift = damp(this.lift || 0, lift, lift > (this.lift || 0) ? 14 : 3, dt);
    if (this.pos.y < this.lift) this.pos.y = this.lift;
    const gy = groundHeightAt(this.pos.x, this.pos.z) + 0.35;
    if (this.pos.y < gy) this.pos.y = gy;
    if (this.room && !v) this.pos.y = clamp(this.pos.y, this.room.y0 + 0.3, this.room.y1 - 0.25);
    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt * 0.35;
      this.pos.x += (Math.random() - 0.5) * s;
      this.pos.y += (Math.random() - 0.5) * s;
      this.pos.z += (Math.random() - 0.5) * s;
      this.shakeAmt = damp(this.shakeAmt, 0, 6, dt);
    }
    if (this.blendT > 0) {
      this.blendT -= dt;
      this.smoothPos.lerp(this.pos, 1 - Math.exp(-14 * dt));
      if (this.blendT <= 0) this.smoothPos.copy(this.pos);
      this.camera.position.copy(this.smoothPos);
    } else this.camera.position.copy(this.pos);
    this.camera.lookAt(this.target.x, this.target.y + (v ? 0.2 : 0), this.target.z);
    this.fov = damp(this.fov, desiredFov, 3, dt);
    if (Math.abs(this.camera.fov - this.fov) > 0.05) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }
}

import { show } from '../fx/Mirror.js';
import * as THREE from 'three';
import { applyLook, createCharacterMesh, lodAt } from './CharacterModel.js';
import { showVest, showPack } from './HeroModel.js';
import { vestSize } from './HeroClothes.js';
import { CharacterAnimator } from './CharacterAnimator.js';
import { clamp, damp, wrapAngle } from '../core/math.js';
import { groundHeightAt } from '../world/CityLayout.js';
import { holdWeapon, wearGuns, showWorn } from '../combat/Weapons.js';
import { makeFall } from './Falls.js';
import { WOUND } from '../config/weapons.js';

/** Somebody indoors stands on other floors than the map's: (x, z, y) -> height, or null. */
let floorHook = null;
export const setFloorHook = (fn) => (floorHook = fn);

/** The physics world, for what lies on the map: steps and platforms under the feet. */
let footing = null;
export const setFooting = (physics) => (footing = physics);

/** Where the picture is taken from: people far from it are drawn with less detail. */
let viewer = null;
export const setViewer = (p) => (viewer = p);

/** How thick the clothes over the chest are, with the vest and the straps of the backpack (m). */
const padding = (ch) => [0.003, 0.007, 0.018][ch.mesh.userData.hero ? vestSize(ch.look) : 2] + (ch.vest ? 0.032 : 0) + (ch.pack ? 0.006 : 0);

/** A physical humanoid (player, pedestrian or police officer). */
export class Character {
  constructor(scene, look, opts = {}) {
    this.scene = scene;
    this.look = look;
    this.mesh = createCharacterMesh(look, opts.lod || 0);
    this.castShadow = !!opts.shadow;
    this.setCaster(this.mesh);
    this.group = new THREE.Group();
    this.group.userData.person = this; // (for the shade under the feet, fx/Under.js)
    this.group.add(this.mesh);
    scene.add(this.group);
    this.anim = new CharacterAnimator(this.mesh);
    this.anim.bulk = look.build || 1;
    this.anim.groundAt = this.groundAt;
    this.anim.owner = this;
    this.anim.pad = padding(this);
    this.x = opts.x || 0;
    this.z = opts.z || 0;
    this.y = groundHeightAt(this.x, this.z);
    this.visY = this.y;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.heading = opts.heading || 0;
    this.radius = 0.32;
    this.height = 1.8;
    this.grounded = true;
    this.floor = this.y;
    this.blocked = false;
    this.ignoreVehicle = null;
    this.animState = { mode: 'locomotion', speed: 0, vy: 0, t: 0, steer: 0, spin: 0, turn: 0, aim: 0, aimAt: null, aimDir: 0, aimYaw: 0, pitch: 0, reload: -1, recoil: 0, wall: 0, shells: 0, trigger: false, limp: 0, limpSide: 1, fall: null, crouch: 0, crouchTo: 0, tuck: 0, tuckTo: 0, cover: 0, coverTo: 0, lean: 0, tip: 0, tipTo: 0, leanTo: 0, blindAt: null };
    this.legT = 0; // seconds of limping left
    this.armT = 0; // ... and of a shaky aim
    this.mag = null; // rounds left before they have to load (people of the game)
    this.loadT = 0; // ... and seconds of loading left
    this.loadLen = 1;
    this.attached = null; // vehicle when seated
    this.downOffset = 0;
  }

  /**
   * Ground height under a point of the character's own frame (body units, feet at 0), for the
   * foot IK: curbs, steps and slopes under each foot.
   */
  groundAt = (lx, lz) => {
    const k = this.mesh.scale.x || 1;
    const h = this.heading;
    const c = Math.cos(h);
    const sn = Math.sin(h);
    const wx = this.x + (lx * c + lz * sn) * k;
    const wz = this.z + (-lx * sn + lz * c) * k;
    const g = groundHeightAt(wx, wz);
    return ((floorHook?.(wx, wz, this.y) ?? footing?.footing(wx, wz, this.y, g) ?? g) - this.visY) / k;
  };

  get horizontalSpeed() {
    return Math.hypot(this.vx, this.vz);
  }

  /** Share of the usual speed they can walk or run at. */
  get pace() {
    return this.legT > 0 ? WOUND.pace : 1;
  }

  /** A bullet in the leg (side +1: the left one). */
  lame(seconds, side) {
    this.legT = Math.max(this.legT, seconds);
    this.animState.limpSide = side || 1;
  }

  /** A bullet in the arm. */
  sore(seconds) {
    this.armT = Math.max(this.armT, seconds);
  }

  /** Shot dead: goes down on the spot. (dx, dz): the way of the bullet; at: { zone, side }. */
  fall(dx, dz, at) {
    const c = Math.cos(this.heading);
    const sn = Math.sin(this.heading);
    const F = makeFall(at?.zone || 'chest', at?.side || 0, dx * c - dz * sn, dx * sn + dz * c);
    this.animState.fall = F;
    this.animState.duck = 0;
    this.loadT = 0;
    const f = F.kind === 'back' || F.kind === 'front' ? 1.5 : 0.7;
    this.vx = this.vx * 0.5 + dx * f;
    this.vz = this.vz * 0.5 + dz * f;
  }

  teleport(x, z, heading = this.heading, y = null) {
    this.x = x;
    this.z = z;
    this.y = y ?? groundHeightAt(x, z);
    this.visY = this.y;
    this.vx = this.vy = this.vz = 0;
    this.heading = heading;
    this.legT = this.armT = this.loadT = 0;
    this.mag = null;
    this.animState.reload = -1;
  }

  animate(dt) {
    // The upper body leads: how far the aim (animState.aimAt) is from where the feet point.
    const s = this.animState;
    // (A new target is swung to, not jumped to.)
    const most = 15 * dt;
    if (!s.aim) s.aimDir = this.heading;
    const to = s.aimAt === null ? this.heading : s.aimAt;
    s.aimDir += clamp(wrapAngle(to - s.aimDir), -most, most);
    s.pitch += clamp((s.aimPitch || 0) - s.pitch, -most, most);
    s.aimYaw = clamp(wrapAngle(s.aimDir - this.heading), -1, 1);
    if (this.loadT > 0) {
      // Loading (the player's own is run by the combat code).
      this.loadT -= dt;
      s.reload = this.loadT > 0 ? clamp(1 - this.loadT / this.loadLen, 0, 0.999) : -1;
      if (this.loadT <= 0) this.mag = null;
    }
    this.legT = Math.max(0, this.legT - dt);
    // Crouching, well down behind something, the gun held close, leaning out of cover: whoever wants
    // it says so every frame.
    for (const [k, to, w] of LOW) {
      s[k] = damp(s[k], s[to], w, dt);
      if (Math.abs(s[k] - s[to]) < 0.002) s[k] = s[to];
      s[to] = 0;
    }
    s.limp = damp(s.limp, this.legT > 0 ? 1 : 0, 6, dt);
    if (this.armT > 0) {
      // The gun wavers.
      this.armT -= dt;
      const k = Math.min(1, this.armT);
      s.pitch += Math.sin(this.armT * 9.3) * 0.5 * dt * k;
      s.aimYaw += Math.sin(this.armT * 7.1) * 0.05 * k;
    }
    this.anim.update(dt, s);
  }

  /** The hero's shadow comes from a coarser body on the same bones. */
  setCaster(mesh) {
    const body = mesh.userData.shadowBody;
    mesh.castShadow = this.castShadow && !body;
    if (body) body.castShadow = this.castShadow;
    show(mesh);
  }

  /** New clothes: rebuild the mesh and its rig, keeping the weapon in hand and the pose state. */
  setLook(look) {
    const old = this.mesh;
    const weaponId = this.weaponId;
    const visible = this.weaponMesh ? this.weaponMesh.visible : true;
    if (this.weaponMesh) this.weaponMesh.parent?.remove(this.weaponMesh);
    this.weaponMesh = null;
    this.weaponId = null;
    this.look = look;
    const mesh = createCharacterMesh(look, old.userData.lod || 0);
    this.setCaster(mesh);
    mesh.visible = old.visible;
    this.group.remove(old);
    // (The hero model keeps a few recent outfits cached and disposes them itself.)
    if (!old.userData.keepGeometry) old.geometry.dispose();
    old.skeleton?.dispose?.();
    this.group.add(mesh);
    this.mesh = mesh;
    if (this.vest) showVest(mesh, look, true);
    if (this.pack) showPack(mesh, look, true, !!this.vest);
    const anim = new CharacterAnimator(mesh);
    anim.bulk = look.build || 1;
    anim.footstep = this.anim.footstep;
    anim.groundAt = this.groundAt;
    anim.owner = this;
    anim.phase01 = this.anim.phase01;
    anim.lite = this.anim.lite;
    this.anim = anim;
    anim.pad = padding(this);
    if (this.worn) wearGuns(this, this.worn.key.split(',').filter(Boolean), this.worn.seen);
    if (weaponId) {
      holdWeapon(this, weaponId);
      if (this.weaponMesh) this.weaponMesh.visible = visible;
    }
    showWorn(this);
  }

  /** The bulletproof vest over the clothes. */
  wearVest(on) {
    this.vest = on;
    showVest(this.mesh, this.look, on);
    this.anim.pad = padding(this);
    if (this.pack) showPack(this.mesh, this.look, true, on);
  }

  /** The backpack over all of it. */
  wearPack(on) {
    if (!!this.pack === on) return;
    this.pack = on;
    showPack(this.mesh, this.look, on, !!this.vest);
    this.anim.pad = padding(this);
    if (this.worn) wearGuns(this, this.worn.key.split(',').filter(Boolean), this.worn.seen); // (they hang elsewhere now)
  }

  /** Copies the physics state to the visual (smoothing small steps such as curbs). */
  sync(dt) {
    // (Passers-by see to it themselves: PedSystem.js.)
    if (viewer && this.mesh.userData.real && !this.ped && !this.lodFixed) {
      const was = this.mesh.userData.lod;
      const lod = lodAt(Math.hypot(viewer.x - this.x, viewer.z - this.z), was);
      if (lod !== was) applyLook(this.mesh, this.look, lod);
    }
    if (this.attached) return;
    this.visY = this.y - this.visY > 0.5 || this.visY - this.y > 0.6 ? this.y : damp(this.visY, this.y, 22, dt);
    const lying = this.animState.mode === 'down' || this.animState.mode === 'dead';
    this.downOffset = damp(this.downOffset, lying ? this.animState.fall?.lift ?? 0.14 : 0, 8, dt);
    this.group.position.set(this.x, this.visY + this.downOffset, this.z);
    this.group.quaternion.setFromAxisAngle(UP, this.heading);
  }

  /** Seat the character in a vehicle (visual only). */
  attachTo(vehicle, local) {
    this.attached = vehicle;
    this.seatLocal = local;
  }

  detach() {
    this.attached = null;
  }

  syncSeat(vehicle, lx, ly, lz) {
    const p = vehicle.localToWorld(lx, ly, lz, TMP);
    this.group.position.copy(p);
    this.group.quaternion.copy(vehicle.root.quaternion);
    this.x = p.x;
    this.z = p.z;
    this.y = p.y;
  }

  setVisible(v) {
    this.group.visible = v;
  }

  dispose() {
    this.scene.remove(this.group);
    this.mesh.skeleton.dispose?.();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const LOW = [['crouch', 'crouchTo', 9], ['tuck', 'tuckTo', 9], ['cover', 'coverTo', 10], ['lean', 'leanTo', 9], ['tip', 'tipTo', 9]];
const TMP = new THREE.Vector3();

import * as THREE from 'three';
import { GUNS, HAND } from '../config/weapons.js';
import { gunModel } from './guns/models.js';
import { gunMaterial, setGunEnvMap } from './guns/GunKit.js';
import { WORN } from '../entities/GunHold.js';

/**
 * Weapon catalog: the numbers of config/weapons.js plus what the code needs to know about each.
 * Every weapon fires while its button is held, `rate` seconds between shots. Guns are hitscan.
 * `cls` picks the carry and aim poses: 'pistol' (one hand, two-handed aim) or 'rifle' (long guns,
 * shouldered to aim). `scope` guns aim through a scope.
 */
const gun = (id, more) => ({ id, kind: 'gun', cls: 'rifle', hands: 2, pellets: 1, ...GUNS[id], rate: 1 / GUNS[id].perSecond, ...more });

export const WEAPONS = {
  fist: { id: 'fist', kind: 'melee', hands: 0, ...HAND.fist },
  bat: { id: 'bat', kind: 'melee', hands: 1, ...HAND.bat },
  pistol: gun('pistol', { cls: 'pistol', hands: 1 }),
  revolver: gun('revolver', { cls: 'pistol', hands: 1 }),
  smg: gun('smg', { auto: true }),
  shotgun: gun('shotgun'),
  rifle: gun('rifle', { auto: true }),
  sniper: gun('sniper', { scope: true }),
  ak: gun('ak', { auto: true }),
  rpg: gun('rpg'),
};

export const ORDER = ['fist', 'bat', 'pistol', 'revolver', 'smg', 'shotgun', 'rifle', 'ak', 'sniper', 'rpg'];

/** Names from saves made before v1.24. */
export const weaponId = (id) => (id === 'm4' ? 'rifle' : id);

export { gunMaterial as weaponMaterial, setGunEnvMap as setWeaponEnvMap, gunModel as weaponModel };

/**
 * Mesh of a weapon in its gun frame (null for fists). Moving parts are named children at their
 * pivots (some hang off another part); `userData.parts` lists them, `userData.model` describes it.
 */
export function createWeaponMesh(id, lite = false) {
  const model = gunModel(id, lite);
  if (!model) return null;
  const mat = gunMaterial();
  const parts = {};
  for (const [name, P] of Object.entries(model.parts)) {
    const m = new THREE.Mesh(P.geo, mat);
    m.castShadow = false;
    m.name = name === 'body' ? `weapon-${id}` : name;
    parts[name] = m;
    if (name === 'body') continue;
    const at = P.parent ? model.parts[P.parent].pivot : [0, 0, 0];
    m.position.set(P.pivot[0] - at[0], P.pivot[1] - at[1], P.pivot[2] - at[2]);
    m.userData.rest = m.position.clone();
  }
  // (A part may be listed before the one it hangs off.)
  for (const [name, P] of Object.entries(model.parts)) if (name !== 'body') parts[P.parent].add(parts[name]);
  // What only shows while loading.
  if (parts.round) parts.round.visible = false;
  if (model.loader) parts.mag.visible = false;
  parts.body.userData.parts = parts;
  parts.body.userData.model = model;
  return parts.body;
}

/** A weapon lying in the world, on its side (spins around +y). */
export function createPickupMesh(id) {
  const m = createWeaponMesh(id);
  if (!m) return null;
  const g = new THREE.Group();
  m.rotation.z = Math.PI / 2;
  const s = WEAPONS[id].cls === 'rifle' ? 1.05 : 1.4;
  m.scale.setScalar(s);
  m.position.z = -0.12 * s;
  g.add(m);
  return g;
}

// Muzzle flash: crossed additive cards (side views) and a star (front view), shown for a frame
// or two after each shot.
let FLASH = null;
function flashParts() {
  if (FLASH) return FLASH;
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 64;
  const x = cv.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,250,225,1)');
  g.addColorStop(0.25, 'rgba(255,205,110,0.9)');
  g.addColorStop(0.6, 'rgba(255,120,30,0.35)');
  g.addColorStop(1, 'rgba(255,90,20,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(2.4, 2.0, 1.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
  const geos = [];
  for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    const p = new THREE.PlaneGeometry(0.07, 0.24);
    p.rotateX(Math.PI / 2);
    p.rotateZ(a);
    p.translate(0, 0, 0.1);
    geos.push(p);
  }
  const front = new THREE.CircleGeometry(0.06, 7);
  geos.push(front);
  let n = 0;
  for (const p of geos) n += (p.index ? p.toNonIndexed() : p).attributes.position.count;
  const pos = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  let o = 0;
  for (const p0 of geos) {
    const p = p0.index ? p0.toNonIndexed() : p0;
    pos.set(p.attributes.position.array, o * 3);
    uv.set(p.attributes.uv.array, o * 2);
    o += p.attributes.position.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeBoundingSphere();
  FLASH = { geo, mat };
  return FLASH;
}

/**
 * Puts a weapon in a character's hands (or removes it). The model hangs off `ch.weaponMesh`, a
 * pivot the animator keeps in place, with the hands on it (GunHold.js). The gun held before goes
 * back to where it is worn, if they wear it (see wearGuns).
 */
export function holdWeapon(ch, id) {
  if (ch.weaponId === id) return;
  ch.weaponId = id;
  ch.weaponMesh = null;
  // (The full model is for whoever the camera follows; the others get the plain one.)
  const m = createWeaponMesh(id, !ch.mesh.userData.hero);
  if (!m) return ch.anim.setWeapon(null, null, null);
  const pivot = new THREE.Group();
  pivot.name = 'weapon-pivot';
  pivot.add(m);
  const { parts, model } = m.userData;
  if (WEAPONS[id].kind === 'gun') {
    const F = flashParts();
    const fl = new THREE.Mesh(F.geo, F.mat);
    fl.position.fromArray(model.points.muzzle);
    fl.visible = false;
    fl.frustumCulled = false;
    fl.renderOrder = 3;
    m.add(fl);
    parts.flash = fl;
  }
  ch.weaponMesh = pivot;
  ch.anim.setWeapon(pivot, WEAPONS[id], model, parts);
}

// ------------------------------------------------------------------ guns that are not in the hand
const whole = {};
/** The plain model of a gun in one piece, for wearing it (one draw call). */
function wornGeometry(id) {
  if (whole[id]) return whole[id];
  const model = gunModel(id, true);
  const geo = new THREE.BufferGeometry();
  const list = Object.entries(model.parts).filter(([name]) => name !== 'round' && !(model.loader && name === 'mag'));
  for (const [key, size] of [['position', 3], ['normal', 3], ['color', 3], ['aMat', 4]]) {
    const out = [];
    for (const [name, P] of list) {
      const a = P.geo.attributes[key].array;
      for (let i = 0; i < a.length; i++) out.push(key === 'position' && name !== 'body' ? a[i] + P.pivot[i % 3] : a[i]);
    }
    geo.setAttribute(key, new THREE.Float32BufferAttribute(out, size));
  }
  geo.computeBoundingSphere();
  return (whole[id] = geo);
}

/**
 * The guns somebody wears: a pistol on the right hip (a second one on the left), long guns slung
 * on the back, at most two of each. `ids`: the guns they own. `seen` false: nothing hangs on them
 * (the player: only the gun in the hand is shown), they only know where the hand goes for each.
 */
export function wearGuns(ch, ids, seen = true) {
  const key = ids.join();
  const pack = !!ch.pack && !!ch.mesh.userData.pack;
  if (ch.worn?.key === key && ch.worn.mesh === ch.mesh && ch.worn.pack === pack) return;
  for (const g of ch.worn?.list || []) g.obj.parent?.remove(g.obj);
  const slots = { pistol: ['hipR', 'hipL'], rifle: pack ? ['packR', 'packL'] : ['backR', 'backL'] };
  const list = [];
  ch.anim.packed = !seen;
  if (!seen) {
    ch.worn = { key, list, mesh: ch.mesh, pack, seen };
    ch.anim.wornAt = (id) => WORN[slots[WEAPONS[id].cls]?.[0]] || null;
    return;
  }
  for (const id of ids) {
    const w = WEAPONS[id];
    const slot = w.kind === 'gun' && slots[w.cls].shift();
    if (!slot) continue;
    const W = WORN[slot];
    const obj = new THREE.Mesh(wornGeometry(id), gunMaterial());
    obj.name = 'worn-' + id;
    obj.position.copy(W.p);
    obj.quaternion.copy(W.q);
    ch.mesh.skeleton.bones[W.bone].add(obj);
    list.push({ id, W, obj });
  }
  ch.worn = { key, list, mesh: ch.mesh, pack, seen };
  ch.anim.wornAt = (id) => ch.worn.list.find((g) => g.id === id)?.W || null;
}

/** Draws the gun, or puts it back where it is worn (at once if nobody is near enough to see). */
export function showGun(ch, on) {
  const m = ch.weaponMesh;
  if (!m) return;
  const gun = ch.anim.gun;
  if (on) {
    if (gun?.away) {
      gun.away = false;
      gun.stashT = undefined;
    }
    m.visible = true;
  } else if (gun && m.visible && ch.anim.wornAt?.(ch.weaponId) && !ch.anim.lite) gun.away = true;
  else m.visible = false;
}

/** Shows the worn guns that are not in the hand (or on their way to or from it). */
export function showWorn(ch, on = true) {
  if (!ch.worn) return;
  const out = ch.weaponMesh?.visible ? ch.weaponId : null;
  const back = ch.anim.stow?.w.id;
  for (const g of ch.worn.list) g.obj.visible = on && g.id !== out && g.id !== back;
}

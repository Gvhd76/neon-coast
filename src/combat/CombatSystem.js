import * as THREE from 'three';
import { WEAPONS, ORDER, holdWeapon, wearGuns, showWorn, createPickupMesh, weaponId } from './Weapons.js';
import { segmentVsCircle, segmentVsObb, pointInCollider } from '../physics/Collision.js';
import { Covers } from './Cover.js';
import { shellCast } from '../vehicles/Shell.js';
import { rayBody, zoneCentre } from './Hitboxes.js';
import { RNG, clamp, wrapAngle, formatMoney } from '../core/math.js';
import { t, num, addStrings } from '../core/i18n.js';
import { ICONS } from '../ui/icons.js';
import { MeshBuilder } from '../world/MeshBuilder.js';
import { Ejecta } from '../fx/Ejecta.js';
import { Tracers } from '../fx/Tracers.js';
import { MuzzleFlash } from '../fx/MuzzleFlash.js';
import { Impacts } from './Impacts.js';
import { Rockets } from './Rockets.js';
import { gunPicture } from '../ui/GunPictures.js';
import { MELEE, VEST, PRICES } from '../config/tuning.js';
import { HOLD, ZONES, HEAD, SPREAD, WOUND, NPC_FIRE, BLAST, COVER, CROUCH, NPC_COVER, ASSIST, SIGHTS, FLASH, falloff, speedSpread } from '../config/weapons.js';
import { GUN_NAMES, SHOPS } from '../config/names.js';
import { SERVICES, WEAPON_SPOTS, VEST_SPOTS, groundHeightAt, waterDepthAt, onRoad } from '../world/CityLayout.js';

addStrings('en', {
  w_fist: 'Fists',
  w_bat: 'Baseball bat',
  w_pistol: 'Negin pistol',
  w_revolver: 'Sohreh revolver',
  w_smg: 'Zanbur SMG',
  w_shotgun: 'Gorz shotgun',
  w_rifle: 'Kavir rifle',
  w_sniper: 'Ofogh sniper rifle',
  w_ak: 'Kalash',
  w_rpg: 'RPG',
  headshot: 'Headshot!',
  gunShop: SHOPS.arms,
  gunShopOpen: 'Gun shop',
  gunShopDesc: 'Weapons and ammo. Buying a weapon includes a box of ammo.',
  buy: 'Buy',
  ammo: 'Ammo',
  owned: 'Owned',
  ammoFull: 'Ammo full',
  close: 'Close',
  gotWeapon: 'Picked up: {w}',
  gotAmmo: '{w} ammo +{n}',
  noAmmo: 'Out of ammo',
  bought: 'Bought: {w}',
  weaponsTaken: 'The police took your guns',
  vest: 'Bulletproof vest',
  vestOn: 'You are wearing a bulletproof vest',
  vestGone: 'Your vest is shot to pieces!',
  vestFull: 'Good as new',
  vestDesc: 'Stops {n}% of every bullet to the chest and belly',
  damage: 'Damage',
  fireRate: 'Rate',
  rangeL: 'Range',
});
addStrings('fa', {
  w_fist: 'مشت',
  w_bat: 'چوب بیسبال',
  ...Object.fromEntries(Object.entries(GUN_NAMES).map(([id, n]) => ['w_' + id, n])),
  headshot: 'شلیک به سر!',
  gunShop: SHOPS.arms,
  gunShopOpen: 'فروشگاه اسلحه',
  gunShopDesc: 'اسلحه و مهمات. هر اسلحه با یک جعبه فشنگ فروخته می‌شود.',
  buy: 'خرید',
  ammo: 'فشنگ',
  owned: 'داری',
  ammoFull: 'فشنگ پر است',
  close: 'بستن',
  gotWeapon: 'برداشتی: {w}',
  gotAmmo: 'فشنگ {w} +{n}',
  noAmmo: 'فشنگ تمام شد',
  bought: 'خریدی: {w}',
  weaponsTaken: 'پلیس اسلحه‌هایت را گرفت',
  vest: 'جلیقه‌ی ضدگلوله',
  vestOn: 'جلیقه‌ی ضدگلوله پوشیدی',
  vestGone: 'جلیقه‌ات از کار افتاد!',
  vestFull: 'سالم است',
  vestDesc: '{n}٪ از ضرب گلوله به سینه و شکم را می‌گیرد',
  damage: 'قدرت',
  fireRate: 'سرعت',
  rangeL: 'برد',
});

const SPOT_RESPAWN = 120;
const DROP_LIFE = 45;
const _dir = new THREE.Vector3();
const _mz = new THREE.Vector3();

/** A vest lying about: the plate carrier in small, with its pouches. */
let VEST_GEO = null;
function vestMesh() {
  if (!VEST_GEO) {
    const b = new MeshBuilder();
    const c = (h) => new THREE.Color(h);
    const [cloth, dark, strap] = [c('#2c3440'), c('#1c222b'), c('#46505e')];
    for (const s of [-1, 1]) {
      b.box(0, 0, s * 0.11, 0.42, 0.44, 0.07, cloth);
      b.box(0, 0.12, s * 0.15, 0.3, 0.1, 0.02, strap);
      for (const x of [-0.14, 0.14]) b.box(x, 0.27, s * 0.07, 0.07, 0.14, 0.05, dark);
      b.box(s * 0.2, -0.08, 0, 0.05, 0.16, 0.2, dark);
    }
    for (const x of [-0.12, 0, 0.12]) b.box(x, -0.1, 0.165, 0.1, 0.17, 0.05, dark);
    for (const x of [-0.14, 0.14]) b.box(x, 0.34, 0, 0.07, 0.04, 0.18, dark);
    VEST_GEO = b.build();
  }
  return new THREE.Mesh(VEST_GEO, (vestMesh.mat ??= new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#1b3a5c', emissiveIntensity: 0.35 })));
}

/**
 * Weapons and fighting. The player carries fists plus any weapons found or bought, cycles them
 * from the HUD, and attacks with one button: melee combos up close, hitscan guns with auto-aim
 * (the target nearest the centre of the camera view, threats first). Shots hit people, cars
 * and walls; officers and gang members fire back through the same code. Also runs the pickups
 * (dropped cash, weapons, ammo, weapons lying around town) and the gun shop.
 */
export class CombatSystem {
  constructor(game) {
    this.game = game;
    game.combat = this;
    // Spent cases, shotgun hulls and dropped magazines.
    this.ejecta = new Ejecta(game.scene, game.settings.preset, () => game.audio);
    this.prevReloadU = -1;
    this.rng = new RNG(31337);
    this.actorsBuf = [];
    this.pickups = [];
    this.target = null;
    this.cool = 0;
    this.reloadT = 0;
    this.reloadLen = 1;
    this.shells = 0;
    this.aimT = 0;
    this.recoil = 0;
    this.combo = 0;
    this.comboT = 0;
    this.atkT = -1;
    this.atkName = null;
    this.move = null; // the strike being thrown (MELEE.moves)
    this.blocking = false; // the guard is up
    this.fightT = 0; // how much longer the button for it is there
    this.queued = false;
    this.impact = null;
    this.gunfireT = 0;
    this.emptyT = 0;
    // Aiming (player): toggled with the aim button, locks on to a target, free aim by dragging.
    this.aiming = false;
    this.aimToggle = false;
    this.aimScope = false;
    this.help = null; // whom the aim assist draws towards
    this.helpYaw = 0; // where they were seen last (heading from the camera)
    this.openT = 0; // the gun has just come up: more help for a moment
    this.lingerT = 0; // the thumb has just left the fire button
    this.crossActor = null;
    this.aimPt = null;
    this.mark = { kind: '', t: 0, n: 0 }; // the last hit of the player: 'hit', 'head' or 'kill'
    this.hitAt = null; // the bullet being dealt with: { x, y, z, zone, side, head }
    this.tick = 0;
    this.covers = new Covers(game);
    this.blind = false; // the player holds just the gun out of the cover
    this.clock = 0;
    this.glass = []; // the windows on the way of the last bullet: { t, v, pane }
    this.resetArsenal();
    this.tracers = new Tracers(game.scene);
    this.muzzle = new MuzzleFlash(game.scene);
    this.impacts = new Impacts(game);
    this.rockets = new Rockets(game);
    this.buildMarker(game.scene);
    this.buildPickupAssets();
    this.spots = WEAPON_SPOTS.map((s, i) => {
      const [x, z] = this.freeSpot(s.x, s.z);
      return { id: i, x, z, weapon: s.weapon, respawnT: 0, pickup: null };
    });
    for (const s of VEST_SPOTS) {
      const [x, z] = this.freeSpot(s.x, s.z);
      this.spots.push({ id: this.spots.length, x, z, vest: true, respawnT: 0, pickup: null });
    }
    game.bus.on('vest-gone', () => game.hud.toast(t('vestGone'), 'bad', 1800));
    game.bus.on('player-busted', () => {
      game.player.setArmor(0);
      if (this.hasGuns()) {
        for (const id of ORDER) if (WEAPONS[id].kind === 'gun') this.owned.delete(id);
        this.select('fist');
        game.hud.toast(t('weaponsTaken'), 'bad', 2600);
      }
    });
  }

  // ------------------------------------------------------------------ arsenal
  resetArsenal() {
    this.owned = new Set(['fist']);
    this.ammo = {};
    this.clip = {};
    for (const id of ORDER) {
      this.ammo[id] = 0;
      this.clip[id] = 0;
    }
    this.cur = 'fist';
    this.reloadT = 0;
    if (this.game.player) {
      holdWeapon(this.game.player.ch, null);
      wearGuns(this.game.player.ch, [], false);
    }
    this.game.touch?.setWeapon('melee');
  }

  /** True while the player holds a gun (not fists or a bat). */
  armed() {
    return WEAPONS[this.cur]?.kind === 'gun';
  }

  hasGuns() {
    return ORDER.some((id) => WEAPONS[id].kind === 'gun' && this.owned.has(id));
  }

  total(id) {
    return this.ammo[id] + this.clip[id];
  }

  /** Adds ammunition (capped); returns how much was actually added. */
  addAmmo(id, n) {
    const w = WEAPONS[id];
    if (w.kind !== 'gun') return 0;
    const before = this.total(id);
    const after = Math.min(w.maxAmmo, before + n);
    this.ammo[id] = after - this.clip[id];
    if (this.clip[id] === 0) this.fillClip(id);
    return after - before;
  }

  /** Fresh rounds into the gun: as many as go in, or `most`. */
  fillClip(id, most = Infinity) {
    const w = WEAPONS[id];
    const take = Math.min(w.clip - this.clip[id], this.ammo[id], most);
    this.clip[id] += take;
    this.ammo[id] -= take;
  }

  give(id, ammo = WEAPONS[id].start || 0, select = true) {
    const isNew = !this.owned.has(id);
    this.owned.add(id);
    if (WEAPONS[id].kind === 'gun') this.addAmmo(id, ammo);
    if (isNew && select) this.select(id);
    return isNew;
  }

  select(id) {
    if (!this.owned.has(id)) return;
    const ch = this.game.player.ch;
    const last = this.cur;
    this.cur = id;
    this.reloadT = 0;
    holdWeapon(ch, id);
    // (Nobody shoots before the gun is out.)
    const gun = ch.anim.gun;
    this.cool = Math.max(this.cool, last === id ? 0 : 0.15, gun ? HOLD.draw - gun.drawT : 0);
    this.game.touch?.setWeapon(WEAPONS[id].kind);
    this.game.audio?.play('reload');
  }

  /** Next weapon that can be used (skips guns without ammo). */
  cycle() {
    const n = ORDER.length;
    let i = ORDER.indexOf(this.cur);
    for (let k = 1; k <= n; k++) {
      const id = ORDER[(i + k) % n];
      if (!this.owned.has(id)) continue;
      if (WEAPONS[id].kind === 'gun' && this.total(id) <= 0) continue;
      this.select(id);
      return;
    }
  }

  get weapon() {
    return WEAPONS[this.cur];
  }

  // ------------------------------------------------------------------ visuals
  buildMarker(scene) {
    const geo = new THREE.ConeGeometry(0.13, 0.26, 4).rotateX(Math.PI);
    const mat = new THREE.MeshBasicMaterial({ color: '#ff3d8b', transparent: true, opacity: 0.9, depthTest: false, fog: false });
    this.marker = new THREE.Mesh(geo, mat);
    this.marker.renderOrder = 10;
    this.marker.visible = false;
    scene.add(this.marker);
  }

  buildPickupAssets() {
    const ringGeo = new THREE.RingGeometry(0.45, 0.7, 20).rotateX(-Math.PI / 2);
    this.ringMats = {
      cash: new THREE.MeshBasicMaterial({ color: '#59ff8a', transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }),
      weapon: new THREE.MeshBasicMaterial({ color: '#ff3d8b', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
      vest: new THREE.MeshBasicMaterial({ color: '#4aa8ff', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
      ammo: new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }),
    };
    this.ringGeo = ringGeo;
    this.cashGeo = new THREE.BoxGeometry(0.34, 0.14, 0.2);
    this.cashMat = new THREE.MeshLambertMaterial({ color: '#4fd16b', emissive: '#1f7a35', emissiveIntensity: 0.6 });
    this.ammoGeo = new THREE.BoxGeometry(0.3, 0.2, 0.22);
    this.ammoMat = new THREE.MeshLambertMaterial({ color: '#5b5f3a', emissive: '#3a3a10', emissiveIntensity: 0.4 });
  }

  // ------------------------------------------------------------------ pickups
  /** type: 'cash' | 'weapon' | 'ammo' | 'vest'. */
  dropPickup(type, x, z, data = {}) {
    const g = this.game;
    const grp = new THREE.Group();
    let item;
    if (type === 'cash') item = new THREE.Mesh(this.cashGeo, this.cashMat);
    else if (type === 'vest') item = vestMesh();
    else if (type === 'ammo') item = new THREE.Mesh(this.ammoGeo, this.ammoMat);
    else item = createPickupMesh(data.weapon) || new THREE.Mesh(this.ammoGeo, this.ammoMat);
    item.position.y = 0.55;
    const ring = new THREE.Mesh(this.ringGeo, this.ringMats[type]);
    ring.position.y = 0.04;
    grp.add(item, ring);
    const y = groundHeightAt(x, z);
    grp.position.set(x, y, z);
    g.scene.add(grp);
    const pk = { type, x, y, z, grp, item, life: data.life ?? DROP_LIFE, amount: data.amount || 0, weapon: data.weapon || null, spot: data.spot || null, phase: this.rng.next() * 6 };
    this.pickups.push(pk);
    return pk;
  }

  removePickup(pk) {
    const i = this.pickups.indexOf(pk);
    if (i >= 0) this.pickups.splice(i, 1);
    this.game.scene.remove(pk.grp);
    if (pk.spot) {
      pk.spot.pickup = null;
      pk.spot.respawnT = pk.spot.vest ? VEST.respawn : SPOT_RESPAWN;
    }
  }

  collect(pk) {
    const g = this.game;
    if (pk.type === 'cash') {
      g.addMoney(pk.amount, 'pickup');
      g.hud.toast(`+${formatMoney(pk.amount)}`, 'money', 1200);
      g.fx?.burst('cash', pk.x, pk.y + 0.6, pk.z, 10);
      g.audio?.play('cash');
    } else if (pk.type === 'vest') {
      if (g.player.armor >= VEST.max) return false;
      g.player.setArmor(VEST.max);
      g.hud.toast(t('vestOn'), 'good', 1800);
      g.audio?.play('pickup');
    } else {
      const id = pk.weapon;
      const w = WEAPONS[id];
      const had = this.owned.has(id);
      if (pk.type === 'ammo' && !had) return false;
      if (had && w.kind === 'gun' && this.total(id) >= w.maxAmmo) return false;
      if (had && w.kind === 'melee') return false;
      const n = pk.amount || w.ammoPack || 0;
      if (!had) {
        this.give(id, n);
        g.hud.toast(t('gotWeapon', { w: t('w_' + id) }), 'good', 1800);
      } else {
        const added = this.addAmmo(id, n);
        g.hud.toast(t('gotAmmo', { w: t('w_' + id), n: added }), '', 1400);
      }
      g.audio?.play('pickup');
    }
    this.removePickup(pk);
    return true;
  }

  updatePickups(dt) {
    const g = this.game;
    const p = g.player;
    const time = g.world.time;
    for (const s of this.spots) {
      if (s.pickup) continue;
      s.respawnT -= dt;
      if (s.respawnT > 0) continue;
      if (s.vest) s.pickup = this.dropPickup('vest', s.x, s.z, { life: Infinity, spot: s });
      else s.pickup = this.dropPickup('weapon', s.x, s.z, { weapon: s.weapon, amount: WEAPONS[s.weapon].start || 0, life: Infinity, spot: s });
    }
    const onFoot = p.state === 'foot';
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.life -= dt;
      if (pk.life <= 0) {
        this.removePickup(pk);
        continue;
      }
      const d = Math.hypot(pk.x - p.x, pk.z - p.z);
      pk.grp.visible = d < 80 && (pk.life > 5 || Math.sin(time * 18) > 0);
      if (!pk.grp.visible) continue;
      pk.item.rotation.y = time * 2 + pk.phase;
      pk.item.position.y = 0.55 + Math.sin(time * 2.6 + pk.phase) * 0.08;
      const reach = onFoot ? 1.3 : pk.type === 'cash' && p.driving ? 3 : 0;
      if (d < reach && p.alive) this.collect(pk);
    }
  }

  freeSpot(x, z) {
    const phys = this.game.physics;
    const ok = (px, pz) => {
      if (onRoad(px, pz) || waterDepthAt(px, pz) > 0.05) return false;
      const list = phys.queryStatic(px - 1.2, pz - 1.2, px + 1.2, pz + 1.2, []);
      for (const c of list) if (c.yMax > groundHeightAt(px, pz) + 0.3 && !c.noCharacter && pointInCollider(c, px, pz, 0.8)) return false;
      return true;
    };
    if (ok(x, z)) return [x, z];
    for (let r = 1; r <= 14; r++) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        if (ok(x + Math.cos(a) * r, z + Math.sin(a) * r)) return [x + Math.cos(a) * r, z + Math.sin(a) * r];
      }
    }
    return [x, z];
  }

  // ------------------------------------------------------------------ actors and hits
  /** Everyone who can be hit: { kind: 'ped' | 'cop' | 'player', ch, ref, hostile, down }. */
  actors() {
    const g = this.game;
    const out = this.actorsBuf;
    out.length = 0;
    if (g.peds) {
      for (const p of g.peds.list) {
        if (!p.active || p.state === 'dead') continue;
        const a = p.actor || (p.actor = { kind: 'ped', ref: p, ch: p.ch });
        a.hostile = p.state === 'fight' || !!p.agent?.hostile;
        a.down = p.state === 'down' || p.state === 'knocked';
        out.push(a);
      }
    }
    if (g.police) {
      const stars = g.police.stars;
      for (const o of g.police.officers) {
        if (o.state === 'dead') continue;
        const a = o.actor || (o.actor = { kind: 'cop', ref: o, ch: o.ch });
        a.ch = o.ch;
        a.hostile = stars > 0;
        a.down = o.state === 'down' || o.state === 'knocked';
        out.push(a);
      }
    }
    g.range?.actors(out);
    g.beasts?.actors(out);
    const pl = g.player;
    if (pl.state === 'foot' || pl.state === 'knocked' || pl.state === 'busted') {
      const a = this.playerActor || (this.playerActor = { kind: 'player', ref: pl, ch: pl.ch, hostile: false });
      a.down = pl.state === 'knocked';
      out.push(a);
    }
    return out;
  }

  /** The police helicopter, while it can be shot at (as somebody `actors` does not list). */
  sky() {
    const h = this.game.police?.heli;
    return h?.flying ? h : null;
  }

  /** Can `a` still be aimed at? */
  valid(a) {
    return a.kind === 'heli' ? a === this.sky() : a.ref.state !== 'dead' && this.actors().includes(a);
  }

  /**
   * Casts a bullet from (ox, oy, oz) along the unit vector (dx, dy, dz). Returns the first thing
   * hit: { t (metres), actor | vehicle | null } (null = wall, ground or nothing), and for people
   * the part of the body: zone, side (+1 their left). Car windows do not stop it: those on its way
   * go into this.glass. `over`: the car the shooter is behind (its roof is not in the way).
   */
  trace(ox, oy, oz, dx, dy, dz, range, ignoreCh = null, ignoreVehicle = null, over = null) {
    this.glass.length = 0;
    const g = this.game;
    const sx = dx * range;
    const sy = dy * range;
    const sz = dz * range;
    const ex = ox + sx;
    const ey = oy + sy;
    const ez = oz + sz;
    let best = g.physics.bulletCast(ox, oy, oz, ex, ey, ez);
    let solid = best < 1 ? g.physics.struck : null;
    let hitActor = null;
    let hitVehicle = null;
    let zone = null;
    let side = 0;
    // Ground.
    if (dy < -1e-3) {
      let tg = (groundHeightAt(ox, oz) - oy) / sy;
      // (It may lie higher or lower over there: a kerb, the beach.)
      for (let i = 0; i < 2 && tg > 0 && tg < best; i++) tg = (groundHeightAt(ox + sx * tg, oz + sz * tg) - oy) / sy;
      if (tg > 0 && tg < best) {
        best = tg;
        solid = null;
      }
    }
    const hill = g.physics.hillBetween(ox, oy, oz, ex, ey, ez);
    if (hill < best) {
      best = hill;
      solid = null;
    }
    for (const v of g.vehicles.list) {
      if (!v.active || v === ignoreVehicle) continue;
      // Quick reject by distance from the segment's bounding box.
      const r = v.halfLength + 1;
      if (v.x < Math.min(ox, ex) - r || v.x > Math.max(ox, ex) + r || v.z < Math.min(oz, ez) - r || v.z > Math.max(oz, ez) + r) continue;
      const S = shellCast(v, ox, oy, oz, sx, sy, sz, Math.min(1, best), !!v.driver, v === over);
      for (const [t, pane] of S.panes) this.glass.push({ t: t * range, v, pane, x: ox + sx * t, y: oy + sy * t, z: oz + sz * t });
      if (S.t >= best) continue;
      best = S.t;
      hitVehicle = v;
    }
    for (const a of this.actors()) {
      const ch = a.ch;
      if (ch === ignoreCh || !ch.group.visible) continue;
      if (a.kind === 'beast') {
        const b = segmentVsCircle(ox, oz, sx, sz, ch.x, ch.z, 2.4) < best ? g.beasts.ray(ch, ox, oy, oz, dx, dy, dz, best * range) : null;
        if (!b) continue;
        best = b.t / range;
        zone = b.zone;
        side = 0;
        hitActor = a;
        hitVehicle = null;
        continue;
      }
      // (Only the hit boxes count; whoever is nowhere near the line is left alone.)
      const near = a.down || ch.animState.mode === 'dead' ? 2.3 : 1.25;
      if (segmentVsCircle(ox, oz, sx, sz, ch.x, ch.z, near) >= best) continue;
      const b = rayBody(ch, ox, oy, oz, dx, dy, dz, best * range, this.tick);
      if (!b) continue;
      best = b.t / range;
      zone = b.zone;
      side = b.side;
      hitActor = a;
      hitVehicle = null;
    }
    // The helicopter: a fat capsule from the nose to the tail (only the player shoots at it).
    const H = ignoreCh === g.player.ch ? this.sky() : null;
    if (H) {
      const ux = Math.sin(H.h);
      const uz = Math.cos(H.h);
      for (const [k, r] of [[1.2, 1.7], [-1, 1.6], [-4, 0.9]]) {
        const cx = H.x + ux * k - ox;
        const cy = H.y + 0.2 - oy;
        const cz = H.z + uz * k - oz;
        const along = cx * dx + cy * dy + cz * dz;
        if (along < 0 || along > best * range) continue;
        const off = Math.sqrt(Math.max(0, cx * cx + cy * cy + cz * cz - along * along));
        if (off > r) continue;
        best = Math.max(0, along - Math.sqrt(r * r - off * off)) / range;
        hitActor = H;
        hitVehicle = null;
        zone = null;
      }
    }
    return { t: best * range, actor: hitActor, vehicle: hitVehicle, solid: hitActor || hitVehicle ? null : solid, zone, side, x: ox + dx * best * range, y: oy + dy * best * range, z: oz + dz * best * range, clear: best >= 1 };
  }

  /** Is there a clear line of fire between two points (walls, covers and cars block)? */
  clearShot(x0, y0, z0, x1, y1, z1, ignoreVehicle = null) {
    const g = this.game;
    if (g.physics.hillBetween(x0, y0, z0, x1, y1, z1) < 1) return false;
    if (g.physics.bulletCast(x0, y0, z0, x1, y1, z1) < 0.98) return false;
    for (const v of g.vehicles.list) {
      if (!v.active || v === ignoreVehicle) continue;
      if (Math.abs(v.x - (x0 + x1) / 2) > Math.abs(x1 - x0) / 2 + 4 || Math.abs(v.z - (z0 + z1) / 2) > Math.abs(z1 - z0) / 2 + 4) continue;
      // (One can see in and out of the windows.)
      const tt = shellCast(v, x0, y0, z0, x1 - x0, y1 - y0, z1 - z0, 1, false, true).t;
      if (tt < 0.97 && tt > 0.03) return false;
    }
    return true;
  }

  /** The middle of a part of somebody's body (their chest, if nothing else is asked for). */
  bodyPoint(ch, zone = 'chest', side = 0, out = {}) {
    if (ch.actor?.kind === 'beast') return ch.spot(zone, out);
    return zoneCentre(ch, zone, side, out, this.tick);
  }

  /**
   * What a bullet with the chest damage `dmg` (distance counted in) does to `a` where it hit.
   * The player's bullet to anybody else's head kills.
   */
  wound(a, zone, dmg, byPlayer) {
    if (a.kind === 'beast') return this.game.beasts.wound(zone, dmg);
    if (zone !== 'head') return dmg * ZONES[zone];
    if (a.kind === 'player') return Math.min(HEAD.mostToPlayer, dmg * HEAD.toPlayer);
    return byPlayer ? Math.max(a.ref.health, dmg) : dmg * HEAD.others;
  }

  /** Applies damage to anyone (routes to the ped, police or player code). */
  damage(a, amount, dx, dz, byPlayer, kind, knock = false) {
    const g = this.game;
    const ch = a.ch;
    const p = a.kind === 'player' ? g.player : null;
    const at = kind === 'bullet' ? this.hitAt : null;
    const zone = at?.zone || null;
    const y = at ? at.y : ch.y + (a.down ? 0.3 : 1.25);
    const x = (at ? at.x : ch.x) + dx * 0.1;
    const z = (at ? at.z : ch.z) + dz * 0.1;
    if (a.kind === 'beast') {
      g.fx?.burst('hit', x, at ? at.y : ch.y + ch.height * 0.6, z, at ? 5 : 3, { vx: dx * 1.5, vz: dz * 1.5 });
      return g.beasts.hurt(a.ref, amount, dx, dz, byPlayer);
    }
    // Fists and bats: stepped aside from, or caught on the forearms.
    let im = this.impact;
    if (p && im && (kind === 'melee' || kind === 'bat')) {
      this.fightT = MELEE.block.show;
      if (!this.toldFight && WEAPONS[p.ch.weaponId]?.kind !== 'gun') {
        this.toldFight = true;
        g.hud.toast(t('fightHint'), 'info', 3600);
      }
      const D = MELEE.dodge.safe;
      if (p.dodge && p.dodge.t > D[0] && p.dodge.t < D[1]) return false;
      if (this.blocking && -(dx * Math.sin(ch.heading) + dz * Math.cos(ch.heading)) > MELEE.block.arc) {
        amount *= MELEE.block.share;
        knock = false;
        im = { push: im.push * MELEE.block.push, power: im.power * 0.3, twist: im.twist * 0.3 };
        ch.anim?.jolt?.();
      }
    }
    // A bullet that hits the vest leaves no wound.
    if (a.kind === 'dummy') g.fx?.burst('dust', x, y, z, 2, { spread: 0.15 });
    else if (p?.armor > 0 && (zone === 'chest' || zone === 'belly')) g.fx?.burst('sparks', x, y, z, 3);
    else g.fx?.burst('hit', x, y, z, at?.head ? 8 : at ? 5 : 3, { vx: dx * 1.5, vz: dz * 1.5 });
    // The body reacts to where the blow came from, unless it goes down.
    if (!a.down) {
      ch.anim?.hit?.(dx, dz, im ? im.power : 0.8, im ? im.twist : (this.rng.next() - 0.5) * 0.8, zone, at?.side || 0);
      if (im && ch.grounded && !ch.attached) {
        ch.vx += dx * im.push;
        ch.vz += dz * im.push;
      }
    }
    // Limping, or a shaky aim, for a while.
    if (!p && zone === 'leg') ch.lame(WOUND.leg, at.side);
    else if (!p && zone === 'arm') ch.sore(WOUND.arm);
    if (a.kind === 'dummy') g.range.hit(a.ref, amount, dx, dz, at);
    else if (a.kind === 'ped') g.peds.damage(a.ref, amount, dx, dz, byPlayer, kind, knock);
    else if (a.kind === 'cop') g.police.damageOfficer(a.ref, amount, dx, dz, byPlayer, kind, knock);
    else if (p) {
      p.hurt(amount * (byPlayer ? 1 : g.missions?.active?.data?.armour ?? 1), at ? (zone === 'chest' || zone === 'belly' ? 'gun' : at.head ? 'head' : 'limb') : 'melee', dx, dz, zone);
      if (knock && p.state === 'foot') p.knock(dx * 3.5, dz * 3.5, 2.6);
      g.camRig.shake(kind === 'bullet' ? 0.12 : 0.2);
      if (g.settings.get('vibration')) navigator.vibrate?.(25);
      g.hud.flashHurt?.();
    }
    return true;
  }

  /**
   * Fires one shot (all pellets) of weapon `w` from a character at the point (tx, ty, tz). Bullets
   * leave the muzzle; what stands between the shooter and the muzzle is in their way as well.
   * `spreadMul` widens the cone. Returns true if something living was hit.
   */
  fire(shooterCh, w, tx, ty, tz, opts = {}) {
    const g = this.game;
    const byPlayer = !!opts.byPlayer;
    const own = opts.ignoreVehicle || null;
    const over = opts.over || null;
    const h = shooterCh.heading;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    let mx = shooterCh.x + fx * 0.62 - fz * 0.06;
    let my = shooterCh.y + 1.36 * (shooterCh.look?.height || 1);
    let mz = shooterCh.z + fz * 0.62 + fx * 0.06;
    if (this.gunPoint(shooterCh, 'muzzle') && Math.hypot(_mz.x - shooterCh.x, _mz.z - shooterCh.z) < 1.8) [mx, my, mz] = [_mz.x, _mz.y, _mz.z];
    // From the body to the muzzle.
    const fromX = opts.from ? opts.from.x : shooterCh.x;
    const fromZ = opts.from ? opts.from.z : shooterCh.z;
    const ax = mx - fromX;
    const az = mz - fromZ;
    const al = Math.hypot(ax, az);
    const inWay = al > 0.05 ? this.trace(fromX, my, fromZ, ax / al, 0, az / al, al, shooterCh, own, over) : null;
    const stuck = inWay && !inWay.clear ? inWay : null;
    let bx = tx - mx;
    let by = ty - my;
    let bz = tz - mz;
    // (A target nearer than the muzzle: straight along the line from the body.)
    if (bx * (tx - shooterCh.x) + bz * (tz - shooterCh.z) < 0.02) {
      bx = tx - shooterCh.x || fx;
      by = 0;
      bz = tz - shooterCh.z || fz;
    }
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl;
    by /= bl;
    bz /= bl;
    const spread = w.spread * (opts.spreadMul ?? 1);
    if (w.rocket) {
      const a = this.rng.next() * Math.PI * 2;
      const r = Math.sqrt(this.rng.next()) * spread;
      const [px, pz] = stuck ? [fromX, fromZ] : [mx, mz];
      this.rockets.launch(w, shooterCh, px, my, pz, bx - bz * Math.cos(a) * r, by + Math.sin(a) * r, bz + bx * Math.cos(a) * r, { byPlayer, own, over });
      this.blaze(w.id, mx, my, mz, bx, by, bz);
      // (What goes out at the other end of the tube.)
      if (this.gunPoint(shooterCh, 'rear')) g.fx?.burst('smoke', _mz.x, _mz.y, _mz.z, 7, { vx: -bx * 7, vy: -by * 7, vz: -bz * 7 });
      g.audio?.play(w.id, mx, mz);
      g.bus.emit('gunshot', { x: mx, z: mz, mine: byPlayer });
      if (byPlayer) this.reportGunfire(mx, mz);
      return false;
    }
    let hitLiving = false;
    let headLeft = HEAD.mostToPlayer;
    for (let k = 0; k < (w.pellets || 1); k++) {
      // Random direction inside the spread cone.
      const a = this.rng.next() * Math.PI * 2;
      const r = Math.sqrt(this.rng.next()) * spread;
      const rx = -bz;
      const rz = bx;
      const ux = -by * bx;
      const uy = bx * bx + bz * bz;
      const uz = -by * bz;
      let dx = bx + (rx * Math.cos(a) + ux * Math.sin(a)) * r;
      let dy = by + uy * Math.sin(a) * r;
      let dz = bz + (rz * Math.cos(a) + uz * Math.sin(a)) * r;
      const dl = Math.hypot(dx, dy, dz);
      dx /= dl;
      dy /= dl;
      dz /= dl;
      const hit = stuck || this.trace(mx, my, mz, dx, dy, dz, w.range, shooterCh, own, over);
      if (this.glass.length) this.shatter(hit.t, dx, dz);
      const dmg = w.dmg * falloff(w, stuck ? 0 : hit.t) * (opts.dmgMul ?? 1);
      if (hit.actor?.kind === 'heli') {
        hit.actor.hit(dmg, hit.x, hit.y, hit.z);
        if (byPlayer) this.setMark(hit.actor.flying ? 'hit' : 'kill');
      } else if (hit.actor) {
        const head = hit.zone === 'head';
        let n = this.wound(hit.actor, hit.zone, dmg, byPlayer);
        // (All the pellets of one shot together.)
        if (head && hit.actor.kind === 'player') headLeft -= n = Math.min(n, headLeft);
        const up = hit.actor.kind !== 'player' && hit.actor.ref.health > 0;
        this.strike(hit, n, dx, dz, byPlayer, w.pellets > 1 && hit.t < BLAST && !head);
        hitLiving = true;
        if (byPlayer) {
          if (up) this.setMark(head ? 'head' : hit.actor.ref.health <= 0 ? 'kill' : 'hit');
        }
        if (!byPlayer && opts.onHitPlayer && hit.actor.kind === 'player') opts.onHitPlayer();
      } else if (hit.vehicle) {
        const v = hit.vehicle;
        v.damage(dmg * 1.2);
        this.land(hit, stuck, fromX, fromZ, mx, my, mz, dx, dy, dz, byPlayer, k);
        if (byPlayer && v.ai?.kind === 'traffic') v.ai.angry = 8;
        if (v.driver === 'player' && !byPlayer && this.rng.chance(0.22)) {
          g.player.hurt(w.dmg * 0.45, 'gun');
          g.camRig.shake(0.1);
        }
        if (byPlayer && v.police && v.driver && v.ai?.kind !== 'traffic') g.bus.emit('crime', { type: 'assault-cop', x: v.x, z: v.z });
      } else if (!hit.clear) {
        this.land(hit, stuck, fromX, fromZ, mx, my, mz, dx, dy, dz, byPlayer, k);
      }
      if (k < 3 && !stuck) this.tracers.add(mx, my, mz, hit.x, hit.y, hit.z, !byPlayer);
    }
    this.blaze(w.id, mx, my, mz, bx, by, bz);
    this.eject(w, shooterCh, mx, my, mz, fx, fz);
    g.audio?.play(w.id, mx, mz);
    g.bus.emit('gunshot', { x: mx, z: mz, mine: byPlayer });
    if (byPlayer) this.reportGunfire(mx, mz);
    else g.peds?.panic(mx, mz, 30, 7);
    return hitLiving;
  }

  /** A bullet meets a wall, a car, a thing or the ground: dust, sparks and a mark. */
  land(hit, stuck, fromX, fromZ, mx, my, mz, dx, dy, dz, byPlayer, k) {
    if (!stuck) this.impacts.land(hit, mx, my, mz, dx, dy, dz, byPlayer, k);
    else if (k === 0) {
      // (It never got out of the reach of the arms: along the line from the body.)
      const l = Math.hypot(mx - fromX, mz - fromZ) || 1;
      this.impacts.land(hit, fromX, my, fromZ, (mx - fromX) / l, 0, (mz - fromZ) / l, byPlayer, 0);
    }
  }

  /** Fire, light and smoke at the muzzle. */
  blaze(id, x, y, z, dx, dy, dz) {
    const g = this.game;
    const F = FLASH[id];
    if (!F) return;
    this.muzzle.add(id, x, y, z, dx, dy, dz);
    // (By day the sun outshines it; the light starts a little in front of the gun.)
    g.engine.flashes.flash(x + dx * 0.3, y + dy * 0.3 + 0.05, z + dz * 0.3, FLASH.reach, F.light * (FLASH.day + (1 - FLASH.day) * g.world.night), FLASH.color, FLASH.time * 1.4);
    g.fx?.burst('gunsmoke', x + dx * 0.15, y, z + dz * 0.15, F.smoke, { vx: dx * 1.6, vy: dy * 1.6, vz: dz * 1.6, jitter: 0.05, least: 1 });
  }

  /** Shows (and sounds) what a bullet of the player did; the worst counts when several land at once. */
  setMark(kind) {
    const M = this.mark;
    const rank = { hit: 1, kill: 2, head: 3 };
    if (M.t > SIGHTS.mark - 0.1 && rank[kind] <= rank[M.kind]) return;
    M.kind = kind;
    M.t = kind === 'hit' ? SIGHTS.mark : SIGHTS.mark * 2;
    M.n++;
    const g = this.game;
    g.audio?.play(`mark-${kind}`);
    if (kind !== 'hit' && g.settings.get('vibration')) navigator.vibrate?.(kind === 'head' ? [12, 40, 18] : 18);
  }

  /** The windows the last bullet went through before it stopped, `far` metres on, break. */
  shatter(far, dx, dz) {
    const g = this.game;
    for (const { t, v, pane, x, y, z } of this.glass.splice(0)) {
      if (t > far + 0.4 || !v.breakPane(pane)) continue;
      g.fx?.burst('glass', x, y, z, 12, { spread: 0.45, vx: dx * 1.4, vz: dz * 1.4 });
      g.audio?.play('glass', x, z);
    }
  }

  /** A bullet lands: `damage` with the place it hit. */
  strike(hit, amount, dx, dz, byPlayer, knock = false) {
    this.hitAt = { x: hit.x, y: hit.y, z: hit.z, zone: hit.zone, side: hit.side, head: hit.zone === 'head' };
    this.damage(hit.actor, amount, dx, dz, byPlayer, 'bullet', knock);
    this.hitAt = null;
  }

  /**
   * One of the people of the game shoots at f: { x, y, z, ch (on foot) or v (their car), moving }.
   * Whether it hits is drawn first, from the numbers of `kind` in NPC_FIRE; a miss goes past them.
   */
  npcShoot(ch, w, f, kind, own = null, level = 0) {
    if (ch.loadT > 0) return false;
    const N = NPC_FIRE[kind];
    const base = Array.isArray(N.hit) ? N.hit[level] : N.hit;
    const dx = f.x - ch.x;
    const dz = f.z - ch.z;
    const d = Math.hypot(dx, dz) || 1;
    const sore = ch.armT > 0;
    const hit = this.rng.chance(clamp(base * (1 - d / N.far) * (f.moving ? NPC_FIRE.moving : 1) * (sore ? WOUND.aim : 1), NPC_FIRE.least, 0.6));
    let { x, y, z } = f;
    if (!f.v && f.ch) ({ x, y, z } = this.bodyPoint(f.ch, hit && this.rng.chance(NPC_FIRE.head) ? 'head' : 'chest'));
    if (!hit) {
      const [from, to] = NPC_FIRE.miss;
      const off = (this.rng.chance(0.5) ? 1 : -1) * (from + this.rng.next() * (to - from));
      x += (-dz / d) * off;
      z += (dx / d) * off;
      y += this.rng.next() * 0.9 - 0.2;
    }
    ch.animState.recoil = 1;
    // The last round in the magazine: load (whoever has cover does it out of sight).
    if (ch.mag === null) ch.mag = NPC_COVER.rounds[w.id] ?? w.clip;
    if (--ch.mag <= 0) {
      const S = w.shells;
      ch.animState.shells = NPC_COVER.rounds[w.id];
      ch.loadLen = ch.loadT = S ? S.start + ch.animState.shells * S.each + S.end : w.reload;
      this.game.audio?.play('magout', ch.x, ch.z);
    }
    return this.fire(ch, w, x, y, z, { byPlayer: false, spreadMul: (hit ? 0.25 : 1) * (sore ? WOUND.spread : 1), dmgMul: N.dmg, ignoreVehicle: own });
  }

  /** A round fired at the player from the helicopter. */
  skyShot(from, p, gun) {
    const g = this.game;
    const v = p.driving;
    const oy = from.y - 1.2;
    const at = v || p.ch;
    // (The faster one moves, the wider the rounds go.)
    const wide = gun.spread * (1 + Math.min(1.5, Math.hypot(at.vx, at.vz) / 14));
    let dx = p.x + at.vx * 0.12 - from.x;
    let dy = (v ? v.y + 0.8 : p.ch.y + 1.1) - oy;
    let dz = p.z + at.vz * 0.12 - from.z;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx = dx / l + (this.rng.next() - 0.5) * 2 * wide;
    dy = dy / l + (this.rng.next() - 0.5) * wide;
    dz = dz / l + (this.rng.next() - 0.5) * 2 * wide;
    const n = Math.hypot(dx, dy, dz);
    (dx /= n), (dy /= n), (dz /= n);
    const hit = this.trace(from.x, oy, from.z, dx, dy, dz, l + 25);
    if (hit.actor) this.strike(hit, this.wound(hit.actor, hit.zone, gun.dmg, false), dx, dz, false);
    else if (hit.vehicle) {
      hit.vehicle.damage(gun.dmg * 1.6);
      this.impacts.land(hit, from.x, oy, from.z, dx, dy, dz, false);
      if (hit.vehicle === v && this.rng.chance(0.2)) p.hurt(gun.dmg * 0.5, 'gun');
    } else if (!hit.clear) this.impacts.land(hit, from.x, oy, from.z, dx, dy, dz, false);
    this.blaze('rifle', from.x, oy, from.z, dx, dy, dz);
    this.tracers.add(from.x, oy, from.z, hit.x, hit.y, hit.z, true);
    g.audio?.play('rifle', from.x, from.z, 0.8);
  }

  /**
   * Spent brass out of the gun's ejection port to the right (a hull when the shotgun is pumped, a
   * case when the sniper's bolt is worked; the revolver keeps its cases until it is opened).
   */
  eject(w, ch, mx, my, mz, fx, fz) {
    if (w.kind !== 'gun' || w.id === 'revolver') return;
    const r = Math.random;
    let px = mx - fx * 0.3;
    let py = my + 0.03;
    let pz = mz - fz * 0.3;
    if (this.gunPoint(ch, 'eject')) [px, py, pz] = [_mz.x, _mz.y, _mz.z];
    const sp = 1.5 + r() * 0.9;
    const aft = 0.25 + r() * 0.4;
    const vx = -fz * sp - fx * aft;
    const vz = fx * sp - fz * aft;
    const vy = 1.4 + r() * 1.1;
    const hd = Math.atan2(fx, fz);
    const E = this.ejecta;
    if (w.id === 'shotgun') E.spawn('hull', px, py, pz, vx * 0.75, vy * 0.8, vz * 0.75, [0.0105, 0.068], hd, 0.4);
    else if (w.id === 'sniper') E.spawn('case', px, py, pz, vx * 0.7, vy * 0.8, vz * 0.7, [0.0062, 0.068], hd, 0.63);
    else E.spawn('case', px, py, pz, vx, vy, vz, w.id === 'pistol' ? [0.0048, 0.019] : [0.0048, 0.045], hd);
  }

  /** The world position of a point of the gun in somebody's hands, into _mz (false: no gun). */
  gunPoint(ch, name) {
    const piv = ch.weaponMesh;
    const at = ch.anim?.weapon?.model.points[name];
    if (!piv?.parent || !at) return false;
    piv.updateWorldMatrix(true, false);
    _mz.fromArray(at).applyMatrix4(piv.matrixWorld);
    return true;
  }

  /**
   * A wall in front of the gun: 0 (free) to 1 (right at it), for the hold to fold it up. at: where
   * it is aimed (heading).
   */
  gunWall(ch, at, aiming, over = null) {
    const s = ch.animState;
    if (s.cover > 0.5 || s.blindAt) return 0; // (held close already, or out of it on purpose)
    const w = WEAPONS[ch.weaponId];
    const M = ch.anim?.weapon?.model;
    if (w?.kind !== 'gun' || !M || !ch.weaponMesh.visible) return 0;
    const P = M.points;
    const long = w.cls === 'rifle';
    // (From the middle of the body to the muzzle; lowered it does not reach as far.)
    const len = (long ? 0.12 + P.muzzle[2] - P.stock[2] : 0.5 + P.muzzle[2]) * (aiming ? 1 : 0.74);
    const h = aiming || !long ? at : at + 0.42;
    const y = ch.y + (aiming ? 1.42 : 1.05) - s.crouch * CROUCH.camera;
    const g = this.game;
    const x1 = ch.x + Math.sin(h) * (len + 0.05);
    const z1 = ch.z + Math.cos(h) * (len + 0.05);
    let t = g.physics.raycast(ch.x, y, ch.z, x1, y, z1, ch.y + 0.8);
    for (const v of g.vehicles.list) {
      if (!v.active || Math.abs(v.x - ch.x) > 9 || Math.abs(v.z - ch.z) > 9 || y > v.y + v.height - 0.1) continue;
      if (v === over) continue; // (the gun goes over the roof one hides behind)
      t = Math.min(t, segmentVsObb(ch.x, ch.z, x1 - ch.x, z1 - ch.z, v.box));
    }
    return clamp(((1 - t) * (len + 0.05)) / HOLD.wall, 0, 1);
  }

  /** Is the gun up, so that a bullet goes where it is aimed? */
  gunUp(ch) {
    const gun = ch.anim.gun;
    return !gun || (gun.wt.aim + gun.wt.blind > 0.5 && gun.drawT >= HOLD.draw);
  }

  /** Reload sounds and the dropped magazine, in step with the reload animation (u: 0..1). */
  reloadCues(w, a, b, ch) {
    const g = this.game;
    const at = (th) => a < th && b >= th;
    const x = ch.x;
    const z = ch.z;
    if (w.shells) {
      const S = w.shells;
      for (let i = 0; i < this.shells; i++)
        if (at((S.start + (i + 0.58) * S.each) / this.reloadLen)) {
          g.audio?.play('shell', x, z);
          this.fillClip(w.id, 1);
        }
      if (at(1 - (S.end * 0.45) / this.reloadLen)) g.audio?.play('pump', x, z);
      return;
    }
    if (w.rocket) {
      if (at(0.62)) g.audio?.play('shell', x, z);
      if (at(0.76)) g.audio?.play('magin', x, z);
      return;
    }
    if (w.id === 'revolver') {
      if (at(0.12)) g.audio?.play('magout', x, z);
      if (at(0.23)) this.dumpCases(ch, w.clip - this.clip[w.id]);
      if (at(0.67)) g.audio?.play('magin', x, z);
      if (at(0.88)) g.audio?.play('rack', x, z);
      return;
    }
    if (at(0.14)) g.audio?.play('magout', x, z);
    if (at(0.23)) this.dropMag(w, ch);
    if (at(0.7)) g.audio?.play('magin', x, z);
    if (at(0.86)) g.audio?.play(w.id === 'sniper' ? 'bolt' : 'rack', x, z);
  }

  /** The spent cases tumble out of the revolver's open cylinder. */
  dumpCases(ch, n) {
    if (!this.gunPoint(ch, 'eject')) return;
    const r = Math.random;
    for (let i = 0; i < n; i++) this.ejecta.spawn('case', _mz.x + (r() - 0.5) * 0.03, _mz.y - r() * 0.03, _mz.z + (r() - 0.5) * 0.03, ch.vx * 0.5 + (r() - 0.5) * 0.5, -0.3 - r() * 0.4, ch.vz * 0.5 + (r() - 0.5) * 0.5, [0.0056, 0.033], ch.heading);
  }

  /** The empty magazine leaves the hand that pulled it out. */
  dropMag(w, ch) {
    if (!this.gunPoint(ch, 'mag')) return;
    const mag = ch.anim.weapon.parts.mag;
    if (mag) {
      mag.updateWorldMatrix(true, false);
      const [px, py, pz] = ch.anim.weapon.model.points.mag;
      const r = mag.userData.rest;
      _mz.set(px - r.x, py - r.y, pz - r.z).applyMatrix4(mag.matrixWorld);
    }
    const size = w.id === 'pistol' ? [0.022, 0.11, 0.045] : w.id === 'smg' ? [0.024, 0.17, 0.036] : w.id === 'sniper' ? [0.03, 0.07, 0.09] : [0.025, 0.16, 0.07];
    const fx = Math.sin(ch.heading);
    const fz = Math.cos(ch.heading);
    this.ejecta.spawn('mag', _mz.x, _mz.y, _mz.z, fx * 0.3 + ch.vx * 0.5, -0.4, fz * 0.3 + ch.vz * 0.5, size, ch.heading);
  }

  /** Gunfire scares people, angers drivers and draws the police. */
  reportGunfire(x, z) {
    const g = this.game;
    g.peds?.panic(x, z, 34, 8, true);
    for (const v of g.vehicles.near(x, z, 30, [])) if (v.ai?.kind === 'traffic') v.ai.angry = 8;
    this.gunfireT -= 1;
    if (this.gunfireT > 0) return;
    this.gunfireT = 3;
    if (g.missions?.active?.data?.selfDefence) return; // (the police know what is going on)
    let witnesses = 0;
    if (g.peds) for (const p of g.peds.list) if (p.active && p.state !== 'dead' && Math.hypot(p.ch.x - x, p.ch.z - z) < 40) witnesses++;
    if (witnesses > 0 || g.police?.copNear(x, z, 60)) g.bus.emit('crime', { type: 'gunfire', x, z });
  }

  // ------------------------------------------------------------------ player attacks
  /** Best target for the player: inside a cone around where the camera looks, threats first. */
  pickTarget(w) {
    const g = this.game;
    const pch = g.player.ch;
    const yaw = g.camRig.yaw;
    const melee = w.kind === 'melee';
    const range = melee ? 4.5 : w.range * 0.9;
    const eye = melee ? pch : g.player.hide.eye();
    const cands = [];
    for (const a of this.actors()) {
      if (a.kind === 'player' || a.ref?.agent?.friend) continue;
      const dx = a.ch.x - pch.x;
      const dz = a.ch.z - pch.z;
      const d = Math.hypot(dx, dz);
      if (d > range || d < 0.05) continue;
      const ang = Math.abs(wrapAngle(Math.atan2(dx, dz) - yaw));
      const cone = melee ? 1.5 : ASSIST.hip[0] + ASSIST.hip[1] * clamp(1 - d / 12, 0, 1);
      // (Somebody who attacks within arm's reach counts even from behind the camera.)
      if (ang > cone && !(a.hostile && !a.down && d < 3.2)) continue;
      let score = -ang * 2.2 - (d / range) * 1.2;
      if (a.hostile) score += 1.6;
      if (a.down) score -= 2.5;
      if (a === this.target) score += 0.9;
      cands.push({ a, score });
    }
    // The helicopter: whoever looks up means it; else it comes after those who shoot from the ground.
    const H = !melee && this.sky();
    if (H) {
      const d = Math.hypot(H.x - pch.x, H.y - pch.y, H.z - pch.z);
      const ang = Math.abs(wrapAngle(Math.atan2(H.x - pch.x, H.z - pch.z) - yaw));
      if (d < range && ang < 1.1) cands.push({ a: H, score: -ang * 1.6 - (d / range) * 0.6 + (H === this.target ? 0.9 : 0) + (g.camRig.lookUp > 0.1 ? 3 : 0.6) });
    }
    cands.sort((p, q) => q.score - p.score);
    for (let i = 0; i < Math.min(4, cands.length); i++) {
      const a = cands[i].a;
      if (melee || this.clearShot(eye.x, pch.y + 1.4, eye.z, a.ch.x, a.ch.y + Math.min(1.2, a.ch.height || 1.2), a.ch.z)) return a;
    }
    return null;
  }

  /**
   * Whom the aim assist helps with: the one nearest the middle of the picture, if they are close
   * to it and in sight (enemies first). Gives the camera their chest to be drawn towards, softly:
   * a drag always wins, and up and down it leaves alone whoever is on the body already, so that a
   * head can be aimed at.
   */
  assist(dt, w) {
    const g = this.game;
    const cam = g.camRig;
    const was = this.help;
    this.help = null;
    cam.aimHelp = null;
    this.openT -= dt;
    if (cam.aimManual) this.openT = 0;
    if (!g.settings.get('aimAssist')) return;
    const o = g.camera.position;
    const pch = g.player.ch;
    const open = this.openT > 0;
    const zoom = this.aimScope ? 0.3 : 1;
    const best = [];
    const add = (a, share) => {
      const heli = a.kind === 'heli';
      // (Most people are nowhere near: no need to look for their chest.)
      const rx = a.ch.x - o.x;
      const rz = a.ch.z - o.z;
      if (Math.abs(wrapAngle(Math.atan2(rx, rz) - cam.aimYaw)) > 0.2 + (open ? 0.9 : 0) + 1.2 / Math.max(1, Math.hypot(rx, rz))) return;
      const q = this.aimPoint(a);
      const dx = q.x - o.x;
      const dz = q.z - o.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.8 || d > w.range) return;
      const yaw = Math.atan2(dx, dz);
      const pitch = Math.atan2(q.y - o.y, d);
      const off = Math.hypot(wrapAngle(yaw - cam.aimYaw) * Math.cos(pitch), pitch - cam.aimPitch);
      // (Whoever was shot at unaimed is meant, wherever the camera looks.)
      const most = open ? (a === this.target ? 0.9 : ASSIST.open) : Math.max(heli ? ASSIST.sky : ASSIST.cone, ASSIST.body / d) * share * zoom;
      if (off > most) return;
      // On the body, up and down (from the hips to above the head)?
      const y = o.y + Math.tan(cam.aimPitch) * d;
      const on = !heli && !open && y > q.y - 0.55 && y < q.y + 0.62;
      best.push({ a, q, d, yaw, pitch, on, score: off / most - (a.hostile || heli ? 1 : 0) - (a === was ? 0.15 : 0) - (open && a === this.target ? 2 : 0) });
    };
    for (const a of this.actors()) if (a.kind !== 'player' && !a.down && !a.ref.agent?.friend) add(a, a.hostile || a.kind === 'dummy' ? 1 : ASSIST.bystander);
    const H = this.sky();
    if (H) add(H, 1);
    best.sort((p, q) => p.score - q.score);
    const eye = g.player.hide.eye();
    const B = best.slice(0, 2).find((b) => b.a.kind === 'heli' || this.clearShot(eye.x, pch.y + 1.4, eye.z, b.q.x, b.q.y, b.q.z, g.player.hide.on?.f.vehicle));
    if (!B) return;
    this.help = B.a;
    const turn = B.a === was && dt > 0 ? clamp(wrapAngle(B.yaw - this.helpYaw) / dt, -1.2, 1.2) : 0;
    this.helpYaw = B.yaw;
    cam.aimHelp = {
      yaw: B.yaw,
      pitch: B.on ? null : B.pitch,
      turn: turn * ASSIST.follow,
      pull: open ? ASSIST.openPull : ASSIST.pull * zoom,
      slow: Math.abs(wrapAngle(B.yaw - cam.aimYaw)) < Math.max(0.02, 0.35 / B.d) ? ASSIST.slow : 1,
    };
  }

  aimPoint(a) {
    const ch = a.ch;
    if (a.kind === 'heli') return { x: a.x + a.vx * 0.03, y: a.y, z: a.z + a.vz * 0.03 };
    return this.bodyPoint(ch);
  }

  /** Enters or leaves aim mode (over-the-shoulder camera). */
  setAiming(on, w = this.weapon) {
    const g = this.game;
    const scope = !!(on && w.scope);
    if (on === this.aiming && scope === this.aimScope) return;
    const was = this.aiming;
    this.aiming = on;
    this.aimScope = scope;
    if (on) {
      this.openT = scope ? 0 : ASSIST.openFor;
      g.camRig.enterAim(scope, w.cls === 'pistol' ? 54 : 48);
      if (!was) g.audio?.play('reload');
    } else {
      this.help = null;
      this.crossActor = null;
      g.camRig.exitAim();
      g.player.ch.mesh.visible = true;
    }
    g.touch?.setAiming?.(on);
  }

  updatePlayer(dt) {
    const g = this.game;
    const p = g.player;
    const ch = p.ch;
    const s = ch.animState;
    const input = g.input;
    this.cool -= dt;
    this.comboT -= dt;
    this.mark.t -= dt;
    this.recoil = Math.max(0, this.recoil - dt * 7);
    const home = !!g.home?.on; // (no guns are drawn there)
    if (input.pressed('weapon') && !home) this.cycle();
    const w = this.weapon;
    if (ch.weaponMesh) ch.weaponMesh.visible = !p.inVehicle && p.state !== 'busted' && !home;
    showWorn(ch, !p.inVehicle);
    if (p.state !== 'foot' || home) {
      this.aimT = 0;
      this.atkT = -1;
      this.move = null;
      this.queued = false;
      p.aimHeading = null;
      s.aim = 0;
      s.aimAt = null;
      s.reload = -1;
      s.wall = 0;
      s.atk = null;
      s.guard = false;
      s.block = this.blocking = false;
      s.moveX = 0;
      s.moveZ = 1;
      this.target = null;
      this.marker.visible = false;
      this.aimToggle = false;
      this.setAiming(false);
      return;
    }
    this.fightT = Math.max(0, this.fightT - dt);
    g.touch?.setFight?.(this.fightT > 0);
    // Reloading (the animator plays it from the progress).
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) this.fillClip(this.cur);
    }
    const gun = w.kind === 'gun';
    s.reload = gun && this.reloadT > 0 ? clamp(1 - this.reloadT / this.reloadLen, 0, 0.999) : -1;
    s.shells = this.shells;
    s.empty = gun && this.clip[this.cur] <= 0;
    if (s.reload >= 0) this.reloadCues(w, Math.max(0, this.prevReloadU), s.reload, ch);
    this.prevReloadU = s.reload;
    if (gun && input.pressed('reload')) this.startReload();
    if (!gun) this.aimToggle = false;
    else if (input.pressed('aim')) this.aimToggle = !this.aimToggle;
    // Sliding the thumb on the fire button aims as well, and a moment longer.
    this.lingerT = gun && input.held('aimDrag') ? SIGHTS.linger : this.lingerT - dt;
    if (input.pressed('aim')) this.lingerT = 0;
    this.setAiming(gun && (this.aimToggle || input.held('aimHold') || this.lingerT > 0), w);
    g.touch?.setMagazine?.(gun ? (this.reloadT > 0 ? 'loading' : this.clip[this.cur] >= w.clip || this.ammo[this.cur] <= 0 ? 'full' : this.clip[this.cur] <= w.clip * SIGHTS.low ? 'low' : 'some') : '');
    // Behind cover the trigger alone fires blindly: only the gun goes out.
    const { hide } = p;
    this.blind = !!hide.on && gun && !this.aiming && (input.held('attack') || (this.blind && this.aimT > 0));
    if (hide.on) this.covers.hold('player', ch.x, ch.z, this.clock);
    const attack = input.held('attack');
    // Whoever has to shoot breaks off putting shells in.
    if (w.shells && this.reloadT > 0 && this.clip[this.cur] > 0 && input.pressed('attack')) {
      this.reloadT = 0;
      s.reload = this.prevReloadU = -1;
      this.cool = Math.max(this.cool, 0.25);
    }
    s.trigger = gun && attack;
    if (this.aiming) this.updateAimed(dt, w, attack);
    else this.updateHip(dt, w, attack);
    s.aimAt = s.aim ? p.aimHeading : null;
    s.wall = gun ? this.gunWall(ch, s.aim ? p.aimHeading : ch.heading, !!s.aim, p.hide.on?.mode === 'over' ? p.hide.on.f.vehicle : null) : 0;
    // Target marker over the locked / auto-aimed target (the HUD draws a bracket when aiming).
    const tgt = this.target;
    if (tgt && this.aimT > 0 && !this.aiming) {
      const hs = tgt.ch.look?.height || 1;
      this.marker.visible = true;
      this.marker.position.set(tgt.ch.x, tgt.ch.y + (tgt.down ? 0.9 : tgt.kind === 'heli' ? 3 : 2.05 * hs) + Math.sin(g.world.time * 6) * 0.05, tgt.ch.z);
      this.marker.rotation.y = g.world.time * 3;
      this.marker.material.color.set(tgt.hostile ? '#ff3b4f' : '#ff3d8b');
    } else this.marker.visible = false;
  }

  /** Starts loading (a shotgun takes as long as it has shells to go in). */
  startReload() {
    const id = this.cur;
    const w = WEAPONS[id];
    if (this.reloadT > 0 || w.kind !== 'gun') return false;
    const n = Math.min(w.clip - this.clip[id], this.ammo[id]);
    if (n <= 0) return false;
    this.shells = n;
    this.reloadLen = w.shells ? w.shells.start + n * w.shells.each + w.shells.end : w.reload;
    this.reloadT = this.reloadLen;
    this.prevReloadU = -1;
    return true;
  }

  /** How many times wider than its own the gun's cone is now: standing or not, aimed or not. */
  spreadNow(w, ch, aimed) {
    return (aimed ? 1 : w.hip) * speedSpread(ch.horizontalSpeed) * (ch.animState.crouch > 0.5 || this.game.player.hide.leaning ? SPREAD.crouch : 1);
  }

  /** Shoots once if the gun is ready (handles empty clips and reloading). */
  tryShoot(w, ap, spreadMul) {
    const g = this.game;
    const ch = g.player.ch;
    if (this.clip[this.cur] <= 0) {
      if (this.ammo[this.cur] > 0) {
        this.startReload();
      } else if (g.pack?.refill(this.cur)) {
        this.startReload(); // (a packet out of the backpack)
      } else if (this.emptyT <= 0) {
        this.emptyT = 0.6;
        g.audio?.play('empty');
        g.hud.toast(t('noAmmo'), 'bad', 1000);
        this.aimToggle = false;
        this.cycle();
      }
      return false;
    }
    this.cool = w.rate;
    this.clip[this.cur]--;
    this.recoil = 1;
    const { hide } = g.player;
    this.fire(ch, w, ap.x, ap.y, ap.z, { byPlayer: true, spreadMul, over: hide.on?.f.vehicle, from: ch.animState.blindAt ? hide.hand : null });
    if (this.aiming) g.camRig.kick(w.kick);
    g.camRig.shake(w.id === 'shotgun' || w.id === 'sniper' || w.rocket ? 0.14 : 0.04);
    if (this.clip[this.cur] <= 0) this.startReload();
    return true;
  }

  /**
   * Aim mode: the camera sits over the right shoulder (or looks through the scope). Shots go where
   * the sights point; the aim assist only turns the camera (see `assist`).
   */
  updateAimed(dt, w, attack) {
    const g = this.game;
    const p = g.player;
    const ch = p.ch;
    const s = ch.animState;
    const cam = g.camRig;
    this.emptyT -= dt;
    this.assist(dt, w);
    // What is in the middle of the picture (from as far ahead of the camera as the shooter stands:
    // what is between the two does not count).
    const o = g.camera.position;
    g.camera.getWorldDirection(_dir);
    const skip = Math.max(0, (ch.x - o.x) * _dir.x + (ch.y + 1.4 - o.y) * _dir.y + (ch.z - o.z) * _dir.z);
    const hit = this.trace(o.x + _dir.x * skip, o.y + _dir.y * skip, o.z + _dir.z * skip, _dir.x, _dir.y, _dir.z, w.range + 2, ch, null, p.hide.on?.f.vehicle);
    this.crossActor = hit.actor && hit.actor.kind !== 'player' ? hit.actor : null;
    const ap = { x: hit.x, y: hit.y, z: hit.z };
    this.aimPt = ap;
    const hs = ch.look?.height || 1;
    const dist = Math.hypot(ap.x - ch.x, ap.z - ch.z);
    const aimH = dist > 1.2 ? Math.atan2(ap.x - ch.x, ap.z - ch.z) : cam.yaw;
    p.aimHeading = aimH;
    p.lunge = 0;
    s.aim = w.hands === 1 ? 1 : 2;
    s.aimPitch = dist > 1.2 ? Math.atan2(ap.y - (ch.y + 1.42 * hs), dist) : cam.aimPitch;
    s.recoil = this.recoil;
    s.guard = false;
    s.atk = null;
    this.aimT = 0.5;
    this.target = this.help;
    ch.mesh.visible = !(this.aimScope && cam.scopeIn > 0.5);
    if (attack && this.cool <= 0 && this.reloadT <= 0 && this.gunUp(ch) && p.hide.ready && Math.abs(wrapAngle(ch.heading - aimH)) < 0.9) {
      this.tryShoot(w, ap, this.spreadNow(w, ch, true));
    }
  }

  /** In a fight, close enough to need to get out of the way (Player: the jump button dodges). */
  get fighting() {
    const p = this.game.player.ch;
    const t = this.target;
    return this.weapon.kind === 'melee' && (this.blocking || (!!t && Math.hypot(t.ch.x - p.x, t.ch.z - p.z) < MELEE.dodge.near));
  }

  /** Not aiming: guns fire at the auto-aimed target (less accurately); fists and the bat fight. */
  updateHip(dt, w, attack) {
    const g = this.game;
    const p = g.player;
    const ch = p.ch;
    const s = ch.animState;
    const input = g.input;
    // Empty hands or a bat: the aim button puts the guard up.
    if (w.kind === 'melee' && attack) this.fightT = MELEE.block.show;
    this.blocking = w.kind === 'melee' && !attack && !this.move && ch.grounded && (input.held('aim') || input.held('aimHold'));
    s.block = this.blocking;
    if (this.blocking) {
      this.fightT = MELEE.block.show;
      this.aimT = 0.5;
      if ((this.retargetT -= dt) <= 0) {
        this.retargetT = 0.25;
        this.target = this.pickTarget(w);
      }
    } else if (attack) {
      if (input.pressed('attack') || !this.target || this.retargetT <= 0) {
        this.retargetT = 0.25;
        this.target = this.blind || (w.kind === 'gun' && !g.settings.get('aimAssist')) ? null : this.pickTarget(w);
      }
      this.retargetT -= dt;
      this.aimT = this.blind ? 0.45 : w.kind === 'gun' ? 1.4 : 0.9;
    } else {
      this.aimT -= dt;
      this.retargetT = 0;
    }
    if (this.target && !this.valid(this.target)) this.target = null;
    if (this.aimT <= 0) this.target = null;
    // Facing: towards the target, else where the camera looks.
    const tgt = this.target;
    let aimH = null;
    if (this.aimT > 0) aimH = tgt ? Math.atan2(tgt.ch.x - ch.x, tgt.ch.z - ch.z) : g.camRig.yaw;
    p.aimHeading = aimH;
    p.lunge = 0;
    if (w.kind === 'gun') {
      const over = !!s.blindAt;
      s.aim = this.aimT > 0 && !over ? (w.hands === 1 ? 1 : 2) : 0;
      s.recoil = this.recoil;
      s.guard = false;
      s.atk = null;
      if (tgt) {
        const q = this.aimPoint(tgt);
        const dist = Math.hypot(q.x - ch.x, q.z - ch.z);
        s.aimPitch = Math.atan2(q.y - (ch.y + 1.36), dist);
      } else s.aimPitch = 0;
      const ap = aimH === null ? null : tgt && !over ? this.aimPoint(tgt) : { x: ch.x + Math.sin(aimH) * 30, y: ch.y + 1.3, z: ch.z + Math.cos(aimH) * 30 };
      this.hipPt = ap;
      if (ap && attack && this.cool <= 0 && this.reloadT <= 0 && this.gunUp(ch) && Math.abs(wrapAngle(ch.heading - aimH)) < 0.9) {
        this.tryShoot(w, ap, over ? 1 + COVER.blind / w.spread : this.spreadNow(w, ch, false));
      }
      this.emptyT -= dt;
    } else {
      s.aim = 0;
      s.guard = this.aimT > 0;
      this.updateMelee(dt, w, attack, input.pressed('attack'), tgt);
    }
  }

  /** Fists and bat: three-hit combos; holding the button keeps them coming, a tap queues one. */
  updateMelee(dt, w, attack, tapped, tgt) {
    const g = this.game;
    const p = g.player;
    const ch = p.ch;
    const s = ch.animState;
    const d = tgt ? Math.hypot(tgt.ch.x - ch.x, tgt.ch.z - ch.z) : 0;
    let mv = this.move;
    if (tapped) this.queued = true;
    if (mv) {
      const was = this.atkT;
      this.atkT += dt;
      // The arm cuts the air just before it lands.
      if (was < mv.hit - 0.07 && this.atkT >= mv.hit - 0.07) g.audio?.play('swish', ch.x, ch.z);
      if (was < mv.hit && this.atkT >= mv.hit) this.resolveMelee(ch, w, 1, true, mv);
    }
    if ((attack || this.queued) && (!mv || this.atkT >= mv.next)) {
      const list = MELEE[w.id] || MELEE.fist;
      this.combo = mv || this.comboT > 0 ? (this.combo + 1) % list.length : 0;
      this.queued = false;
      this.atkName = list[this.combo];
      // The last blow of a combination is not always the same one.
      const ends = MELEE.finish[this.atkName];
      if (ends) this.atkName = ends[(this.ends = (this.ends ?? -1) + 1) % ends.length];
      mv = this.move = MELEE.moves[this.atkName];
      this.atkT = 0;
      this.aimT = Math.max(this.aimT, 1.4);
    } else if (mv && this.atkT >= mv.dur) {
      mv = this.move = null;
      this.atkT = -1;
      this.comboT = MELEE.comboWindow;
    }
    s.atk = mv ? this.atkName : null;
    s.atkT = Math.max(0, this.atkT);
    // Step in: towards someone just out of reach, or a small step with the blow.
    if (tgt && (attack || mv) && d > w.range * 0.8 && d < 4.5) p.lunge = Math.min(4, (d - w.range * 0.65) * 3.4);
    else if (mv && !tgt && this.atkT > mv.hit - 0.12 && this.atkT < mv.hit) p.lunge = 0.9;
  }

  /** State for the HUD: the sights, the bracket round the one helped with, scope and hit marks. */
  aimHud() {
    const w = this.weapon;
    const ch = this.game.player.ch;
    const hip = !this.aiming && w.kind === 'gun' && this.aimT > 0 && this.game.player.state === 'foot';
    const H = this.hud || (this.hud = { mark: this.mark });
    H.mode = this.aiming ? (this.aimScope ? 'scope' : 'aim') : hip ? 'hip' : '';
    H.gun = w.id;
    if (!H.mode) return H;
    const L = this.aiming ? this.help : null;
    H.lock = null;
    if (L) {
      const hs = L.ch?.look?.height || 1;
      const hp = L.kind === 'heli' ? L.healthPct : (L.ref.health ?? 100) / (L.ref.full || 100);
      if (L.kind === 'heli') H.lock = { x: L.x, y: L.y + 0.2, z: L.z, h: 4.2, hp };
      else H.lock = { x: L.ch.x, y: L.ch.y + 1.15 * hs, z: L.ch.z, h: 1.9 * hs, hp: clamp(hp, 0, 1) };
    }
    // (Unaimed, the sights are where the gun points, not in the middle.)
    H.at = hip ? this.hipPt : null;
    H.enemy = this.aiming ? !!this.crossActor : !!this.target;
    H.cone = w.spread * (hip && ch.animState.blindAt ? 1 + COVER.blind / w.spread : this.spreadNow(w, ch, this.aiming));
    H.kick = this.recoil;
    H.reloading = this.reloadT > 0;
    return H;
  }

  /** Melee strike from `ch`: hits the nearest person in front (the bat can hit two). */
  resolveMelee(ch, w, power, byPlayer, mv = MELEE.moves.jabR) {
    const g = this.game;
    const fx = Math.sin(ch.heading);
    const fz = Math.cos(ch.heading);
    const reach = w.range + 0.25;
    const hits = [];
    for (const a of this.actors()) {
      if (a.ch === ch) continue;
      const dx = a.ch.x - ch.x;
      const dz = a.ch.z - ch.z;
      const d = Math.hypot(dx, dz);
      if (d > reach + (a.down ? 0.5 : 0) || d < 0.01) continue;
      if ((dx * fx + dz * fz) / d < 0.35) continue;
      if (Math.abs(a.ch.y - ch.y) > 1.2) continue;
      hits.push({ a, d, dx: dx / d, dz: dz / d });
    }
    hits.sort((p, q) => p.d - q.d);
    const n = w.id === 'bat' ? 2 : 1;
    for (let i = 0; i < Math.min(n, hits.length); i++) {
      const h = hits[i];
      const knock = this.rng.next() < w.knock * mv.knock * (byPlayer ? 1 : h.a.kind === 'player' ? 0.18 : 0.45);
      // Shoved the way the blow travels: a swing from the side pushes sideways as well.
      const side = mv.twist * 0.55;
      const px = h.dx + fz * side;
      const pz = h.dz - fx * side;
      const pl = Math.hypot(px, pz) || 1;
      this.impact = { push: mv.push * (byPlayer ? 1 : 0.7), power: (w.id === 'bat' ? 1.25 : 0.75) + mv.dmg * 0.25, twist: mv.twist };
      const met = this.damage(h.a, w.dmg * mv.dmg * power, px / pl, pz / pl, byPlayer, w.id === 'bat' ? 'bat' : 'melee', knock);
      this.impact = null;
      if (met === false) continue; // (thin air)
      g.audio?.play(w.id === 'bat' ? 'bat' : 'punch', h.a.ch.x, h.a.ch.z);
      if (i === 0 && (byPlayer || h.a.kind === 'player')) {
        g.hitStop = Math.max(g.hitStop || 0, mv.stop);
        g.camRig.shake(mv.shake);
      }
    }
    if (!hits.length && w.id === 'bat') {
      // Smack a car.
      for (const v of g.vehicles.near(ch.x + fx * 1.2, ch.z + fz * 1.2, 3, [])) {
        if (segmentVsObb(ch.x, ch.z, fx * reach, fz * reach, v.box) <= 1) {
          v.damage(20);
          g.audio?.play('metal', v.x, v.z);
          g.fx?.burst('sparks', ch.x + fx * reach, ch.y + 1, ch.z + fz * reach, 3);
          if (byPlayer && v.ai?.kind === 'traffic') v.ai.angry = 8;
          break;
        }
      }
    }
    return hits.length > 0;
  }

  // ------------------------------------------------------------------ gun shop
  context() {
    const g = this.game;
    const p = g.player;
    if (p.state !== 'foot' || !p.alive) return null;
    for (const s of SERVICES) {
      if (s.kind !== 'arms') continue;
      if (Math.hypot(p.x - s.x, p.z - s.z) > s.r) continue;
      return { label: t('gunShopOpen'), prompt: t('gunShop'), run: () => g.openPanel('arms') };
    }
    return null;
  }

  shopHTML() {
    const g = this.game;
    const bar = (v) => `<i class="wbar"><b style="width:${Math.round(clamp(v, 0.05, 1) * 100)}%"></b></i>`;
    const rows = ORDER.filter((id) => WEAPONS[id].price)
      .map((id) => {
        const w = WEAPONS[id];
        const own = this.owned.has(id);
        // Damage blends hit strength with rate of fire; range is on a log scale so the rifles stand apart.
        const shot = w.dmg * (w.pellets || 1);
        const power = Math.sqrt(shot * (shot / w.rate)) / 125;
        const reach = Math.log((w.range || 2) / 2) / Math.log(100);
        const stats = `<span class="wstats"><em>${t('damage')}</em>${bar(power)}<em>${t('rangeL')}</em>${bar(reach)}</span>`;
        let btn;
        if (!own) btn = `<button class="mbtn small primary" data-act="armsbuy" data-id="${id}" ${g.money < w.price ? 'disabled' : ''}>${t('buy')} ${formatMoney(w.price)}</button>`;
        else if (w.kind === 'gun') {
          const full = this.total(id) >= w.maxAmmo;
          // (What the belt has no room for goes into the backpack.)
          const spare = full && g.pack.bag.room('ammo', id) > 0;
          btn = `<button class="mbtn small" data-act="armsammo" data-id="${id}" ${(full && !spare) || g.money < w.ammoPrice ? 'disabled' : ''}>${full && !spare ? t('ammoFull') : `${t(full ? 'packAmmoTo' : 'gunAmmo', { n: num(w.ammoPack), a: formatMoney(w.ammoPrice) })}`}</button>`;
        } else btn = `<span class="wowned">${ICONS.check}${t('owned')}</span>`;
        const kept = w.kind === 'gun' ? g.pack.bag.count('ammo', id) : 0;
        const ammo = own && w.kind === 'gun' ? `<span class="wammo">${this.clip[id]} / ${this.ammo[id]}${kept ? ` · ${t('pack')} ${num(kept)}` : ''}</span>` : '';
        return `<div class="wrow ${own ? 'own' : ''}"><div class="wico gun">${gunPicture(g, id)}</div><div class="wtext"><b>${t('w_' + id)}</b>${stats}${ammo}</div>${btn}</div>`;
      })
      .join('');
    const whole = g.player.armor >= VEST.max;
    const vest = `<div class="wrow ${g.player.armor > 0 ? 'own' : ''}"><div class="wico">${ICONS.vest}</div><div class="wtext"><b>${t('vest')}</b><span class="wstats"><em>${t('vestDesc', { n: num(Math.round(VEST.stops.gun * 100)) })}</em></span>${g.player.armor > 0 ? `<span class="wammo">${num(Math.ceil(g.player.armor))} / ${num(VEST.max)}</span>` : ''}</div>${whole ? `<span class="wowned">${ICONS.check}${t('vestFull')}</span>` : `<button class="mbtn small primary" data-act="armsvest" ${g.money < PRICES.vest ? 'disabled' : ''}>${t('buy')} ${formatMoney(PRICES.vest)}</button>`}</div>`;
    return `
      <div class="screen screen-mission">
        <div class="panel shop-panel">
          <div class="shop-head">
            <div class="panel-title">${t('gunShop')}</div>
            <div class="shop-money">${formatMoney(g.money)}</div>
            <button class="mbtn small shop-x" data-act="armsclose" aria-label="${t('close')}">${ICONS.close}</button>
          </div>
          <p class="mission-desc shop-desc">${t('gunShopDesc')}</p>
          <div class="wlist">${vest}${rows}</div>
        </div>
      </div>`;
  }

  onMenuAct(act, el) {
    const g = this.game;
    const id = el?.dataset?.id;
    if (act === 'armsbuy' && id) {
      const w = WEAPONS[id];
      if (this.owned.has(id) || !g.spend(w.price)) return;
      this.give(id, w.start || 0);
      g.audio?.play('buy');
      g.hud.toast(t('bought', { w: t('w_' + id) }), 'good', 1600);
      g.save.saveNow('reward');
      g.menus.rerender();
    } else if (act === 'armsammo' && id) {
      const w = WEAPONS[id];
      const full = this.total(id) >= w.maxAmmo;
      if ((full && !g.pack.bag.room('ammo', id)) || !g.spend(w.ammoPrice)) return;
      if (full) g.pack.bag.add('ammo', id, w.ammoPack);
      else this.addAmmo(id, w.ammoPack);
      g.audio?.play('buy');
      g.menus.rerender();
    } else if (act === 'armsvest') {
      if (g.player.armor >= VEST.max || !g.spend(PRICES.vest)) return;
      g.player.setArmor(VEST.max);
      g.audio?.play('buy');
      g.hud.toast(t('vestOn'), 'good', 1600);
      g.save.saveNow('reward');
      g.menus.rerender();
    } else if (act === 'armsclose') {
      g.resume();
    }
  }

  // ------------------------------------------------------------------ HUD
  hudInfo() {
    const w = this.weapon;
    return {
      id: this.cur,
      ammo: w.kind === 'gun' ? `${this.clip[this.cur]}<small>/${this.ammo[this.cur]}</small>` : '',
      reloading: this.reloadT > 0,
    };
  }

  // ------------------------------------------------------------------ system hooks
  update(dt) {
    this.tick++;
    this.clock += dt;
    this.updatePlayer(dt);
    this.updatePickups(dt);
    const cam = this.game.camera.position;
    this.ejecta.update(dt, cam.x, cam.z);
    this.gunfireT = Math.max(0, this.gunfireT - dt);
  }

  lateUpdate(dt) {
    const g = this.game;
    this.impacts.update(dt); // (after the cars have moved)
    this.rockets.update(dt);
    this.tracers.update(dt, g.camera.position);
    this.muzzle.update(dt);
    g.engine.flashes.update(dt);
  }

  blips(list) {
    const p = this.game.player;
    for (const pk of this.pickups) {
      if (pk.type === 'cash' || Math.hypot(pk.x - p.x, pk.z - p.z) > 40) continue;
      list.push({ x: pk.x, z: pk.z, type: 'dot', color: pk.type === 'vest' ? '#4aa8ff' : '#ff7ab8', size: pk.type === 'vest' ? 4 : 3, edge: false });
    }
  }

  onRespawn(kind) {
    this.target = null;
    this.aimT = 0;
    this.aimToggle = false;
    this.setAiming(false);
    if (kind === 'hospital') {
      this.game.player.setArmor(0);
      // Lose half the ammunition when wasted.
      for (const id of ORDER) {
        if (WEAPONS[id].kind !== 'gun') continue;
        this.ammo[id] = Math.floor(this.ammo[id] / 2);
      }
    }
  }

  reset() {
    this.ejecta.clear();
    this.covers.reset();
    this.prevReloadU = -1;
    for (const pk of [...this.pickups]) this.removePickup(pk);
    for (const s of this.spots) {
      s.pickup = null;
      s.respawnT = 0;
    }
    this.rockets.clear();
    this.tracers.clear();
    this.muzzle.clear();
    this.impacts.clear();
    this.game.engine.flashes.clear();
    this.aimToggle = false;
    this.setAiming(false);
    this.resetArsenal();
    this.game.player?.setArmor(0);
  }

  serialize() {
    return { arsenal: { owned: [...this.owned], ammo: { ...this.ammo }, clip: { ...this.clip }, cur: this.cur }, armor: Math.round(this.game.player.armor) };
  }

  load(data) {
    this.game.player.setArmor(Number(data?.armor) || 0); // (saves from before v1.22 know no vest)
    const a = data?.arsenal;
    if (!a) return;
    this.owned = new Set(['fist', ...(a.owned || []).map(weaponId).filter((id) => WEAPONS[id])]);
    for (const id of ORDER) {
      const was = id === 'rifle' && a.ammo?.rifle === undefined ? 'm4' : id; // (its name before v1.24)
      this.ammo[id] = Math.max(0, a.ammo?.[was] | 0);
      this.clip[id] = Math.min(WEAPONS[id].clip || 0, Math.max(0, a.clip?.[was] | 0));
    }
    const cur = weaponId(a.cur);
    this.select(this.owned.has(cur) ? cur : 'fist');
  }
}

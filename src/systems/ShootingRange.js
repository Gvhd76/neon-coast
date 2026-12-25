import * as THREE from 'three';
import { Character } from '../entities/Character.js';
import { POLICE_LOOK } from '../entities/CharacterModel.js';
import { WEAPONS, ORDER, createWeaponMesh } from '../combat/Weapons.js';
import { GunMotion } from '../combat/guns/GunMotion.js';
import { hitboxes, placeHitboxes } from '../combat/Hitboxes.js';
import { GUNS, RANGE } from '../config/weapons.js';
import { makeOBB } from '../physics/Collision.js';
import { groundHeightAt } from '../world/CityLayout.js';
import { viewport } from '../ui/Viewport.js';
import { ICONS } from '../ui/icons.js';
import { t, addStrings, num, localizeDigits } from '../core/i18n.js';
import { clamp, damp, dampAngle } from '../core/math.js';

addStrings('en', {
  range: 'Shooting range',
  rgBoxes: 'Hitboxes',
  rgLook: 'Look at guns',
  rgExit: 'Leave',
  rgNone: 'dummies at {n} m',
  rgLast: '{z} · {m} m · damage {d} · health {h}',
  rg_head: 'Head',
  rg_chest: 'Chest',
  rg_belly: 'Belly',
  rg_arm: 'Arm',
  rg_leg: 'Leg',
  rg_body: 'Body',
  rgMetres: '{n} m',
  rgComma: ', ',
  rgShoot: 'Fire',
  rgOpen: 'Open it',
  rgClose: 'Close it',
  rgNear: 'Closer',
  rgFar: 'Further',
  rgDamage: 'Damage (chest)',
  rgRate: 'Shots a second',
  rgClip: 'Magazine',
  rgEff: 'Effective range',
  rgLength: 'Length',
  rgCm: '{n} cm',
  rgTurn: 'Drag to turn the gun',
});
addStrings('fa', {
  range: 'میدان تیر',
  rgBoxes: 'هیت‌باکس',
  rgLook: 'دیدن تفنگ‌ها',
  rgExit: 'خروج',
  rgNone: 'آدمک‌ها در {n} متری',
  rgLast: '{z} · {m} متر · دمیج {d} · جان {h}',
  rg_head: 'سر',
  rg_chest: 'سینه',
  rg_belly: 'شکم',
  rg_arm: 'بازو',
  rg_leg: 'پا',
  rg_body: 'بدن',
  rgMetres: '{n} متر',
  rgComma: '، ',
  rgShoot: 'شلیک',
  rgOpen: 'باز کن',
  rgClose: 'ببند',
  rgNear: 'نزدیک‌تر',
  rgFar: 'دورتر',
  rgDamage: 'دمیج سینه',
  rgRate: 'تیر در ثانیه',
  rgClip: 'خشاب',
  rgEff: 'برد موثر',
  rgLength: 'طول',
  rgCm: '{n} سانت',
  rgTurn: 'برای چرخاندن تفنگ بکش',
});

const GUN_IDS = ORDER.filter((id) => WEAPONS[id].kind === 'gun');

// The alley: a strip of the apron of the airport, shooting north.
const LINE = { x: -1020, z: 212 }; // where the player stands
const ALLEY = { x0: LINE.x - 3.8, x1: LINE.x + 3.2, z0: LINE.z - 66, z1: LINE.z + 5 };
const LANES = [-2.1, 1.4, -1.4, 0.6].map((x) => LINE.x + x); // x of each dummy, nearest first

/** x, z, width, height, depth, material: low ones to crouch behind, tall ones to stand behind. */
const COVERS = [
  [-2.9, -1.0, 1.7, 0.95, 0.42, 'stone'],
  [2.4, -1.0, 1.15, 2.25, 0.36, 'stone'],
  [2.5, -10.0, 1.1, 1.0, 1.1, 'wood'],
  [-3.2, -11.5, 1.2, 2.3, 1.0, 'steel'],
  [2.4, -24.0, 1.7, 0.95, 0.42, 'stone'],
  [-3.2, -32.0, 1.1, 1.0, 1.1, 'wood'],
].map(([x, z, ...rest]) => [LINE.x + x, LINE.z + z, ...rest]);

const DUMMY_LOOK = {
  ...POLICE_LOOK,
  police: false,
  archetype: 'dummy',
  build: 1.04,
  height: 1,
  skin: '#c79a62',
  hair: '#c79a62',
  eyes: '#3a2a18',
  hairStyle: 'bald',
  hat: null,
  top: 'tee',
  topColor: '#c8a265',
  accent: '#2b2b2b',
  sleeves: 'long',
  bottomColor: '#a98246',
  shoes: 'sneakers',
  shoeColor: '#3a3733',
  acc: [],
};

/** Colours of the hit boxes. */
const ZONE_COLORS = { head: '#ff3b3b', chest: '#ff9a1f', belly: '#ffe23a', arm: '#38b8ff', leg: '#49e07a' };

const V = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * «میدان تیر» of the hidden test menu: every gun with endless ammunition, dummies at the distances
 * of the settings file that get up again, damage numbers, the hit boxes and a few covers; and a
 * close look at each gun. The city sleeps meanwhile. Entering saves the game and stops saving;
 * leaving brings that state back, so nothing done here counts.
 */
export class ShootingRange {
  constructor(game) {
    this.game = game;
    this.on = false;
    this.built = false;
    this.boxes = false;
    this.dummies = [];
    this.pend = new Map(); // dummy -> what this frame's bullets did to it
    this.last = null;
    this.view = null;
    this.gun = 0;
    this._down = (e) => this.onDown(e);
    this._move = (e) => this.onMove(e);
    this._up = () => (this.drag = null);
  }

  /** The systems that stand still while the range is open. */
  sleeps(s) {
    const g = this.game;
    return this.on && (s === g.traffic || s === g.peds || s === g.police || s === g.chaos || s === g.missions || s === g.economy || s === g.wardrobe || s === g.dealer);
  }

  // ------------------------------------------------------------------ in and out
  enter() {
    const g = this.game;
    if (this.on) return g.resume();
    if (g.state === 'menu') g.startGame(g.save.hasSave());
    else g.resume();
    const p = g.player;
    const back = g.serialize();
    if (p.alive && p.state === 'foot') back.pos = g.home.savePos({ x: p.ch.x, z: p.ch.z, heading: p.ch.heading });
    this.back = back;
    g.save.saveNow('range');
    g.save.stop();
    g.respawnTimer = 0;
    g.hud.hideBig();
    if (p.inVehicle) p.forceExitVehicle();
    for (const s of [g.missions, g.traffic, g.peds, g.chaos, g.police, g.combat]) s.reset();
    this.build();
    this.on = true;
    this.root.visible = true;
    for (const c of this.colliders) c.disabled = false;
    for (const d of this.dummies) this.raise(d, true);
    for (const id of GUN_IDS) g.combat.give(id, WEAPONS[id].maxAmmo, false);
    g.combat.select('pistol');
    g.waypoint = null;
    g.world.hours = 10.5;
    p.health = 100;
    p.spawn(LINE.x, LINE.z, Math.PI);
    g.camRig.snapBehind(Math.PI);
    g.touch.setMode('foot');
    this.last = null;
    this.bar.hidden = false;
    g.hud.el.classList.add('ranging');
    this.say();
  }

  leave() {
    const g = this.game;
    if (!this.on) return;
    g.resume();
    const back = this.back;
    g.resetRun(back); // (calls reset below)
    g.camRig.snapBehind(g.player.ch.heading);
    g.updateFrustum();
    g.traffic.populate();
    g.peds.populate();
    g.save.start(() => g.serialize());
  }

  reset() {
    this.closeView();
    if (!this.on) return;
    this.on = false;
    this.back = null;
    this.root.visible = false;
    for (const c of this.colliders) c.disabled = true;
    for (const n of this.numbers) this.hideNumber(n);
    this.pend.clear();
    this.bar.hidden = true;
    this.game.hud.el.classList.remove('ranging');
  }

  // ------------------------------------------------------------------ building it
  build() {
    if (this.built) return;
    this.built = true;
    const g = this.game;
    const root = (this.root = new THREE.Group());
    g.scene.add(root);
    const mats = {
      stone: new THREE.MeshStandardMaterial({ map: speckle('#a9a59c', 26), roughness: 0.92 }),
      wood: new THREE.MeshStandardMaterial({ map: planks(), roughness: 0.8 }),
      steel: new THREE.MeshStandardMaterial({ map: speckle('#4c6a78', 9), roughness: 0.5, metalness: 0.35 }),
    };
    this.colliders = [];
    const box = (x, z, w, h, d, mat) => {
      const y = groundHeightAt(x, z);
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h + 0.15, d), mats[mat]);
      m.position.set(x, y + h / 2 - 0.075, z);
      m.castShadow = m.receiveShadow = true;
      root.add(m);
      const c = g.physics.addStatic(makeOBB(x, z, w / 2, d / 2, 0, y - 0.2, y + h, 'cover'));
      c.mat = { stone: 'concrete', wood: 'wood', steel: 'metal' }[mat];
      this.colliders.push(c);
    };
    for (const c of COVERS) box(...c);
    // The butts: a wall behind the last dummy.
    box((ALLEY.x0 + ALLEY.x1) / 2, ALLEY.z0 - 0.6, 9, 3, 0.6, 'stone');
    const line = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.05, 0.1), new THREE.MeshStandardMaterial({ color: '#d23b3b', roughness: 0.7 }));
    line.position.set(LINE.x, groundHeightAt(LINE.x, LINE.z - 0.7) + 0.01, LINE.z - 0.7);
    root.add(line);
    this.boxMats = {};
    for (const [zone, color] of Object.entries(ZONE_COLORS)) this.boxMats[zone] = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.42, depthWrite: false });
    RANGE.distances.forEach((m, i) => {
      const x = LANES[i % LANES.length];
      const z = LINE.z - m;
      const ch = new Character(g.scene, DUMMY_LOOK, { shadow: true, lod: m > 20 ? 1 : 0 });
      root.add(ch.group);
      const d = { ch, x, z, m, state: 'up', health: RANGE.health, t: 0 };
      d.actor = { kind: 'dummy', ref: d, ch, hostile: false, down: false };
      this.dummies.push(d);
      const sign = distanceSign(t('rgMetres', { n: num(m) }));
      const sx = x + (x < LINE.x ? -0.95 : 0.95);
      sign.position.set(sx, groundHeightAt(sx, z) - 0.05, z - 0.3);
      root.add(sign);
      d.box = new THREE.Group();
      d.box.visible = false;
      root.add(d.box);
      for (const c of hitboxes(ch)) {
        const len = Math.hypot(c.a[0] - c.b[0], c.a[1] - c.b[1], c.a[2] - c.b[2]);
        d.box.add(new THREE.Mesh(new THREE.CapsuleGeometry(c.r, len, 5, 14), this.boxMats[c.zone]));
      }
    });
    // Damage numbers.
    this.layer = document.createElement('div');
    this.layer.className = 'rg-nums';
    g.hud.el.prepend(this.layer);
    this.numbers = Array.from({ length: 14 }, () => {
      const el = document.createElement('b');
      this.layer.append(el);
      return { el, t: 0, x: 0, y: 0, z: 0 };
    });
    // The bar at the top.
    this.bar = document.createElement('div');
    this.bar.className = 'rg-bar';
    g.hud.el.append(this.bar);
    this.bar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-rg]');
      if (!b || g.state !== 'playing') return;
      g.audio?.play('ui');
      const { rg, id } = b.dataset;
      if (rg === 'gun') g.combat.select(id);
      else if (rg === 'boxes') this.boxes = !this.boxes;
      else if (rg === 'look') this.openView();
      else if (rg === 'exit') return this.leave();
      this.say();
    });
  }

  /** The bar: the six guns, the switches, and what the last bullet did. */
  say() {
    const cur = this.game.combat.cur;
    const l = this.last;
    const html = `
      <div class="rg-row">${GUN_IDS.map((id) => `<button class="${id === cur ? 'on' : ''}" data-rg="gun" data-id="${id}" aria-label="${t('w_' + id)}">${ICONS[id] || ''}</button>`).join('')}</div>
      <div class="rg-row">
        <button class="${this.boxes ? 'on' : ''}" data-rg="boxes">${t('rgBoxes')}</button>
        <button data-rg="look">${t('rgLook')}</button>
        <button class="out" data-rg="exit">${t('rgExit')}</button>
      </div>
      <div class="rg-last">${t('w_' + cur)} — ${l ? t('rgLast', { z: t('rg_' + l.zone), m: num(l.m), d: num(l.d), h: num(l.h) }) : t('rgNone', { n: RANGE.distances.map(num).join(t('rgComma')) })}</div>`;
    if (html === this.html) return;
    this.html = html;
    this.bar.innerHTML = html;
    localizeDigits(this.bar);
  }

  // ------------------------------------------------------------------ dummies
  actors(out) {
    if (this.on) for (const d of this.dummies) if (d.state === 'up') out.push(d.actor);
  }

  raise(d, now = false) {
    d.state = 'up';
    d.health = RANGE.health;
    const s = d.ch.animState;
    s.mode = 'locomotion';
    s.speed = 0;
    s.fall = null;
    d.ch.legT = d.ch.armT = 0;
    if (now) d.ch.teleport(d.x, d.z, 0);
  }

  /** A bullet (or a fist) landed; at: { x, y, z, zone, side, head } from the combat code. */
  hit(d, amount, dx, dz, at) {
    d.health = Math.max(0, d.health - amount);
    const q = this.pend.get(d) || { d: 0, head: false };
    q.d += amount;
    q.head ||= !!at?.head;
    if (!q.zone || at?.head) q.zone = at?.zone || 'body';
    q.y = at?.y ?? d.ch.y + 1.3;
    q.m = Math.hypot(this.game.player.x - d.ch.x, this.game.player.z - d.ch.z);
    this.pend.set(d, q);
    if (d.health > 0 || d.state !== 'up') return;
    d.state = 'dead';
    d.t = RANGE.back;
    d.ch.animState.mode = 'dead';
    if (at) d.ch.fall(dx, dz, at);
    else (d.ch.vx += dx * 1.6), (d.ch.vz += dz * 1.6);
  }

  hideNumber(n) {
    n.t = 0;
    n.el.className = '';
    n.el.style.opacity = 0;
  }

  update(dt) {
    if (!this.on) return;
    const g = this.game;
    const ch = g.player.ch;
    const C = g.combat;
    for (const id of GUN_IDS) C.ammo[id] = WEAPONS[id].maxAmmo - C.clip[id];
    // The alley is as far as one can go.
    const x = clamp(ch.x, ALLEY.x0, ALLEY.x1);
    const z = clamp(ch.z, ALLEY.z0 + 0.4, ALLEY.z1);
    if (x !== ch.x) (ch.x = x), (ch.vx = 0);
    if (z !== ch.z) (ch.z = z), (ch.vz = 0);
    for (const d of this.dummies) {
      const c = d.ch;
      if (d.state === 'dead' && (d.t -= dt) <= 0) this.raise(d);
      c.vx = damp(c.vx, 0, 6, dt);
      c.vz = damp(c.vz, 0, 6, dt);
      g.physics.moveCharacter(c, dt);
      if (d.state === 'up') {
        c.x = damp(c.x, d.x, 3, dt);
        c.z = damp(c.z, d.z, 3, dt);
        c.heading = dampAngle(c.heading, 0, 5, dt);
      }
      c.animState.speed = 0;
      d.actor.down = d.state !== 'up';
    }
    for (const [d, q] of this.pend) {
      const n = this.numbers.reduce((a, b) => (b.t < a.t ? b : a));
      Object.assign(n, { t: RANGE.number, x: d.ch.x + (Math.random() - 0.5) * 0.5, y: q.y + 0.25, z: d.ch.z });
      n.el.textContent = num(Math.round(q.d));
      n.el.className = `on${q.head ? ' head' : ''}${d.health <= 0 ? ' kill' : ''}`;
      this.last = { zone: q.zone, head: q.head, d: Math.round(q.d), h: Math.round(d.health), m: Math.round(q.m) };
    }
    this.pend.clear();
    this.say();
  }

  lateUpdate(dt) {
    if (!this.on) return;
    for (const d of this.dummies) {
      d.ch.sync(dt);
      d.ch.animate(dt);
      d.box.visible = this.boxes;
      if (!this.boxes) continue;
      placeHitboxes(d.ch).forEach((c, i) => {
        const m = d.box.children[i];
        m.position.set((c.wa[0] + c.wb[0]) / 2, (c.wa[1] + c.wb[1]) / 2, (c.wa[2] + c.wb[2]) / 2);
        m.quaternion.setFromUnitVectors(UP, V.set(c.wb[0] - c.wa[0], c.wb[1] - c.wa[1], c.wb[2] - c.wa[2]).normalize());
      });
    }
    const cam = this.game.camera;
    for (const n of this.numbers) {
      if (n.t <= 0) continue;
      n.t -= dt;
      if (n.t <= 0) {
        this.hideNumber(n);
        continue;
      }
      const u = 1 - n.t / RANGE.number;
      V.set(n.x, n.y, n.z).project(cam);
      const off = V.z > 1;
      n.el.style.opacity = off ? 0 : Math.min(1, (1 - u) * 3).toFixed(2);
      if (!off) n.el.style.transform = `translate(${((V.x * 0.5 + 0.5) * viewport.w + 44).toFixed(1)}px, ${((0.5 - V.y * 0.5) * viewport.h - u * 46).toFixed(1)}px) translate(-50%, -50%) scale(${(1 + 0.5 * Math.max(0, 1 - u * 6)).toFixed(2)})`;
    }
  }

  // ------------------------------------------------------------------ a close look at the guns
  openView() {
    const g = this.game;
    if (this.view) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#2b3038');
    const key = new THREE.DirectionalLight('#fff0dc', 3.4);
    key.position.set(2, 3, 1.6);
    const rim = new THREE.DirectionalLight('#a9cdf5', 1.8);
    rim.position.set(-2.5, 1.2, -1.5);
    scene.add(key, rim, new THREE.HemisphereLight('#d3e2f3', '#77695a', 1.25));
    this.view = { scene, camera: new THREE.PerspectiveCamera(20, 1, 0.02, 30), yaw: 1.05, pitch: 0.18, zoom: 1, open: 0, wantOpen: false, kick: 0 };
    this.gun = Math.max(0, GUN_IDS.indexOf(g.combat.cur));
    this.showGun();
    g.hud.setPrompt('');
    if (g.state === 'playing') g.openPanel('guns');
    else g.menus.show('guns', true);
    g.engine.view = this.view;
    window.addEventListener('pointerdown', this._down);
    window.addEventListener('pointermove', this._move);
    window.addEventListener('pointerup', this._up);
    window.addEventListener('pointercancel', this._up);
  }

  /** Called when any other menu (or none) replaces the viewer. */
  closeView() {
    if (!this.view) return;
    this.view = null;
    this.drag = null;
    this.game.engine.view = null;
    window.removeEventListener('pointerdown', this._down);
    window.removeEventListener('pointermove', this._move);
    window.removeEventListener('pointerup', this._up);
    window.removeEventListener('pointercancel', this._up);
  }

  showGun() {
    const W = this.view;
    if (W.mesh) W.scene.remove(W.mesh);
    const id = GUN_IDS[this.gun];
    W.mesh = createWeaponMesh(id);
    const { parts, model } = W.mesh.userData;
    W.parts = parts;
    W.model = model;
    W.motion = new GunMotion(model, parts);
    W.box = new THREE.Box3().setFromObject(W.mesh);
    W.open = 0;
    W.wantOpen = false;
    W.scene.add(W.mesh);
    if (this.on) this.game.combat.select(id);
  }

  onDown(e) {
    if (e.target.closest?.('.panel, .dl-nav')) return;
    this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }

  onMove(e) {
    const D = this.drag;
    if (!D || !this.view || e.pointerId !== D.id) return;
    const { x: dx, y: dy } = viewport.delta(e.clientX - D.x, e.clientY - D.y);
    D.x = e.clientX;
    D.y = e.clientY;
    this.view.yaw -= dx * 0.011;
    this.view.pitch = clamp(this.view.pitch + dy * 0.009, -1.45, 1.45);
  }

  updateView(dt) {
    const W = this.view;
    if (!W) return;
    const { parts: P, model: M, motion } = W;
    W.open = damp(W.open, W.wantOpen ? 1 : 0, 6, dt);
    const o = W.open < 0.004 ? 0 : W.open;
    motion.rack = o;
    motion.open = M.action === 'revolver' ? o : 0;
    motion.update(dt, false, true);
    if (P.mag) {
      const r = P.mag.userData.rest;
      if (M.action === 'revolver') {
        P.mag.visible = o > 0.5;
        P.mag.position.set(M.openAt[0], M.openAt[1], 0.02 - 0.06 * o);
      } else P.mag.position.set(r.x, r.y - 0.1 * o, r.z);
    }
    if (P.round) {
      P.round.visible = o > 0.05;
      const [x, y, z] = M.points.load || M.points.mag;
      P.round.position.set(x, y - 0.06 * o, z);
    }
    W.kick = damp(W.kick, 0, 9, dt);
    W.mesh.position.z = -0.03 * W.kick;
    W.mesh.rotation.x = -0.1 * W.kick;
    // The gun to the left of the panel, filling most of what is free.
    const cam = W.camera;
    const aspect = viewport.w / viewport.h;
    if (cam.aspect !== aspect) (cam.aspect = aspect), cam.updateProjectionMatrix();
    const wide = aspect > 1.1;
    const tan = Math.tan((cam.fov * Math.PI) / 360);
    const c = W.box.getCenter(V);
    const len = W.box.max.z - W.box.min.z;
    const high = W.box.max.y - W.box.min.y;
    const free = wide ? 0.95 - Math.min(400, viewport.w / 2) / viewport.w : 1;
    const dist = Math.max(len / (2 * tan * aspect * free * 0.9), high / (2 * tan * 0.62)) * W.zoom;
    const cp = Math.cos(W.pitch);
    cam.position.set(c.x + Math.sin(W.yaw) * cp * dist, c.y + Math.sin(W.pitch) * dist, c.z + Math.cos(W.yaw) * cp * dist);
    cam.lookAt(c);
    // (Shift the picture, not the gun, so it turns about its own middle.)
    const w = viewport.w;
    const h = viewport.h;
    cam.setViewOffset(w, h, wide ? (w * (1 - free)) / 2 : 0, wide ? h * 0.05 : h * 0.18, w, h);
  }

  viewHTML() {
    const id = GUN_IDS[this.gun];
    const G = GUNS[id];
    const row = (k, v) => `<div class="stat"><span>${t(k)}</span><b dir="auto">${v}</b></div>`;
    return `
      <div class="screen screen-dealer">
        <div class="dl-nav">
          <button class="mbtn small dl-arrow" data-act="rangeprev" aria-label="prev">${ICONS.left}</button>
          <div class="dl-name"><b>${t('w_' + id)}</b><small>${t('rgTurn')} · ${this.gun + 1}/${GUN_IDS.length}</small></div>
          <button class="mbtn small dl-arrow" data-act="rangenext" aria-label="next">${ICONS.right}</button>
        </div>
        <div class="panel shop-panel dealer-panel rg-view">
          <div class="shop-head">
            <div class="panel-title">${t('range')}</div>
            <button class="mbtn small shop-x" data-act="rangeback" aria-label="${t('close')}">${ICONS.close}</button>
          </div>
          <div class="stats">
            ${row('rgDamage', G.pellets ? `${num(G.pellets)} × ${num(G.dmg)}` : num(G.dmg))}
            ${row('rgRate', G.perSecond)}
            ${row('rgClip', num(G.clip))}
            ${row('rgEff', t('rgMetres', { n: num(G.eff) }))}
            ${row('rgLength', t('rgCm', { n: num(Math.round(G.length * 100)) }))}
          </div>
          <div class="rg-acts">
            <button class="mbtn small primary" data-act="rangeshoot">${t('rgShoot')}</button>
            <button class="mbtn small" data-act="rangeopen">${t(this.view?.wantOpen ? 'rgClose' : 'rgOpen')}</button>
            <button class="mbtn small" data-act="rangezoom">${t(this.view?.zoom < 1 ? 'rgFar' : 'rgNear')}</button>
          </div>
        </div>
      </div>`;
  }

  onMenuAct(act) {
    const g = this.game;
    const W = this.view;
    if (act === 'rangego') return this.enter();
    if (act === 'rangelook') return this.openView();
    if (!W) return;
    if (act === 'rangeprev' || act === 'rangenext') {
      this.gun = (this.gun + (act === 'rangenext' ? 1 : -1) + GUN_IDS.length) % GUN_IDS.length;
      this.showGun();
    } else if (act === 'rangeshoot') {
      W.wantOpen = false;
      W.motion.shoot();
      W.kick = 1;
      return;
    } else if (act === 'rangeopen') W.wantOpen = !W.wantOpen;
    else if (act === 'rangezoom') W.zoom = W.zoom < 1 ? 1 : 0.5;
    else if (act === 'rangeback') {
      if (g.menus.stack.length) g.menus.goBack();
      else g.resume();
      return;
    }
    g.menus.rerender();
  }
}

// ---------------------------------------------------------------------- textures of the range
function canvas(n, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  draw(c.getContext('2d'), n);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function speckle(color, amount) {
  return canvas(256, (x, n) => {
    x.fillStyle = color;
    x.fillRect(0, 0, n, n);
    for (let i = 0; i < 6000; i++) {
      const l = Math.random() < 0.5 ? 0 : 255;
      x.fillStyle = `rgba(${l},${l},${l},${(Math.random() * amount) / 255})`;
      const s = 1 + Math.random() * 3;
      x.fillRect(Math.random() * n, Math.random() * n, s, s);
    }
  });
}

function planks() {
  return canvas(128, (x, n) => {
    x.fillStyle = '#a97c49';
    x.fillRect(0, 0, n, n);
    for (let i = 0; i < 160; i++) {
      x.fillStyle = `rgba(70,40,15,${Math.random() * 0.12})`;
      x.fillRect(0, Math.random() * n, n, 1);
    }
    x.fillStyle = '#6d4a26';
    for (const y of [31, 63, 95]) x.fillRect(0, y, n, 3);
    x.fillStyle = '#8b6236';
    x.fillRect(0, 0, 13, n);
    x.fillRect(n - 13, 0, 13, n);
  });
}

function distanceSign(text) {
  const group = new THREE.Group();
  const tex = canvas(128, (x, n) => {
    x.fillStyle = '#f3efe4';
    x.fillRect(0, 0, n, n);
    x.strokeStyle = '#c8332e';
    x.lineWidth = 8;
    x.strokeRect(4, 4, n - 8, n - 8);
    x.fillStyle = '#1c1c1c';
    x.font = '700 38px Vazirmatn, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.direction = 'rtl';
    x.fillText(text, n / 2, n / 2);
  });
  const wood = new THREE.MeshStandardMaterial({ color: '#7a5a36', roughness: 0.85 });
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.5, 0.06), wood);
  post.position.y = 0.75;
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.42, 0.03), [wood, wood, wood, wood, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), wood]);
  board.position.set(0, 1.4, 0.05);
  post.castShadow = board.castShadow = true;
  group.add(post, board);
  return group;
}

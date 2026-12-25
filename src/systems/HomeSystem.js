import { Interior } from '../home/Interior.js';
import { F0, F1, SOLIDS, SLABS, SPOTS, STEPS, ARRIVE, SEAT, DRESS, IN, PLOT, floorAt, inside, rails, roomAt, toMap, toPlan, walls } from '../home/plan.js';
import { makeOBB, pointInCollider } from '../physics/Collision.js';
import { setFloorHook } from '../entities/Character.js';
import { POI } from '../world/CityLayout.js';
import { HOME } from '../config/tuning.js';
import { t, addStrings, num } from '../core/i18n.js';
import { clamp, damp, dampAngle } from '../core/math.js';

addStrings('en', {
  hmEnter: 'Go in',
  hmExit: 'Go out',
  hmExitP: 'Street door',
  hmBed: 'Bed',
  hmCloset: 'Wardrobe',
  hmClosetDo: 'Get changed',
  hmSofa: 'Sofa',
  hmSit: 'Sit down',
  hmTv: 'Television',
  hmTvOn: 'Switch on',
  hmTvOff: 'Switch off',
  hmTea: 'Samovar',
  hmTeaDo: 'Have tea',
  hmTeaDone: 'A glass of fresh tea. Good for you',
  hmTeaWait: 'The tea is still brewing',
  hmWelcome: 'Your flat is upstairs, on the first floor',
});
addStrings('fa', {
  hmEnter: 'برو تو',
  hmExit: 'برو بیرون',
  hmExitP: 'در کوچه',
  hmBed: 'تخت',
  hmCloset: 'کمد لباس',
  hmClosetDo: 'عوض کردن لباس',
  hmSofa: 'مبل',
  hmSit: 'بنشین',
  hmTv: 'تلویزیون',
  hmTvOn: 'روشن کن',
  hmTvOff: 'خاموش کن',
  hmTea: 'سماور',
  hmTeaDo: 'چای بریز',
  hmTeaDone: 'یک استکان چای تازه‌دم؛ نوش جان',
  hmTeaWait: 'چای هنوز دم نکشیده',
  hmWelcome: 'خانه‌ات طبقهٔ اول است؛ از پله‌ها برو بالا',
});

/**
 * The player's home from the inside (home/plan.js, home/Interior.js). It stands where the block of
 * flats stands: going in takes the solid block out of the way and puts the walls, the stairs and the
 * furniture in its place, so the street goes on outside the windows. No guns are drawn in here, and
 * the game is always saved as if one stood on the doorstep.
 */
export class HomeSystem {
  constructor(game) {
    this.game = game;
    this.on = false;
    this.sitting = false;
    this.tvOn = false;
    this.dark = 0; // the picture: 0 seen, 1 black
    this.then = null; // what happens once it is black
    this.teaAt = null;
    this.veil = document.createElement('div');
    this.veil.className = 'veil';
    game.uiRoot.append(this.veil);
  }

  // ------------------------------------------------------------------ building it, once
  build() {
    if (this.inner) return;
    const g = this.game;
    this.inner = new Interior(g.scene);
    this.solids = [];
    const add = (x0, x1, z0, z1, y0, y1, tag, more) => {
      const [x, z] = toMap((x0 + x1) / 2, (z0 + z1) / 2);
      const c = makeOBB(x, z, (x1 - x0) / 2, (z1 - z0) / 2, PLOT.h, y0, y1, tag);
      this.solids.push(g.physics.addStatic(Object.assign(c, more)));
    };
    const low = { noRay: true }; // (nothing the camera has to stay in front of)
    for (const w of walls()) add(...w, 'wall');
    for (const s of SLABS) add(s.x0, s.x1, s.z0, s.z1, s.y0, s.y1, 'floor', low);
    add(IN.x0, IN.x1, IN.z0, IN.z1, F0 - 0.2, F0, 'floor', low);
    for (const s of STEPS) add(s.x0, s.x1, s.z0, s.z1, F0 - 0.2, s.top, 'floor', low);
    for (const r of rails()) add(...r, 'rail', low);
    for (const [x0, x1, z0, z1, h, y] of SOLIDS) add(x0, x1, z0, z1, y, y + h, 'furniture', low);
    // The solid block of flats, in whose place all this is.
    const [bx, bz] = toMap((IN.x0 + IN.x1) / 2, (IN.z0 + IN.z1) / 2);
    this.block = g.physics.queryStatic(bx - 1, bz - 1, bx + 1, bz + 1, []).filter((c) => c.tag === 'building' && pointInCollider(c, bx, bz));
  }

  /** Swap the solid block for the rooms, or back. */
  open(on) {
    const g = this.game;
    this.on = on;
    this.sitting = false;
    if (!this.inner) return;
    this.inner.root.visible = on;
    for (const c of this.solids) c.disabled = !on;
    for (const c of this.block) c.disabled = on;
    setFloorHook(on ? this.floor : null);
    g.weather.roof = on;
    if (!on) {
      g.camRig.room = null;
      this.tvOn = false;
      this.inner.tv.show(false);
      this.inner.shade.visible = false;
    }
  }

  floor = (x, z, y) => {
    const [u, v] = toPlan(x, z);
    return inside(u, v, 0.3) ? floorAt(u, v, y) : null;
  };

  // ------------------------------------------------------------------ in and out
  /** Black, then `fn`, then back again. */
  fade(fn) {
    if (!this.then) this.then = fn;
  }

  enter() {
    const g = this.game;
    if (g.police?.stars > 0) return g.hud.toast(t('homeWanted'), 'bad', 2200);
    if (g.missions?.active) return g.hud.toast(t('homeMission'), 'bad', 2200);
    g.audio?.play('door-open', g.player.x, g.player.z);
    this.fade(() => this.arrive());
  }

  arrive() {
    const g = this.game;
    const p = g.player;
    if (p.state !== 'foot' || !p.alive) return;
    this.build();
    this.open(true);
    this.held = g.combat.cur;
    g.combat.setAiming(false);
    g.combat.select('fists');
    const [x, z] = toMap(ARRIVE.x, ARRIVE.z);
    p.spawn(x, z, ARRIVE.heading + PLOT.h);
    g.camRig.snapBehind(ARRIVE.heading + PLOT.h);
    g.audio?.play('door', x, z);
    if (!this.told) g.hud.toast(t('hmWelcome'), '', 3600);
    this.told = true;
    g.bus.emit('home', { on: true });
  }

  leave() {
    const g = this.game;
    g.audio?.play('door-open', g.player.x, g.player.z);
    this.fade(() => {
      if (!this.on) return;
      this.open(false);
      const at = this.doorstep;
      g.player.spawn(at.x, at.z, at.heading);
      g.camRig.snapBehind(at.heading);
      g.audio?.play('door', at.x, at.z);
      if (this.held && this.held !== 'fists') g.combat.select(this.held);
      g.bus.emit('home', { on: false });
    });
  }

  /** In front of the green door, looking at the street. */
  get doorstep() {
    return { x: POI.home.x, z: POI.home.z, heading: Math.PI / 2 + PLOT.h };
  }

  // ------------------------------------------------------------------ what there is to do
  context() {
    if (!this.on) return null;
    const none = { label: '', prompt: '' };
    const p = this.game.player;
    if (this.then || p.state !== 'foot') return none;
    if (this.sitting) return this.offer('hmTv', this.tvOn ? 'hmTvOff' : 'hmTvOn', () => this.switchTv());
    const [u, v] = toPlan(p.x, p.z);
    let best = null;
    let near = 1;
    for (const [id, s] of Object.entries(SPOTS)) {
      const d = Math.hypot(u - s.x, v - s.z) / s.r;
      if (d < near && Math.abs(p.ch.y - s.y) < 1) (near = d), (best = id);
    }
    switch (best) {
      case 'exit':
        return this.offer('hmExitP', 'hmExit', () => this.leave());
      case 'bed':
        return this.offer('hmBed', 'svcHome', () => this.sleep());
      case 'closet':
        return this.offer('hmCloset', 'hmClosetDo', () => this.dress());
      case 'sofa':
        return this.offer('hmSofa', 'hmSit', () => this.sit());
      case 'tv':
        return this.offer('hmTv', this.tvOn ? 'hmTvOff' : 'hmTvOn', () => this.switchTv());
      case 'tea':
        return this.offer('hmTea', 'hmTeaDo', () => this.tea());
      default:
        return none;
    }
  }

  offer(what, label, run) {
    return { label: t(label), prompt: `${t(what)} — ${t(label)}`, run };
  }

  sleep() {
    this.fade(() => this.game.economy.rest());
  }

  dress() {
    const g = this.game;
    const [x, z] = toMap(DRESS.x, DRESS.z);
    g.player.ch.teleport(x, z, DRESS.heading + PLOT.h, F1);
    g.audio?.play('door-open', x, z);
    g.wardrobe.open(true);
  }

  sit() {
    this.sitting = true;
    this.game.audio?.play('step-grass');
  }

  switchTv() {
    this.tvOn = !this.tvOn;
    this.inner.tv.show(this.tvOn);
    this.game.audio?.play('ui');
  }

  tea() {
    const g = this.game;
    const now = g.world.hours;
    if (this.teaAt !== null && (now - this.teaAt + 24) % 24 < HOME.tea.every) return g.hud.toast(t('hmTeaWait'), '', 1600);
    this.teaAt = now;
    g.player.heal(HOME.tea.heal);
    g.audio?.play('eat');
    g.hud.toast(`${t('hmTeaDone')}  +${num(HOME.tea.heal)}`, 'heart', 2000);
  }

  /** Is the hero held by the house (seated, or the picture is going dark)? Asked before they walk. */
  holds(dt, input) {
    if (!this.on && !this.then) return false;
    const p = this.game.player;
    const ch = p.ch;
    const s = ch.animState;
    if (this.sitting && !this.then) {
      const mv = input.move();
      if (Math.hypot(mv.x, mv.y) > 0.35 || input.pressed('jump')) this.stand();
    }
    if (!this.sitting && !this.then) return false;
    ch.vx = ch.vz = 0;
    s.speed = 0;
    s.moveX = 0;
    s.moveZ = 1;
    p.pace = 0;
    if (this.sitting) {
      const [x, z] = toMap(SEAT.x, SEAT.z);
      ch.x = damp(ch.x, x, 9, dt);
      ch.z = damp(ch.z, z, 9, dt);
      ch.heading = dampAngle(ch.heading, SEAT.heading + PLOT.h, 9, dt);
      ch.y = F1 + SEAT.y;
      s.mode = 'bench';
    } else s.mode = 'locomotion';
    return true;
  }

  stand() {
    const [x, z] = toMap(SPOTS.sofa.x, SPOTS.sofa.z);
    this.sitting = false;
    this.game.player.ch.teleport(x, z, undefined, F1);
    this.game.player.ch.animState.mode = 'locomotion';
  }

  /** What the steps sound like: stone on the stairs and in the kitchen, boards elsewhere. */
  underfoot() {
    const p = this.game.player;
    const [u, v] = toPlan(p.x, p.z);
    return p.ch.y > F1 - 0.5 && v > 137.7 && u > 6.5 ? 'wood' : 'hard';
  }

  // ------------------------------------------------------------------ every frame
  update(dt) {
    const g = this.game;
    if (this.then) {
      this.dark = Math.min(1, this.dark + dt / HOME.fade);
      if (this.dark >= 1) {
        const fn = this.then;
        this.then = null;
        fn();
      }
    } else if (this.dark > 0) this.dark = Math.max(0, this.dark - dt / HOME.fade);
    if (this.dark !== this.shown) {
      this.shown = this.dark;
      this.veil.style.opacity = this.dark.toFixed(2);
    }
    if (!this.on) return;
    const p = g.player;
    const [u, v] = toPlan(p.x, p.z);
    // Taken elsewhere (the hospital, the police, a mission): the house closes behind them.
    if (!inside(u, v, 0.6) || p.inVehicle) return this.open(false);
    const r = roomAt(u, v, p.ch.y);
    g.camRig.room = { y0: r.id === 'landing' && p.ch.y < F1 - 0.5 ? p.ch.y : r.y0, y1: p.ch.y > F0 + 0.3 && r.id === 'hall' && u < 8 && v < 134.6 ? r.y1 + 2.9 : r.y1, dist: HOME.camera };
    this.inner.tv.update(dt);
  }

  lateUpdate(dt) {
    if (!this.on) return;
    const g = this.game;
    const I = this.inner;
    const ch = g.player.ch;
    const [u, v] = toPlan(ch.x, ch.z);
    for (const d of I.doors) {
      const near = ch.y > F1 - 0.6 && Math.abs(u - d.x) < 0.9 && Math.abs(v - d.z) < 1.35;
      const was = d.open;
      d.open = near ? Math.min(1, d.open + dt * 3.2) : Math.max(0, d.open - dt * 1.8);
      if (near && was === 0) g.audio?.play('door-open', ch.x, ch.z, 0.5);
      if (!near && was > 0 && d.open === 0) g.audio?.play('door', ch.x, ch.z, 0.4);
      const k = d.open * d.open * (3 - 2 * d.open);
      d.g.rotation.y = -k * 1.75;
    }
    I.shade.visible = !this.sitting;
    I.shade.position.set(u, floorAt(u, v, ch.y) + 0.022, v);
  }

  /** After the sky is set for this frame: the light in the rooms. */
  light() {
    if (!this.on) return;
    const g = this.game;
    const { sky } = g.world;
    const q = g.settings.preset;
    this.inner.setLight(sky, g.world.night, !!q.shadows);
    if (!q.shadows) sky.sun.intensity *= 0.55;
    // (Without the light map nothing but the sky lights the hero at night.)
    if (!g.engine.field.on) sky.hemi.intensity *= 1 + g.world.night * 1.2;
  }

  /** The lamps over the hero's head, for the light map (game/NightLights.js). */
  lamps(f) {
    const y = this.game.player.ch.y > F0 + 2.6 ? F1 : F0;
    const list = y === F1 ? [[8.4, 134.6], [11.3, 140.7], [5.6, 140.7], [10.5, 146], [5.1, 146]] : [[10.8, 134.6], [5.4, 135.4]];
    for (const [u, v] of list) {
      const [x, z] = toMap(u, v);
      f.round(x, z, y + 2.5, 7.5, 3.4, 2.5, 1.5);
    }
  }

  /** Does the light of a street lamp or a sign stop at our walls? */
  shuts(x, z) {
    const [u, v] = toPlan(x, z);
    return inside(u, v, 3.2);
  }

  onRespawn() {
    if (this.on) this.open(false);
  }

  reset() {
    this.then = null;
    this.dark = 0;
    this.teaAt = null;
    if (this.on) this.open(false);
  }

  /** Where the game goes on from a save made in here. */
  savePos(pos) {
    return this.on ? this.doorstep : pos;
  }
}


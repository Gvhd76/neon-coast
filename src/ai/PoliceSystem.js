import { Character } from '../entities/Character.js';
import { policeAppearance } from '../entities/CharacterModel.js';
import { Helicopter } from '../entities/Helicopter.js';
import { PathFollower, steerTo, steerBack, speedControl, obstacleAhead } from './Driver.js';
import { RNG, clamp, damp, dampAngle, lerp, wrapAngle, formatMoney } from '../core/math.js';
import { WORLD, roadDistance } from '../world/CityLayout.js';
import { ROAD_HALF, forestLane, forestRoadDistance, inForest } from '../world/Wilds.js';
import { t } from '../core/i18n.js';
import { WEAPONS, holdWeapon, wearGuns, showGun, showWorn } from '../combat/Weapons.js';
import { POLICE, AI, HELI, REWARDS } from '../config/tuning.js';
import { HEALTH } from '../config/weapons.js';
import { canSee } from './Mind.js';
import { view } from './PedMind.js';
import { sendRound, flankGoal } from './Tactics.js';
import { behind, leaveCover, eyeOf } from './Gunner.js';

const TMP = { x: 0, z: 0 };
const TMP2 = { x: 0, z: 0 };

const VIEW = Object.fromEntries(['cop', 'copSearch', 'copCar', 'copCarSearch'].map((k) => [k, view(AI.view[k])]));
const EYE = { x: 0, y: 0, z: 0 };
const AT = { x: 0, y: 0, z: 0 };

const { units: UNITS, crimes: CRIMES, officerRun: OFFICER_RUN } = POLICE;

// (The walking helpers of the pedestrians keep their detour in these fields.)
const patrolBody = (o) => {
  if (o.turnT === undefined) (o.turnT = 0), (o.turnSide = 0);
  return o;
};
const letGo = (g, o) => {
  g.turns?.drop(o);
  g.talk?.hush(o.ch);
};

/**
 * Wanted level (1-6 stars) and the arcade police response: pursuit cars that route through the
 * streets and ram at higher levels, officers who get out to arrest you, roadblocks from three
 * stars and a helicopter with a searchlight from four (a marksman on board at six). They work as a group: one car stays on the
 * player's tail while others cut off the streets ahead and behind; on foot they come round from the
 * sides and only a few shoot at a time. They have to see the player themselves (a view cone, no
 * looking through walls). Out of sight long enough and the stars start flashing while they comb the
 * streets round the last place they saw; stay hidden and they give up.
 */
export class PoliceSystem {
  constructor(game) {
    this.game = game;
    this.roads = game.world.roads;
    this.rng = new RNG(5150);
    this.heat = 0;
    this.units = [];
    this.officers = [];
    this.officerPool = [];
    this.lastKnown = { x: 0, z: 0 };
    this.unseenT = 0;
    this.waitT = 0; // waiting for the first of them to get there
    this.looked = false;
    this.escape = 0; // 0..1: how far they are from giving up
    this.searching = false;
    this.spawnT = 0;
    this.blockT = 12;
    this.bust = 0;
    this.seen = false;
    this.heli = new Helicopter(game);
    this.heliT = 0; // until they can send another one
    this.chases = 0;
    this.patrolT = 4;
    this.carPatrolT = 6;
    this.patrolLookT = 0;
    this.planT = 0;
    this.unreported = null; // a crime nobody has rung the police about yet
    this.trail = { x: 0, z: 0 }; // which way the player was going when last seen
    this.trailV = 0;
    this.places = []; // where they are looking
    game.police = this;
    const bus = game.bus;
    bus.on('crime', (e) => this.onCrime(e));
    bus.on('carjack', ({ v }) => this.onCarjack(v));
    bus.on('vehicle-enter', (v) => {
      if (v.police && !v.jackReported) this.onCrime({ type: 'steal-police', x: v.x, z: v.z });
      v.jackReported = true;
    });
    bus.on('impact', ({ v, other, speed }) => {
      if (speed < 5 || !other) return;
      const pv = game.player.driving;
      if (pv && ((v === pv && other.police && other.ai?.kind === 'police') || (other === pv && v.police && v.ai?.kind === 'police'))) {
        const now = game.world.time;
        if (now - (this.lastRam || -9) > 1.5) {
          this.lastRam = now;
          this.onCrime({ type: 'ram-police', x: v.x, z: v.z });
        }
      }
    });
    bus.on('explosion', ({ v, x, z }) => {
      const near = Math.hypot(game.player.x - x, game.player.z - z) < 40;
      if (!near) return;
      if (v?.police && !v.lent) this.onCrime({ type: 'destroy-police', x, z });
      else if (this.stars > 0 || this.copNear(x, z, 60)) this.onCrime({ type: 'explosion', x, z });
    });
    bus.on('heli-down', ({ x, z }) => this.onHeliDown(x, z));
    bus.on('character-hit', ({ ch, v, speed, nx, nz }) => ch.officer && this.hitOfficer(ch.officer, v, speed, nx, nz));
  }

  get stars() {
    return Math.min(POLICE.maxStars, Math.floor(this.heat));
  }

  // ------------------------------------------------------------------ crimes
  onCrime(e) {
    const c = CRIMES[e.type];
    if (!c) return;
    const g = this.game;
    if (!g.player.alive || g.player.state === 'busted') return;
    if (g.missions?.active?.data?.deputy) return; // (at work for them just now)
    const witnessed = this.stars > 0 || this.copNear(e.x, e.z, 55) || this.rng.next() < c[2];
    if (!witnessed) {
      // Not yet - but somebody who saw it may still make the call (PedMind).
      this.unreported = { type: e.type, t: g.world.time };
      return;
    }
    this.unreported = null;
    const before = this.stars;
    this.heat = clamp(Math.max(this.heat + c[1], c[0] + 0.02), 0, POLICE.maxStars + 0.99);
    this.lastKnown.x = g.player.x;
    this.lastKnown.z = g.player.z;
    this.unseenT = this.waitT = 0;
    if (before === 0) this.looked = false;
    this.searching = false;
    if (this.stars > before) {
      g.audio?.play('star');
      if (before === 0) {
        this.chases++;
        this.spawnT = 1.5;
        g.hud.toast(t('wantedToast'), 'bad', 1800);
      }
      g.bus.emit('wanted', { stars: this.stars });
    }
  }

  /** Their helicopter has been shot down: no other one for a while. */
  onHeliDown(x, z) {
    const g = this.game;
    this.heliT = HELI.pause;
    this.onCrime({ type: 'destroy-heli', x, z });
    g.addMoney(REWARDS.heli, 'heli');
    g.statsData.helis = (g.statsData.helis || 0) + 1;
    g.hud.toast(t('heliDown', { m: formatMoney(REWARDS.heli) }), 'good', 4200);
    g.save.saveNow('reward');
  }

  /** A passer-by has rung the police about what the player did. */
  report(x, z) {
    const u = this.unreported;
    this.unreported = null;
    const now = this.game.world.time;
    this.game.chaos?.reported(x, z);
    if (!u || now - u.t > 40 || this.stars > 0) return false;
    const c = CRIMES[u.type];
    this.heat = clamp(Math.max(this.heat + c[1], c[0] + 0.02), 0, POLICE.maxStars + 0.99);
    // They come to where it happened, not to wherever the player is by now.
    this.lastKnown.x = x;
    this.lastKnown.z = z;
    this.unseenT = POLICE.loseSight;
    this.waitT = 0;
    this.looked = false;
    this.trailV = 0;
    this.chases++;
    this.spawnT = 1;
    this.game.audio?.play('star');
    this.game.hud.toast(t('wantedToast'), 'bad', 1800);
    this.game.bus.emit('wanted', { stars: this.stars });
    return true;
  }

  /** Shots, a fight or a crash within earshot of a foot patrol: they go and look. */
  hear(type, x, z, loud) {
    if (type === 'horn') return;
    for (const o of this.officers) {
      if (o.state !== 'patrol' || Math.hypot(o.ch.x - x, o.ch.z - z) > loud * 1.2) continue;
      if (o.check && o.check.sev > (type === 'gun' ? 2 : 1)) continue;
      o.check = { x, z, t: 14, sev: type === 'gun' || type === 'explosion' ? 2 : 1 };
    }
  }

  say(topic, who, urgent) {
    return this.game.talk?.say(topic, who, urgent);
  }

  /** Can someone at (x, y, z) looking along `heading` see the player? */
  spots(x, y, z, heading, v) {
    const p = this.game.player;
    (EYE.x = x), (EYE.y = y), (EYE.z = z);
    (AT.x = p.x), (AT.y = (p.driving ? p.driving.y : p.ch.y) + 1.2), (AT.z = p.z);
    return canSee(this.game.physics, EYE, heading, AT, v);
  }

  // ------------------------------------------------------------------ the pursuit as a group
  /**
   * Hands out the jobs: the nearest car stays on the player's tail, the second makes for the next
   * junction ahead, the fourth for a street to the side or behind, the rest follow. While they are
   * searching, each gets its own streets to comb.
   */
  plan() {
    const p = this.game.player;
    const L = this.units.filter((u) => u.state === 'pursue');
    if (this.searching) {
      this.planSearch(L);
      return;
    }
    this.places.length = 0;
    for (const u of L) u.search = null;
    if (!this.seen) return; // (they only know what they saw)
    const d = (u) => Math.hypot(u.v.x - p.x, u.v.z - p.z);
    L.sort((a, b) => d(a) - d(b));
    const pv = p.driving;
    const sp = pv ? pv.speed : 0;
    const exits = this.exits(sp > 6 ? Math.atan2(pv.vx, pv.vz) : null);
    L.forEach((u, i) => {
      u.cutT = Math.max(0, (u.cutT || 0) - 0.8);
      const at = i % 2 === 0 || i > 3 || u.cutT > 0 ? null : exits[(i - 1) / 2];
      const job = at ? 'cut' : 'chase';
      if (job === 'cut' && u.job !== 'cut') this.say('copFlank', u.v);
      u.job = job;
      if (at && (!u.at || Math.hypot(u.at.x - at.x, u.at.z - at.z) > 6)) {
        u.at = { x: at.x, z: at.z };
        u.routeT = 0;
      } else if (!at) u.at = null;
    });
  }

  /**
   * The junctions the player can get away through, the likeliest first: along the way they are
   * driving (`h`, null when they stand still), then to the sides and behind.
   */
  exits(h) {
    const p = this.game.player;
    const out = [];
    for (const n of this.roads.nodes) {
      if (n.ring) continue;
      const dx = n.x - p.x;
      const dz = n.z - p.z;
      const d = Math.hypot(dx, dz);
      const near = h === null ? 14 : 45;
      if (d < near || d > (h === null ? 120 : 170)) continue;
      const a = Math.atan2(dx, dz);
      const off = h === null ? 0 : Math.abs(wrapAngle(a - h));
      out.push({ x: n.x, z: n.z, a, score: off * 55 + Math.abs(d - (h === null ? 40 : 95)) });
    }
    out.sort((a, b) => a.score - b.score);
    // One per direction.
    const pick = [];
    for (const e of out) {
      if (pick.length >= 3) break;
      if (pick.every((k) => Math.abs(wrapAngle(k.a - e.a)) > 0.7)) pick.push(e);
    }
    return pick;
  }

  /** Every car looks somewhere else, starting where the player was last seen heading. */
  planSearch(L) {
    if (!this.places.length) {
      const { x, z } = this.lastKnown;
      this.places.push({ x, z, done: false });
      const N = this.roads.nodes.filter((n) => !n.ring);
      const score = (n) => {
        const dx = n.x - x;
        const dz = n.z - z;
        const d = Math.hypot(dx, dz) || 1;
        return d - ((dx * this.trail.x + dz * this.trail.z) / d) * 45;
      };
      N.sort((a, b) => score(a) - score(b));
      for (const n of N.slice(0, 9)) this.places.push({ x: n.x, z: n.z, done: false });
    }
    for (const u of L) {
      const s = u.search;
      if (s && Math.hypot(u.v.x - s.x, u.v.z - s.z) < 14) {
        s.done = true;
        if (this.rng.chance(0.6)) this.say('copSearch', u.v);
        u.search = null;
      }
      if (!u.search) {
        const free = this.places.filter((k) => !k.done && !L.some((o) => o !== u && o.search === k));
        if (!free.length) for (const k of this.places) k.done = false;
        u.search = free[0] || this.places[0];
        u.job = 'search';
        u.routeT = 0;
      }
    }
  }

  /** On foot: who comes from the front and who from the sides. */
  planOfficers() {
    const p = this.game.player;
    const L = this.officers.filter((o) => o.state === 'chase');
    for (const o of sendRound(p, L, this.game.world.time, 1.35, 2.7)) this.say('copFlank', o.ch);
  }

  copNear(x, z, r) {
    const r2 = r * r;
    for (const u of this.units) if ((u.v.x - x) ** 2 + (u.v.z - z) ** 2 < r2) return true;
    for (const o of this.officers) if ((o.ch.x - x) ** 2 + (o.ch.z - z) ** 2 < r2) return true;
    if (this.game.chaos?.copNear(x, z, r)) return true;
    for (const v of this.game.vehicles.list) if (v.police && v.active && !v.wrecked && v.driver && (v.x - x) ** 2 + (v.z - z) ** 2 < r2) return true;
    return false;
  }

  /** Clear the wanted level (lost the cops, respray, death or arrest). */
  clear(reason = '') {
    if (this.heat <= 0) return;
    this.heat = 0;
    this.escape = 0;
    this.searching = false;
    this.bust = 0;
    this.places.length = 0;
    this.unreported = null;
    if (reason === 'lost') {
      const o = this.officers.find((k) => k.state === 'chase') || this.units[0]?.v;
      if (o) this.say('copQuit', o.ch || o, true);
    }
    for (const u of this.units) this.dismiss(u);
    for (const o of this.officers) if (o.state === 'chase') o.state = 'return';
    this.heli.leave();
    if (reason === 'lost') {
      this.game.hud.toast(t('wantedLost'), 'good', 2200);
      this.game.audio?.play('checkpoint');
    }
    this.game.bus.emit('wanted', { stars: 0, reason });
  }

  // ------------------------------------------------------------------ units
  spawnUnit(nearX, nearZ, opts = {}) {
    const g = this.game;
    for (let tries = 0; tries < 14; tries++) {
      const from = { x: nearX, z: nearZ, r: 150 };
      const lp = (inForest(nearX) && forestLane(() => this.rng.next(), from)) || this.roads.randomLanePoint(() => this.rng.next(), from);
      const d = Math.hypot(lp.x - nearX, lp.z - nearZ);
      if (d < 70 || d > 150) continue;
      const pd = Math.hypot(lp.x - g.player.x, lp.z - g.player.z);
      if (pd < 55 || g.isVisible(lp.x, 1, lp.z, 4)) continue;
      if (!g.vehicles.isClear(lp.x, lp.z, 9)) continue;
      const v = g.vehicles.spawn('interceptor', lp.x, lp.z, lp.h, { npcDriver: true, parked: false, fuel: 1 });
      v.vx = Math.sin(v.h) * 10;
      v.vz = Math.cos(v.h) * 10;
      return this.addUnit(v, opts.state || 'pursue');
    }
    return null;
  }

  addUnit(v, state) {
    const u = { kind: 'police', v, state, follower: new PathFollower(), routeT: 0, stuck: 0, reverseT: 0, sees: false, seeT: this.rng.next() * 0.3, out: [], t: 0, aggro: 0.85 + this.rng.next() * 0.3 };
    v.ai = u;
    v.driver = u;
    v.siren = state !== 'leave';
    v.persistent = false;
    this.units.push(u);
    return u;
  }

  /** Unit stops chasing and drives away (despawned out of sight). */
  dismiss(u) {
    u.state = 'leave';
    u.v.siren = false;
    u.routeT = 0;
  }

  removeUnit(u, removeCar = true) {
    const i = this.units.indexOf(u);
    if (i >= 0) this.units.splice(i, 1);
    for (const o of u.out) o.unit = null;
    if (removeCar && u.v.ai === u) this.game.vehicles.remove(u.v);
  }

  /** Roadblock across the road ahead of the player (3+ stars). */
  spawnRoadblock() {
    const g = this.game;
    const pv = g.player.driving;
    if (!pv || pv.speed < 8) return;
    const fx = pv.vx / pv.speed;
    const fz = pv.vz / pv.speed;
    let best = null;
    let bd = 1e9;
    for (const n of this.roads.nodes) {
      if (n.ring) continue;
      const dx = n.x - pv.x;
      const dz = n.z - pv.z;
      const d = Math.hypot(dx, dz);
      if (d < 60 || d > 130) continue;
      if ((dx * fx + dz * fz) / d < 0.88) continue;
      if (d < bd) (bd = d), (best = n);
    }
    if (!best) return;
    // The approach the player will use: the incoming edge whose direction matches.
    let edge = null;
    let bdot = 0.5;
    for (const dir in best.inc) {
      const e = this.roads.edges[best.inc[dir]];
      const dot = e.dx * fx + e.dz * fz;
      if (dot > bdot) (bdot = dot), (edge = e);
    }
    if (!edge) return;
    // Across it, a little before the crossing.
    const l = edge.lanes[0];
    const at = this.roads.laneAt(l, Math.max(0, 1 - 5 / l.len));
    const rx = -at.dz;
    const rz = at.dx;
    const cx = at.x - rx * l.off;
    const cz = at.z - rz * l.off;
    const half = edge.road.type === 'minor' ? 6 : 8;
    for (const off of [-half * 0.5, half * 0.5]) {
      const x = cx + rx * off;
      const z = cz + rz * off;
      if (!g.vehicles.isClear(x, z, 3.5) || g.isVisible(x, 1, z, 3) && Math.hypot(x - pv.x, z - pv.z) < 70) continue;
      const v = g.vehicles.spawn('interceptor', x, z, Math.atan2(at.dx, at.dz) + Math.PI / 2 + (off > 0 ? 0.25 : -0.25), { npcDriver: true });
      const u = this.addUnit(v, 'block');
      u.t = 0;
    }
  }

  // ------------------------------------------------------------------ officers
  /** A free officer character (pooled), armed for the current wanted level. */
  newOfficer() {
    const ch = new Character(this.game.scene, policeAppearance(() => this.rng.next()), { shadow: false });
    const o = { ch };
    ch.officer = o;
    return o;
  }

  /** Officers modelled while the game loads, so that none has to be built during a chase. */
  prepareOfficers(n) {
    while (this.officerPool.length < n) {
      const o = this.newOfficer();
      o.ch.setVisible(false);
      this.officerPool.push(o);
    }
  }

  takeOfficer() {
    const o = this.officerPool.pop() || this.newOfficer();
    o.ch.setVisible(true);
    o.weapon = this.stars >= 5 && this.rng.chance(0.45) ? 'rifle' : this.stars >= 4 && this.rng.chance(0.45) ? 'smg' : 'pistol';
    holdWeapon(o.ch, o.weapon);
    wearGuns(o.ch, [o.weapon]);
    if (o.ch.weaponMesh) o.ch.weaponMesh.visible = false;
    Object.assign(o.ch.animState, { aim: 0, atk: null, guard: false, gesture: null, recoil: 0 });
    Object.assign(o.ch.animState, { limp: 0, fall: null });
    Object.assign(o, { patrol: false, fireT: 0.6 + this.rng.next(), los: false, losT: 0, dropped: false, sees: true, seeT: 0, flank: null, check: null, cover: null, coverT: 0, noCover: 0, blindT: 0, look: null, wait: 0 });
    return o;
  }

  officerOut(u) {
    const g = this.game;
    const o = this.takeOfficer();
    const v = u.v;
    const side = u.out.length % 2 === 0 ? 1 : -1; // driver (left), then passenger (right)
    const [lx, lz] = v.info.doorStand;
    const c = Math.cos(v.h);
    const s = Math.sin(v.h);
    const ox = lx * side;
    const x = v.x + ox * c + lz * s;
    const z = v.z - ox * s + lz * c;
    o.ch.teleport(x, z, v.h + side * Math.PI * 0.5);
    o.ch.ignoreVehicle = v;
    Object.assign(o, { unit: u, state: 'chase', t: 0, health: HEALTH.enemy, hitCd: 0, side, punchT: 0, animAcc: 0, dropped: false });
    o.ch.animState.mode = 'locomotion';
    u.out.push(o);
    this.officers.push(o);
    if (u.out.length === 1) v.setDriverVisible(false);
    this.say('copSee', o.ch, u.out.length === 1);
    g.audio?.play('door', x, z);
    return o;
  }

  releaseOfficer(o) {
    o.patrol = false;
    const i = this.officers.indexOf(o);
    if (i >= 0) this.officers.splice(i, 1);
    if (o.unit) {
      const k = o.unit.out.indexOf(o);
      if (k >= 0) o.unit.out.splice(k, 1);
      if (!o.unit.out.length && o.unit.v.active) o.unit.v.setDriverVisible(true);
    }
    o.unit = null;
    letGo(this.game, o);
    o.ch.setVisible(false);
    o.ch.ignoreVehicle = null;
    this.officerPool.push(o);
  }

  /** Bullet, punch or bat hit (from the combat system). */
  damageOfficer(o, amount, dx, dz, byPlayer, kind, knock = false) {
    if (o.state === 'dead' || o.health <= 0) return;
    const g = this.game;
    const ch = o.ch;
    o.health -= amount;
    const dead = o.health <= 0;
    if (dead && kind === 'bullet' && !knock) {
      ch.fall(dx, dz, g.combat.hitAt);
      ch.animState.aim = 0;
      o.state = 'dead';
      o.t = 0;
    } else if (dead || knock) {
      const f = kind === 'bullet' ? 1.8 : kind === 'bat' ? 4 : 3;
      ch.vx = dx * f;
      ch.vz = dz * f;
      ch.vy = dead && kind === 'bullet' ? 1.3 : 2.4;
      ch.grounded = false;
      ch.y += 0.03;
      ch.animState.aim = 0;
      o.state = 'knocked';
      o.t = 0;
    }
    g.audio?.play('yelp', ch.x, ch.z);
    if (dead) this.onOfficerKilled(o);
    if (byPlayer) {
      this.onCrime({ type: dead ? 'kill-cop' : 'assault-cop', x: ch.x, z: ch.z });
      if (!dead && o.state === 'patrol') o.state = 'chase';
    }
  }

  onOfficerKilled(o) {
    if (o.dropped) return;
    o.dropped = true;
    const c = this.game.combat;
    if (c && this.rng.chance(0.7)) c.dropPickup('weapon', o.ch.x + 0.4, o.ch.z - 0.4, { weapon: o.weapon || 'pistol', amount: o.weapon === 'smg' || o.weapon === 'rifle' ? 30 : 12 });
  }

  hitOfficer(o, v, speed, nx, nz) {
    if (o.state === 'dead' || o.hitCd > 0) return;
    o.hitCd = 0.6;
    o.health -= Math.max(10, (speed - 2) * 9);
    const ch = o.ch;
    ch.ignoreVehicle = v;
    ch.vx = v.vx * 0.75 + nx * 2.5;
    ch.vz = v.vz * 0.75 + nz * 2.5;
    ch.vy = Math.min(6.5, 2 + speed * 0.18);
    ch.grounded = false;
    o.state = 'knocked';
    o.t = 0;
    ch.animState.aim = 0;
    this.game.audio?.play('hit', ch.x, ch.z);
    if (o.health <= 0) this.onOfficerKilled(o);
    if (v.driver === 'player') this.onCrime({ type: o.health <= 0 ? 'kill-cop' : 'assault-cop', x: ch.x, z: ch.z });
  }

  // ------------------------------------------------------------------ patrols
  /** Officers walking the sidewalks and patrol cars in traffic while nobody is wanted. */
  updatePatrols(dt) {
    const g = this.game;
    const p = g.player;
    const cap = g.settings.preset.policeCap >= 5 ? 2 : 1;
    this.patrolT -= dt;
    if (this.patrolT <= 0) {
      this.patrolT = 6;
      const n = this.officers.filter((o) => o.patrol && o.state !== 'dead').length;
      if (n < cap && this.stars === 0) this.spawnFootPatrol();
    }
    this.carPatrolT -= dt;
    if (this.carPatrolT <= 0 && g.traffic) {
      this.carPatrolT = 9;
      const n = g.traffic.list.filter((ai) => ai.patrol).length;
      if (n < cap && this.stars === 0) {
        const ai = g.traffic.spawnOne(false, 'interceptor');
        if (ai) {
          ai.patrol = true;
          ai.speedF = 0.75;
          ai.v.siren = false;
        }
      }
    }
    // A patrol car that spots a wanted player joins the pursuit.
    this.patrolLookT -= dt;
    if (this.stars > 0 && g.traffic && this.patrolLookT <= 0) {
      this.patrolLookT = 0.4;
      for (const ai of [...g.traffic.list]) {
        if (!ai.patrol || ai.v.wrecked) continue;
        if (this.spots(ai.v.x, ai.v.y + 1.4, ai.v.z, ai.v.h, VIEW.copCarSearch)) {
          g.traffic.release(ai);
          this.addUnit(ai.v, 'pursue');
        }
      }
    }
  }

  spawnFootPatrol() {
    const g = this.game;
    const graph = g.peds?.graph;
    if (!graph) return;
    for (let tries = 0; tries < 10; tries++) {
      const pt = graph.randomPoint(() => this.rng.next(), this.game.player.x, this.game.player.z);
      const d = Math.hypot(pt.x - g.player.x, pt.z - g.player.z);
      if (d < 35 || d > 90 || g.isVisible(pt.x, 1, pt.z, 1.5)) continue;
      const o = this.takeOfficer();
      o.ch.teleport(pt.x, pt.z, this.rng.next() * Math.PI * 2);
      o.ch.ignoreVehicle = null;
      Object.assign(o, { unit: null, state: 'patrol', patrol: true, t: 0, health: HEALTH.enemy, hitCd: 0, side: 1, punchT: 0, animAcc: 0, dropped: false, node: pt.edge.b, prev: pt.edge.a });
      o.ch.animState.mode = 'locomotion';
      this.officers.push(o);
      return o;
    }
  }

  /** Stroll from node to node of the sidewalk graph. Returns the desired velocity. */
  walkPatrol(o, dt) {
    const graph = this.game.peds.graph;
    const ch = o.ch;
    if (o.check) {
      // Something is going on round the corner.
      const c = o.check;
      c.t -= dt;
      const d = Math.hypot(c.x - ch.x, c.z - ch.z);
      if (c.t <= 0) {
        o.check = null;
        o.node = graph.nearestNode(ch.x, ch.z).id;
        this.say('copWalk', ch);
      }
      if (c.t > 0 && d > 3.5) return this.game.peds.mind.go(patrolBody(o), c.x, c.z, 4.2, 3);
      ch.heading += Math.sin(this.game.world.time * 1.1) * 0.012; // having a look round
      return [0, 0];
    }
    if (this.rng.next() < dt * 0.025) this.say('copWalk', ch);
    let n = graph.nodes[o.node];
    if (!n) {
      n = graph.nearestNode(ch.x, ch.z);
      o.node = n.id;
    }
    const dx = n.x - ch.x;
    const dz = n.z - ch.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.7) {
      const opts = n.links.filter((l) => l.to !== o.prev);
      const pick = (opts.length ? opts : n.links)[Math.floor(this.rng.next() * (opts.length || n.links.length))];
      o.prev = o.node;
      o.node = pick ? pick.to : o.node;
      return [0, 0];
    }
    return [(dx / d) * 1.35, (dz / d) * 1.35];
  }

  onCarjack(v) {
    if (!v.police) {
      this.onCrime({ type: 'carjack', x: v.x, z: v.z });
      return;
    }
    v.jackReported = true;
    const u = this.units.find((k) => k.v === v);
    if (u) this.removeUnit(u, false);
    this.onCrime({ type: 'jack-police', x: v.x, z: v.z });
    // The officer is thrown out and joins the chase on foot.
    const tmp = { v, out: [], state: 'stopped' };
    const o = this.officerOut(tmp);
    o.unit = null;
    const c = Math.cos(v.h);
    const s = Math.sin(v.h);
    o.ch.vx = c * 3;
    o.ch.vz = -s * 3;
    o.ch.vy = 2;
    o.ch.grounded = false;
    o.state = 'knocked';
  }

  /** Is a car or an officer on the hunt within r metres of k? */
  near(k, r) {
    return this.units.some((u) => u.state !== 'leave' && Math.hypot(u.v.x - k.x, u.v.z - k.z) < r) || this.officers.some((o) => o.state === 'chase' && Math.hypot(o.ch.x - k.x, o.ch.z - k.z) < r);
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    const g = this.game;
    const p = g.player;
    const stars = this.stars;
    const alive = p.alive && p.state !== 'busted';
    // Perception: does any unit see the player?
    let seen = false;
    for (const u of this.units) {
      if (u.state === 'leave') continue;
      u.seeT -= dt;
      if (u.seeT <= 0) {
        u.seeT = 0.3;
        // Searching units see less far than units in hot pursuit.
        u.sees = this.spots(u.v.x, u.v.y + 1.4, u.v.z, u.v.h, this.searching ? VIEW.copCarSearch : VIEW.copCar);
      }
      if (u.sees) seen = true;
    }
    for (const o of this.officers) {
      if (o.state !== 'chase') continue;
      o.seeT -= dt;
      if (o.seeT <= 0) {
        o.seeT = 0.25;
        o.sees = this.spots(o.ch.x, o.ch.y + 1.6, o.ch.z, o.ch.heading, this.searching ? VIEW.copSearch : VIEW.cop);
      }
      if (o.sees) seen = true;
    }
    const night = g.world.night;
    if (this.heli.update(dt, this.target(), p, { searching: this.searching, night, time: g.world.time, gunner: stars >= HELI.gunStars })) seen = true;
    if (seen && !this.seen && stars > 0 && alive) {
      const o = this.officers.find((k) => k.state === 'chase' && k.sees) || this.units.find((k) => k.sees)?.v;
      if (o) this.say('copSee', o.ch || o, true);
      this.planT = 0;
    }
    this.seen = seen;
    if (g.turns) g.turns.limits.shoot = AI.turns.shoot + (stars >= 4 ? 1 : 0);
    if (stars > 0 && alive) {
      this.planT -= dt;
      if (this.planT <= 0) {
        this.planT = 0.8;
        this.plan();
        this.planOfficers();
      }
    }
    if (stars > 0 && alive) {
      if (seen) {
        this.lastKnown.x = p.x;
        this.lastKnown.z = p.z;
        const b = p.driving || p.ch;
        const sp = Math.hypot(b.vx, b.vz);
        this.trailV = sp;
        if (sp > 1) (this.trail.x = b.vx / sp), (this.trail.z = b.vz / sp);
        this.unseenT = 0;
        this.looked = true;
        this.escape = 0;
        this.searching = false;
      } else {
        const lose = POLICE.loseSight + stars;
        // They do not give up before the first of them has been to look, unless the player has left the place.
        const K = this.lastKnown;
        this.looked ||= this.waitT > POLICE.lookWait || Math.hypot(p.x - K.x, p.z - K.z) > POLICE.lookRound || this.near(K, POLICE.lookRound);
        if (this.looked || this.unseenT < lose - 0.2) this.unseenT += dt;
        else this.waitT += dt;
        const total = lose + POLICE.search + stars * POLICE.searchPerStar;
        if (this.unseenT > lose && !this.searching) {
          this.searching = true;
          if (this.heli.flying) g.hud.toast(t('heliLost'), 'good', 2600);
          this.planT = 0;
          const o = this.officers.find((k) => k.state === 'chase') || this.units.find((k) => k.state !== 'leave')?.v;
          if (o) this.say('copLost', o.ch || o, true);
        }
        this.escape = Math.min(1, this.unseenT / total); // shown under the stars
        if (this.unseenT > total) this.clear('lost');
      }
      // Reinforcements.
      this.spawnT -= dt;
      const want = Math.min(UNITS[stars], g.settings.preset.policeCap ?? 6);
      const chasing = this.units.filter((u) => u.state === 'pursue' || u.state === 'stopped').length;
      if (this.spawnT <= 0 && chasing < want) {
        this.spawnT = Math.max(1.2, 4 - stars * 0.5);
        const at = this.target();
        this.spawnUnit(at.x, at.z);
      }
      if (stars >= 3) {
        this.blockT -= dt;
        if (this.blockT <= 0) {
          this.blockT = Math.max(11, 26 - stars * 3);
          this.spawnRoadblock();
        }
      }
      this.heliT -= dt;
      if (stars >= HELI.stars && !this.heli.active && this.heliT <= 0 && !this.searching) {
        this.heli.launch(this.lastKnown.x, this.lastKnown.z);
        g.hud.toast(t(this.toldHeli ? 'heliToast' : 'heliHelp'), 'bad', this.toldHeli ? 2000 : 6500);
        this.toldHeli = true;
      } else if (stars < HELI.stars) this.heli.leave();
    } else if (!alive && stars > 0) {
      for (const u of this.units) if (u.state === 'pursue') u.state = 'stopped';
    }
    this.updatePatrols(dt);
    // Units.
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      const v = u.v;
      if (v.ai !== u || !v.active) {
        this.removeUnit(u, false);
        continue;
      }
      if (v.wrecked) {
        v.siren = false;
        this.removeUnit(u, false);
        continue;
      }
      const d = Math.hypot(v.x - p.x, v.z - p.z);
      if (u.state === 'leave' || stars === 0) {
        if (u.state !== 'leave') this.dismiss(u);
        if (!u.out.length && (d > 70 || !g.isVisible(v.x, 1, v.z, 3)) && d > 30) {
          this.removeUnit(u);
          continue;
        }
      } else if (d > 220 && !g.isVisible(v.x, 1, v.z, 3)) {
        this.removeUnit(u);
        continue;
      }
      this.driveUnit(u, dt, d);
    }
    // Officers on foot.
    let bustNear = false;
    for (let i = this.officers.length - 1; i >= 0; i--) {
      const o = this.officers[i];
      if (this.updateOfficer(o, dt)) bustNear = true;
    }
    // Arrest progress.
    if (bustNear && alive && stars > 0) {
      this.bust += dt;
      if (this.bust > 1.4) this.busted();
    } else this.bust = Math.max(0, this.bust - dt * 1.5);
    g.wanted = stars;
    g.wantedFlash = this.searching;
  }

  /** Where the police think the player is. */
  target() {
    const p = this.game.player;
    if (this.seen) return { x: p.x, z: p.z };
    if (this.searching) return this.lastKnown;
    // Just out of sight: they reckon with the player going on the same way.
    const k = Math.min(75, this.trailV * this.unseenT);
    return { x: this.lastKnown.x + this.trail.x * k, z: this.lastKnown.z + this.trail.z * k };
  }

  driveUnit(u, dt, dist) {
    const g = this.game;
    const v = u.v;
    const p = g.player;
    const stars = this.stars;
    u.t += dt;
    if (u.state === 'block') {
      speedControl(v, 0);
      v.steer = 0;
      v.siren = true;
      // (A car that has cut off a street the player no longer comes along joins the chase again.)
      if (u.job === 'cut' && u.t > 5 && dist > 45) {
        u.state = 'pursue';
        u.job = null;
        return;
      }
      if ((dist < 26 && u.t > 3) || u.t > 45) {
        if (dist < 26 && stars > 0) u.state = 'pursue';
        else if (dist > 60) this.dismiss(u);
      }
      return;
    }
    const pv = p.driving;
    const pSpeed = pv ? pv.speed : p.ch.horizontalSpeed;
    if (u.state === 'stopped') {
      speedControl(v, 0);
      v.steer = 0;
      // Player got away: officers run back, then the chase resumes.
      if (pSpeed > 4 && dist > 10) for (const o of u.out) if (o.state === 'chase') o.state = 'return';
      if (!u.out.length) u.state = stars > 0 ? 'pursue' : 'leave';
      return;
    }
    const close = u.sees && dist < 34;
    const tg = u.state === 'leave' ? this.leavePoint(u) : u.search || (u.at && !close ? u.at : this.target());
    const dx = tg.x - v.x;
    const dz = tg.z - v.z;
    const d = Math.hypot(dx, dz);
    if (u.at && !close && d < 13 && u.state === 'pursue') {
      // At the junction in good time: across the road, and wait for them.
      if (pv && pSpeed > 6 && dist > 40 && ((v.x - p.x) * pv.vx + (v.z - p.z) * pv.vz) / (dist * pSpeed) > 0.7) {
        u.state = 'block';
        u.t = 0;
        this.cuts = (this.cuts || 0) + 1;
        return;
      }
      u.at = null;
      u.cutT = 10;
    }
    // Close to a slow or on-foot player (or unable to reach them by car): send officers.
    u.stuckCount = Math.max(0, (u.stuckCount || 0) - dt * 0.08);
    const offRoad = roadDistance(tg.x, tg.z);
    const unreachable = !pv && dist < 70 && (u.stuckCount >= 1.5 || (dist < 32 && offRoad > 9));
    if (u.state === 'pursue' && v.speed < 5 && this.seen && ((dist < 15 && pSpeed < 3) || unreachable)) {
      u.state = 'stopped';
      this.officerOut(u);
      if (stars >= 2) this.officerOut(u);
      speedControl(v, 0);
      return;
    }
    let desired;
    let ax;
    let az;
    // Head straight for the target when close, or when it is off the road network (beach, plaza).
    const direct = u.state === 'pursue' && !u.search && (!u.at || close) && ((d < 42 && u.sees) || d < 14 || (offRoad > 6 && d < 75 && u.sees));
    if (direct) {
      const pvx = pv ? pv.vx : p.ch.vx;
      const pvz = pv ? pv.vz : p.ch.vz;
      const tl = clamp(d / Math.max(10, v.speed), 0, 1.1);
      ax = tg.x + pvx * tl;
      az = tg.z + pvz * tl;
      if (!pv) desired = clamp((d - 6) * 1.1, 0, stars >= 4 ? 24 : 13); // stop next to a pedestrian
      else if (stars >= 2 || pSpeed > 7) desired = pSpeed + (stars >= 2 ? 6 : 3) + d * 0.35;
      else desired = clamp((d - 7) * 1.2, 0, 30);
    } else {
      u.routeT -= dt;
      if (u.routeT <= 0 || u.follower.remaining() < 2) {
        u.routeT = 1.6;
        u.follower.set(this.roads.route(v.x, v.z, tg.x, tg.z, v.h).map(([x, z]) => ({ x, z })));
      }
      u.follower.advance(v, 4);
      const la = u.follower.lookahead(v, 5 + v.speed * 0.5, TMP);
      ax = la.x;
      az = la.z;
      const far = u.follower.lookahead(v, 14 + v.speed * 1.25, TMP2);
      const turn = Math.abs(wrapAngle(Math.atan2(far.x - v.x, far.z - v.z) - v.h));
      const top = u.state === 'leave' ? 13 : 30 + stars * 2;
      desired = lerp(top, 8.5, clamp(turn / 1.0, 0, 1)) * u.aggro;
      if (u.follower.remaining() <= 2 && d < 20 && u.state === 'pursue') desired = Math.min(desired, 6); // searching the area
    }
    // Overtake slower traffic (not the player: that one gets rammed).
    const ob = obstacleAhead(v, g.vehicles.list, null, 22, 2.0);
    if (ob && ob.other !== pv && ob.gap < 16) {
      // On whichever side it leaves more room.
      const o = ob.other;
      const sd = (o.x - v.x) * Math.cos(v.h) - (o.z - v.z) * Math.sin(v.h) > 0.6 ? -1 : 1;
      ax += Math.cos(v.h) * 3.6 * sd;
      az -= Math.sin(v.h) * 3.6 * sd;
      desired = Math.min(desired, Math.max(7, ob.gap * 1.4));
    }
    // Stuck: back up and try again.
    // On the narrow tracks of the forest nobody can get out of the way.
    if (inForest(v.x) && forestRoadDistance(v.x, v.z) > ROAD_HALF + 1) desired = Math.min(desired, Math.max(11, pSpeed + 2));
    if (desired > 3 && v.speed < 1) u.stuck += dt;
    else u.stuck = Math.max(0, u.stuck - dt);
    if (u.stuck > 1.4) {
      u.stuck = 0;
      u.stuckCount = (u.stuckCount || 0) + 1;
      u.reverseT = 1.1;
      u.routeT = 0;
    }
    if (u.reverseT > 0) {
      u.reverseT -= dt;
      v.throttle = 0;
      v.brake = 1;
      v.handbrake = false;
      v.steer = steerBack(v, ax, az);
      return;
    }
    speedControl(v, desired, 1.6);
    v.steer = steerTo(v, ax, az, 2.6);
    v.siren = u.state !== 'leave';
  }

  leavePoint(u) {
    if (!u.leaveTo) {
      const p = this.game.player;
      const a = Math.atan2(u.v.x - p.x, u.v.z - p.z);
      const x = clamp(p.x + Math.sin(a) * 180, WORLD.x0 + 50, WORLD.x1 - 40);
      const z = clamp(p.z + Math.cos(a) * 180, WORLD.z0 + 40, WORLD.z1 - 40);
      const n = this.roads.nearestLane(x, z); // (the city's border is not a rectangle)
      u.leaveTo = { x: n.x, z: n.z };
    }
    return u.leaveTo;
  }

  /** Returns true when this officer is close enough to arrest the player. */
  updateOfficer(o, dt) {
    const g = this.game;
    const ch = o.ch;
    const p = g.player;
    const s = ch.animState;
    o.t += dt;
    o.hitCd -= dt;
    let tvx = 0;
    let tvz = 0;
    let arrest = false;
    const d0 = Math.hypot(ch.x - p.x, ch.z - p.z);
    switch (o.state) {
      case 'patrol': {
        s.mode = 'locomotion';
        s.aim = 0;
        // A foot patrol that spots a wanted player gives chase.
        o.losT -= dt;
        if (this.stars > 0 && d0 < 48 && o.losT <= 0) {
          o.losT = 0.4;
          if (this.spots(ch.x, ch.y + 1.6, ch.z, ch.heading, VIEW.cop)) {
            o.state = 'chase';
            o.check = null;
            o.sees = true;
            this.say('copSee', ch, true);
            break;
          }
        }
        if (d0 > 130 && !g.isVisible(ch.x, 1, ch.z, 1.2)) {
          this.releaseOfficer(o);
          return false;
        }
        [tvx, tvz] = this.walkPatrol(o, dt);
        break;
      }
      case 'chase': {
        s.mode = 'locomotion';
        if (this.stars === 0) {
          o.state = o.patrol ? 'patrol' : 'return';
          s.aim = 0;
          break;
        }
        s.duck = Math.max(0, (s.duck || 0) - dt * 5);
        if (!o.sees && !this.seen) {
          // Lost them: comb the spot on foot, each a different corner.
          s.aim = 0;
          const k = this.lastKnown;
          if (!o.look || Math.hypot(o.look.x - ch.x, o.look.z - ch.z) < 1.4 || (o.wait += dt) > 7) {
            const first = !o.look;
            const a = this.rng.next() * Math.PI * 2;
            const r = first ? 1 : 5 + Math.min(22, this.unseenT * 1.4) * (0.4 + this.rng.next() * 0.6);
            o.look = { x: k.x + Math.sin(a) * r, z: k.z + Math.cos(a) * r };
            o.wait = 0;
            if (!first) this.say('copSearch', ch);
          }
          if (Math.hypot(k.x - ch.x, k.z - ch.z) > 90) o.state = 'return';
          [tvx, tvz] = g.peds.mind.go(patrolBody(o), o.look.x, o.look.z, this.searching ? 3.2 : 5, 1);
          break;
        }
        o.look = null;
        // Officers shoot from three stars, or from two at a driver or at someone holding a gun,
        // when they have a clear line of fire. Otherwise they come to make the arrest.
        const pvs = p.driving;
        const combat = g.combat;
        const armed = !!pvs || combat?.armed();
        const lethal = this.stars >= 3 || (this.stars >= 2 && armed);
        const canShoot = combat && lethal && p.alive && p.state !== 'busted' && d0 < 34 && (d0 > 4 || (pvs && pvs.speed > 2));
        if (canShoot) {
          o.losT -= dt;
          const py = pvs ? pvs.y + 0.9 : p.ch.y + 1.25;
          if (o.losT <= 0) {
            o.losT = 0.4;
            const eye = eyeOf(o, ch);
            o.los = combat.clearShot(eye.x, ch.y + 1.4, eye.z, p.x, py, p.z, pvs || o.cover?.v || null);
          }
          // Sent round the side: get there first. (Against a gun only every other one goes, while
          // the rest shoot from cover.)
          const go = !pvs && !(o.side > 0 && combat.armed()) && flankGoal(o, p, clamp(d0, 6, 13), g.world.time);
          if (go) {
            s.aim = 0;
            [tvx, tvz] = g.peds.mind.go(patrolBody(o), go.x, go.z, 5.4, 0.5);
            if (tvx || tvz) break;
          }
          // A few at a time; whoever faces a gun does it from behind something, and loads there.
          const load = ch.loadT > 0;
          const turn = o.los && !load && g.turns.ask('shoot', o, g.world.time, 2.2, 1.4);
          // (Nothing to be seen from there for long: on, closer.)
          o.blindT = o.los ? 0 : (o.blindT || 0) + dt;
          if (o.cover && (pvs || !combat.armed() || o.blindT > 3)) leaveCover(g, o, 4);
          const c = !pvs && combat.armed() && d0 < 27 ? behind(g, o, ch, p, dt, !!turn, (x, z, v, stop) => g.peds.mind.go(patrolBody(o), x, z, v, stop), 11) : null;
          if (c) {
            tvx = c.vx;
            tvz = c.vz;
            if (c.run || c.hid) {
              s.aim = 0;
              if (!c.run) ch.heading = dampAngle(ch.heading, c.face, 8, dt);
              o.still = !c.run;
              break;
            }
          }
          if ((o.los || load) && !turn && !pvs) {
            s.aim = 0;
            if (load) s.crouchTo = 1;
            ch.heading = dampAngle(ch.heading, Math.atan2(p.x - ch.x, p.z - ch.z), 10, dt);
            break;
          }
          if (turn) {
            const w = WEAPONS[o.weapon || 'pistol'];
            const face = Math.atan2(p.x - ch.x, p.z - ch.z);
            ch.heading = dampAngle(ch.heading, face, 12, dt);
            s.aim = w.hands === 1 ? 1 : 2;
            s.aimAt = face;
            if ((o.wallT = (o.wallT || 0) - dt) <= 0) {
              o.wallT = 0.15;
              s.wall = combat.gunWall(ch, face, true, o.cover?.v);
            }
            s.aimPitch = Math.atan2(py - (ch.y + 1.36), d0);
            s.recoil = Math.max(0, (s.recoil || 0) - dt * 6);
            if (d0 > 20 && !c) {
              tvx = ((p.x - ch.x) / d0) * 3.2;
              tvz = ((p.z - ch.z) / d0) * 3.2;
            }
            o.fireT -= dt;
            if (o.fireT <= 0 && (!c || c.ready) && Math.abs(wrapAngle(ch.heading - face)) < 0.35) {
              o.fireT = (w.id === 'smg' || w.id === 'rifle' ? 0.35 : w.rate) + 0.55 + this.rng.next() * 0.7;
              const moving = (pvs ? pvs.speed : p.ch.horizontalSpeed) > 3;
              combat.npcShoot(ch, w, { x: p.x, y: py, z: p.z, ch: p.ch, v: pvs || null, moving }, 'cop', o.cover?.v || o.unit?.v || null, this.stars);
            }
            break;
          }
        }
        s.aim = 0;
        if (o.cover) leaveCover(g, o);
        // Run to the player, or to their driver door.
        const pv = p.driving;
        let tx = p.ch.x;
        let tz = p.ch.z;
        if (pv) {
          const dp = pv.doorStandPoint();
          tx = dp.x;
          tz = dp.z;
        }
        const dx = tx - ch.x;
        const dz = tz - ch.z;
        const d = Math.hypot(dx, dz);
        const reach = pv ? 1.2 : 1.35;
        if (d > reach) {
          // Closing in from different sides, so that there is nowhere to run.
          if (!pv && o.flank && d > 4.5) {
            const f = { x: p.x + Math.sin(o.flank.a) * Math.min(3, d * 0.5), z: p.z + Math.cos(o.flank.a) * Math.min(3, d * 0.5) };
            tx = f.x;
            tz = f.z;
          }
          [tvx, tvz] = g.peds.mind.go(patrolBody(o), tx, tz, OFFICER_RUN, 0.2);
        } else {
          ch.heading = dampAngle(ch.heading, Math.atan2(p.x - ch.x, p.z - ch.z), 10, dt);
          if (!pv || pv.speed < 1.5) arrest = true;
          // Stun gun at 3+ stars.
          o.punchT -= dt;
          if (!pv && this.stars >= 3 && o.punchT <= 0 && p.state === 'foot' && g.turns.ask('melee', o, g.world.time, 1.2, 0.6)) {
            o.punchT = 1.6;
            s.mode = 'punch';
            s.t = 0;
            p.hurt(6, 'police');
            p.ch.anim.hit(p.x - ch.x, p.z - ch.z, 1, 0.3);
            g.audio?.play('hit', ch.x, ch.z);
          }
        }
        if (s.mode === 'punch') {
          s.t += dt * 3;
          if (s.t >= 1) s.mode = 'locomotion';
        }
        if (d0 > 90) o.state = 'return';
        break;
      }
      case 'return': {
        s.mode = 'locomotion';
        s.aim = 0;
        const u = o.unit;
        if (o.patrol && this.stars === 0) {
          o.state = 'patrol';
          break;
        }
        if (!u || !u.v.active || u.v.wrecked) {
          if (d0 > 45 && !g.isVisible(ch.x, 1, ch.z, 1)) {
            this.releaseOfficer(o);
            return false;
          }
          if (this.stars > 0 && d0 < 60) o.state = 'chase';
          break;
        }
        const dp = u.v.doorStandPoint();
        const dx = dp.x - ch.x;
        const dz = dp.z - ch.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.6 || d > 80) {
          this.releaseOfficer(o);
          return false;
        }
        tvx = (dx / d) * OFFICER_RUN;
        tvz = (dz / d) * OFFICER_RUN;
        break;
      }
      case 'knocked':
        s.mode = 'knocked';
        s.aim = 0;
        s.spin = o.t * 2;
        g.physics.moveCharacter(ch, dt);
        ch.vx *= 1 - dt * 0.4;
        ch.vz *= 1 - dt * 0.4;
        if ((ch.grounded && o.t > 0.15) || o.t > 3) {
          o.state = o.health <= 0 ? 'dead' : 'down';
          o.t = 0;
          ch.ignoreVehicle = null;
        }
        this.animate(o, dt);
        return false;
      case 'down':
        s.mode = 'down';
        if (o.t > 2.2) o.state = this.stars > 0 ? 'chase' : o.patrol ? 'patrol' : 'return';
        this.animate(o, dt);
        return false;
      case 'dead':
        s.mode = 'dead';
        if (o.t < 1.5) {
          ch.vx = damp(ch.vx, 0, 5, dt);
          ch.vz = damp(ch.vz, 0, 5, dt);
          g.physics.moveCharacter(ch, dt);
        }
        if (o.t > 25 && !g.isVisible(ch.x, 1, ch.z, 1)) this.releaseOfficer(o);
        else this.animate(o, dt);
        return false;
      default:
        break;
    }
    s.gesture = null;
    if (o.state !== 'chase') s.duck = 0;
    const still = o.still; // (shuffling into place behind cover, not walking there)
    o.still = false;
    if (!s.aim && !still && Math.abs(tvx) + Math.abs(tvz) > 0.1) ch.heading = dampAngle(ch.heading, Math.atan2(tvx, tvz), 10, dt);
    // (A pistol stays in the holster until it is needed; long guns are always in the hands.)
    showGun(ch, s.aim > 0 || WEAPONS[o.weapon]?.cls === 'rifle');
    showWorn(ch);
    ch.vx = damp(ch.vx, tvx * ch.pace, 9, dt);
    ch.vz = damp(ch.vz, tvz * ch.pace, 9, dt);
    g.physics.moveCharacter(ch, dt);
    g.physics.collideCharacterVehicles(ch);
    if (ch.ignoreVehicle && o.t > 1) ch.ignoreVehicle = null;
    s.speed = ch.horizontalSpeed;
    this.animate(o, dt);
    return arrest;
  }

  animate(o, dt) {
    const ch = o.ch;
    const d = Math.hypot(ch.x - this.game.player.x, ch.z - this.game.player.z);
    ch.group.visible = d < 120;
    if (!ch.group.visible) return;
    ch.animate(dt);
    ch.sync(dt);
  }

  busted() {
    const g = this.game;
    this.bust = 0;
    g.player.surrender();
    g.onBusted();
    for (const o of this.officers) if (o.state === 'chase') o.state = 'return';
  }

  /** Characters walking around (for traffic to avoid). */
  characters(out) {
    for (const o of this.officers) if (o.state === 'chase' || o.state === 'return' || o.state === 'patrol') out.push(o.ch);
    return out;
  }

  blips(list) {
    const flash = Math.sin(this.game.world.time * 10) > 0;
    for (const u of this.units) {
      if (u.state === 'leave') continue;
      list.push({ x: u.v.x, z: u.v.z, type: 'square', color: flash ? '#ff3b4f' : '#3d7bff', size: 4.5, edge: this.stars > 0 });
    }
    for (const o of this.officers) {
      if (o.state === 'chase') list.push({ x: o.ch.x, z: o.ch.z, type: 'dot', color: '#3d7bff', size: 3, edge: false });
      else if (o.state === 'patrol') list.push({ x: o.ch.x, z: o.ch.z, type: 'dot', color: '#8fb0ff', size: 2.5, edge: false });
    }
    if (this.heli.flying) list.push({ x: this.heli.x, z: this.heli.z, type: 'heli', color: flash ? '#ff3b4f' : '#5b93ff', size: 6.5, edge: this.stars > 0 });
  }

  onRespawn() {
    this.reset();
  }

  reset() {
    this.heat = 0;
    this.searching = false;
    this.unseenT = 0;
    this.bust = 0;
    this.places.length = 0;
    this.unreported = null;
    for (const u of [...this.units]) this.removeUnit(u);
    for (const o of [...this.officers]) this.releaseOfficer(o);
    this.heli.off();
    this.heliT = 0;
    this.game.wanted = 0;
    this.game.wantedFlash = false;
  }

  serialize() {
    return { chases: this.chases };
  }

  load(data) {
    this.chases = data?.chases || 0;
  }
}

import { gangAppearance, policeAppearance, prepareLook } from '../entities/CharacterModel.js';
import { coverSpot, flankPoint } from './Tactics.js';
import { PathFollower, steerTo, speedControl, obstacleAhead } from './Driver.js';
import { WEAPONS, holdWeapon } from '../combat/Weapons.js';
import { RNG, clamp, damp, lerp, wrapAngle, formatMoney } from '../core/math.js';
import { SERVICES, waterDepthAt } from '../world/CityLayout.js';
import { addStrings, t } from '../core/i18n.js';
import { CHAOS, MELEE } from '../config/tuning.js';

addStrings('en', {
  chaos: 'City chaos',
  chaosLow: 'Low',
  chaosMedium: 'Medium',
  chaosHigh: 'High',
  evChase: 'Police chase nearby!',
  evRobbery: 'Shop robbery in progress!',
  evBrawl: 'Street fight!',
  evRage: 'Drivers fighting after a crash!',
  evChoice: 'Help the police (reward) or the crooks (more money, but wanted)',
  evArrest: 'Suspects arrested',
  evEscaped: 'The suspects got away',
  evThanksCop: 'The police thank you',
  evThanksCrook: 'The crooks pay you for the help',
  evAngry: 'That driver is furious!',
});
addStrings('fa', {
  chaos: 'شلوغی شهر',
  chaosLow: 'کم',
  chaosMedium: 'متوسط',
  chaosHigh: 'زیاد',
  evChase: 'تعقیب‌وگریز پلیس همین نزدیکی!',
  evRobbery: 'سرقت از مغازه!',
  evBrawl: 'درگیری خیابانی!',
  evRage: 'دعوای راننده‌ها بعد از تصادف!',
  evChoice: 'به پلیس کمک کن (جایزه) یا به خلافکارها (پول بیشتر، ولی تحت تعقیب)',
  evArrest: 'خلافکارها دستگیر شدند',
  evEscaped: 'خلافکارها فرار کردند',
  evThanksCop: 'پلیس از کمکت ممنون است',
  evThanksCrook: 'خلافکارها دستمزدت را دادند',
  evAngry: 'راننده حسابی عصبانی شد!',
});

const TMP = { x: 0, z: 0 };
const TMP2 = { x: 0, z: 0 };
const VEH = [];
const TOAST = { chase: 'evChase', robbery: 'evRobbery', brawl: 'evBrawl', rage: 'evRage' };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Where (0..1) the segment p-q enters the box |x| < W, |z| < H; null when it misses it. */
function crossing(p, q, W, H) {
  let t0 = 0;
  let t1 = 1;
  for (const [a, b, h] of [[p[0], q[0], W], [p[1], q[1], H]]) {
    const u = b - a;
    if (Math.abs(u) < 1e-6) {
      if (Math.abs(a) >= h) return null;
      continue;
    }
    t0 = Math.max(t0, Math.min((-h - a) / u, (h - a) / u));
    t1 = Math.min(t1, Math.max((-h - a) / u, (h - a) / u));
  }
  return t1 - t0 > 1e-6 ? t0 : null;
}

/**
 * City chaos: things that happen without the player. Police chases (cars and motorcycles), shop
 * robberies, street fights and drivers falling out after a crash.
 *
 * An event owns `units` (driven vehicles) and `agents` (people). People on foot are ordinary
 * pedestrians of the PedSystem in the state 'chaos', whose moves are decided here (steer()); that
 * way they can be hit, knocked down and pooled like everyone else. The player takes sides simply
 * by what they do: ev.help counts blows against the crooks (cop) and against the police (crook).
 */
export class ChaosSystem {
  constructor(game) {
    this.game = game;
    this.roads = game.world.roads;
    this.rng = new RNG(8086);
    this.events = [];
    this.wait = CHAOS.first;
    this.last = null;
    this.stats = { arrests: 0, escapes: 0 };
    this.hazards = []; // { x, z, r }: places drivers stop short of, or turn round for
    game.chaos = this;
    const bus = game.bus;
    bus.on('impact', (e) => this.onImpact(e));
    bus.on('rider-thrown', (e) => this.onThrown(e));
    bus.on('carjack', ({ v }) => this.onCarjack(v));
  }

  /** Looks for the people of the events, modelled while the game loads. */
  prepare() {
    const r = () => this.rng.next();
    this.copLooks = Array.from({ length: 3 }, () => policeAppearance(r));
    this.crookLooks = Array.from({ length: 4 }, (_, i) => {
      const l = gangAppearance(r);
      l.archetype = 'crook';
      l.glasses = null;
      l.acc = [];
      l.top = i % 2 ? 'hoodie' : 'tee';
      l.topColor = ['#24262b', '#3a2d23', '#1f2a36', '#33372c'][i];
      l.jacket = i % 2 ? null : ['#17181b', '#2b2320', '#26303a', '#2d2f26'][i];
      l.sleeves = 'long';
      l.bottomColor = ['#1b1d22', '#23272e', '#2b2b2b', '#1f2430'][i];
      l.hat = 'balaclava';
      l.hatColor = i % 2 ? '#1a1b1f' : '#22252b';
      l.hairStyle = 'buzz';
      return l;
    });
    for (const l of [...this.copLooks, ...this.crookLooks]) prepareLook(l);
  }

  get level() {
    return CHAOS.levels[this.game.settings.get('chaos')] || CHAOS.levels.medium;
  }

  // ------------------------------------------------------------------ director
  update(dt) {
    const g = this.game;
    this.hazards.length = 0;
    for (let i = this.events.length - 1; i >= 0; i--) {
      const ev = this.events[i];
      this.updateEvent(ev, dt);
      if (ev.gone) this.events.splice(i, 1);
    }
    const p = g.player;
    if (!p.alive || p.state === 'busted' || g.missions?.active || (g.police?.stars || 0) >= 3) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    const L = this.level;
    if (this.events.length >= L.max) {
      this.wait = 6;
      return;
    }
    const ev = this.start(this.pickType(L));
    // (No suitable place just now: try again soon.)
    this.wait = ev ? lerp(L.gap[0], L.gap[1], this.rng.next()) : 3;
  }

  pickType(L) {
    const W = Object.entries(CHAOS.weights).filter(([k]) => k !== this.last || this.rng.chance(0.25));
    let x = this.rng.next() * W.reduce((s, [, w]) => s + w, 0);
    for (const [k, w] of W) if ((x -= w) <= 0) return k;
    return W[0][0];
  }

  /** Starts an event of this type near the player; null when there is no place for it. */
  start(type) {
    const ev = { type, t: 0, phase: '', phaseT: 0, x: 0, z: 0, agents: [], units: [], help: { cop: 0, crook: 0 }, result: null, announced: false, gone: false, wear: 0, pinT: 0, copsCalled: false };
    const ok = { chase: () => this.startChase(ev), robbery: () => this.startRobbery(ev), brawl: () => this.startBrawl(ev), rage: () => this.startRage(ev) }[type]();
    if (!ok) {
      this.dispose(ev);
      return null;
    }
    this.last = type;
    this.events.push(ev);
    return ev;
  }

  phase(ev, name) {
    ev.phase = name;
    ev.phaseT = 0;
  }

  // ------------------------------------------------------------------ people and vehicles
  agent(ev, side, opts = {}) {
    const a = { ev, side, ped: null, unit: null, state: 'idle', t: 0, weapon: null, target: null, hate: false, fled: 0, nerve: 0.4 + this.rng.next() * 0.6, coverT: 0, peekT: 0, up: true, atkCd: 0.5, fireT: 0.8, losT: 0, los: false, atkT: -1, tackleT: 0, out: false, ...opts };
    if (side === 'cop') a.weapon = 'pistol';
    ev.agents.push(a);
    return a;
  }

  /** Puts an agent on the street as a pedestrian. */
  embody(a, x, z, h, look = null) {
    const g = this.game;
    const L = look || (a.side === 'cop' ? this.rng.pick(this.copLooks) : a.side === 'crook' ? this.rng.pick(this.crookLooks) : null);
    const p = g.peds.obtain(x, z, false, L);
    p.ch.teleport(x, z, h);
    this.adopt(a, p);
    p.state = 'chaos';
    return p;
  }

  adopt(a, p) {
    p.agent = a;
    p.extra = true;
    p.phone = false;
    p.health = a.side === 'cop' ? 120 : 110;
    a.ped = p;
    holdWeapon(p.ch, a.weapon);
  }

  unit(ev, side, v, crew) {
    const u = { kind: 'chaos', ev, side, v, crew, state: 'drive', follower: new PathFollower(), routeT: 0, stuck: 0, reverseT: 0, wear: 0, sees: false, seeT: 0, boost: 0.94 + this.rng.next() * 0.12 };
    v.ai = u;
    v.driver = u;
    v.siren = side === 'cop';
    v.stray = true;
    for (const a of crew) a.unit = u;
    ev.units.push(u);
    return u;
  }

  /** A lane point r0..r1 metres from (x, z), out of the player's sight. */
  lanePoint(x, z, r0, r1, seenOk = false) {
    const g = this.game;
    for (let i = 0; i < 40; i++) {
      const lp = this.roads.randomLanePoint(() => this.rng.next(), { x, z, r: r1 });
      const d = Math.hypot(lp.x - x, lp.z - z);
      if (d < r0 || d > r1 || lp.edge.ring) continue;
      if (dist(lp, g.player) < 45 || (!seenOk && g.isVisible(lp.x, 1, lp.z, 4)) || !g.vehicles.isClear(lp.x, lp.z, 8)) continue;
      return lp;
    }
    return null;
  }

  spawnCops(ev, x, z, speed = 10) {
    const lp = this.lanePoint(x, z, 60, 130);
    if (!lp) return null;
    return this.spawnCopAt(ev, lp.x, lp.z, lp.h, speed);
  }

  spawnCopAt(ev, x, z, h, speed) {
    const moto = this.rng.chance(CHAOS.policeBike);
    const v = this.game.vehicles.spawn(moto ? 'gasht' : 'interceptor', x, z, h, { npcDriver: true, parked: false, fuel: 1 });
    v.vx = Math.sin(h) * speed;
    v.vz = Math.cos(h) * speed;
    const crew = [this.agent(ev, 'cop')];
    if (!moto && this.game.settings.get('quality') !== 'low') crew.push(this.agent(ev, 'cop'));
    return this.unit(ev, 'cop', v, crew);
  }

  /** The crew of a vehicle steps out (one per call when `one`). */
  bail(u) {
    const v = u.v;
    const inside = u.crew.filter((a) => !a.ped && !a.out);
    if (!inside.length || !v.active) return;
    const c = Math.cos(v.h);
    const s = Math.sin(v.h);
    const [lx, lz] = v.info.doorStand;
    inside.forEach((a, i) => {
      const sd = i % 2 ? -1 : 1;
      const p = this.embody(a, v.x + sd * lx * c + lz * s, v.z - sd * lx * s + lz * c, v.h + (sd * Math.PI) / 2, v.bike ? v.riderLook : null);
      p.ch.ignoreVehicle = v;
      a.state = a.side === 'cop' ? 'engage' : 'flee';
      a.t = 0;
    });
    u.state = 'empty';
    v.setDriverVisible(false);
    v.driver = null;
    if (v.ai === u) v.ai = null;
    v.throttle = v.brake = v.steer = 0;
    v.handbrake = true;
    v.siren = u.side === 'cop';
    this.game.audio?.play('door', v.x, v.z);
  }

  /** An agent gets (back) in; the vehicle is ready once the whole crew is. */
  board(a) {
    const u = a.unit;
    if (a.ped) this.drop(a);
    const v = u.v;
    if (u.crew.some((b) => b.ped && !b.out)) return;
    v.driver = u;
    v.ai = u;
    v.setDriverVisible(true);
    if (v.fallen) v.standUp();
    v.handbrake = false;
    u.state = 'drive';
    u.routeT = 0;
    u.stuck = 0;
  }

  /** The agent's pedestrian leaves the street. */
  drop(a) {
    const p = a.ped;
    a.ped = null;
    if (!p) return;
    p.agent = null;
    if (p.active) this.game.peds.release(p);
  }

  /** Sends an agent back to ordinary life, running. */
  letGo(a, x, z) {
    const p = a.ped;
    a.ped = null;
    a.out = true;
    if (!p || !p.active) return;
    p.agent = null;
    holdWeapon(p.ch, null);
    p.ch.animState.duck = 0;
    if (p.state === 'chaos') {
      p.state = 'walk';
      this.game.peds.flee(p, x, z, 12);
    }
  }

  /** Is this ped still somebody in an event? (Called by the PedSystem when it recycles one.) */
  onReleased(p) {
    const a = p.agent;
    p.agent = null;
    if (a && a.ped === p) {
      a.ped = null;
      a.out = true;
    }
  }

  // ------------------------------------------------------------------ what the player does
  /** The player (or anyone) hurt one of ours. */
  onHurt(p, amount, dead, byPlayer) {
    const a = p.agent;
    if (!a) return;
    if (a.story) return a.onHurt(amount, dead, byPlayer);
    const ev = a.ev;
    if (byPlayer) {
      a.hate = true;
      if (a.side === 'cop') {
        ev.help.crook += amount * 0.25;
        this.game.bus.emit('crime', { type: dead ? 'kill-cop' : 'assault-cop', x: p.ch.x, z: p.ch.z });
      } else ev.help.cop += amount * 0.25;
    }
    if (a.atkT >= 0) {
      a.atkT = -1;
      a.atkCd = 0.5;
    }
    if (dead) a.out = true;
    else if (a.side !== 'cop' && p.health < 45) a.nerve = 0;
  }

  onImpact({ v, other, speed }) {
    const g = this.game;
    if (!other || speed < 2.5) return;
    const u = v.ai?.kind === 'chaos' ? v.ai : null;
    const pv = g.player.driving;
    if (u) {
      const mine = other === pv;
      if (u.side === 'crook') {
        if (mine) u.ev.help.cop += speed;
        if (mine || other.ai?.kind === 'chaos') u.ev.wear += speed * (mine ? 1.5 : 0.7);
      } else if (mine && pv.speed > 4) {
        u.ev.help.crook += speed;
        u.wear += speed;
        const now = g.world.time;
        if (now - (this.lastRam || -9) > 1.5) {
          this.lastRam = now;
          g.bus.emit('crime', { type: 'ram-police', x: v.x, z: v.z });
        }
      }
      return;
    }
    // The player runs into an ordinary car: some drivers get out and have a word.
    if (v === pv && other.ai?.kind === 'traffic' && !other.bike && !other.police && speed > 3.5 && speed < 16 && this.events.length < this.level.max && !g.missions?.active && this.rng.chance(CHAOS.angryDriver)) {
      const ev = { type: 'rage', t: 0, phase: '', phaseT: 0, x: other.x, z: other.z, agents: [], units: [], help: { cop: 0, crook: 0 }, result: null, announced: true, gone: false, wear: 0, pinT: 0, withPlayer: true };
      this.takeDriver(ev, other);
      this.phase(ev, 'stop');
      this.events.push(ev);
    }
  }

  onThrown({ v, npc, ped }) {
    if (npc?.kind !== 'chaos' || !ped) return;
    const u = npc;
    u.state = 'empty';
    const a = u.crew.find((k) => !k.ped && !k.out);
    if (!a) return;
    this.adopt(a, ped);
    a.state = a.side === 'cop' ? 'engage' : 'flee';
    if (a.side === 'crook') a.nerve *= 0.5;
  }

  /** The player pulls someone of ours out of a vehicle: the PedSystem has put a person there. */
  onCarjack(v) {
    const u = v.ai?.kind === 'chaos' ? v.ai : v.driver?.kind === 'chaos' ? v.driver : null;
    if (!u) return;
    u.state = 'empty';
    v.ai = null;
    for (const a of u.crew) if (!a.ped) a.out = true;
    if (u.side === 'cop') u.ev.help.crook += 15;
    else u.ev.help.cop += 15;
  }

  // ------------------------------------------------------------------ events
  updateEvent(ev, dt) {
    const g = this.game;
    ev.t += dt;
    ev.phaseT += dt;
    // Where it is: the crook's vehicle, or the people.
    const main = ev.units.find((u) => u.side === 'crook' && u.state === 'drive' && u.v.active);
    if (main) (ev.x = main.v.x), (ev.z = main.v.z);
    else {
      const a = ev.agents.find((k) => k.ped && k.side !== 'cop') || ev.agents.find((k) => k.ped);
      if (a) (ev.x = a.ped.ch.x), (ev.z = a.ped.ch.z);
    }
    const d = dist(ev, g.player);
    if (!ev.announced && d < 85 && ev.phase !== 'end') {
      ev.announced = true;
      g.hud.toast(t(TOAST[ev.type]), 'bad', 2600);
      if (ev.type !== 'rage' && !this.explained) {
        this.explained = true;
        setTimeout(() => g.state === 'playing' && g.hud.toast(t('evChoice'), '', 5200), 2700);
      }
    }
    for (const u of ev.units) this.driveUnit(u, dt);
    if (ev.phase !== 'end') this[`run_${ev.type}`](ev, dt);
    if (d > CHAOS.far || ev.t > CHAOS.timeout) this.dispose(ev, true);
    else if (ev.phase === 'end') this.wrapUp(ev);
  }

  /** The police come (once); ev.copsIn counts down to it. */
  callCops(ev, n = 1) {
    if (ev.copsCalled) return;
    let k = 0;
    for (let i = 0; i < n; i++) if (this.spawnCops(ev, ev.x, ev.z, 14)) k++;
    ev.copsCalled = k > 0;
  }

  crooks(ev) {
    return ev.agents.filter((a) => a.side !== 'cop');
  }

  /** All crooks caught, out cold or gone? Then the event is over. */
  settle(ev) {
    const C = this.crooks(ev);
    if (C.some((a) => !a.out && !a.caught && !a.gone)) return false;
    const caught = C.filter((a) => a.caught || (a.out && !a.gone)).length;
    this.finish(ev, caught * 2 >= C.length ? 'arrest' : 'escaped');
    return true;
  }

  finish(ev, result) {
    if (ev.phase === 'end') return;
    ev.result = result;
    this.phase(ev, 'end');
    const g = this.game;
    const near = dist(ev, g.player) < 120;
    const R = CHAOS.rewards[ev.type];
    if (result === 'arrest') this.stats.arrests++;
    else if (result === 'escaped') this.stats.escapes++;
    if (R && g.player.alive) {
      if (result === 'escaped' && ev.help.crook > CHAOS.helped) {
        g.addMoney(R.crook, 'chaos');
        g.hud.toast(`${t('evThanksCrook')} +${formatMoney(R.crook)}`, 'money', 3400);
        g.bus.emit('crime', { type: 'aid-crooks', x: g.player.x, z: g.player.z });
        return;
      }
      if (result === 'arrest' && ev.help.cop > CHAOS.helped && ev.help.cop > ev.help.crook) {
        g.addMoney(R.cop, 'chaos');
        g.hud.toast(`${t('evThanksCop')} +${formatMoney(R.cop)}`, 'money', 3400);
        return;
      }
    }
    if (near && ev.announced && ev.type !== 'rage') g.hud.toast(t(result === 'escaped' ? 'evEscaped' : 'evArrest'), result === 'escaped' ? 'bad' : 'good', 2200);
  }

  /** After the end: officers walk back to their cars and drive off, everyone else goes home. */
  wrapUp(ev) {
    const g = this.game;
    let busy = false;
    for (const a of ev.agents) {
      if (!a.ped) continue;
      if (a.side === 'cop') {
        if (a.state !== 'escort') a.state = 'return';
        if (ev.phaseT > 40) this.letGo(a, a.ped.ch.x + 1, a.ped.ch.z);
        else busy = true;
      } else if (a.state === 'cuffed') busy = busy || ev.phaseT < 30;
      else if (a.state !== 'back') {
        const c = a.ped.ch;
        this.letGo(a, c.x + Math.sin(c.heading), c.z + Math.cos(c.heading));
      } else busy = true;
    }
    if (busy) return;
    this.dispose(ev, false);
  }

  /** Ends all ties: vehicles go to the police or the traffic, or are left at the roadside. */
  dispose(ev, hard = false) {
    const g = this.game;
    for (const a of ev.agents) {
      if (!a.ped) continue;
      if (hard && !g.isVisible(a.ped.ch.x, 1, a.ped.ch.z, 1.5)) this.drop(a);
      else this.letGo(a, a.ped.ch.x + 1, a.ped.ch.z);
    }
    for (const u of ev.units) {
      const v = u.v;
      if (!v.active || v.ai !== u) continue;
      v.ai = null;
      if (u.side === 'cop' && !v.wrecked) {
        v.stray = false;
        g.police.addUnit(v, 'leave');
      } else if (!v.wrecked && !g.traffic.adopt(v)) {
        v.driver = null;
        v.setDriverVisible(false);
      }
    }
    // An empty police car left behind is driven away once nobody looks (stray).
    for (const u of ev.units) if (u.v.active && !u.v.driver) u.v.siren = false;
    ev.gone = true;
  }

  // ---- police chase
  startChase(ev) {
    const g = this.game;
    const p = g.player;
    // Room for the pursuers behind the getaway car.
    let lp = null;
    for (let i = 0; i < 12 && !lp; i++) {
      const q = this.lanePoint(p.x, p.z, 70, 145);
      if (q && q.edge.lanes[q.lane].len * q.t > 26 && g.vehicles.isClear(q.x - Math.sin(q.h) * 20, q.z - Math.cos(q.h) * 20, 5)) lp = q;
    }
    if (!lp) return false;
    ev.copsCalled = true;
    const bike = this.rng.chance(CHAOS.crookBike);
    const model = bike ? this.rng.pick(['sahra', 'tondbad', 'peyk']) : this.rng.pick(CHAOS.crookCars);
    const v = g.vehicles.spawn(model, lp.x, lp.z, lp.h, { npcDriver: true, parked: false, fuel: 1 });
    const crew = [this.agent(ev, 'crook', { weapon: this.rng.chance(0.55) ? 'pistol' : null })];
    if (!bike && this.rng.chance(0.6)) crew.push(this.agent(ev, 'crook', { weapon: this.rng.chance(0.3) ? 'pistol' : null }));
    const u = this.unit(ev, 'crook', v, crew);
    const fx = Math.sin(lp.h);
    const fz = Math.cos(lp.h);
    v.vx = fx * 15;
    v.vz = fz * 15;
    // The first leg of the getaway leads past the player.
    const side = this.lanePointNear(p.x, p.z);
    if (side) u.goal = side;
    this.spawnCopAt(ev, lp.x - fx * 20, lp.z - fz * 20, lp.h, 15);
    if (this.level.max > 1 && g.settings.preset.policeCap >= 5 && lp.edge.lanes[lp.lane].len * lp.t > 38 && g.vehicles.isClear(lp.x - fx * 31, lp.z - fz * 31, 5)) this.spawnCopAt(ev, lp.x - fx * 31, lp.z - fz * 31, lp.h, 15);
    ev.x = lp.x;
    ev.z = lp.z;
    ev.breakT = 28 + this.rng.next() * 30;
    this.phase(ev, 'run');
    return true;
  }

  lanePointNear(x, z) {
    const n = this.roads.nearestLane(x, z);
    return n ? { x: n.x, z: n.z } : null;
  }

  run_chase(ev, dt) {
    const u = ev.units.find((k) => k.side === 'crook');
    const cops = ev.units.filter((k) => k.side === 'cop');
    if (ev.phase === 'run') {
      const v = u.v;
      if (u.state !== 'drive' || !v.active || v.wrecked) {
        // Off the bike, dragged out, or the car has had it.
        if (u.state === 'drive') this.bail(u);
        this.phase(ev, 'foot');
        return;
      }
      const chasing = cops.filter((c) => c.state === 'drive');
      let near = 1e9;
      for (const c of chasing) near = Math.min(near, dist(c.v, v));
      if (v.speed < 4 && near < 12) ev.pinT += dt;
      else ev.pinT = Math.max(0, ev.pinT - dt * 0.5);
      if (!chasing.length && !cops.some((c) => c.crew.some((a) => a.ped))) {
        ev.lostT = (ev.lostT || 0) + dt;
        if (ev.lostT > 5) {
          this.crooks(ev).forEach((a) => (a.gone = true));
          this.finish(ev, 'escaped');
        }
        return;
      }
      if (ev.wear > CHAOS.wear || ev.pinT > 1.6 || v.health < 350) u.broken = true;
      else if (ev.t > ev.breakT && !u.broken) {
        // Something gives: usually the getaway car, sometimes the police.
        if (this.rng.chance(ev.help.crook > CHAOS.helped ? 0.15 : 0.72)) u.broken = true;
        else {
          for (const c of chasing) this.standDown(c);
          this.crooks(ev).forEach((a) => (a.gone = true));
          this.finish(ev, 'escaped');
          return;
        }
      }
      if (u.broken && v.speed < 2.5) {
        this.bail(u);
        this.phase(ev, 'foot');
      }
    } else this.onFoot(ev, cops);
    // Gone far from every officer: they made it.
    if (ev.phase === 'foot') this.settle(ev);
  }

  /** The hunt on foot: officers pull up near the crooks and get out. */
  onFoot(ev, cops) {
    const L = this.crooks(ev).filter((a) => a.ped && !a.caught && !a.out);
    for (const c of cops) {
      if (c.state !== 'drive') continue;
      for (const a of L) if (dist(c.v, a.ped.ch) < 17 && c.v.speed < 7) c.state = 'stop';
    }
    for (const c of cops) if (c.state === 'stop' && c.v.speed < 1.2) this.bail(c);
    for (const a of L) {
      let near = 1e9;
      for (const b of ev.agents) if (b.side === 'cop' && b.ped && !b.out) near = Math.min(near, dist(b.ped.ch, a.ped.ch));
      for (const c of cops) if (c.state !== 'empty') near = Math.min(near, dist(c.v, a.ped.ch));
      if (a.state === 'flee' && near > 48 && (near < 1e9 || ev.copsCalled)) a.fled += 1 / 60;
      // Hands up, but the officer cannot get at them (a car in between): called over.
      if (a.state === 'surrender' && a.t > 14 && near < 9) this.arrest(a, a.claimed?.ped ? a.claimed : null);
      if (a.fled > 4 || (ev.phaseT > 45 && near > 25)) {
        a.gone = true;
        this.letGo(a, a.ped.ch.x + 1, a.ped.ch.z);
      }
    }
  }

  // ---- shop robbery
  startRobbery(ev) {
    const g = this.game;
    const p = g.player;
    const shops = this.shops();
    const L = shops.filter((s) => {
      const d = dist(s, p);
      return d > 32 && d < 105 && !(d < 60 && g.isVisible(s.x, 1, s.z, 2));
    });
    if (!L.length) return false;
    const s = this.rng.pick(L);
    ev.x = s.x;
    ev.z = s.z;
    ev.shop = s;
    // The getaway vehicle waits at the kerb nearest to the door.
    const near = this.roads.nearestLane(s.x, s.z, (e, l) => !e.ring && l.k === e.lanes.length - 1);
    if (!near || near.dist > 24) return false;
    const h = Math.atan2(near.dx, near.dz);
    let spot = null;
    for (const k of [0, 5, -5, 9, -9, 13, -13]) {
      const x = near.x + near.dx * k;
      const z = near.z + near.dz * k;
      if (g.vehicles.isClear(x, z, 3.4) && this.roads.nodes.every((n) => Math.abs(n.x - x) > n.hx + 3 || Math.abs(n.z - z) > n.hz + 3)) {
        spot = { x, z };
        break;
      }
    }
    if (!spot) return false;
    const bike = this.rng.chance(0.4);
    const v = g.vehicles.spawn(bike ? this.rng.pick(['peyk', 'sahra']) : this.rng.pick(CHAOS.crookCars), spot.x, spot.z, h, { parked: true, npcDriver: false, fuel: 1 });
    v.stray = true;
    const crew = [this.agent(ev, 'crook', { weapon: 'pistol' })];
    if (!bike) crew.push(this.agent(ev, 'crook', { weapon: this.rng.chance(0.5) ? 'pistol' : 'bat' }));
    const u = this.unit(ev, 'crook', v, crew);
    u.state = 'empty';
    v.driver = v.ai = null;
    crew.forEach((a, i) => {
      const o = (i - (crew.length - 1) / 2) * 1.5;
      this.embody(a, s.x + s.nx * 1.2 - s.nz * o, s.z + s.nz * 1.2 + s.nx * o, Math.atan2(-s.nx, -s.nz));
      a.state = 'rob';
    });
    ev.robT = 7 + this.rng.next() * 5;
    this.phase(ev, 'rob');
    return true;
  }

  /** Doors robbers can turn up at: the city's own shops and the storefronts of the new quarters. */
  shops() {
    if (!this._shops) {
      const g = this.game;
      const L = g.world.city.shopDoors.slice();
      for (const s of SERVICES) {
        if (!['shop', 'arms', 'clothes'].includes(s.kind)) continue;
        const [nx, nz] = s.face || [0, 1];
        L.push({ x: s.x - nx * 1.2, z: s.z - nz * 1.2, nx, nz });
      }
      this._shops = L;
    }
    return this._shops;
  }

  run_robbery(ev, dt) {
    const g = this.game;
    const u = ev.units.find((k) => k.side === 'crook');
    const cops = ev.units.filter((k) => k.side === 'cop');
    const C = this.crooks(ev);
    if (ev.phase === 'rob') {
      this.hazards.push({ x: ev.x, z: ev.z, r: 9 });
      ev.alarmT = (ev.alarmT || 0) - dt;
      if (ev.alarmT <= 0) {
        ev.alarmT = 1.05;
        g.audio?.play('alarm', ev.shop.x, ev.shop.z);
        g.peds.panic(ev.x, ev.z, 24, 5, false, 'alarm');
      }
      if (ev.phaseT > 2.5) this.callCops(ev, g.settings.preset.policeCap >= 5 ? 2 : 1);
      const hit = C.some((a) => a.hate);
      if (ev.phaseT > ev.robT || hit || cops.some((c) => dist(c.v, ev) < 38)) {
        this.phase(ev, 'getaway');
        for (const a of C) if (a.ped && !a.out) a.state = 'board';
      }
    } else if (ev.phase === 'getaway') {
      this.hazards.push({ x: ev.x, z: ev.z, r: 9 });
      this.onFoot(ev, cops);
      const blocked = cops.some((c) => dist(c.v, u.v) < 26);
      const gone = !u.v.active || u.v.wrecked || u.v.driver === 'player';
      if (blocked || gone || ev.phaseT > 16) {
        for (const a of C) if (a.ped && a.state === 'board') a.state = a.weapon === 'pistol' && !gone ? 'cover' : 'flee';
      }
      if (u.state === 'drive') {
        // Away: from here on it is a chase.
        ev.type = 'chase';
        ev.breakT = ev.t + 26 + this.rng.next() * 26;
        ev.loot = true;
        this.phase(ev, 'run');
        return;
      }
      this.settle(ev);
    }
  }

  // ---- street fight
  startBrawl(ev) {
    const g = this.game;
    const p = g.player;
    let pt = null;
    for (let i = 0; i < 12 && !pt; i++) {
      const q = g.peds.graph.randomPoint(() => this.rng.next(), p.x, p.z);
      const d = dist(q, p);
      if (d > 30 && d < 75 && !(d < 55 && g.isVisible(q.x, 1, q.z, 2))) pt = q;
    }
    if (!pt) return false;
    ev.x = pt.x;
    ev.z = pt.z;
    const n = this.level.max > 1 && g.settings.preset.peds >= 18 ? 2 : 1;
    for (let k = 0; k < n * 2; k++) {
      const team = k % 2;
      const a = this.agent(ev, 'fighter', { team, weapon: this.rng.chance(0.14) ? 'bat' : null });
      const row = (Math.floor(k / 2) - (n - 1) / 2) * 1.6;
      this.embody(a, pt.x + (team ? 0.9 : -0.9), pt.z + row, team ? -Math.PI / 2 : Math.PI / 2, null);
      a.state = 'argue';
    }
    this.phase(ev, 'argue');
    return true;
  }

  run_brawl(ev, dt) {
    const g = this.game;
    const cops = ev.units.filter((k) => k.side === 'cop');
    const C = this.crooks(ev);
    this.hazards.push({ x: ev.x, z: ev.z, r: 4 });
    if (ev.phase === 'argue') {
      if (ev.phaseT > 3.5 || C.some((a) => a.hate)) {
        this.phase(ev, 'fight');
        for (const a of C) if (a.ped) a.state = 'brawl';
      }
      return;
    }
    ev.panicT = (ev.panicT || 0) - dt;
    if (ev.panicT <= 0) {
      ev.panicT = 3;
      g.peds.panic(ev.x, ev.z, 16, 4, false, 'fight');
    }
    if (ev.phaseT > 6 && !ev.copsCalled) this.callCops(ev);
    // The police arrive (or it has gone on long enough): some give up, the others run.
    const police = cops.some((c) => dist(c.v, ev) < 24) || ev.agents.some((a) => a.side === 'cop' && a.ped);
    if (police && !ev.broke) {
      ev.broke = true;
      for (const a of C) if (a.ped && !a.out) a.state = this.rng.chance(0.5) ? 'surrender' : 'flee';
    }
    for (const a of C) {
      if (!a.ped || a.out || a.state !== 'brawl') continue;
      if (a.nerve <= 0 || ev.phaseT > 38) a.state = 'flee';
    }
    this.onFoot(ev, cops);
    if (!cops.length && ev.phaseT > 12 && C.every((a) => a.out || a.state === 'flee')) {
      // Nobody came; the fight simply broke up.
      for (const a of C) if (a.state === 'flee') a.gone = true;
      this.finish(ev, C.filter((a) => a.out).length ? 'arrest' : 'over');
      return;
    }
    this.settle(ev);
  }

  // ---- drivers after a crash
  startRage(ev) {
    // Two cars following each other near the player: the one behind is not paying attention.
    const g = this.game;
    const near = g.traffic.list.filter((a) => !a.v.bike && !a.v.police && !a.leave && !(a.blindT > 0) && a.v.speed > 3 && dist(a.v, g.player) < 110);
    for (const a of near) {
      const ob = obstacleAhead(a.v, g.vehicles.list, null, 30, 1.6);
      const b = ob?.other?.ai;
      if (!b || !near.includes(b) || ob.gap < 1.5 || ob.gap > 24 || Math.cos(a.v.h - ob.other.h) < 0.8) continue;
      return this.pileUp(ev, a, b);
    }
    // No such pair: a car joins in behind one, out of sight.
    for (const b of near) {
      const v = b.v;
      const d = dist(v, g.player);
      if (d < 30) continue;
      for (const k of [13, 18, 24]) {
        const x = v.x - Math.sin(v.h) * k;
        const z = v.z - Math.cos(v.h) * k;
        const n = this.roads.nearestLane(x, z);
        if (n.dist > 0.8 || n.edge.ring || n.dx * Math.sin(v.h) + n.dz * Math.cos(v.h) < 0.97 || dist({ x, z }, g.player) < 30 || g.isVisible(x, 1, z, 4) || !g.vehicles.isClear(x, z, 4)) continue;
        const w = g.vehicles.spawn(this.rng.pick(CHAOS.crookCars), n.x, n.z, Math.atan2(n.dx, n.dz), { npcDriver: true, parked: false, fuel: 1 });
        w.vx = n.dx * 8;
        w.vz = n.dz * 8;
        if (!g.traffic.adopt(w)) {
          g.vehicles.remove(w);
          continue;
        }
        return this.pileUp(ev, w.ai, b);
      }
    }
    return false;
  }

  pileUp(ev, a, b) {
    a.blindT = 9;
    a.blindTo = b.v;
    b.slowT = 9;
    ev.pair = [a, b];
    ev.x = b.v.x;
    ev.z = b.v.z;
    this.phase(ev, 'approach');
    return true;
  }

  /** Takes a car out of the traffic for an event, driver included. */
  takeDriver(ev, v) {
    this.game.traffic.release(v.ai);
    v.ai.blindT = 0;
    const a = this.agent(ev, 'fighter', { team: ev.agents.length });
    const u = this.unit(ev, 'driver', v, [a]);
    v.stray = false;
    u.state = 'stop';
    return u;
  }

  run_rage(ev, dt) {
    const g = this.game;
    if (ev.phase === 'approach') {
      const [a, b] = ev.pair;
      const lost = !a.v.active || !b.v.active || a.v.ai !== a || b.v.ai !== b;
      if (!lost && ev.phaseT < 9.5) {
        const near = dist(a.v, b.v) < a.v.halfLength + b.v.halfLength + 0.5;
        if (!near) return;
        this.takeDriver(ev, a.v);
        this.takeDriver(ev, b.v);
        this.phase(ev, 'stop');
        return;
      }
      ev.announced = true;
      this.finish(ev, 'over');
      return;
    }
    const U = ev.units;
    const C = this.crooks(ev);
    this.hazards.push({ x: ev.x, z: ev.z, r: 3 });
    if (ev.phase === 'stop') {
      if (U.every((u) => u.v.speed < 0.8) || ev.phaseT > 3) {
        for (const u of U) {
          this.bail(u);
          u.crew[0].state = 'argue';
        }
        if (ev.withPlayer) g.hud.toast(t('evAngry'), 'bad', 2200);
        this.phase(ev, 'argue');
      }
      return;
    }
    if (ev.phase === 'argue') {
      const hit = C.some((a) => a.hate);
      if (ev.withPlayer) {
        const a = C[0];
        const away = dist(g.player, ev) > 24;
        if (!a.ped || a.out || away || ev.phaseT > 14) this.phase(ev, 'back');
        else if (hit || (ev.phaseT > 3 && g.player.state === 'foot' && dist(a.ped.ch, g.player) < 5)) {
          a.hate = true;
          a.state = 'brawl';
          this.phase(ev, 'fight');
        }
      } else if (hit || ev.phaseT > 6) {
        const fight = hit || this.rng.chance(0.7);
        for (const a of C) if (a.ped) a.state = fight ? 'brawl' : 'argue';
        this.phase(ev, fight ? 'fight' : 'back');
      }
    } else if (ev.phase === 'fight') {
      const over = C.some((a) => a.out || a.nerve <= 0) || ev.phaseT > 16 || (ev.withPlayer && (dist(g.player, ev) > 26 || !g.player.alive || g.player.health < 25));
      if (over) this.phase(ev, 'back');
    }
    if (ev.phase === 'back') {
      for (const a of C) if (a.ped && !a.out && a.state !== 'back') (a.state = 'back'), (a.t = 0);
      if (C.every((a) => a.out || !a.ped) || ev.phaseT > 18) this.finish(ev, 'over');
    }
  }

  // ------------------------------------------------------------------ driving
  standDown(u) {
    u.state = 'gone';
    if (u.v.ai !== u) return;
    u.v.ai = null;
    u.v.stray = false;
    this.game.police.addUnit(u.v, 'leave');
  }

  driveUnit(u, dt) {
    const v = u.v;
    if (u.state === 'empty' || u.state === 'gone' || !v.active || v.ai !== u) return;
    if (v.wrecked) {
      if (u.crew.some((a) => !a.ped && !a.out)) this.bail(u);
      return;
    }
    if (v.reservedBy || u.state === 'stop') {
      speedControl(v, 0);
      v.brake = v.speed > 0.8 ? 1 : v.brake;
      v.steer = 0;
      return;
    }
    if (u.side === 'cop' && u.wear > CHAOS.copWear && !u.beaten) {
      // Rammed out of the chase.
      u.beaten = true;
      this.standDown(u);
      return;
    }
    if (u.broken) {
      // The engine is dying: it rolls to a stop at the side.
      v.throttle = 0;
      v.brake = 0.55;
      v.handbrake = false;
      v.steer = 0.25 * Math.sin(u.ev.t * 5);
      return;
    }
    if (u.side === 'crook') this.fleeDrive(u, dt);
    else this.chaseDrive(u, dt);
  }

  fleeDrive(u, dt) {
    const g = this.game;
    const v = u.v;
    if (!u.goal || dist(u.goal, v) < 16 || u.follower.remaining() < 2) {
      // Next leg: away from the police, but not out of the player's neighbourhood.
      let best = null;
      let bs = -1e9;
      const cop = u.ev.units.find((c) => c.side === 'cop' && c.state === 'drive');
      for (let i = 0; i < 7; i++) {
        const lp = this.roads.randomLanePoint(() => this.rng.next(), { x: v.x, z: v.z, r: 190 });
        const d = dist(lp, v);
        if (d < 60) continue;
        const ahead = ((lp.x - v.x) * Math.sin(v.h) + (lp.z - v.z) * Math.cos(v.h)) / d;
        const s = ahead * 40 - Math.max(0, dist(lp, g.player) - 70) * 0.8 + (cop ? Math.min(60, dist(lp, cop.v)) * 0.5 : 0) + this.rng.next() * 25;
        if (s > bs) (bs = s), (best = lp);
      }
      if (best) u.goal = { x: best.x, z: best.z };
      u.routeT = 0;
    }
    u.routeT -= dt;
    if (u.goal && u.routeT <= 0) {
      u.routeT = 5;
      u.follower.set(this.roads.route(v.x, v.z, u.goal.x, u.goal.z, v.h).map(([x, z]) => ({ x, z })));
    }
    this.pilot(u, dt, v.bike ? 25 : 23.5, null);
  }

  chaseDrive(u, dt) {
    const ev = u.ev;
    const v = u.v;
    const lead = ev.units.find((k) => k.side === 'crook' && k.state === 'drive' && k.v.active);
    const man = this.crooks(ev).find((a) => a.ped && !a.caught && !a.out);
    const at = lead ? lead.v : man ? man.ped.ch : ev;
    const d = dist(at, v);
    u.seeT -= dt;
    if (u.seeT <= 0) {
      u.seeT = 0.35;
      u.sees = d < 12 || (d < 55 && this.game.physics.lineOfSight(v.x, v.y + 1.4, v.z, at.x, v.y + 1.4, at.z));
    }
    if (!lead && d < 13) {
      u.state = 'stop';
      return;
    }
    if (d < 40 && u.sees) {
      const sp = lead ? lead.v.speed : 0;
      const tl = lead ? clamp(d / Math.max(10, v.speed), 0, 0.9) : 0;
      // Close up behind; now and then give them a shove.
      const push = lead && Math.sin(ev.t * 0.55 + u.boost * 40) > 0.35 ? 5 : 0.5;
      const want = lead ? sp + clamp((d - 9) * 0.6, -6, 9) + push : clamp((d - 9) * 1.1, 0, 14);
      this.pilot(u, dt, want, { x: at.x + (at.vx || 0) * tl, z: at.z + (at.vz || 0) * tl }, lead?.v);
      return;
    }
    u.routeT -= dt;
    if (u.routeT <= 0 || u.follower.remaining() < 2) {
      u.routeT = 1.6;
      u.follower.set(this.roads.route(v.x, v.z, at.x, at.z, v.h).map(([x, z]) => ({ x, z })));
    }
    this.pilot(u, dt, (d > 60 ? 31 : 26.5) * u.boost, null, lead?.v);
  }

  /** Fast driving through the city: along the route (or straight at a point), round other cars. */
  pilot(u, dt, top, direct, prey = null) {
    const g = this.game;
    const v = u.v;
    let ax;
    let az;
    let desired = top;
    if (direct) (ax = direct.x), (az = direct.z);
    else {
      u.follower.advance(v, 4);
      const la = u.follower.lookahead(v, 5 + v.speed * 0.5, TMP);
      ax = la.x;
      az = la.z;
      const far = u.follower.lookahead(v, 14 + v.speed * 1.25, TMP2);
      const turn = Math.abs(wrapAngle(Math.atan2(far.x - v.x, far.z - v.z) - v.h));
      desired = lerp(top, 8, clamp(turn, 0, 1));
    }
    const ob = obstacleAhead(v, g.vehicles.list, null, 24, v.bike ? 1.3 : 2);
    if (ob && ob.other !== prey && ob.gap < 18) {
      // Pull out round it, on the side it leaves more room.
      const o = ob.other;
      const lat = (o.x - v.x) * Math.cos(v.h) - (o.z - v.z) * Math.sin(v.h);
      const sd = lat > 0.4 ? -1 : 1;
      ax += Math.cos(v.h) * 3.4 * sd;
      az -= Math.sin(v.h) * 3.4 * sd;
      desired = Math.min(desired, Math.max(7, (o.speed || 0) + ob.gap * 0.9));
    }
    if (desired > 3 && v.speed < 1) u.stuck += dt;
    else u.stuck = Math.max(0, u.stuck - dt);
    if (u.stuck > 1.3) {
      u.stuck = 0;
      u.reverseT = 1.1;
      u.routeT = 0;
    }
    if (u.reverseT > 0) {
      u.reverseT -= dt;
      v.throttle = 0;
      v.brake = 1;
      v.handbrake = false;
      v.steer = -steerTo(v, ax, az);
      return;
    }
    speedControl(v, desired, 1.6);
    v.steer = steerTo(v, ax, az, 2.6);
  }

  // ------------------------------------------------------------------ on foot
  /** Whom this agent has it in for: { ch, x, z, y, v } or null. */
  foe(a) {
    const g = this.game;
    const pl = g.player;
    const ch = a.ped.ch;
    const ev = a.ev;
    let best = null;
    let bd = 1e9;
    const add = (c, x, z, y, v, bias = 0) => {
      const d = Math.hypot(x - ch.x, z - ch.z) + bias;
      if (d < bd) {
        bd = d;
        best = { ch: c, x, z, y, v, d: d - bias, player: c === pl.ch };
      }
    };
    for (const b of ev.agents) {
      if (b === a || !b.ped || b.out || b.caught || b.state === 'surrender' || b.state === 'cuffed') continue;
      if (a.side === 'fighter' ? b.side !== 'fighter' || b.team === a.team : a.side === 'cop' ? b.side === 'cop' : b.side !== 'cop') continue;
      const st = b.ped.state;
      add(b.ped.ch, b.ped.ch.x, b.ped.ch.z, b.ped.ch.y + 1.2, null, st === 'down' || st === 'knocked' ? 8 : 0);
    }
    // The player, when they have picked a fight with this side.
    if (a.hate && pl.alive && pl.state !== 'busted' && dist(ch, pl) < 40) add(pl.ch, pl.x, pl.z, pl.inVehicle ? pl.vehicle.y + 0.9 : pl.ch.y + 1.2, pl.inVehicle ? pl.vehicle : null, -2);
    return best;
  }

  /**
   * One step of someone on foot, called by the PedSystem for people in the state 'chaos'.
   * Sets the pose and returns the wanted velocity [vx, vz].
   */
  steer(p, dt) {
    const a = p.agent;
    if (a.story) return a.steer(p, dt); // someone from a mission (missions/Actor.js)
    const ch = p.ch;
    const s = ch.animState;
    const g = this.game;
    a.t += dt;
    a.atkCd -= dt;
    s.mode = 'locomotion';
    s.gesture = null;
    p.faceH = undefined;
    let duck = 0;
    let out = [0, 0];
    const go = (x, z, speed, stop = 0.5) => {
      if (Math.hypot(x - ch.x, z - ch.z) < stop) return [0, 0];
      const w = this.roundCars(ch, x, z);
      const dx = w.x - ch.x;
      const dz = w.z - ch.z;
      const d = Math.hypot(dx, dz) || 1;
      return this.around(p, (dx / d) * speed, (dz / d) * speed);
    };
    const calm = () => {
      s.aim = 0;
      s.guard = false;
      s.atk = null;
      a.atkT = -1;
    };
    switch (a.state) {
      case 'argue': {
        calm();
        const f = a.ev.withPlayer ? { x: g.player.x, z: g.player.z } : this.foe(a);
        if (f) {
          p.faceH = Math.atan2(f.x - ch.x, f.z - ch.z);
          const d = Math.hypot(f.x - ch.x, f.z - ch.z);
          if (d > (a.ev.withPlayer && g.player.inVehicle ? 2.6 : 1.5)) out = go(f.x, f.z, d > 4 ? 2.6 : 1.5);
          else s.gesture = 'talk';
        }
        if (this.rng.next() < dt * 0.35) g.audio?.play('yelp', ch.x, ch.z, 0.5);
        break;
      }
      case 'brawl': {
        const f = this.foe(a);
        if (!f || (f.v && f.player)) {
          calm();
          break;
        }
        out = this.punchUp(a, p, f, dt, go);
        break;
      }
      case 'rob':
        p.faceH = Math.atan2(-a.ev.shop.nx, -a.ev.shop.nz);
        s.aim = a.weapon === 'pistol' ? 1 : 0;
        s.aimPitch = 0;
        s.guard = a.weapon !== 'pistol';
        break;
      case 'board': {
        calm();
        const v = a.unit.v;
        const at = v.doorStandPoint();
        const d = Math.hypot(at.x - ch.x, at.z - ch.z);
        out = go(at.x, at.z, 5.4, 0.3);
        if (d < 1.1 || (d < 2.6 && a.t > 7)) {
          g.audio?.play('door', v.x, v.z);
          this.board(a);
          return [0, 0];
        }
        break;
      }
      case 'back': {
        calm();
        const v = a.unit.v;
        if (!v.active || v.wrecked || v.driver) {
          this.letGo(a, ch.x + 1, ch.z);
          return [0, 0];
        }
        const at = v.doorStandPoint();
        out = go(at.x, at.z, 2.4, 0.3);
        if (Math.hypot(at.x - ch.x, at.z - ch.z) < 1.2 || a.t > 10) {
          this.board(a);
          return [0, 0];
        }
        break;
      }
      case 'flee': {
        calm();
        const c = this.nearestCop(a);
        const near = c ? Math.hypot(c.x - ch.x, c.z - ch.z) : 99;
        // Cornered: give up, or (armed, with something to hide behind) make a stand.
        if (near < 6 && a.side !== 'cop' && a.t > 1 && (a.nerve < 0.75 || a.weapon !== 'pistol')) {
          a.state = 'surrender';
          a.t = 0;
          break;
        }
        if (near < 24 && a.weapon === 'pistol' && a.nerve > 0.45 && a.t > 1.5 && !a.stood && this.findCover(a, c)) {
          a.state = 'cover';
          a.stood = true;
          a.t = 0;
          break;
        }
        let ux = ch.x - (c ? c.x : a.ev.x + 0.1);
        let uz = ch.z - (c ? c.z : a.ev.z);
        const l = Math.hypot(ux, uz) || 1;
        out = this.around(p, (ux / l) * 5.5, (uz / l) * 5.5);
        break;
      }
      case 'cover': {
        const f = this.foe(a) || (this.nearestCop(a) && { ...this.nearestCop(a), y: 1.3 });
        // Nerves go with time, wounds and officers closing in.
        a.nerve -= dt * 0.028;
        if (p.health < 50) {
          a.nerve -= dt * 0.12;
          this.cryHelp(a);
        }
        if (!f || a.nerve <= 0.1 || (f.d < 5 && a.t > 3)) {
          calm();
          a.state = f && this.rng.chance(0.65) ? 'surrender' : 'flee';
          a.nerve = Math.min(a.nerve, 0.3);
          a.t = 0;
          break;
        }
        [out, duck] = this.gunfight(a, p, f, dt, go);
        break;
      }
      case 'surrender':
        calm();
        holdWeapon(ch, null);
        a.weapon = null;
        s.mode = 'surrender';
        if (!a.saidUp) {
          a.saidUp = true;
          g.talk?.say('surrender', ch, true);
        }
        // Nobody comes for them: they slip away.
        if (a.t > 20 && (!this.nearestCop(a) || this.nearestCop(a).d > 30)) a.state = 'flee';
        break;
      case 'cuffed': {
        calm();
        s.mode = 'locomotion';
        s.gesture = 'cross';
        const u = a.guardUnit;
        if (!u || !u.v.active) {
          this.drop(a);
          a.out = true;
          return [0, 0];
        }
        const w = this.rearDoor(u.v);
        out = go(w.x, w.z, 1.5, 0.3);
        if (Math.hypot(w.x - ch.x, w.z - ch.z) < 1.3 || a.t > 24) {
          g.audio?.play('door', u.v.x, u.v.z);
          this.drop(a);
          return [0, 0];
        }
        break;
      }
      case 'engage':
        [out, duck] = this.police(a, p, dt, go, calm);
        break;
      case 'escort': {
        calm();
        const k = a.guards;
        if (!k?.ped) {
          a.state = a.ev.phase === 'end' ? 'return' : 'engage';
          break;
        }
        const c = k.ped.ch;
        out = go(c.x - Math.sin(c.heading) * 0.9, c.z - Math.cos(c.heading) * 0.9, 1.9, 0.35);
        break;
      }
      case 'return': {
        calm();
        const u = a.unit;
        if (!u || !u.v.active || u.v.wrecked || (u.v.driver && u.v.driver !== u)) {
          this.letGo(a, ch.x + 1, ch.z);
          return [0, 0];
        }
        const at = u.v.doorStandPoint();
        out = go(at.x, at.z, 3, 0.3);
        if (Math.hypot(at.x - ch.x, at.z - ch.z) < 1.3 || a.t > 25) {
          this.board(a);
          return [0, 0];
        }
        break;
      }
      default:
        calm();
    }
    s.duck = damp(s.duck || 0, duck, 9, dt);
    return out;
  }

  /** The next point to walk to on the way to (x, z): the corner of a car standing in between. */
  roundCars(ch, x, z) {
    let hit = null;
    let ht = 1e9;
    for (const v of this.game.vehicles.near(ch.x, ch.z, 12, VEH)) {
      if (v.speed > 2) continue;
      const c = Math.cos(v.h);
      const s = Math.sin(v.h);
      const local = (wx, wz) => [(wx - v.x) * c - (wz - v.z) * s, (wx - v.x) * s + (wz - v.z) * c];
      // The outline with room for the shoulders.
      const W = v.halfWidth + 0.38;
      const H = v.halfLength + 0.38;
      const p = local(ch.x, ch.z);
      if (Math.abs(p[0]) < W && Math.abs(p[1]) < H) {
        // Squeezed against it: count as standing at the nearest edge.
        if (W - Math.abs(p[0]) < H - Math.abs(p[1])) p[0] = Math.sign(p[0] || 1) * W;
        else p[1] = Math.sign(p[1] || 1) * H;
      }
      const q = local(x, z);
      const t = crossing(p, q, W - 0.01, H - 0.01);
      if (t === null || t * Math.hypot(q[0] - p[0], q[1] - p[1]) > 9 || t >= ht) continue;
      // (The goal may lie right beside the car: that is not in the way.)
      if (Math.abs(q[0]) < W && Math.abs(q[1]) < H && t * Math.hypot(q[0] - p[0], q[1] - p[1]) > Math.hypot(q[0] - p[0], q[1] - p[1]) - 0.6) continue;
      ht = t;
      hit = { v, c, s, W, H, p, q };
    }
    if (!hit) return { x, z };
    // The shortest way past one or two corners.
    const { v, c, s, W, H, p, q } = hit;
    const K = [[W + 0.22, H + 0.22], [W + 0.22, -H - 0.22], [-W - 0.22, -H - 0.22], [-W - 0.22, H + 0.22]];
    const len = (m, n) => Math.hypot(m[0] - n[0], m[1] - n[1]);
    const free = (m, n) => crossing(m, n, W - 0.01, H - 0.01) === null;
    let best = null;
    let bd = 1e9;
    for (let i = 0; i < 4; i++) {
      if (!free(p, K[i])) continue;
      const d0 = len(p, K[i]);
      for (const j of [i, (i + 1) % 4, (i + 3) % 4]) {
        // (A goal hard by the car counts as reached from any corner.)
        const d = d0 + len(K[i], K[j]) + len(K[j], q) + (free(K[j], q) ? 0 : 3);
        if (d < bd - 1e-6) (bd = d), (best = d0 < 0.12 && j !== i ? K[j] : K[i]);
      }
    }
    if (!best) return { x, z };
    return { x: v.x + best[0] * c + best[1] * s, z: v.z - best[0] * s + best[1] * c };
  }

  /** Handcuffs on: the officer leads them to the nearest police car. */
  arrest(job, officer) {
    const g = this.game;
    const ch = job.ped.ch;
    job.caught = true;
    g.audio?.play('metal', ch.x, ch.z, 0.4);
    const near = job.ev.units.filter((u) => u.side === 'cop' && u.v.active && !u.v.bike && dist(u.v, ch) < 70).sort((q, r) => dist(q.v, ch) - dist(r.v, ch))[0];
    if (!job.out && job.ped.state === 'chaos' && near) {
      job.state = 'cuffed';
      job.t = 0;
      job.guardUnit = near;
      if (officer) {
        officer.state = 'escort';
        officer.guards = job;
      }
    } else job.out = job.out || job.ped.state !== 'chaos';
  }

  /**
   * Steps round walls and posts: when blocked, turn towards the open side; blocked again soon
   * after, turn further and for longer, and in the end try the other side.
   */
  around(p, vx, vz) {
    const ch = p.ch;
    const now = this.game.world.time;
    if (ch.blocked && !(p.turnT > 0.25)) {
      const again = now - (p.turnAt ?? -9) < 2.2;
      p.turnN = again ? (p.turnN || 0) + 1 : 0;
      p.turnAt = now;
      if (!again || !p.turnSide) p.turnSide = this.openTo(ch, vx, vz);
      else if (p.turnN === 5) {
        p.turnSide = -p.turnSide;
        p.turnN = 1;
      }
      p.turnT = 0.55 + p.turnN * 0.3;
    } else if (p.turnT > 0) p.turnT -= 1 / 60;
    if (!(p.turnT > 0) && waterDepthAt(ch.x + vx * 0.4, ch.z + vz * 0.4) < 0.5) return [vx, vz];
    const k = (p.turnSide || 1) * Math.min(2.3, 1.05 + (p.turnN || 0) * 0.35);
    const c = Math.cos(k);
    const s = Math.sin(k);
    return [vx * c - vz * s, vx * s + vz * c];
  }

  /** Which way round is freer: +1 or -1 (the sign of the turn in around()). */
  openTo(ch, vx, vz) {
    const l = Math.hypot(vx, vz) || 1;
    const free = (k) => {
      const c = Math.cos(k);
      const s = Math.sin(k);
      return this.game.physics.raycast(ch.x, ch.y + 0.8, ch.z, ch.x + ((vx * c - vz * s) / l) * 4, ch.y + 0.8, ch.z + ((vx * s + vz * c) / l) * 4, 0.3);
    };
    const a = free(1.15) + free(0.6);
    const b = free(-1.15) + free(-0.6);
    return Math.abs(a - b) < 0.08 ? (this.rng.chance(0.5) ? 1 : -1) : a > b ? 1 : -1;
  }

  nearestCop(a) {
    const ch = a.ped.ch;
    let best = null;
    const add = (x, z) => {
      const d = Math.hypot(x - ch.x, z - ch.z);
      if (!best || d < best.d) best = { x, z, d };
    };
    for (const b of a.ev.agents) if (b.side === 'cop' && b.ped && !b.out) add(b.ped.ch.x, b.ped.ch.z);
    for (const u of a.ev.units) if (u.side === 'cop' && u.state !== 'empty' && u.state !== 'gone') add(u.v.x, u.v.z);
    if (a.hate && this.game.player.alive) add(this.game.player.x, this.game.player.z);
    return best;
  }

  rearDoor(v) {
    const c = Math.cos(v.h);
    const s = Math.sin(v.h);
    const lx = -(v.halfWidth + 0.55);
    const lz = -v.halfLength * 0.25;
    return { x: v.x + lx * c + lz * s, z: v.z - lx * s + lz * c };
  }

  /** A passer-by has rung about what is going on at (x, z). */
  reported(x, z) {
    for (const ev of this.events) {
      if (ev.copsCalled || ev.phase === 'end' || ev.phase === 'approach' || Math.hypot(ev.x - x, ev.z - z) > 35) continue;
      this.callCops(ev);
    }
  }

  /** Wounded: calls out. A partner on the run turns round and covers them. */
  cryHelp(a) {
    if (a.cried) return;
    a.cried = true;
    const g = this.game;
    g.talk?.say('gangWeak', a.ped.ch, true);
    for (const b of a.ev.agents) {
      if (b === a || b.side !== a.side || !b.ped || b.out || b.caught || b.weapon !== 'pistol') continue;
      if (dist(b.ped.ch, a.ped.ch) > 28) continue;
      b.nerve = Math.min(1, b.nerve + 0.3);
      if (b.state === 'flee' && b.ped.health > 50) {
        b.state = 'cover';
        b.t = 0;
        g.talk?.say('gangHelp', b.ped.ch, true);
      }
    }
  }

  /** The nearest place behind a car, out of the line of fire of `from`. Kept in a.cover. */
  findCover(a, from) {
    // (Side by side, when two hide behind the same car.)
    const best = coverSpot(this.game, a.ped.ch, from, (a.ev.agents.filter((b) => b.side === a.side).indexOf(a) - 0.5) * 1.1);
    a.cover = best;
    a.coverT = 2.5;
    return best;
  }

  /** Is this the second man of a side (then: the partner who leads), or the lead (null)? */
  flanker(a) {
    const mates = a.ev.agents.filter((b) => b.side === a.side && b.ped && !b.out && !b.caught && (b.state === 'cover' || b.state === 'engage'));
    const i = mates.indexOf(a);
    return i % 2 === 1 ? mates[i - 1] : null;
  }

  /** Shooting it out: duck behind something, pop up, a couple of shots, down again. */
  gunfight(a, p, f, dt, go) {
    const g = this.game;
    const ch = p.ch;
    const s = ch.animState;
    const w = WEAPONS[a.weapon] || WEAPONS.pistol;
    a.coverT -= dt;
    if (a.coverT <= 0) this.findCover(a, f);
    p.faceH = Math.atan2(f.x - ch.x, f.z - ch.z);
    s.recoil = Math.max(0, (s.recoil || 0) - dt * 6);
    s.guard = false;
    let out = [0, 0];
    let hid = false;
    if (a.cover) {
      const d = Math.hypot(a.cover.x - ch.x, a.cover.z - ch.z);
      if (d > 0.7) {
        out = go(a.cover.x, a.cover.z, 4.8, 0.4);
        if (d > 2) {
          p.faceH = undefined;
          s.aim = 0;
          return [out, 0.3];
        }
      }
      a.peekT -= dt;
      if (a.peekT <= 0) {
        a.up = !a.up;
        if (!a.up && a.side === 'crook' && this.rng.chance(0.3)) g.talk?.say('gangCover', ch);
        a.peekT = a.up ? 1.3 + this.rng.next() * 0.9 : 0.9 + this.rng.next() * 1.3;
        a.fireT = 0.45;
      }
      hid = !a.up;
    } else if (f.d > 6 && this.flanker(a)) {
      // Nothing to hide behind: one keeps them busy, the other comes round the side.
      const lead = this.flanker(a).ped.ch;
      const t = flankPoint(f, Math.atan2(lead.x - f.x, lead.z - f.z), p.laneOff > 0.3 ? 1.35 : -1.35, Math.min(12, f.d));
      out = go(t.x, t.z, 4.2, 1.2);
      if (!a.saidFlank) {
        a.saidFlank = true;
        g.talk?.say(a.side === 'cop' ? 'copFlank' : 'gangFlank', ch);
      }
    } else if (f.d > 18) out = go(f.x, f.z, 3.4);
    else {
      const side = Math.sin(g.world.time * 0.9 + p.laneOff * 20) > 0 ? 1.2 : -1.2;
      out = [(-(f.z - ch.z) / (f.d || 1)) * side, ((f.x - ch.x) / (f.d || 1)) * side];
    }
    if (hid) {
      s.aim = 0;
      return [out, 1];
    }
    s.aim = 1;
    s.aimAt = p.faceH;
    if ((a.wallT = (a.wallT || 0) - dt) <= 0) {
      a.wallT = 0.15;
      s.wall = g.combat.gunWall(ch, p.faceH, true);
    }
    s.aimPitch = Math.atan2(f.y - (ch.y + 1.36), f.d || 1);
    a.losT -= dt;
    if (a.losT <= 0) {
      a.losT = 0.35;
      a.los = f.d < 40 && g.combat.clearShot(ch.x, ch.y + 1.4, ch.z, f.x, f.y, f.z, f.v || a.cover?.v || null);
    }
    a.fireT -= dt;
    if (a.los && a.fireT <= 0 && f.player && !g.turns.ask('shoot', a, g.world.time, 2.2, 1.4)) a.fireT = 0.25; // (a few at a time)
    if (a.los && a.fireT <= 0 && Math.abs(wrapAngle(ch.heading - p.faceH)) < 0.35) {
      a.fireT = w.rate + 0.35 + this.rng.next() * 0.6;
      let ax = f.x;
      let ay = f.y;
      let az = f.z;
      const hit = this.rng.chance(clamp(0.34 * (1 - f.d / 45), 0.05, 0.34));
      if (!hit) {
        const k = this.rng.next() * Math.PI * 2;
        const r = 1 + this.rng.next() * 1.3;
        ax += Math.cos(k) * r;
        az += Math.sin(k) * r;
        ay += this.rng.next() * 0.7;
      }
      s.recoil = 1;
      g.combat.fire(ch, w, ax, ay, az, { byPlayer: false, spreadMul: hit ? 0.25 : 1, dmgMul: 0.4, ignoreVehicle: a.cover?.v || null });
    }
    return [out, 0];
  }

  /** Fists (or a bat): close in, swing, step back. */
  punchUp(a, p, f, dt, go) {
    const g = this.game;
    const ch = p.ch;
    const s = ch.animState;
    const w = WEAPONS[a.weapon === 'bat' ? 'bat' : 'fist'];
    p.faceH = Math.atan2(f.x - ch.x, f.z - ch.z);
    s.aim = 0;
    s.guard = f.d < 4;
    let out = [0, 0];
    const reach = w.range * 0.88;
    if (f.d > reach) out = go(f.x, f.z, f.d > 3 ? 4.4 : 2.2, 0.1);
    else if (a.atkCd > 0.5 && a.atkT < 0) out = [(-(f.x - ch.x) / (f.d || 1)) * 0.7, (-(f.z - ch.z) / (f.d || 1)) * 0.7];
    if (f.player && f.d < 4.5 && a.atkT < 0 && !g.turns.ask('melee', a, g.world.time, 2.4, 1.2)) {
      // Not their turn: circle just out of reach.
      const k = p.laneOff > 0.3 ? 1 : -1;
      const w2 = clamp((f.d - 3.2) * 1.6, -2.4, 2.4);
      return [((f.x - ch.x) / (f.d || 1)) * w2 - ((f.z - ch.z) / (f.d || 1)) * k, ((f.z - ch.z) / (f.d || 1)) * w2 + ((f.x - ch.x) / (f.d || 1)) * k];
    }
    if (f.d < w.range + 0.2 && a.atkCd <= 0 && a.atkT < 0) {
      a.atkCd = 1 + this.rng.next() * 0.9;
      a.atkName = this.rng.pick(MELEE[w.id] || MELEE.fist);
      a.atkT = 0;
    }
    if (a.atkT >= 0) {
      const mv = MELEE.moves[a.atkName];
      const was = a.atkT;
      a.atkT += dt;
      if (was < mv.hit - 0.07 && a.atkT >= mv.hit - 0.07) g.audio?.play('swish', ch.x, ch.z);
      if (was < mv.hit && a.atkT >= mv.hit) g.combat.resolveMelee(ch, w, 0.5, false, mv);
      s.atk = a.atkName;
      s.atkT = a.atkT;
      if (a.atkT >= mv.dur) {
        a.atkT = -1;
        s.atk = null;
      }
    } else s.atk = null;
    return out;
  }

  /** An officer at work: cuffs whoever has given up, shoots back from cover, runs down the rest. */
  police(a, p, dt, go, calm) {
    const g = this.game;
    const ch = p.ch;
    const L = this.crooks(a.ev).filter((k) => k.ped && !k.caught);
    // Someone to put the handcuffs on (or who is lying there)?
    let job = null;
    let jd = 1e9;
    for (const k of L) {
      const lying = k.ped.state === 'down' || k.ped.state === 'dead';
      if (k.state !== 'surrender' && !lying) continue;
      if (k.claimed && k.claimed !== a && k.claimed.ped) continue;
      const d = dist(k.ped.ch, ch);
      if (d < jd) (jd = d), (job = k);
    }
    const armed = L.find((k) => !k.out && k.state === 'cover');
    const f = this.foe(a);
    if (armed && f && f.d < 34) {
      // Shots are being fired: take cover and answer, whatever else there is to do.
      const [o, duck] = this.gunfight(a, p, f, dt, go);
      return [o, duck];
    }
    calm();
    if (job) {
      job.claimed = a;
      const c = job.ped.ch;
      if (jd > 1.25) return [go(c.x, c.z, 5.6, 0.9), 0];
      p.faceH = Math.atan2(c.x - ch.x, c.z - ch.z);
      a.tackleT += dt;
      if (a.tackleT > 1.3) {
        a.tackleT = 0;
        this.arrest(job, a);
      }
      return [[0, 0], 0];
    }
    if (f) {
      // On the run: catch up and bring them down.
      if (f.player) {
        if (f.d < 12) return this.gunfight(a, p, f, dt, go);
        return [go(f.x, f.z, 5.6), 0];
      }
      const k = L.find((q) => q.ped.ch === f.ch);
      if (f.d < 1.5 && k && k.state !== 'surrender') {
        k.state = 'surrender';
        k.t = 0;
      }
      return [go(f.x, f.z, 6, 0.8), 0];
    }
    a.t = 0;
    return [[0, 0], 0];
  }

  // ------------------------------------------------------------------ for the other systems
  copNear(x, z, r) {
    for (const ev of this.events) for (const a of ev.agents) if (a.side === 'cop' && a.ped && !a.out && Math.hypot(a.ped.ch.x - x, a.ped.ch.z - z) < r) return true;
    return false;
  }

  blips(list) {
    const flash = Math.sin(this.game.world.time * 8) > 0;
    for (const ev of this.events) {
      if (ev.phase === 'end' || ev.phase === 'approach' || !ev.announced || ev.withPlayer) continue;
      const D = { chase: '#ff8c2e', robbery: '#ff3b4f', brawl: '#ffd23f', rage: '#ffd23f' }[ev.type];
      list.push({ x: ev.x, z: ev.z, symbol: 'event', state: 'active', size: 8, edge: true });
      for (const u of ev.units) if (u.side === 'cop' && u.v.active && u.state !== 'gone') list.push({ x: u.v.x, z: u.v.z, type: 'square', color: '#3d7bff', size: 3.6, edge: false });
      for (const a of ev.agents) if (a.ped && !a.out) list.push({ x: a.ped.ch.x, z: a.ped.ch.z, type: 'dot', color: a.side === 'cop' ? '#3d7bff' : D, size: 2.6, edge: false });
    }
  }

  onRespawn() {
    this.reset();
  }

  reset() {
    for (const ev of this.events) {
      for (const a of ev.agents) this.drop(a);
      for (const u of ev.units) if (u.v.active && u.v.driver !== 'player') this.game.vehicles.remove(u.v);
    }
    this.events.length = 0;
    this.hazards.length = 0;
    this.wait = CHAOS.first;
  }
}

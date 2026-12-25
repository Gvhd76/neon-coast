import { Mission } from './Mission.js';
import { STEPS } from './steps.js';
import { Actor, prepareStoryCast } from './Actor.js';
import { PROPS } from './props.js';
import { kerbStop, routeLength } from './stops.js';
import { STORY } from '../config/tuning.js';
import { PLACES, QUARTERS, SHOPS, STREETS } from '../config/names.js';
import { groundHeightAt } from '../world/CityLayout.js';
import { inForest } from '../world/Wilds.js';
import { formatTime } from '../core/math.js';
import { t, num, getLanguage } from '../core/i18n.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
export const words = (w) => (typeof w === 'string' ? w : w[getLanguage()] ?? w.fa);

/** What a mission starts with (all that a save point has to remember, besides the vehicle). */
export function freshMemory(data) {
  return { gauge: 100, marks: [], heat: null, pick: 0, rider: null, crates: data.crates ? new Array(data.crates).fill(0) : null };
}

/** The last stop [x, z] before stage n. */
export function stopBefore(data, n) {
  let at = data.ride.at;
  for (let i = 0; i < n; i++) at = data.stages[i].at || data.stages[i].stops?.at(-1).at || at;
  return at;
}

export const isNight = (h) => h >= STORY.night[0] || h < STORY.night[1];

/** Where the vehicle waits at the start: at a kerb, or in its place among the others. */
const rideAt = (roads, data) => STEPS[data.stages[1].do].spot?.(data, data.stages[1], {}) || kerbStop(roads, ...data.ride.at);

/** Everybody with a part in the stages of a mission. */
export const peopleOf = (data) => [...new Set(data.stages.flatMap((s) => [s.who, s.with, ...[...(s.stops || []), ...(s.stops || []).flatMap((o) => o.thugs || []), ...(s.men || []), ...(Array.isArray(s.cars) ? s.cars : []).flatMap((c) => c.men || [])].map((o) => o.who), ...(s.people || [])]).concat(data.watchers?.people || []).filter(Boolean))];

/** 1 to 3 stars from the average result (0..1) of a mission. */
export const starsFor = (data, score) => 1 + data.stars.filter((s) => score >= s - 1e-9).length;

export const average = (marks) => (marks.length ? marks.reduce((a, b) => a + b, 0) / marks.length : 0);

/**
 * Plays a mission written as data (missions/data/*.js): goes through its stages, watches over the
 * gauge and the ways to lose, keeps save points and lets people talk on the way.
 */
export class StoryMission extends Mission {
  constructor(sys, data) {
    super(sys);
    this.data = data;
    this.leaving = []; // actors whose part is over, on their way out
    this.passenger = null;
    this.st = {};
    this.clock = null;
    this.outT = 0;
    this.hintKey = '';
    this.pilots = []; // the drivers of the other cars in it
    this.pests = [];
    this.props = [];
    this.cast = []; // people who play a part for longer than one stage
    this.foes = [];
  }

  // ------------------------------------------------------------------ start and stages
  /** snap: a save point to go on from. inCar: straight behind the wheel (a retry). */
  start(snap = null, inCar = false) {
    const { game: g, data } = this;
    this.mem = snap ? clone(snap.mem) : freshMemory(data);
    this.t = snap?.t || 0;
    this.index = snap?.stage || 0;
    const r = this.mem.car || data.ride;
    const at = snap?.ride || rideAt(g.world.roads, data);
    if (data.night && !isNight(g.world.hours)) g.world.hours = STORY.nightAt;
    if (data.traffic) g.traffic.density = data.traffic;
    if (data.deputy && g.wanted > 0) g.police.onRespawn(); // (whoever helps the police is not chased by them)
    // (Some stages are played on foot, and begin so.)
    const foot = snap && this.step.onFoot ? this.stage.foot || data.foot : null;
    if (snap || inCar) {
      // (Far away: the city around the save point has to be there first.)
      g.player.spawn(...(foot || [at.x, at.z, at.h]));
      // The cars of the last try would only be in the way.
      for (const v of [...g.vehicles.list]) if (v.leftover && v !== g.player.vehicle) g.vehicles.remove(v);
    }
    this.ride = this.spawnCar(r.model, at.x, at.z, at.h, r.color ? { color: r.color } : {});
    if (snap?.ride?.health) this.ride.health = Math.max(600, snap.ride.health);
    this.ride.reservedBy = null;
    if (this.ride.police) this.ride.lent = this.ride.jackReported = true; // (theirs to give)
    prepareStoryCast(peopleOf(data));
    if (r.prop) this.prop = new PROPS[r.prop](this.ride, data.crates);
    this.prop?.set(this.mem.crates);
    if (this.mem.heat && snap) this.mem.heat = this.mem.heat.map((h) => (h < 0 ? h : Math.max(h, data.keepWarm)));
    if (foot) g.camRig.snapBehind(foot[2]);
    else if (snap || inCar) {
      g.player.warpInto(this.ride);
      this.riding = true;
      g.camRig.snapBehind(at.h);
    }
    this.offs = [
      g.bus.on('impact', (e) => e.v === this.ride && this.onHit(e.speed, e)),
      g.bus.on('crime', (e) => this.onCrime(e)),
    ];
    this.enter();
  }

  /** How long one may stay away from the vehicle (s). */
  get patience() {
    return STORY.away;
  }

  get stage() {
    return this.data.stages[this.index];
  }

  get step() {
    return STEPS[this.stage.do];
  }

  enter() {
    this.st = {};
    this.stageT = 0;
    this.said = 0;
    this.clearTarget();
    this.aimed = null;
    this.clock = null;
    this.step.enter(this, this.stage);
    const then = this.data.stages[this.index + 1];
    if (this.stage.do === 'board') STEPS[then.do].prepare?.(this, then);
    if (this.stage.save && !this.over) this.save();
  }

  next() {
    this.step.leave?.(this, this.stage);
    if (this.stage.say) this.sys.speak(...this.stage.say);
    if (this.index + 1 >= this.data.stages.length) return this.win();
    if (this.stage.do !== 'board') this.game.audio?.play('checkpoint');
    this.index++;
    this.enter();
  }

  save() {
    const v = this.ride;
    if (this.passenger) this.mem.rider = this.passenger.name;
    // (Where several cars drive together, everybody has a place of their own to start from.)
    // (Someone who is on foot goes on from the last stop.)
    const at = this.step.spot?.(this.data, this.stage, this.mem) || (this.step.loose ? kerbStop(this.game.world.roads, ...stopBefore(this.data, this.index)) : v);
    this.sys.keep(this.id, {
      rev: this.data.rev,
      level: this.data.level,
      stage: this.index,
      t: Math.round(this.t),
      mem: clone(this.mem),
      ride: { x: +at.x.toFixed(2), z: +at.z.toFixed(2), h: +at.h.toFixed(3), health: Math.round(v.active ? v.health : 1000) },
    });
  }

  // ------------------------------------------------------------------ helpers for the stages
  stop([x, z]) {
    return kerbStop(this.game.world.roads, x, z);
  }

  aim(stop, r) {
    this.target(stop.x, stop.z, r, null, 'drop');
    this.aimed = { x: stop.x, z: stop.z, r };
  }

  /** Several goals at once: the picked one with the route, the rest with a plain marker. */
  aimAll() {
    const { st, mem } = this;
    this.sys.hideDrops();
    let n = 0;
    st.stops.forEach(({ stop }, i) => {
      if (mem.heat[i] < 0) return;
      if (i === mem.pick) this.aim(stop, 6.5);
      else this.sys.drop(n++).place(stop.x, stop.z, 6.5, null, 'drop', true);
    });
  }

  /** The action button on the way: the next of several goals. */
  pickNext() {
    const left = STEPS.visit.left(this);
    this.mem.pick = left[(left.indexOf(this.mem.pick) + 1) % left.length];
    this.aimAll();
  }

  away(stop) {
    return routeLength(this.game.world.roads, this.ride.x, this.ride.z, stop.x, stop.z, this.ride.h);
  }

  setClock(stop) {
    const p = this.data.pace;
    this.clock = Math.round((this.away(stop) / p.speed + p.base) * (this.stage.haste || 1));
  }

  actor(who, x, z, h) {
    return new Actor(this.game, who, x, z, h);
  }

  /** Someone already sitting in the car (going on from a save point). */
  seatPassenger(who) {
    const v = this.ride;
    const a = this.actor(who, v.x - Math.cos(v.h) * 2, v.z + Math.sin(v.h) * 2, v.h);
    a.v = v;
    a.sitDown();
    a.act = 'sit';
    this.passenger = a;
  }

  whole() {
    return this.mem.crates.filter((c) => c === 1).length;
  }

  hint(key) {
    this.hintKey = key;
    return false;
  }

  pop(text) {
    this.game.hud.toast(text, 'good', 2200);
  }

  /** Fills in the place of a stage (or of one of its stops): names always come from config/names.js. */
  words(goal, s) {
    const place = s.place ? QUARTERS[s.place] || PLACES[s.place] : s.street ? STREETS[s.street] : s.shop ? SHOPS[s.shop] : '';
    return words(goal).replace('{place}', place);
  }

  // ------------------------------------------------------------------ what goes wrong
  onHit(speed, e = {}) {
    const G = this.data.gauge;
    if (this.step.hit) return this.over ? undefined : this.step.hit(this, this.stage, speed, e);
    if (this.over || this.safe || speed <= G.softHit) return;
    const hard = speed - G.softHit;
    if (G.id === 'cargo') {
      const c = this.mem.crates;
      let n = 1 + Math.floor(hard / G.per);
      if (this.hitT > 0) return; // (one crash is several contacts)
      this.hitT = 0.5;
      let broke = 0;
      while (n-- > 0) {
        const ok = c.map((k, i) => (k === 1 ? i : -1)).filter((i) => i >= 0);
        if (!ok.length) break;
        c[ok[Math.floor(Math.random() * ok.length)]] = 2;
        broke++;
      }
      if (!broke) return;
      this.prop?.set(c);
      const v = this.ride;
      this.game.fx?.burst('glass', v.x - Math.sin(v.h) * 1.4, v.y + 1.3, v.z - Math.cos(v.h) * 1.4, 4 + broke * 3);
      this.game.audio?.play('metal', v.x, v.z, 0.6);
      this.game.hud.toast(t(broke > 1 ? 'cratesBroken' : 'crateBroken', { n: num(broke) }), 'bad', 1500);
      this.sys.speakOften('morteza', 'crate');
      if (!this.whole() || c.filter((k) => k === 2).length >= this.data.lose.broken) this.lose('failCargo');
    } else if (G.id === 'heat') {
      const h = this.mem.heat;
      if (!h || this.hitT > 0) return;
      this.hitT = 0.5;
      for (let i = 0; i < h.length; i++) if (h[i] >= 0) h[i] = Math.max(0, h[i] - hard * G.hit);
      if (hard > 2) this.game.hud.toast(t('lidOpen'), 'bad', 1500);
    } else if (this.passenger) this.drain(hard * G.hit, 'crash');
  }

  onCrime(e) {
    if (this.over || !this.passenger || !this.data.gauge.person) return;
    if ((e.type === 'assault' || e.type === 'kill') && this.riding) this.drain(this.data.gauge.person, 'crash');
  }

  /** The tip goes down; the passenger says why. */
  drain(n, why) {
    const m = this.mem;
    n *= this.stage.tender || 1;
    m.gauge = Math.max(0, m.gauge - n);
    this.sour = (this.sour || 0) + n;
    if (this.sour > 5) {
      this.sour = 0;
      if (this.passenger) this.sys.speakOften(this.passenger.name, why);
    }
    if (m.gauge <= 0 && this.data.lose.empty) this.lose(this.data.gauge.empty);
  }

  /** Bad driving, judged by what the passenger feels. */
  judge(dt) {
    const v = this.ride;
    const G = this.data.gauge;
    const ax = (v.vx - (this.pvx ?? v.vx)) / dt;
    const az = (v.vz - (this.pvz ?? v.vz)) / dt;
    this.pvx = v.vx;
    this.pvz = v.vz;
    const a = Math.min(30, Math.hypot(ax, az));
    this.acc = (this.acc || 0) + (a - (this.acc || 0)) * Math.min(1, dt * 7);
    if (!this.passenger || this.passenger.act !== 'sit') return;
    if (this.acc > STORY.roughAccel || ((v.drift || 0) > 0.35 && v.speed > 6)) this.drain(G.rough * dt, 'rough');
    if (v.speed > 4 && groundHeightAt(v.x, v.z) > 0.05 && !inForest(v.x)) this.drain(G.kerb * dt, 'kerb');
    if (this.game.wanted > 0) this.drain(G.wanted * dt, 'police');
  }

  lose(reason, detail = '') {
    this.detail = detail;
    this.fail(reason);
    return false;
  }

  win() {
    const { data, mem } = this;
    const score = average(mem.marks);
    const stars = starsFor(data, score);
    const reward = Math.round(data.pay.base + data.pay.bonus * score);
    this.pass(reward, { best: this.t, stars }, `${this.result || `${words(data.starText)} ${num(score * 100)}٪`} · ${formatTime(this.t)}`);
  }

  // ------------------------------------------------------------------ every step
  update(dt) {
    const { game: g, data, stage: s, step } = this;
    const p = g.player;
    const v = this.ride;
    this.t += dt;
    this.stageT += dt;
    this.hitT = (this.hitT || 0) - dt;
    if ((v.wrecked || !v.active) && !step.loose) return this.fail('failWrecked');
    if (data.night && !isNight(g.world.hours)) g.world.hours = STORY.night[1] - 0.01; // it stays dark until it is over
    this.riding = p.state === 'drive' && p.vehicle === v;
    this.hintKey = '';
    this.busy = false;
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const a = this.leaving[i];
      if (a.byeT !== undefined && (a.byeT -= dt) <= 0 && a.ped) a.letGo();
      if (!a.ped) this.leaving.splice(i, 1);
    }
    if (this.passenger?.hurt) return this.fail('failPassenger');

    step.tick?.(this, s, dt); // hot food does not wait
    if (this.over) return;

    if (!this.riding && !step.free) {
      // Out of the vehicle (thrown off, or a walk): it waits, but not for ever.
      this.outT += dt;
      if (!this.wasOut) {
        this.wasOut = true;
        this.cp.hide();
      }
      g.missionTarget = { x: v.x, z: v.z };
      const left = this.patience - this.outT;
      if (left <= 0) return this.fail('failLeftCar');
      g.hud.setObjective(t('objBackTo', { ride: v.spec.name }));
      g.hud.setMissionTimer(left < 15 ? formatTime(left) : '', true);
      this.st.held = 0;
      this.show(true);
      return;
    }
    if (this.wasOut) {
      this.wasOut = false;
      if (s.do === 'visit') this.aimAll();
      else if (this.aimed) this.target(this.aimed.x, this.aimed.z, this.aimed.r, null, 'drop');
    }
    if (step.free && !step.loose) g.missionTarget = { x: v.x, z: v.z };
    this.outT = Math.max(0, this.outT - dt * 0.5);
    this.judge(dt);
    if (this.over) return;

    // What people say on the way.
    const line = s.ride?.[this.said];
    if (line && this.stageT > line[0] && !this.sys.talking) {
      this.said++;
      this.sys.speak([line[1], line[2]]);
    }

    if (this.clock !== null) {
      this.clock -= dt;
      if (this.clock <= 0) {
        if (data.lose.late) return this.fail('failTime');
        this.clock = 0;
        this.drain(data.gauge.late * dt, 'late');
        if (this.over) return;
      }
    }
    const done = step.update(this, s, dt);
    if (this.over) return;
    if (done) {
      this.next();
      if (this.over) return;
    }
    this.show();
  }

  /** The line at the top, the clock and the gauges. */
  show(barsOnly = false) {
    const { game: g, stage: s, mem, data } = this;
    if (!barsOnly) this.showGoal(g, s);
    const id = data.gauge.id;
    let bars = [];
    if (this.step.bars) bars = this.step.bars(this, s);
    else if (id === 'heat' && mem.heat) {
      const stops = data.stages.find((k) => k.do === 'visit').stops;
      bars = stops.map((o, i) => ({ label: o.short, k: mem.heat[i] / 100, done: mem.heat[i] < 0, on: i === mem.pick && s.do === 'visit' }));
    } else if (id === 'tip') bars = [{ label: t('fareTip'), k: mem.gauge / 100 }];
    else if (id === 'cargo') {
      const on = mem.crates.filter((c) => c > 0).length;
      bars = [{ label: `${t('cargo')} ${num(this.whole())}/${num(on)}`, k: on ? this.whole() / on : 1 }];
    }
    g.hud.setGauges(s.do === 'board' || s.do === 'rest' ? [] : bars);
  }

  showGoal(g, s) {
    const goal = this.hintKey ? t(this.hintKey) : this.busy && s.busy ? words(s.busy) : this.step.goal ? this.step.goal(this, s) : this.words(s.goal, s);
    g.hud.setObjective(goal);
    g.hud.setMissionTimer(this.clock === null ? '' : formatTime(this.clock), this.clock < 10);
  }

  /** After the vehicles have moved. */
  lateUpdate(dt) {
    this.passenger?.lateUpdate(dt);
    this.st.actor?.lateUpdate(dt);
    for (const a of this.leaving) a.lateUpdate(dt);
  }

  // ------------------------------------------------------------------ the end
  cleanup() {
    for (const off of this.offs || []) off();
    this.sys.hideDrops();
    const actors = [this.passenger, this.st.actor, ...(this.st.stops || []).map((k) => k.actor), ...this.leaving, this.man, ...this.cast, ...this.foes];
    for (const a of actors) a?.letGo();
    this.passenger = null;
    this.leaving.length = this.cast.length = 0;
    this.foes = [];
    this.man = null;
    this.st = {};
    this.prop?.dispose();
    this.prop = null;
    for (const p of this.props) p.dispose();
    this.props.length = 0;
    for (const p of this.pilots) {
      p.v.steady = false;
      p.v.frail = 1;
      p.release();
    }
    this.pilots.length = 0;
    for (const v of this.ownCars) {
      if (v.reservedBy === this) v.reservedBy = null;
      v.frail = 1;
      v.siren = false;
    }
    if (this.data.traffic) this.game.traffic.density = 1;
    super.cleanup();
  }

  blips(list) {
    if (!this.ride) return;
    this.step.blips?.(this, this.stage, list);
    if (!this.riding && !this.step.loose) list.push({ x: this.ride.x, z: this.ride.z, symbol: 'ride', state: 'active', size: 9, edge: true });
    // The other orders.
    this.st.stops?.forEach(({ stop }, i) => {
      if (this.mem.heat[i] >= 0 && i !== this.mem.pick) list.push({ x: stop.x, z: stop.z, type: 'dot', color: this.data.color, size: 7, edge: true });
    });
  }
}

/** The save point that a player who had done everything well would have at stage `n` (test menu). */
export function snapshotAt(roads, data, n) {
  const m = { mem: freshMemory(data), data };
  const last = data.stages[n];
  for (let i = 0; i < n; i++) STEPS[data.stages[i].do].skip(m, data.stages[i]);
  const k = STEPS[last.do].spot?.(data, last, m.mem) || kerbStop(roads, ...stopBefore(data, n));
  return { rev: data.rev, level: data.level, stage: n, t: 0, mem: m.mem, ride: { x: k.x, z: k.z, h: k.h, health: 1000 } };
}

/** Is a stored save point still one of this mission (and whole)? */
export function validSnapshot(data, s) {
  const keeps = STEPS[data.stages[s?.stage]?.do]?.keeps;
  return !!s && (!keeps || !!s.mem?.[keeps]) && s.rev === data.rev && Number.isInteger(s.stage) && s.stage > 0 && s.stage < data.stages.length && [s.ride?.x, s.ride?.z, s.ride?.h].every(Number.isFinite) && Array.isArray(s.mem?.marks) && (!s.mem.rider || peopleOf(data).includes(s.mem.rider));
}


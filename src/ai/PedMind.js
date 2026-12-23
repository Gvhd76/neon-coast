import { AI } from '../config/tuning.js';
import { groundHeightAt, waterDepthAt } from '../world/CityLayout.js';
import { Memory, Turns, canSee, hears, pickTrait, reaction } from './Mind.js';

// The minds of the passers-by. Things happen (a horn, a crash, a fight, a shot), whoever sees or
// hears them remembers it and, after a moment, does what suits their temper: run, take cover,
// watch and film, shout, step in, help, ring the police. In quiet times they follow the day:
// shopping, a rest on a bench, a chat, a taxi. What someone is busy with is `p.act`, carried out
// while the PedSystem has them in the state 'act'.

const VIEW = view(AI.view.ped);
/** Tuning (whole angle in degrees) to what inView() wants. */
export function view(v) {
  return { range: v.range, near: v.near, cos: Math.cos((v.angle * Math.PI) / 360) };
}

const SEVERITY = { horn: 1, bump: 1, near: 1, again: 2, hurt: 2, crash: 3, theft: 3, alarm: 3, fight: 4, gun: 6, explosion: 7 };
const OPEN = new Set(['walk', 'wait', 'idle', 'toBench', 'sit', 'act']);
const SCENE = new Set(['hang', 'toSpot']);
const VEH = [];
const SHOUT = { horn: 'hornHot', near: 'nearMiss', bump: 'bump', crash: 'crashHot', theft: 'theft', again: 'again', fight: 'fightStop', hurt: 'crashHot', alarm: 'theft' };
const EYE = { x: 0, y: 0, z: 0 };
const AT = { x: 0, y: 0, z: 0 };

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class PedMind {
  constructor(peds) {
    this.peds = peds;
    this.game = peds.game;
    this.rng = peds.rng;
    this.turns = this.game.turns = new Turns(AI.turns);
    this.recent = []; // noises of the last moment, so that a burst of shots counts once
    this.chatT = 0;
    this.unseenT = 0;
    this.cab = 0; // someone is waiting for a taxi
    const bus = this.game.bus;
    bus.on('impact', ({ x, z, speed, v, other }) => {
      if (speed > 6 && other) this.noise('crash', x, z, { who: v.driver === 'player' || other.driver === 'player' ? 'player' : null, loud: AI.loud.crash * Math.min(1, 0.45 + speed / 22) });
    });
    bus.on('explosion', ({ x, z }) => this.noise('explosion', x, z));
    bus.on('carjack', ({ v }) => this.noise('theft', v.x, v.z, { who: 'player' }));
  }

  get now() {
    return this.game.world.time;
  }

  /** The part of the day that the clock says it is. */
  day() {
    const h = this.game.world.hours;
    return AI.day.find((d) => h >= d.from && h < d.to) || AI.day[0];
  }

  /** A new face: temper and an empty memory. */
  init(p) {
    p.trait = p.gang ? 'hot' : pickTrait(p.look.archetype, this.rng.next());
    if (p.mem) p.mem.clear();
    else p.mem = new Memory();
    p.act = null;
    p.stim = null;
    p.hornT = p.chatT = p.gunT = 0;
    p.wx = undefined;
    p.wayT = 0;
    if (this.rng.next() < this.day().hurry) p.walk *= 1.3;
  }

  say(topic, who, urgent = false) {
    return this.game.talk?.say(topic, who, urgent) || '';
  }

  // ------------------------------------------------------------------ noticing
  /** Can this person notice and act on things at all right now? */
  open(p) {
    return p.active && !p.gang && !p.agent && (OPEN.has(p.state) || (p.scene && SCENE.has(p.state)));
  }

  sees(p, x, y, z) {
    const ch = p.ch;
    (EYE.x = ch.x), (EYE.y = ch.y + 1.6), (EYE.z = ch.z);
    (AT.x = x), (AT.y = y), (AT.z = z);
    return canSee(this.game.physics, EYE, ch.heading, AT, VIEW);
  }

  /**
   * Something loud (or plain to see) happened at (x, z). `who` did it ('player' or null),
   * `victim` is the ped it happened to.
   */
  noise(type, x, z, { who = null, victim = null, loud = AI.loud[type] ?? 20 } = {}) {
    const now = this.now;
    const R = this.recent;
    while (R.length && now - R[0].t > 0.9) R.shift();
    if (R.some((k) => k.type === type && Math.hypot(k.x - x, k.z - z) < 7)) return;
    R.push({ type, x, z, t: now });
    const danger = type === 'gun' || type === 'explosion';
    for (const p of this.peds.list) {
      if (p === victim || !this.open(p)) continue;
      const ch = p.ch;
      const d = Math.hypot(ch.x - x, ch.z - z);
      if (d > Math.max(loud, VIEW.range)) continue;
      if (p.far) {
        if (danger && d < loud) this.peds.flee(p, x, z, 7);
        continue;
      }
      if (hears(this.game.physics, ch.x, ch.y + 1.6, ch.z, x, z, loud) || this.sees(p, x, 1.4, z)) this.notice(p, type, x, z, who, victim);
    }
    this.game.police?.hear?.(type, x, z, loud);
    if (danger || type === 'crash') this.game.traffic?.hear?.(type, x, z, loud);
  }

  /** One person takes something in; what they do about it follows a moment later. */
  notice(p, type, x, z, who = null, victim = null) {
    if (!this.open(p)) return;
    const now = this.now;
    const m = p.mem.add(type, x, z, now, who);
    const sev = SEVERITY[type];
    if (p.act && p.state === 'act' && p.act.sev >= sev) {
      // Busy with something worse; a second shot sends the one who was only watching on their way.
      if (type !== 'gun' && type !== 'explosion') return;
      if (p.act.sev > sev || p.act.kind === 'cower' || p.act.kind === 'call') return;
    }
    if (p.stim && p.stim.sev >= sev) return;
    // Half-way across the road nobody stops for a trifle.
    if (p.cross && p.state === 'walk' && sev < 4) return;
    // The people of a queue or a stall do not leave their place for a trifle either.
    if (p.scene && sev < 3) {
      if (type === 'bump' || type === 'near') this.say('bump', p.ch);
      return;
    }
    const d = Math.hypot(p.ch.x - x, p.ch.z - z);
    let what = type === 'explosion' ? 'flee' : type === 'bump' || type === 'near' ? this.annoyed(p, m) : reaction(type, p.trait);
    const shaken = p.mem.recall(now, (k) => (k.type === 'gun' || k.type === 'explosion') && now - k.t < 20);
    if (type === 'gun') {
      if (what === 'cower' && d > 16) what = 'flee';
      if (what === 'call' && d < 6) what = 'flee';
    } else if (shaken && (what === 'watch' || what === 'help' || what === 'stop')) what = 'flee';
    if (type === 'horn') {
      if (now < p.hornT) return;
      p.hornT = now + 4;
      const onRoad = groundHeightAt(p.ch.x, p.ch.z) < 0.05;
      if (!onRoad && d > 5) what = m.n > 1 && p.trait === 'hot' ? 'shout' : 'look';
    }
    if (what === 'watch' && this.crowd(x, z) >= AI.watchers) what = 'look';
    p.stim = { what, type, x, z, who, victim, sev, n: m.n, t: AI.delay[0] + this.rng.next() * (AI.delay[1] - AI.delay[0]) };
  }

  /** Pushed or nearly run over: the third time even patient people have had enough. */
  annoyed(p, m) {
    if (p.trait === 'timid') return m.n > 1 ? 'flee' : 'look';
    if (p.trait === 'hot') return m.n > 1 ? 'confront' : 'shout';
    return m.n > 2 && p.trait === 'brave' ? 'confront' : 'shout';
  }

  /** People already standing round an event. */
  crowd(x, z) {
    let n = 0;
    for (const p of this.peds.list) if ((p.act?.kind === 'watch' && Math.hypot(p.act.x - x, p.act.z - z) < 14) || (p.stim?.what === 'watch' && Math.hypot(p.stim.x - x, p.stim.z - z) < 14)) n++;
    return n;
  }

  /** Does the player point a gun at them, or wave one about close by? (From the ped's senses.) */
  watchPlayer(p) {
    const g = this.game;
    const pl = g.player;
    const c = g.combat;
    if (!c || pl.inVehicle || !pl.alive || p.gang || p.agent) return false;
    const armed = c.weapon.kind === 'gun' && c.aimT > 0;
    const d = flat(p.ch, pl.ch);
    if (armed && d < 24) {
      if (this.now < p.gunT) return false;
      const me = c.target?.kind === 'ped' && c.target.ref === p;
      if (!me && d > 14) return false;
      if (!this.sees(p, pl.x, pl.ch.y + 1.3, pl.z)) return false;
      p.gunT = this.now + 3;
      p.mem.add('gun', pl.x, pl.z, this.now, 'player');
      if (d < 9 && me && this.open(p) && !p.scene) this.begin(p, { what: 'handsUp', type: 'gun', x: pl.x, z: pl.z, who: 'player', sev: 6 });
      else this.notice(p, 'gun', pl.x, pl.z, 'player');
      return true;
    }
    // "Him again!" - whoever remembers what the player did.
    if (d < 13 && p.state === 'walk' && !(p.againT > this.now)) {
      const m = p.mem.recall(this.now, (k) => k.who === 'player' && SEVERITY[k.type] >= 3 && this.now - k.t > 9);
      if (m && this.sees(p, pl.x, pl.ch.y + 1.3, pl.z)) {
        p.againT = this.now + 25;
        this.say('again', p.ch);
        this.notice(p, 'again', pl.x, pl.z, 'player');
        return true;
      }
    }
    return false;
  }

  // ------------------------------------------------------------------ acting
  /** Per frame, for every ped nearby (from PedSystem.think). */
  think(p, dt) {
    if (p.act && p.state !== 'act') this.drop(p); // something else took over
    if (!p.act && p.state === 'act') this.peds.resume(p);
    if (!p.stim) return;
    p.stim.t -= dt;
    if (p.stim.t > 0) return;
    const s = p.stim;
    p.stim = null;
    if (this.open(p)) this.begin(p, s);
  }

  begin(p, s) {
    const P = this.peds;
    const ch = p.ch;
    const now = this.now;
    if (s.what === 'flee') {
      if (p.act) this.drop(p);
      P.flee(p, s.x, s.z, s.sev >= 6 ? 8 : 5);
      this.say(s.type === 'gun' ? 'gun' : 'scared', ch, s.sev >= 6);
      return;
    }
    if (p.act) this.drop(p);
    if (p.state === 'sit') {
      if (s.what === 'look') return; // (they can see it from the bench)
      P.standUp(p);
    } else if (p.bench) P.abandonBench(p);
    const a = { kind: s.what, type: s.type, x: s.x, z: s.z, who: s.who, victim: s.victim, sev: s.sev, n: s.n, t: 0, end: 2, said: 0, phase: 0 };
    const away = () => {
      const l = Math.hypot(ch.x - s.x, ch.z - s.z) || 1;
      return [(ch.x - s.x) / l, (ch.z - s.z) / l];
    };
    switch (s.what) {
      case 'aside': {
        // Off the car's line, on whichever side they stand.
        const v = this.carAt(s.x, s.z);
        let [ux, uz] = away();
        if (v) {
          const rx = Math.cos(v.h);
          const rz = -Math.sin(v.h);
          const sd = (ch.x - v.x) * rx + (ch.z - v.z) * rz >= 0 ? 1 : -1;
          ux = rx * sd;
          uz = rz * sd;
        }
        a.ux = ux;
        a.uz = uz;
        a.end = 0.9;
        this.say(p.trait === 'hot' ? 'hornHot' : 'hornSoft', ch);
        break;
      }
      case 'look':
        a.end = 1.4 + this.rng.next() * 1.6;
        break;
      case 'shout':
        a.end = 2.4;
        this.say(s.type === 'bump' && p.trait !== 'hot' ? 'bumpSoft' : SHOUT[s.type] || 'bump', ch);
        break;
      case 'confront':
        a.end = 9;
        this.say(s.type === 'near' ? 'nearMiss' : 'bump', ch, true);
        break;
      case 'watch':
        a.end = AI.watchTime[0] + this.rng.next() * (AI.watchTime[1] - AI.watchTime[0]);
        a.r = 6 + this.rng.next() * 3.5;
        a.film = this.rng.chance(0.55);
        break;
      case 'help':
        a.end = 12;
        break;
      case 'stop':
        a.end = 7;
        this.say('fightStop', ch, true);
        break;
      case 'call':
        a.end = 8 + AI.callTime;
        [a.ux, a.uz] = away();
        break;
      case 'cower':
        a.end = 2.5 + this.rng.next() * 2.5;
        this.say('gun', ch, true);
        break;
      case 'handsUp':
        a.end = 12;
        a.calm = 0;
        this.say('handsUp', ch, true);
        break;
      default:
        break;
    }
    p.act = a;
    p.state = 'act';
    p.cross = null;
    p.hurry = false;
    p.reacted = now;
  }

  /** Forget what they were doing (nothing is said about where they go next). */
  drop(p) {
    const a = p.act;
    p.act = null;
    if (!a) return;
    if (a.kind === 'chat' && a.with?.act?.with === p) a.with.act.end = Math.min(a.with.act.end, a.with.act.t + 1);
    if (a.cab) {
      if (a.cab.pickup?.p === p) a.cab.pickup = null;
      a.cab = null;
    }
    const s = p.ch.animState;
    s.duck = 0;
    s.gesture = null;
    if (s.mode === 'surrender') s.mode = 'locomotion';
    p.faceH = undefined;
  }

  done(p) {
    this.drop(p);
    if (p.state === 'act') this.peds.resume(p);
  }

  carAt(x, z) {
    let best = null;
    let bd = 9;
    for (const v of this.game.vehicles.near(x, z, 4, VEH)) {
      const d = Math.hypot(v.x - x, v.z - z);
      if (d < bd) (bd = d), (best = v);
    }
    return best;
  }

  /** Walking velocity towards a point, round cars and walls. */
  go(p, x, z, speed, stop) {
    const ch = p.ch;
    if (Math.hypot(x - ch.x, z - ch.z) < stop) return [0, 0];
    const w = this.game.chaos.roundCars(ch, x, z);
    const dx = w.x - ch.x;
    const dz = w.z - ch.z;
    const d = Math.hypot(dx, dz) || 1;
    return this.game.chaos.around(p, (dx / d) * speed, (dz / d) * speed);
  }

  /** Is the next step still on the pavement (or are they on the road already)? */
  footing(ch, vx, vz) {
    const l = Math.hypot(vx, vz) || 1;
    const x = ch.x + (vx / l) * 0.9;
    const z = ch.z + (vz / l) * 0.9;
    return waterDepthAt(x, z) < 0.3 && (groundHeightAt(ch.x, ch.z) < 0.05 || groundHeightAt(x, z) > 0.05);
  }

  /** One step of whatever they are busy with: sets the pose, returns the wanted velocity. */
  steer(p, dt) {
    const a = p.act;
    const ch = p.ch;
    const s = ch.animState;
    const g = this.game;
    const pl = g.player;
    if (!a) return [0, 0];
    a.t += dt;
    s.mode = 'locomotion';
    s.gesture = null;
    s.duck = Math.max(0, (s.duck || 0) - dt * 4);
    if (a.t > a.end) {
      if (a.kind === 'cower') {
        this.drop(p);
        p.state = 'walk';
        this.peds.flee(p, a.x, a.z, 6);
      } else {
        if (a.kind === 'confront') this.say('confrontEnd', ch);
        if (a.kind === 'taxi') this.say('taxiGone', ch);
        this.done(p);
      }
      return [0, 0];
    }
    const face = (x, z) => (p.faceH = Math.atan2(x - ch.x, z - ch.z));
    // Whoever made them angry moves about.
    if (a.who === 'player' && (a.kind === 'confront' || a.kind === 'handsUp' || a.kind === 'shout')) {
      a.x = pl.x;
      a.z = pl.z;
    }
    const d = Math.hypot(a.x - ch.x, a.z - ch.z);
    switch (a.kind) {
      case 'aside':
        p.faceH = undefined;
        return [a.ux * 2.6, a.uz * 2.6];
      case 'look':
        face(a.x, a.z);
        return [0, 0];
      case 'shout':
        face(a.x, a.z);
        s.gesture = a.t < 1.8 ? 'talk' : null;
        return [0, 0];
      case 'confront': {
        face(a.x, a.z);
        const reach = pl.inVehicle ? 2.7 : 1.4;
        if (!pl.alive || d > 14 || (pl.inVehicle && pl.vehicle.speed > 6)) {
          a.t = a.end;
          return [0, 0];
        }
        if (d > reach) {
          const v = this.go(p, a.x, a.z, d > 5 ? 3 : 1.8, reach);
          return v;
        }
        s.gesture = 'talk';
        if (a.t > 1.5 + a.said * 3) {
          a.said++;
          this.say('confront', ch, true);
        }
        // Tough and pushed about once too often: fists (one at a time).
        if (a.said >= 2 && a.n > 2 && p.look.temper === 'fight' && !pl.inVehicle && g.combat?.weapon.kind !== 'gun' && this.turns.count('melee', this.now) === 0) {
          this.drop(p);
          this.peds.startFight(p);
        }
        return [0, 0];
      }
      case 'watch': {
        face(a.x, a.z);
        if (a.film && d < a.r + 3) s.gesture = 'phone';
        if (!a.said && a.t > 0.8 && d < 16) {
          a.said = 1;
          this.say(a.type === 'crash' || a.type === 'hurt' ? 'crashWatch' : 'fightWatch', ch);
        }
        if (d > a.r) {
          const v = this.go(p, a.x, a.z, 2.2, a.r);
          if (this.footing(ch, v[0], v[1])) return v;
          a.r = d + 0.5; // close enough: from the kerb
        } else if (d < 4) return [(ch.x - a.x) / (d || 1), (ch.z - a.z) / (d || 1)];
        return [0, 0];
      }
      case 'help': {
        const v = a.victim;
        if (v && (!v.active || (v.state !== 'down' && v.state !== 'dead' && v.state !== 'knocked'))) {
          if (v.active && a.phase) this.say('thanks', v.ch, true);
          this.done(p);
          return [0, 0];
        }
        const tx = v ? v.ch.x : a.x;
        const tz = v ? v.ch.z : a.z;
        face(tx, tz);
        const near = v ? 1.15 : 2.6;
        if (Math.hypot(tx - ch.x, tz - ch.z) > near) return this.go(p, tx, tz, 3.6, near);
        if (!a.phase) {
          a.phase = 1;
          a.end = a.t + 5;
          this.say(!v ? 'crashHelp' : v.health <= 0 ? 'helpDead' : 'help', ch, true);
          if (v && v.health > 0) {
            v.t = Math.min(v.t, 1.8); // on their feet sooner, and calmer
            v.helped = true;
          }
        }
        s.duck = v ? 0.9 : 0;
        s.gesture = 'talk';
        return [0, 0];
      }
      case 'stop': {
        face(a.x, a.z);
        if (d > 2.6) {
          const v = this.go(p, a.x, a.z, 3, 2.6);
          return v;
        }
        s.gesture = 'talk';
        if (a.t > 3.2 && !a.said) {
          a.said = 1;
          this.say('fightStop', ch);
          if (a.who === 'player' && a.n > 2 && p.look.temper === 'fight' && !pl.inVehicle && g.combat?.weapon.kind !== 'gun') {
            this.drop(p);
            this.peds.startFight(p);
          }
        }
        return [0, 0];
      }
      case 'call': {
        if (!a.phase) {
          if (d < 17 && a.t < 5) {
            p.faceH = undefined;
            return g.chaos.around(p, a.ux * 4.6, a.uz * 4.6);
          }
          a.phase = 1;
          a.t0 = a.t;
          a.end = a.t + AI.callTime + 0.5;
          this.say('call', ch, true);
        }
        face(a.x, a.z);
        s.gesture = 'phone';
        if (a.phase === 1 && a.t - a.t0 > AI.callTime) {
          a.phase = 2;
          g.police?.report?.(a.x, a.z);
        }
        return [0, 0];
      }
      case 'cower':
        s.gesture = 'flinch';
        s.duck = Math.min(1, a.t * 5);
        return [0, 0];
      case 'handsUp': {
        s.mode = 'surrender';
        face(pl.x, pl.z);
        const c = g.combat;
        const still = c && c.weapon.kind === 'gun' && c.aimT > 0 && !pl.inVehicle && d < 13;
        a.calm = still ? 0 : a.calm + dt;
        if (a.calm > 0.9) {
          this.drop(p);
          p.state = 'walk';
          this.peds.flee(p, pl.x, pl.z, 8);
        }
        return [0, 0];
      }
      case 'shop': {
        if (d > 0.45) return this.go(p, a.x, a.z, p.walk, 0.4);
        if (!a.phase) {
          a.phase = 1;
          a.end = a.t + 5 + this.rng.next() * 9;
          if (this.rng.chance(0.5)) this.say('shop', ch);
        }
        p.faceH = a.h;
        s.gesture = a.look ? 'cross' : null;
        return [0, 0];
      }
      case 'chat': {
        const o = a.with;
        if (!o.active || o.act?.with !== p) {
          this.done(p);
          return [0, 0];
        }
        face(o.ch.x, o.ch.z);
        const dd = flat(o.ch, ch);
        if (dd > 1.25) return this.go(p, o.ch.x, o.ch.z, 1.3, 1.2);
        // One talks, the other listens.
        const mine = Math.floor(a.t / 3.2) % 2 === (a.first ? 0 : 1);
        s.gesture = mine ? 'talk' : a.first ? null : 'cross';
        if (mine && a.turn !== Math.floor(a.t / 3.2)) {
          a.turn = Math.floor(a.t / 3.2);
          this.say(a.first ? 'chat' : 'chatReply', ch);
        }
        return [0, 0];
      }
      case 'taxi':
        return this.taxi(p, a, d, dt, face);
      default:
        return [0, 0];
    }
  }

  /** Waiting at the kerb, waving; into the taxi when one stops. */
  taxi(p, a, d, dt, face) {
    const g = this.game;
    const ch = p.ch;
    if (!a.cab) {
      this.cab = this.now + 2;
      if (d > (a.phase ? 1 : 0.4)) return this.go(p, a.x, a.z, p.walk, 0.35);
      if (!a.phase) {
        a.phase = 1;
        a.end = a.t + 40;
        a.next = a.t;
      }
      p.faceH = a.h;
      if (Math.sin(a.t * 0.9) > 0.1) ch.animState.gesture = 'wave';
      a.lookT = (a.lookT || 0) - dt;
      if (a.lookT <= 0) {
        a.lookT = 0.5;
        const cab = g.traffic.hail(p, a.x, a.z);
        if (a.sent && (!a.sent.v.active || a.sent.v.ai !== a.sent || a.sent.fare > 0)) a.sent = null;
        if (cab) {
          a.cab = cab;
          a.end = a.t + 22;
          this.say('taxiCall', ch);
        } else if (!a.said) {
          a.said = 1;
          this.say('taxiCall', ch);
        }
      }
      return [0, 0];
    }
    const v = a.cab.v;
    if (a.cab.pickup?.p !== p || !v.active || v.ai !== a.cab) {
      a.cab = null;
      return [0, 0];
    }
    face(v.x, v.z);
    if (!a.cab.pickup.here) return [0, 0];
    // The rear door on the pavement side.
    const c = Math.cos(v.h);
    const s = Math.sin(v.h);
    const lx = -(v.halfWidth + 0.5);
    const lz = -v.halfLength * 0.22;
    const x = v.x + lx * c + lz * s;
    const z = v.z - lx * s + lz * c;
    if (Math.hypot(x - ch.x, z - ch.z) > 0.7) return this.go(p, x, z, 1.9, 0.5);
    this.say('taxiIn', v);
    g.audio?.play('door', v.x, v.z);
    a.cab.pickup = null;
    a.cab.fare = 45 + this.rng.next() * 60;
    a.cab = null;
    this.fares = (this.fares || 0) + 1;
    this.peds.release(p);
    return [0, 0];
  }

  // ------------------------------------------------------------------ the day
  /** At a corner of the network: does the time of day give them something to do here? */
  routine(p, n) {
    if (p.far || p.scene || p.extra) return false;
    const D = this.day();
    const x = this.rng.next();
    if (x < D.shop) return this.goShop(p, n);
    if (x < D.shop + D.taxi) return this.goTaxi(p, n);
    return false;
  }

  errand(p, a) {
    p.act = { sev: 0, t: 0, end: 30, said: 0, phase: 0, ...a };
    p.state = 'act';
    p.cross = null;
    return true;
  }

  goShop(p, n) {
    let best = null;
    let bd = 17;
    for (const s of this.game.chaos.shops()) {
      const d = Math.hypot(s.x - n.x, s.z - n.z);
      if (d > bd || s.user?.act?.shop === s) continue;
      if (!this.game.physics.lineOfSight(p.ch.x, 1.3, p.ch.z, s.x + s.nx * 1.1, 1.3, s.z + s.nz * 1.1)) continue;
      bd = d;
      best = s;
    }
    if (!best) return false;
    const u = this.rng.range(-1.1, 1.1);
    best.user = p;
    return this.errand(p, { kind: 'shop', shop: best, x: best.x + best.nx * 1.15 + best.nz * u, z: best.z + best.nz * 1.15 - best.nx * u, h: Math.atan2(-best.nx, -best.nz), look: this.rng.chance(0.4) });
  }

  goTaxi(p, n) {
    if (this.cab > this.now || n.links.some((l) => l.cross)) return false;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let k = 0.8; k < 4; k += 0.4) {
        if (groundHeightAt(n.x + dx * k, n.z + dz * k) > 0.05) continue;
        if (groundHeightAt(n.x + dx * (k + 3), n.z + dz * (k + 3)) > 0.05) break;
        // (Beside a lane that a taxi can stop in, not at the great square.)
        const x = n.x + dx * (k - 0.75);
        const z = n.z + dz * (k - 0.75);
        const lane = this.game.world.roads.nearestLane(x, z);
        if (!lane || lane.edge.ring || lane.dist > 6) break;
        this.cab = this.now + 2;
        return this.errand(p, { kind: 'taxi', x, z, h: Math.atan2(dx, dz), end: 45 });
      }
    }
    return false;
  }

  /** Somebody standing at the kerb without a taxi on its way: { x, z } or null. */
  waiting() {
    if (this.cab < this.now) return null;
    for (const p of this.peds.list) if (p.act?.kind === 'taxi' && !p.act.cab && !p.act.sent && p.act.phase && p.act.t > p.act.next) {
      p.act.next = p.act.t + 3; // (until one is on its way)
      return p.act;
    }
    return null;
  }

  /** Acquaintances who meet stop for a chat. */
  meet() {
    const L = this.peds.list;
    if (!this.rng.chance(this.day().chat)) return;
    const now = this.now;
    const free = (q) => (q.state === 'walk' || q.state === 'idle') && !q.cross && !q.far && !q.scene && !q.gang && !q.agent && !q.stim && !(q.chatT > now);
    const start = Math.floor(this.rng.next() * L.length);
    for (let i = 0; i < L.length; i++) {
      const p = L[(start + i) % L.length];
      if (!free(p)) continue;
      for (const q of L) {
        if (q === p || !free(q) || flat(p.ch, q.ch) > 4.5 || Math.abs(p.ch.y - q.ch.y) > 0.5) continue;
        if (groundHeightAt((p.ch.x + q.ch.x) / 2, (p.ch.z + q.ch.z) / 2) < 0.05) continue;
        p.chatT = q.chatT = now + 60;
        const end = 9 + this.rng.next() * 9;
        this.errand(p, { kind: 'chat', with: q, first: true, end });
        this.errand(q, { kind: 'chat', with: p, first: false, end });
        return;
      }
    }
  }

  update(dt) {
    this.chatT -= dt;
    if (this.chatT <= 0) {
      this.chatT = 1.6;
      this.meet();
    }
  }

  reset() {
    this.turns.clear();
    this.recent.length = 0;
    this.cab = 0;
  }
}

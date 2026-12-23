import { AI } from '../config/tuning.js';

// What every head in the city has in common: eyes (angle, distance, no looking through walls),
// ears, a short memory, a temper, and waiting for one's turn to attack. No Three.js in here, so
// that it can be tested on its own.

export const TRAITS = ['timid', 'curious', 'hot', 'brave'];

/** How often each temper turns up among a kind of people: [timid, curious, hot, brave]. */
const MIX = {
  casual: [3, 3, 2, 2],
  business: [3, 2, 3, 1.5],
  tourist: [3, 6, 0.5, 1],
  jogger: [2, 2, 2, 3],
  beach: [3, 4, 1.5, 1.5],
  worker: [1, 2, 3, 4],
  elderly: [4, 2, 3, 1],
  street: [1, 2, 5, 2],
  skater: [1.5, 5, 2, 1.5],
  medic: [0.5, 1, 0.5, 8],
};

export function pickTrait(archetype, r) {
  const m = MIX[archetype] || MIX.casual;
  let x = r * m.reduce((s, w) => s + w, 0);
  for (let i = 0; i < 4; i++) if ((x -= m[i]) < 0) return TRAITS[i];
  return 'brave';
}

/** What each temper does about an event. 'flee' and the others are carried out in PedMind.js. */
export const REACT = {
  //          timid      curious    hot         brave
  horn: ['aside', 'aside', 'shout', 'aside'],
  crash: ['flee', 'watch', 'shout', 'help'],
  fight: ['flee', 'watch', 'watch', 'stop'],
  theft: ['flee', 'watch', 'shout', 'call'],
  gun: ['cower', 'flee', 'flee', 'call'],
  hurt: ['flee', 'watch', 'look', 'help'],
  alarm: ['flee', 'watch', 'look', 'call'],
  again: ['flee', 'look', 'shout', 'call'],
};
export const reaction = (type, trait) => REACT[type][TRAITS.indexOf(trait)];

/**
 * Is (tx, tz) inside someone's field of view? `view` = { range, near, cos }: seen up to `range`
 * metres within the angle whose cosine is `cos`, and all round up to `near` metres.
 */
export function inView(x, z, heading, tx, tz, view) {
  const dx = tx - x;
  const dz = tz - z;
  const d = Math.hypot(dx, dz);
  if (d <= view.near) return true;
  if (d > view.range) return false;
  return (dx * Math.sin(heading) + dz * Math.cos(heading)) / d >= view.cos;
}

/** The whole test: field of view first (cheap), then walls. `eye` and `at` are { x, y, z }. */
export function canSee(physics, eye, heading, at, view) {
  return inView(eye.x, eye.z, heading, at.x, at.z, view) && physics.lineOfSight(eye.x, eye.y, eye.z, at.x, at.y, at.z);
}

/** How far a sound carries to this listener: walls in between swallow part of it. */
export function hears(physics, x, y, z, sx, sz, loud) {
  const d = Math.hypot(sx - x, sz - z);
  if (d > loud) return false;
  return d < loud * AI.wallMuffle || physics.lineOfSight(x, y, z, sx, 1.6, sz);
}

/** The last few things someone has noticed; they fade after a while. */
export class Memory {
  constructor(span = AI.memory, size = 5) {
    this.span = span;
    this.size = size;
    this.list = [];
  }

  clear() {
    this.list.length = 0;
  }

  /** The same thing in the same place is one memory, kept fresh. */
  add(type, x, z, now, who = null) {
    this.fade(now);
    let m = this.list.find((k) => k.type === type && k.who === who && Math.hypot(k.x - x, k.z - z) < 12);
    if (!m) {
      m = { type, who, x, z, t: now, n: 0 };
      this.list.push(m);
      if (this.list.length > this.size) this.list.shift();
    }
    m.x = x;
    m.z = z;
    m.t = now;
    m.n++;
    return m;
  }

  fade(now) {
    while (this.list.length && now - this.list[0].t > this.span) this.list.shift();
    // (Refreshed ones may sit in front of older ones.)
    for (let i = this.list.length - 1; i > 0; i--) if (now - this.list[i].t > this.span) this.list.splice(i, 1);
  }

  recall(now, fn) {
    this.fade(now);
    return this.list.find(fn) || null;
  }

  /** How bad a place is in memory: 1 where something frightening happened, 0 far from it. */
  danger(x, z, now) {
    this.fade(now);
    let k = 0;
    for (const m of this.list) {
      if (!SCARY.has(m.type)) continue;
      k = Math.max(k, (1 - Math.hypot(m.x - x, m.z - z) / 40) * (1 - (now - m.t) / this.span));
    }
    return Math.max(0, k);
  }
}
const SCARY = new Set(['gun', 'fight', 'explosion', 'crash', 'attack']);

/**
 * Taking turns: only so many may attack the player at once. Whoever wants to asks every frame
 * with ask(); a turn lasts `hold` seconds, then the attacker has to let others go first.
 */
export class Turns {
  constructor(limits) {
    this.limits = limits; // { shoot: n, melee: n }
    this.held = { shoot: new Map(), melee: new Map() };
    this.line = { shoot: new Map(), melee: new Map() }; // who is waiting: { since, last }
    this.rest = new Map(); // who -> not before
  }

  ask(kind, who, now, hold = 1.6, rest = 1.1) {
    const M = this.held[kind];
    const Q = this.line[kind];
    for (const [k, until] of M) {
      if (until > now) continue;
      M.delete(k);
      this.rest.set(k, until + (k.turnRest || rest));
    }
    if (M.has(who)) return true;
    if ((this.rest.get(who) || 0) > now) return false;
    const me = Q.get(who) || { since: now, last: now };
    me.last = now;
    Q.set(who, me);
    if (M.size >= this.limits[kind]) return false;
    // Whoever has waited longest goes first (those who no longer ask have dropped out).
    let before = 0;
    for (const [k, q] of Q) {
      if (now - q.last > 0.6) Q.delete(k);
      else if (k !== who && q.since < me.since) before++;
    }
    if (before >= this.limits[kind] - M.size) return false;
    Q.delete(who);
    M.set(who, now + hold);
    who.turnRest = rest;
    return true;
  }

  /** Someone is out (or walks away): their turn is free at once. */
  drop(who) {
    this.held.shoot.delete(who);
    this.held.melee.delete(who);
    this.line.shoot.delete(who);
    this.line.melee.delete(who);
    this.rest.delete(who);
  }

  count(kind, now) {
    let n = 0;
    for (const until of this.held[kind].values()) if (until > now) n++;
    return n;
  }

  clear() {
    this.held.shoot.clear();
    this.held.melee.clear();
    this.line.shoot.clear();
    this.line.melee.clear();
    this.rest.clear();
  }
}

/** Lines without repeating: each topic is used up before it starts again. Pure. */
export class Lines {
  constructor(all, rnd = Math.random) {
    this.all = all;
    this.rnd = rnd;
    this.bags = {};
    this.last = '';
  }

  next(topic) {
    const L = this.all[topic];
    if (!L?.length) return '';
    let bag = this.bags[topic];
    if (!bag?.length) {
      bag = this.bags[topic] = L.slice();
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.rnd() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      // Not the one that came last, now that the bag is full again.
      if (bag.length > 1 && bag[bag.length - 1] === this.bags[`${topic}:last`]) bag.unshift(bag.pop());
    }
    const s = bag.pop();
    this.bags[`${topic}:last`] = s;
    return s;
  }
}

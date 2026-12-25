import { STORY } from '../config/tuning.js';
import { CARS, PEOPLE } from '../config/names.js';
import { t, num, getLanguage } from '../core/i18n.js';
import { clamp, formatTime } from '../core/math.js';
import { plotLocal, plotOf, plotPoint } from '../world/CityLayout.js';
import { DECK, DECK_STALLS, deckAt } from '../world/ParkingLayout.js';
import { Pilot, Hunter } from './Pilot.js';
import { Track } from './Track.js';
import { BagProp, PROPS } from './props.js';
import { standSpot } from './stops.js';

// The stages with other drivers in them (see steps.js for what a stage is made of). Besides that:
//   prepare(m, s)     while the player is still on the way to the vehicle: put everybody in place
//   spot(data, s)     where the vehicle stands when the mission goes on from this stage
//   hit(m, s, speed, e)   the mission's vehicle has hit something
//   bars(m, s), blips(m, s, list), action(m, s)   gauges, map dots, the action button
//   loose             the vehicle is not needed for this stage

const tracks = new Map();
/** The way(s) of a mission, laid out once. */
export function trackOf(data, n = 0) {
  const key = `${data.id}|${n}`;
  if (!tracks.has(key)) {
    const { spec, ...o } = data.tracks[n];
    tracks.set(key, new Track(spec, o));
  }
  return tracks.get(key);
}

const P = { x: 0, z: 0, h: 0 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const word = (w) => (typeof w === 'string' ? w : w[getLanguage()] ?? w.fa);

/** One of the other cars of a mission, `side` metres left of the track at s. */
export function carAt(m, track, s, side, { model, color }, o) {
  const p = track.at(s, P);
  const v = m.spawnCar(model, p.x + Math.cos(p.h) * side, p.z - Math.sin(p.h) * side, p.h, { color, npcDriver: true, parked: false });
  const pilot = new Pilot(m.game, v, track, s, o);
  pilot.off = side;
  m.pilots.push(pilot);
  return pilot;
}

/** Gone, or left standing if somebody is looking. */
export function dropCar(m, pilot) {
  const g = m.game;
  const { v } = pilot;
  if (g.isVisible(v.x, 1, v.z, 3) && dist(v, g.player) < 90) return false;
  m.pilots.splice(m.pilots.indexOf(pilot), 1);
  m.ownCars.splice(m.ownCars.indexOf(v), 1);
  pilot.release();
  g.vehicles.remove(v);
  return true;
}

// ================================================================== the wedding convoy
const SPACE = 9.5; // from one car of the convoy to the next

const convoy = {
  spot: (data, s) => ({ ...trackOf(data).at(s.from - SPACE * data.convoy.cars.length - 1) }),

  prepare(m, s) {
    if (m.cars) return;
    const T = trackOf(m.data);
    const mine = (w) => m.cars.some((c) => c.v === w) || m.pests.some((c) => c.v === w);
    m.pests = [];
    m.cars = [];
    m.data.convoy.cars.forEach((c, i) => {
      const p = carAt(m, T, s.from - i * SPACE, 0, c, { lat: 5, brake: 5, top: m.data.convoy.pace + 6, polite: i === 0, press: 1.2 });
      p.leaveBe = mine;
      p.v.frail = 0.25;
      if (c.prop) m.props.push(new PROPS[c.prop](p.v));
      m.cars.push(p);
    });
  },

  enter(m, s) {
    convoy.prepare(m, s);
    m.st.wait = s.pause || 2.5;
    m.st.todo = s.pests.slice();
    m.st.honkT = 2;
    m.mem.gauge = Math.min(100, Math.max(m.mem.gauge, m.data.gauge.atLeast));
  },

  tick(m, s, dt) {
    const { cars, st, data, game: g } = m;
    const G = data.gauge;
    const lead = cars[0];
    if (cars.some((c) => !c.ok)) return m.lose('failConvoyCar');
    st.wait -= dt;
    const go = st.wait <= 0;
    const gaps = cars.slice(1).map((c, i) => cars[i].s - c.s - cars[i].v.halfLength - c.v.halfLength);
    // The bride's car sets the pace, and waits for the others.
    const worst = Math.max(...gaps);
    let max = go ? data.convoy.pace : 0;
    if (worst > 16) max *= worst > 32 ? 0.25 : 0.6;
    if (s.stop) max = Math.min(max, Math.sqrt(2 * 2 * Math.max(0, s.to - lead.s)));
    lead.drive(dt, { max });
    cars.slice(1).forEach((c, i) => c.drive(dt, { max: go ? clamp(cars[i].v.speed + (gaps[i] - 5.5) * 0.7, 0, data.convoy.pace + 6) : 0 }));
    // Horns and joy.
    st.honkT -= dt;
    if (go && st.honkT <= 0) {
      const c = cars[Math.floor(Math.random() * cars.length)].v;
      g.audio?.play('horn', c.x, c.z, 0.45);
      st.honkT = Math.random() < 0.5 ? 0.35 : 2 + Math.random() * 3;
    }
    // Out of the player's sight the street ahead empties: nobody jumps a wedding's queue.
    st.clearT = (st.clearT || 0) - dt;
    if (st.clearT <= 0 && go) {
      st.clearT = 1;
      for (const a of [40, 75, 110]) {
        const p = lead.track.at(lead.s + a, P);
        for (const ai of [...g.traffic.list]) if (Math.hypot(ai.v.x - p.x, ai.v.z - p.z) < 18 && !g.isVisible(ai.v.x, 1, ai.v.z, 3)) g.traffic.despawn(ai);
      }
    }
    if (go) convoy.pests(m, s, dt);
    if (m.over) return;
    // Do they stay together?
    const pest = m.pests.find((p) => p.mode === 'in');
    const away = dist(g.player, lead.v) > G.reach;
    st.far = away;
    st.pest = pest || m.pests.find((p) => p.mode === 'come');
    let k = G.heal;
    if (pest) k = -G.split;
    else if (worst > 24) k = -G.split * 0.4;
    if (away) k = Math.min(k, 0) - G.away;
    if (go) m.mem.gauge = clamp(m.mem.gauge + k * dt, 0, 100);
    if (m.mem.gauge <= 0) m.lose('failConvoy');
  },

  /** Cars that push into the convoy until the player pushes them out. */
  pests(m, s, dt) {
    const { cars, st, data, game: g } = m;
    const lead = cars[0];
    const next = st.todo[0];
    if (next && lead.s > next.at) {
      const last = cars[cars.length - 1];
      for (const back of [38, 55, 75, 95]) {
        const p = last.track.at(last.s - back, P);
        if (last.s - back < 5 || g.isVisible(p.x, 1, p.z, 3) || !g.vehicles.isClear(p.x, p.z, 6)) continue;
        const c = carAt(m, last.track, last.s - back, 2.5, next, { lat: 7, brake: 7, top: data.convoy.pace + 9 });
        c.leaveBe = (w) => cars.some((k) => k.v === w) || (w === m.ride && c.mode === 'in');
        c.gap = next.gap;
        c.mode = 'come';
        c.push = 0;
        c.v.frail = 0.3;
        c.v.vx = Math.sin(c.v.h) * 9;
        c.v.vz = Math.cos(c.v.h) * 9;
        m.pests.push(c);
        st.todo.shift();
        g.hud.toast(t('pestComes'), 'bad', 2200);
        break;
      }
    }
    const me = m.ride;
    for (const p of [...m.pests]) {
      const { v } = p;
      const a = cars[p.gap];
      const b = cars[p.gap + 1];
      p.t = (p.t || 0) + dt;
      if (!p.ok) {
        m.pests.splice(m.pests.indexOf(p), 1);
        continue;
      }
      // The player leaning on it, or at its door with the horn: it loses heart.
      const dx = v.x - me.x;
      const dz = v.z - me.z;
      const along = Math.abs(dx * Math.sin(me.h) + dz * Math.cos(me.h));
      const beside = Math.abs(dx * Math.cos(me.h) - dz * Math.sin(me.h));
      if (m.riding && p.mode !== 'gone') {
        const k = p.mode === 'in' ? 1 : 0.5; // (still outside, it is harder to impress)
        if (along < 4.5 && beside < 3.3) p.push += dt * 0.26 * k;
        if (p.mode === 'come' && v.speed < 2 && p.t > 3) p.push += dt * 0.35; // somebody stands in its way
        if (me.horn && Math.hypot(dx, dz) < 10) p.push += dt * 0.18 * k;
      }
      if (p.push >= 1 && p.mode !== 'gone') {
        p.mode = 'gone';
        p.t = 0;
        g.hud.toast(t('pestGone'), 'good', 1800);
        g.audio?.play('horn', v.x, v.z, 0.6);
      }
      if (p.mode === 'come') {
        const want = (a.s + b.s) / 2;
        p.drive(dt, { max: clamp(a.v.speed + (want - p.s) * 0.55, 2, data.convoy.pace + 8), side: 3.3 });
        if (Math.abs(want - p.s) < 2.2 && p.off > 2.4) {
          p.mode = 'in';
          p.t = 0;
        }
      } else if (p.mode === 'in') {
        // First in between, then slower and slower.
        const room = a.s - p.s - a.v.halfLength - v.halfLength;
        p.drive(dt, { max: p.t < 2 ? clamp(a.v.speed + (room - 1) * 0.6, 0, 14) : Math.max(3.2, data.convoy.pace * (0.8 - (p.t - 2) * 0.08)) });
      } else {
        p.drive(dt, { max: p.t < 2.6 ? 8 : 0, side: -3.6 });
        if (p.t > 5 && dropCar(m, p)) m.pests.splice(m.pests.indexOf(p), 1);
      }
    }
  },

  update(m, s) {
    const lead = m.cars[0];
    m.game.missionTarget = { ...lead.track.at(Math.min(lead.s + 60, s.to), P) };
    return lead.s >= s.to - (s.stop ? 1.5 : 0) && (!s.stop || lead.v.speed < 0.8);
  },
  leave(m) {
    m.mem.marks.push(Math.round(m.mem.gauge) / 100);
  },
  hit(m, s, speed, e) {
    const p = m.pests.find((c) => c.v === e.other);
    if (p) p.push += 0.3 + speed * 0.05;
    else if (m.cars.some((c) => c.v === e.other) && !(m.hitT > 0)) {
      m.hitT = 0.6;
      m.mem.gauge = Math.max(0, m.mem.gauge - 3 - speed * 1.5);
      m.sys.speakOften('sohrab', 'convoy');
    }
  },
  goal: (m, s) => (m.st.far ? t('objConvoyFar') : m.st.pest ? t(m.st.pest.mode === 'in' ? 'objPestIn' : 'objPestComing') : m.words(s.goal, s)),
  bars: (m) => [{ label: t('convoyBar'), k: m.mem.gauge / 100 }],
  blips(m, s, list) {
    for (const c of m.cars || []) list.push(c === m.cars[0] ? { x: c.v.x, z: c.v.z, symbol: m.id, state: 'active', size: 9, edge: true } : { x: c.v.x, z: c.v.z, type: 'dot', color: '#ff9ccc', size: 4, edge: false });
    for (const p of m.pests || []) if (p.mode !== 'gone') list.push({ x: p.v.x, z: p.v.z, type: 'diamond', color: '#ff3b4f', size: 7, edge: true });
  },
  skip(m) {
    m.mem.marks.push(1);
  },
};

// ================================================================== the bag-snatcher
const chase = {
  // The player stands a little behind the thief.
  spot: (data, s) => ({ ...trackOf(data, s.way).at(Math.max(2, s.from - data.thief.lead)) }),

  prepare(m, s) {
    if (m.thief) return;
    const { thief } = m.data;
    m.thief = carAt(m, trackOf(m.data, s.way), s.from, 0, thief, { lat: thief.lat, brake: 8, top: thief.fast, press: 1.8 });
    m.thief.v.steady = true; // (he only comes off when he has had enough)
    m.thief.v.frail = 0;
    m.props.push((m.bag = new BagProp(m.game.scene, m.thief.v)));
  },

  enter(m, s) {
    if (m.mem.fell) return;
    chase.prepare(m, s);
    m.st.gone = 0;
  },

  tick(m, s, dt) {
    if (m.mem.fell) return;
    const { thief: p, data, mem, st, game: g } = m;
    const T = data.thief;
    const G = data.gauge;
    const d = dist(p.v, g.player);
    st.d = d;
    mem.hunt = (mem.hunt || 0) + dt;
    // Faster with somebody on his tail, easier when he thinks he has got away.
    const k = clamp((d - 12) / 40, 0, 1);
    p.drive(dt, { max: T.fast + (T.slow - T.fast) * k });
    if (d < 9) mem.gauge -= G.close * dt;
    else if (d < 17) mem.gauge -= G.near * dt;
    else if (d > 45) mem.gauge += G.calm * dt;
    mem.gauge = clamp(mem.gauge, 0, 100);
    st.gone = d > T.lost ? st.gone + dt : 0;
    if (st.gone > 6) return m.lose('failThiefGone');
    if (mem.gauge <= 0) return chase.fall(m);
    if (p.left < 8 && !st.on) {
      const then = data.stages[m.index + 1];
      if (then.do !== 'chase') return m.lose('failThiefHome');
      // On along the next way (whether or not the player is on the motorcycle just now).
      st.on = true;
      p.track = trackOf(data, then.way);
      p.list = p.track.speeds(p.o.lat, p.o.brake, p.o.top);
      p.s = p.track.find(p.v.x, p.v.z, 0, 60);
    }
  },

  /** He has had enough: down he goes, and the bag with him. */
  fall(m) {
    const { game: g, thief: p, mem } = m;
    const { v } = p;
    v.steady = false;
    p.release();
    v.setDriverVisible(false);
    v.throttle = v.brake = v.steer = 0;
    v.handbrake = false;
    g.bus.emit('rider-thrown', { v, npc: p, vx: v.vx * 0.7, vz: v.vz * 0.7, vy: 2.6, speed: 8 });
    v.fall();
    v.reservedBy = m;
    // (b: where to go on from, a little back on his way.)
    mem.fell = { x: v.x - Math.sin(v.h) * 1.5, z: v.z - Math.cos(v.h) * 1.5, b: { ...p.track.at(Math.max(0, p.s - 14), {}) } };
    mem.marks.push(Math.round(clamp(1.12 - mem.hunt / m.data.thief.par, 0, 1) * 100) / 100);
    m.bag.lay(mem.fell.x, mem.fell.z);
    m.pop(t('thiefFell'));
    m.sys.speak(...m.data.thief.fell);
  },

  update(m) {
    const { mem, thief: p, game: g } = m;
    if (mem.fell) return true;
    g.missionTarget = { x: p.v.x, z: p.v.z };
    return !!m.st.on;
  },
  hit(m, s, speed, e) {
    if (e.other !== m.thief?.v || m.mem.fell || m.hitT > 0) return;
    m.hitT = 0.9;
    m.mem.gauge = Math.max(0, m.mem.gauge - m.data.gauge.bump);
    m.game.hud.toast(t('thiefHit'), 'good', 1200);
  },
  goal: (m, s) => (m.st.d > 60 ? t('objThiefFar') : m.words(s.goal, s)),
  bars: (m) => [{ label: t('thiefBar'), k: m.mem.gauge / 100 }],
  blips(m, s, list) {
    if (m.thief && !m.mem.fell) list.push({ x: m.thief.v.x, z: m.thief.v.z, symbol: m.id, state: 'active', size: 9, edge: true });
  },
  skip(m, s) {
    if (m.mem.fell) return;
    const T = trackOf(m.data, s.way);
    m.mem.fell = { ...T.at(200, {}), b: { ...T.at(186, {}) } };
    m.mem.marks.push(0.9);
  },
};

/** The bag lies in the street: pick it up. */
const grab = {
  free: true,
  loose: true,
  spot: (data, s, mem) => mem.fell.b,
  keeps: 'fell',
  enter(m) {
    const { fell } = m.mem;
    if (!m.bag) {
      m.props.push((m.bag = new BagProp(m.game.scene, null)));
      m.bag.lay(fell.x, fell.z);
    }
    m.target(fell.x, fell.z, 2.4, null, 'drop');
    m.aimed = { ...fell, r: 2.4 };
  },
  update(m) {
    const p = m.game.player;
    const v = p.driving;
    const d = dist(p, m.mem.fell);
    if (d > (v ? 2.8 : 1.7) || (v && v.speed > STORY.stopSpeed)) return false;
    m.bag.take();
    m.game.audio?.play('pickup');
    m.pop(t('bagBack'));
    return true;
  },
  skip() {},
};

// ================================================================== talking to people
/** Go to somebody, on foot or by any car, and hear what they have to say (`say`). */
const meet = {
  free: true,
  loose: true,
  enter(m, s) {
    m.st.stop = m.stop(s.at);
    m.aim(m.st.stop, 6.5);
  },
  update(m, s) {
    const { st, game: g } = m;
    const p = g.player;
    const v = p.driving;
    if (!st.actor) {
      if (dist(p, st.stop) > 70) return false;
      const at = standSpot(g, st.stop);
      st.actor = m.actor(s.who, at.x, at.z, st.stop.h - Math.PI / 2);
      st.actor.gesture = 'wave';
      st.actor.look = p;
    }
    const a = st.actor;
    if (!a.ok) return m.lose('failWitness');
    const near = v ? dist(v, st.stop) < 7 || dist(v, a.ch) < 5 : dist(p, a.ch) < STORY.meet;
    if (!near) return false;
    if (v && v.speed > STORY.stopSpeed) return m.hint('objStopHere');
    a.gesture = 'talk';
    a.byeT = 9;
    m.leaving.push(a);
    st.actor = null;
    m.game.talk?.voice('ممنون، خدا خیرت بده', a.ch, 1);
    return true;
  },
  skip() {},
};

// ================================================================== the stolen car
// (The car park's plan is in the coordinates of its plot.)
const PARK = plotOf('parking');
const inPark = (p) => plotLocal(PARK, p.x, p.z);
const deckUnder = (p) => deckAt(...inPark(p));
const onDeck = (p) => deckUnder(p) !== null && inPark(p)[0] < DECK.x1;
const STALLS = DECK_STALLS.upper.map((s) => {
  const [x, z] = plotPoint(PARK, s.x, s.z);
  return { x, z, h: s.heading + PARK.h };
});
const RAMP = plotPoint(PARK, DECK.ramp1.x1 + 3, (DECK.ramp1.z0 + DECK.ramp1.z1) / 2);

/** Which of the cars on the upper deck is it? The clues say; the key tells. */
const search = {
  free: true,
  loose: true,
  enter(m, s) {
    const g = m.game;
    for (const v of [...g.vehicles.list]) if (v !== g.player.vehicle && v !== m.ride && !v.driver && deckUnder(v) > 1 && inPark(v)[1] > DECK.split) g.vehicles.remove(v);
    m.row = s.cars.map((c, i) => {
      const at = STALLS[i];
      const v = g.vehicles.spawn(c.model, at.x, at.z, at.h, { color: c.color, fuel: 1 });
      v.reservedBy = m;
      m.ownCars.push(v);
      return { c, v, tried: false };
    });
    const [x, z] = RAMP;
    m.target(x, z, 4, null, 'drop');
    m.aimed = { x, z, r: 4 };
  },
  near(m) {
    const p = m.game.player;
    if (p.state !== 'foot' || !m.row) return null;
    let best = null;
    let bd = 2.2;
    for (const k of m.row) {
      const d = dist(p, k.v.groundPoint(k.v.halfWidth + 0.45, k.v.info.seat[2], P)); // the driver's door
      if (d < bd && !k.tried && k.v.reservedBy === m) (bd = d), (best = k);
    }
    return best;
  },
  update(m) {
    const { st, game: g } = m;
    const up = onDeck(g.player);
    if (up !== !!st.up) {
      st.up = up;
      if (up) m.clearTarget();
      else m.target(m.aimed.x, m.aimed.z, m.aimed.r, null, 'drop');
    }
    if (st.open && g.player.driving === st.open) {
      m.ride = st.open;
      m.mem.gauge = 100;
      return true;
    }
    return false;
  },
  action(m) {
    const k = search.near(m);
    if (!k) return null;
    return { label: t('tryKey'), prompt: `${CARS[k.c.model]} ${word(k.c.look)} — ${t('tryKeyLong')}`, run: () => search.try(m, k) };
  },
  try(m, k) {
    const g = m.game;
    if (k.c.right) {
      m.st.open = k.v;
      k.v.reservedBy = null;
      m.mem.car = { model: k.c.model, color: k.c.color };
      g.audio?.play('door', k.v.x, k.v.z);
      m.pop(t('keyTurns'));
      return;
    }
    k.tried = true;
    m.mem.wrong = (m.mem.wrong || 0) + 1;
    g.audio?.play('alarm', k.v.x, k.v.z);
    g.hud.toast(t('keyWrong'), 'bad', 2400);
    if (m.mem.wrong >= m.data.lose.wrong) m.lose('failAlarm');
  },
  goal: (m, s) => t(m.st.open ? 'objGetInFound' : m.st.up ? 'objFindCar' : 'objToDeck', { car: word(s.clue) }),
  skip(m, s) {
    const c = s.cars.find((k) => k.right);
    m.mem.car = { model: c.model, color: c.color };
  },
};

/** Take the car where it belongs, in one piece, with somebody after it. */
export const escape = {
  keeps: 'car',
  spot(data, s) {
    const cars = data.stages.find((k) => k.do === 'search').cars;
    return { ...STALLS[cars.findIndex((c) => c.right)] };
  },
  enter(m, s) {
    m.st.stop = m.stop(s.at);
    m.aim(m.st.stop, 6.5);
    m.st.wait = s.hunters.after;
    m.hunters = [];
  },
  tick(m, s, dt) {
    const { st, game: g, ride, hunters } = m;
    // They turn up once the car is down in the street.
    if ((deckUnder(ride) ?? 0) < 0.3) st.wait -= dt;
    if (st.wait <= 0 && hunters.length < s.hunters.cars.length) {
      const h = escape.come(m, s.hunters.cars[hunters.length]);
      st.wait = h ? 4 : 0.4;
      if (h && hunters.length === 1) {
        m.sys.speak(...s.hunters.say);
        g.audio?.play('stinger');
      }
    }
    const me = g.player.driving || g.player;
    for (const h of hunters) {
      if (h.done) continue;
      if (h.mode === 'off') {
        h.t += dt;
        h.hold();
        if (h.t > 4 && !g.isVisible(h.v.x, 1, h.v.z, 3)) {
          h.done = true;
          if (m.ownCars.includes(h.v)) m.ownCars.splice(m.ownCars.indexOf(h.v), 1);
          h.release();
          g.vehicles.remove(h.v);
        }
        continue;
      }
      h.drive(dt, me);
      h.far = h.d > s.hunters.lose ? (h.far || 0) + dt : 0;
      if (!h.ok || h.far > 5 || h.t > s.hunters.time || h.hits >= s.hunters.hits) {
        h.mode = 'off';
        h.t = 0;
        if (hunters.length === s.hunters.cars.length && hunters.every((k) => k.mode === 'off')) m.pop(t('huntersGone'));
      }
    }
  },
  come(m, c) {
    const g = m.game;
    const { ride } = m;
    for (let i = 0; i < 16; i++) {
      const p = g.world.roads.randomLanePoint(Math.random, { x: ride.x, z: ride.z, r: 95 });
      const d = dist(p, ride);
      if (d < 38 || d > 95 || g.isVisible(p.x, 1, p.z, 3) || !g.vehicles.isClear(p.x, p.z, 8)) continue;
      const v = m.spawnCar(c.model, p.x, p.z, p.h, { color: c.color, npcDriver: true, parked: false });
      v.frail = 0.5;
      const h = new Hunter(g, v, { top: c.top });
      h.hits = 0;
      m.hunters.push(h);
      m.pilots.push(h);
      return h;
    }
    return null;
  },
  update(m, s, dt) {
    const { st, ride } = m;
    if (dist(ride, st.stop) > 6.5) return false;
    if (ride.speed > STORY.stopSpeed) return m.hint('objStopHere');
    st.held = (st.held || 0) + dt;
    if (st.held < 0.5) return false;
    m.mem.marks.push(clamp(m.mem.gauge / 100 - (m.mem.wrong || 0) * (m.data.gauge.wrong || 0), 0, 1));
    return true;
  },
  hit(m, s, speed, e) {
    const G = m.data.gauge;
    const h = m.hunters.find((k) => k.v === e.other);
    if (h && h.rest <= 0) {
      h.hits++;
      h.hit();
    }
    if (speed <= G.softHit || m.hitT > 0) return;
    m.hitT = 0.4;
    m.mem.gauge = Math.max(0, m.mem.gauge - (speed - G.softHit) * G.hit);
    if (m.mem.gauge <= 0) m.lose(s.ruined || 'failCarRuined');
  },
  bars: (m) => [{ label: t('carBar'), k: m.mem.gauge / 100 }],
  goal: (m, s) => (m.hunters.some((h) => h.mode !== 'off' && !h.done) ? t('objShake', { place: m.words('{place}', s) }) : m.words(s.goal, s)),
  blips(m, s, list) {
    for (const h of m.hunters || []) if (h.mode !== 'off' && !h.done) list.push({ x: h.v.x, z: h.v.z, type: 'diamond', color: '#ff3b4f', size: 7, edge: true });
  },
  skip(m) {
    m.mem.marks.push(1);
  },
};

// ================================================================== the night race
const GATE = 115; // metres from one gate to the next, about
const GRID = [[24, 1.9], [17, -1.7], [10, 1.9], [2, -1.5]]; // places on the grid: metres on, metres left

const race = {
  spot: (data, s) => {
    const p = trackOf(data).at(s.from + GRID[3][0], {});
    return { x: p.x + Math.cos(p.h) * GRID[3][1], z: p.z - Math.sin(p.h) * GRID[3][1], h: p.h };
  },

  prepare(m, s) {
    if (m.rivals) return;
    const T = trackOf(m.data);
    // Going on from half-way: as many of them in front as there were.
    const ahead = m.index > 1 || s.from > 100 ? (m.mem.place || 4) - 1 : 3;
    m.rivals = m.data.rivals.map((r, i) => {
      const [on, left] = i < ahead ? GRID[i] : [-9 - (i - ahead) * 8, GRID[i][1]];
      const p = carAt(m, T, s.from + on, left, r, { lat: r.lat, brake: r.brake, top: r.top, press: 2 });
      p.style = r;
      p.oops = 6 + i * 3;
      p.v.frail = 0.2;
      return p;
    });
    m.st.count = 3.6;
  },

  enter(m, s) {
    const fresh = !m.rivals || s === m.data.stages[1];
    race.prepare(m, s);
    const { st, mem } = m;
    st.gates = [];
    const n = Math.round((s.to - s.from - 60) / GATE);
    for (let i = 1; i <= n; i++) st.gates.push(s.from + 60 + ((s.to - s.from - 60) * i) / n);
    st.gate = 0;
    mem.s = Math.max(mem.s || 0, s.from);
    mem.s = trackOf(m.data).find(m.ride.x, m.ride.z, s.from, 60, 60);
    // (Straight on from the first half; standing still, there is a start with a countdown.)
    if (fresh) {
      st.count = 3.6;
      st.last = 4;
      m.game.player.locked = true;
    } else st.count = 0;
    if (s.police) st.raid = 5;
    race.mark(m, s);
  },

  mark(m) {
    const { st } = m;
    const T = trackOf(m.data);
    const at = (i) => T.at(st.gates[i], {});
    const last = st.gates.length - 1;
    const end = !m.data.stages[m.index + 1]; // this stage ends at the finish
    const a = at(st.gate);
    const kind = (i) => (end && i === last ? 'finish' : 'checkpoint');
    let next = { x: a.x + Math.sin(a.h), z: a.z + Math.cos(a.h) };
    if (st.gate < last) {
      const b = at(st.gate + 1);
      next = { x: b.x, z: b.z, r: 10, kind: kind(st.gate + 1), after: { x: b.x + Math.sin(b.h), z: b.z + Math.cos(b.h) } };
    }
    m.target(a.x, a.z, 10, next, kind(st.gate));
    m.aimed = null;
  },

  tick(m, s, dt) {
    const { st, mem, game: g, data } = m;
    if (st.count > 0) {
      for (const r of m.rivals) r.hold();
      if (!m.riding) return;
      st.count -= dt;
      const n = Math.ceil(st.count - 0.6);
      if (n !== st.last && n >= 0) {
        st.last = n;
        if (n > 0) {
          g.hud.bigMessage(String(n), '', 'count', 0.9);
          g.audio?.play('countdown');
        } else {
          g.hud.bigMessage(t('go'), '', 'go', 0.8);
          g.audio?.play('go');
          g.player.locked = false;
          st.count = 0;
        }
      }
      return;
    }
    const T = trackOf(data);
    mem.s = T.find(m.ride.x, m.ride.z, mem.s, 60, 25);
    const wide = T.off;
    let place = 1;
    for (const r of m.rivals) {
      race.rival(m, r, dt, mem.s, wide);
      if (!r.caught && r.s > Math.min(mem.s, st.gates[st.gate] + 12)) place++;
      if (!r.done && !r.caught && r.s >= data.finish) {
        r.done = true;
        mem.home = (mem.home || 0) + 1;
        if (mem.home === 1) {
          st.over = data.lose.after;
          g.hud.toast(t('raceWon', { who: PEOPLE[r.style.who] }), 'bad', 2600);
        }
      }
    }
    mem.place = place;
    if (st.over !== undefined && (st.over -= dt) <= 0) return m.lose('failRaceOver');
    // The police have heard the engines.
    if (st.raid !== undefined && (st.raid -= dt) <= 0) {
      st.raid = undefined;
      const pol = g.police;
      pol.heat = Math.max(pol.heat, s.police + 0.05);
      pol.lastKnown.x = g.player.x;
      pol.lastKnown.z = g.player.z;
      pol.unseenT = 0;
      pol.searching = false;
      pol.spawnT = 0.5;
      g.audio?.play('star');
      g.bus.emit('wanted', { stars: pol.stars });
      m.sys.speak(...s.raid);
      st.caught = 11;
    }
    if (st.caught !== undefined && (st.caught -= dt) <= 0) {
      st.caught = undefined;
      const r = m.rivals.find((k) => k.style.caught);
      if (r) {
        r.caught = true;
        g.hud.toast(t('rivalCaught', { who: PEOPLE[r.style.who] }), 'car', 2600);
      }
    }
  },

  /** One of the others, in their own way: clean, pushy or wild. */
  rival(m, r, dt, mine, wide) {
    if (r.done || r.caught) return r.hold();
    const { style: S, v } = r;
    const me = m.ride;
    const gap = r.s - mine;
    let k = 1;
    if (gap > 45) k = Math.max(0.72, 1 - (gap - 45) * 0.004);
    else if (gap < -45) k = Math.min(1.14, 1 - (gap + 45) * 0.003);
    let max = S.top * k;
    let side = S.side;
    let ignore = null;
    if (S.ram && Math.abs(gap) < 7 && wide < 6) {
      // Leans over when somebody comes alongside.
      const left = (me.x - v.x) * Math.cos(v.h) - (me.z - v.z) * Math.sin(v.h);
      side = r.off + clamp(left, -2.4, 2.4);
      ignore = me;
    }
    if (S.wild) {
      // Every now and then his nerve is quicker than his hands.
      r.oops -= dt;
      if (r.oops < 0) {
        side = S.side + 3.4 * (r.v.id % 2 ? 1 : -1);
        max *= 0.7;
        if (r.oops < -1.3) r.oops = 7 + Math.random() * 8;
      }
    }
    r.drive(dt, { max, side, ignore });
  },

  update(m, s) {
    const { st, mem } = m;
    if (st.count > 0) return false;
    const T = trackOf(m.data);
    const g = T.at(st.gates[st.gate], P);
    if (Math.hypot(m.ride.x - g.x, m.ride.z - g.z) < 12) {
      st.gate++;
      if (st.gate >= st.gates.length) {
        if (s.police) {
          mem.marks.push([1, 0.7, 0.4, 0.2][mem.place - 1]);
          m.result = t(`place${mem.place}`);
          m.game.police.onRespawn(); // (Shapour's people know how to make them go away)
        }
        return true;
      }
      m.game.audio?.play('checkpoint');
      race.mark(m);
    }
    m.game.hud.setMissionExtra(`${t('position')} ${num(mem.place || 4)}/${num(4)} · ${formatTime(m.t)}`);
    return false;
  },
  goal: (m, s) => (m.st.count > 0 ? t('objReady') : m.sys.game.wanted > 0 ? t('objRaceCops') : m.words(s.goal, s)),
  bars: () => [],
  blips(m, s, list) {
    for (const r of m.rivals || []) if (!r.done && !r.caught) list.push({ x: r.v.x, z: r.v.z, type: 'dot', color: r.style.color, size: 5, edge: false });
  },
  skip(m) {
    m.mem.place = 1;
    if (!m.mem.marks.length) m.mem.marks.push(1);
  },
};

export const ACTION_STEPS = { convoy, chase, grab, meet, search, escape, race };

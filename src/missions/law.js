import { LAW, STORY } from '../config/tuning.js';
import { PEOPLE } from '../config/names.js';
import { t, num } from '../core/i18n.js';
import { clamp, wrapAngle } from '../core/math.js';
import { carAt, trackOf } from './action.js';
import { arm, arena, flee, foeDots, left, looks } from './fights.js';
import { Foe, newGang } from './Foe.js';
import { Hunter, Pilot } from './Pilot.js';
import { Officer, Suspect } from './Officer.js';
import { standSpot } from './stops.js';

// The stages in which the neighbourhood and the police turn on Shapour (see steps.js for what a
// stage is made of):
//   sign      go round to people, in any order, and have them sign the complaint
//   carry     take it to somebody, with Shapour's people behind (flee, with the others waiting there)
//   crowd     everybody has come: go to one of them and hear what they have to say
//   column    drive somewhere with police cars behind
//   raid      fight beside the officers; those who are beaten give up
//   hunt      wear down Shapour's car on its way to a road block
//   nab       after him on foot, until somebody gets hold of him
//   lead      take him, in handcuffs, to the police car

const P = { x: 0, z: 0, h: 0 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// ================================================================== the complaint
const sign = {
  free: true,
  loose: true,

  enter(m, s) {
    const { mem, st } = m;
    if (mem.signed?.length !== s.stops.length) mem.signed = s.stops.map(() => 0);
    st.folk = s.stops.map((o, i) => ({ o, stop: m.stop(o.at), actor: null, gang: null, men: [], done: !!mem.signed[i] }));
    st.held = 0;
    m.foes = [];
    arm(m);
    const L = sign.left(m);
    if (!L.includes(mem.pick)) mem.pick = L[0];
    sign.mark(m);
  },

  left: (m) => m.st.folk.map((k, i) => (k.done ? -1 : i)).filter((i) => i >= 0),
  count: (m) => m.mem.signed.filter(Boolean).length,

  mark(m) {
    const { st, mem } = m;
    m.sys.hideDrops();
    let n = 0;
    st.folk.forEach((k, i) => {
      if (k.done) return;
      if (i === mem.pick) m.aim(k.stop, 5);
      else m.sys.drop(n++).place(k.stop.x, k.stop.z, 5, null, 'drop', true);
    });
  },

  /** Whoever lives there, and those who have come to frighten them. */
  appear(m, k) {
    const { game: g } = m;
    const at = standSpot(g, k.stop);
    k.actor = m.actor(k.o.who, at.x, at.z, k.stop.h - Math.PI / 2);
    k.actor.friend = true;
    m.cast.push(k.actor);
    k.actor.look = g.player;
    k.actor.gesture = 'wave';
    if (!k.o.thugs) return;
    k.gang = newGang();
    k.o.thugs.forEach((o, i) => {
      // Between them and the street, side by side.
      const a = i - (k.o.thugs.length - 1) / 2;
      const x = at.x - k.stop.rx * 1.5 + k.stop.fx * a * 1.6;
      const z = at.z - k.stop.rz * 1.5 + k.stop.fz * a * 1.6;
      const f = new Foe(g, k.gang, o.who || looks(g, m.foes.length), x, z, 0, { ...o, home: { x: at.x, z: at.z }, wait: 13, look: k.actor.ch });
      k.men.push(f);
      m.foes.push(f);
    });
    k.actor.look = k.men[0].ch;
    k.actor.gesture = 'flinch';
  },

  tick(m, s, dt) {
    const { st, mem, data, game: g } = m;
    const G = data.gauge;
    st.busy = null;
    st.folk.forEach((k) => {
      if (k.done) return;
      const d = dist(g.player, k.stop);
      if (!k.actor && d < 62) sign.appear(m, k);
      if (!k.actor) return;
      if (!k.actor.ok) return m.lose('failWitness');
      k.bad = k.men.some((f) => f.fighting);
      if (k.bad && d < 30) {
        st.busy = k;
        if (!k.said && d < 15) {
          k.said = true;
          m.sys.speak(...k.o.come);
        }
      }
      if (!k.bad && k.men.length && !k.saved) {
        k.saved = true;
        k.actor.look = g.player;
        k.actor.gesture = 'wave';
        mem.gauge = Math.min(100, mem.gauge + G.freed);
        g.talk?.voice('ممنون، خدا خیرت بده', k.actor.ch, 1);
      }
    });
    if (m.over) return;
    // Every minute that passes, somebody else is frightened out of it.
    if (!st.busy && !st.write) mem.gauge -= G.fade * dt;
    if (mem.gauge <= 0) m.lose('failScared');
  },

  update(m, s, dt) {
    const { st, mem, game: g } = m;
    const p = g.player;
    const v = p.driving;
    let at = -1;
    st.folk.forEach((k, i) => {
      if (k.done || !k.actor || k.bad) return;
      if (v ? dist(v, k.stop) < 7 : p.state === 'foot' && dist(p, k.actor.ch) < STORY.meet) at = i;
    });
    const was = st.write;
    st.write = false;
    if (at < 0 || (v && v.speed > STORY.stopSpeed)) {
      if (was) st.folk[st.who].actor.gesture = 'wave';
      st.held = 0;
      return at >= 0 ? m.hint('objStopHere') : false;
    }
    const k = st.folk[at];
    st.who = at;
    st.write = true;
    if (!was) {
      k.actor.look = p;
      if (!k.told) m.sys.speak(...k.o.say);
      k.told = true;
    }
    st.held += dt;
    k.actor.gesture = st.held < 0.7 ? 'talk' : 'sign';
    if (st.held < LAW.write) return m.hint('objSigning');
    // Signed.
    st.held = 0;
    st.write = false;
    k.done = true;
    mem.signed[at] = 1;
    mem.gauge = Math.min(100, mem.gauge + m.data.gauge.sign);
    k.actor.gesture = 'talk';
    k.actor.byeT = 8;
    m.cast.splice(m.cast.indexOf(k.actor), 1);
    m.leaving.push(k.actor);
    m.pop(t('signed', { a: num(sign.count(m)), n: num(s.stops.length) }));
    g.audio?.play('checkpoint');
    const L = sign.left(m);
    if (!L.length) return true;
    mem.pick = L.reduce((a, b) => (dist(p, st.folk[b].stop) < dist(p, st.folk[a].stop) ? b : a));
    sign.mark(m);
    m.save();
    return false;
  },

  leave(m) {
    m.sys.hideDrops();
    m.mem.marks.push(Math.round(m.mem.gauge) / 100);
    m.foes = [];
  },

  /** On the way, the button picks another of them. */
  action(m) {
    const { st, mem } = m;
    const L = st.folk ? sign.left(m) : [];
    if (L.length < 2 || !m.game.player.driving) return null;
    return {
      label: t('nextPerson'),
      prompt: '',
      run: () => {
        mem.pick = L[(L.indexOf(mem.pick) + 1) % L.length];
        sign.mark(m);
      },
    };
  },

  goal(m, s) {
    const { st, mem } = m;
    if (!st.folk) return m.words(s.goal, s);
    if (st.busy) return t('objFreeThem', { who: PEOPLE[st.busy.o.who] });
    return m.words(s.goal, s.stops[mem.pick] || s).replace('{who}', PEOPLE[s.stops[mem.pick]?.who]);
  },
  bars: (m, s) => [
    { label: `${t('signBar')} ${num(m.mem.signed ? sign.count(m) : 0)}/${num(s.stops.length)}`, k: m.st.write ? m.st.held / LAW.write : (m.mem.signed ? sign.count(m) : 0) / s.stops.length },
    { label: t('nerveBar'), k: clamp(m.mem.gauge / 100, 0, 1) },
  ],
  blips(m, s, list) {
    m.st.folk?.forEach((k, i) => {
      if (!k.done && i !== m.mem.pick) list.push({ x: k.stop.x, z: k.stop.z, type: 'dot', color: m.data.color, size: 7, edge: true });
    });
    foeDots(m, list);
  },
  skip(m, s) {
    m.mem.signed = s.stops.map(() => 1);
    m.mem.gauge = 100;
    m.mem.marks.push(0.9);
  },
};

// ================================================================== everybody together
/** The people of a `crowd` stage stand on the pavement before the player gets there. */
function gather(m, s) {
  if (m.crowd) return;
  const { game: g } = m;
  const stop = m.stop(s.at);
  m.crowd = s.people.map((who, i) => {
    // Rows along the kerb, the first one in the middle and in front.
    const row = Math.floor(i / 5);
    const k = i % 5;
    const along = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 1.35 + (row % 2) * 0.6;
    const out = 0.9 + row * 1.15;
    const spot = { ...stop, sx: stop.sx + stop.fx * along + stop.rx * out, sz: stop.sz + stop.fz * along + stop.rz * out };
    const at = standSpot(g, spot);
    const a = m.actor(who, at.x, at.z, stop.h - Math.PI / 2);
    a.friend = true;
    a.look = g.player;
    a.t = i * 0.7;
    m.cast.push(a);
    return a;
  });
}

const cheer = (m, on = 'cheer') => m.crowd?.forEach((a) => (a.gesture = on));

/** The next stage has a crowd: it is there in time. */
function expect(m) {
  const next = m.data.stages[m.index + 1];
  if (next?.do === 'crowd' && dist(m.game.player, { x: next.at[0], z: next.at[1] }) < 85) gather(m, next);
}

const crowd = {
  free: true,
  loose: true,
  enter(m, s) {
    gather(m, s);
    m.st.stop = m.stop(s.at);
    m.aim(m.st.stop, 5);
  },
  update(m, s, dt) {
    const { st, game: g } = m;
    const p = g.player;
    const v = p.driving;
    if (!st.told) {
      if (dist(p, m.crowd[0].ch) > (v ? 9 : 5.5)) return false;
      if (v && v.speed > STORY.stopSpeed) return m.hint('objStopHere');
      st.told = true;
      m.clearTarget();
      m.sys.speak(...s.words);
      m.crowd[0].gesture = 'talk';
      return false;
    }
    // (They cheer at the last word.)
    if (!st.joy && !m.sys.lines.length) {
      st.joy = true;
      cheer(m);
      g.audio?.play('mission-start');
    }
    st.held = m.sys.talking ? 0 : (st.held || 0) + dt;
    return st.held > 0.8;
  },
  goal: (m, s) => (m.st.told ? t('objListen') : m.words(s.goal, s)),
  bars: () => [],
  skip() {},
};

const carry = {
  ...flee,
  tick(m, s, dt) {
    flee.tick(m, s, dt);
    expect(m);
  },
};

// ================================================================== the police
/** Another police car, somewhere behind the player and out of sight; or at (x, z, h). */
function patrol(m, at) {
  const { game: g } = m;
  const top = 27;
  if (!at) {
    const { ride } = m;
    for (let i = 0; i < 16 && !at; i++) {
      const p = g.world.roads.randomLanePoint(Math.random, { x: ride.x, z: ride.z, r: 95 });
      const d = dist(p, ride);
      if (d > 32 && d < 95 && !g.isVisible(p.x, 1, p.z, 3) && g.vehicles.isClear(p.x, p.z, 8)) at = p;
    }
    if (!at) return null;
  }
  const v = m.spawnCar('interceptor', at.x, at.z, at.h, { npcDriver: true, parked: false });
  v.lent = v.jackReported = true;
  v.frail = 0;
  const e = new Hunter(g, v, { top, keep: LAW.keep[0] });
  m.escorts.push(e);
  m.pilots.push(e);
  return e;
}

/** Those cars that have somebody at the wheel follow the player, one after another. */
function follow(m, n, dt) {
  const { game: g } = m;
  m.escorts = (m.escorts || []).filter((e) => e.ok);
  m.moreT = (m.moreT || 0) - dt;
  if (m.escorts.filter((e) => !e.parked).length < n && m.moreT <= 0) (m.moreT = 1.5), patrol(m);
  let ahead = g.player.driving || g.player;
  let first = true;
  for (const e of m.escorts) {
    if (e.parked) {
      e.hold();
      continue;
    }
    e.v.siren = m.ride.siren && ((ahead.speed || 0) > 4 || e.v.speed > 4);
    e.o.keep = first ? LAW.keep[0] : LAW.keep[1];
    e.drive(dt, ahead);
    ahead = e.v;
    first = false;
  }
}

/** The officers get out of a car (at most `n`). */
function getOut(m, e, n) {
  const { game: g } = m;
  const { v } = e;
  e.parked = true;
  e.hold();
  v.setDriverVisible(false);
  g.audio?.play('door', v.x, v.z);
  for (let i = 0; i < n; i++) officer(m, v.groundPoint(i % 2 ? -(v.halfWidth + 0.7) : v.halfWidth + 0.7, 0.6, {}), v.h);
}

function officer(m, { x, z }, h, look) {
  const o = new Officer(m, look || m.game.chaos.copLooks[(m.law ? m.law.length : 0) % m.game.chaos.copLooks.length], x, z, h);
  m.law = m.law || [];
  m.law.push(o);
  m.cast.push(o);
  return o;
}

const column = {
  enter(m, s) {
    m.escorts = m.escorts || [];
    m.st.stop = m.stop(s.at);
    m.aim(m.st.stop, 7.5);
    const { ride } = m;
    ride.siren = true;
    // They wait behind the player's car.
    if (m.escorts.length) return;
    for (let i = 1; i <= s.cars; i++) {
      const p = { x: ride.x - Math.sin(ride.h) * 8.5 * i, z: ride.z - Math.cos(ride.h) * 8.5 * i, h: ride.h };
      patrol(m, p);
    }
  },
  tick(m, s, dt) {
    follow(m, s.cars, dt);
  },
  update(m, s, dt) {
    const { st, ride } = m;
    if (dist(ride, st.stop) > 7.5) return false;
    if (ride.speed > STORY.stopSpeed) return m.hint('objStopHere');
    // The others draw up too (but not for ever).
    st.held = (st.held || 0) + dt;
    const near = m.escorts.filter((e) => dist(e.v, ride) < 30).length;
    return st.held > 0.6 && (near >= s.cars || st.held > 6);
  },
  bars: () => [],
  blips: (m, s, list) => policeDots(m, list),
  skip() {},
};

const policeDots = (m, list) => {
  for (const e of m.escorts || []) if (e.v.active) list.push({ x: e.v.x, z: e.v.z, type: 'square', color: '#3d7bff', size: 4.5, edge: false });
  for (const o of m.law || []) if (o.ok && o.act === 'duty') list.push({ x: o.ch.x, z: o.ch.z, type: 'dot', color: '#3d7bff', size: 4, edge: false });
};

const raid = {
  ...arena,
  /** (Going on from here: the player's car and theirs stand where they were left.) */
  enter(m, s) {
    const { data, game: g } = m;
    arm(m);
    m.ride.frail = 0;
    m.escorts = m.escorts || [];
    // Both cars of the police are there, whatever became of them on the way.
    while (m.escorts.length < s.cars) {
      const { ride } = m;
      const i = m.escorts.length + 1;
      patrol(m, { x: ride.x - Math.sin(ride.h) * 8 * i, z: ride.z - Math.cos(ride.h) * 8 * i, h: ride.h });
    }
    if (!m.law) m.escorts.slice(0, s.cars).forEach((e, i) => getOut(m, e, s.officers[i]));
    if (!m.yard) {
      const T = trackOf(data);
      const p = T.at(data.stages[m.index + 1].from, P);
      m.yard = [m.spawnCar(data.prey.model, p.x, p.z, p.h, { color: data.prey.color })];
      for (const v of m.yard) v.reservedBy = m;
    }
    m.gang = newGang();
    m.gang.law = m.law;
    m.foes = [];
    if (s.heal) g.player.heal(s.heal);
    arena.bring(m, s.men);
    m.sys.speak(...s.come);
  },
  tick(m, s, dt) {
    follow(m, 0, dt);
    arena.tick(m, s, dt);
    if (m.over || m.st.called || !s.help || left(m).length > 2 || m.stageT < 3) return;
    m.st.called = true;
    m.sys.speak(...s.help.say);
    arena.bring(m, s.help.men);
  },
  goal(m, s) {
    if (m.st.away > 0) return t('objBackToYard');
    if (m.game.player.inVehicle) return t('objOutAndFight');
    const n = left(m).length;
    return n ? t('objFightOff', { n: num(n) }) : m.words(s.goal, s);
  },
  bars: () => [],
  blips(m, s, list) {
    policeDots(m, list);
    foeDots(m, list);
  },
};

/**
 * The police cars behind Shapour's: along the same way, after the player. A car that is left behind
 * (or stands at the warehouse) joins in again where nobody sees it.
 */
function pack(m, n, dt) {
  const { game: g, prey: p, st } = m;
  const T = p.track;
  st.mine = T.find(m.ride.x, m.ride.z, st.mine ?? Math.max(0, p.s - 40), 60, 60);
  st.packT = (st.packT ?? 5) - dt;
  let s = Math.min(p.s - 14, dist(m.ride, p.v) < 90 ? st.mine : p.s - 30);
  for (const e of m.escorts.slice(0, n)) {
    if (!e.v.active || e.v.wrecked) continue;
    s -= 13;
    const car = e.pilot;
    const lost = !car || s - car.s > 90 || car.lost > 4;
    if (lost && st.packT <= 0 && !g.isVisible(e.v.x, 1, e.v.z, 3)) {
      const at = T.at(Math.max(4, s - 28), {});
      if (s < 34 || g.isVisible(at.x, 1, at.z, 3) || !g.vehicles.isClear(at.x, at.z, 6)) continue;
      st.packT = 0.5;
      e.release();
      e.v.place(at.x, at.z, at.h);
      e.v.vx = Math.sin(at.h) * 10;
      e.v.vz = Math.cos(at.h) * 10;
      e.v.setDriverVisible(true);
      e.v.handbrake = false;
      e.v.siren = true;
      e.parked = false;
      if (car) (car.s = Math.max(4, s - 28)), (car.lost = 0);
      else {
        e.pilot = new Pilot(g, e.v, T, Math.max(4, s - 28), { lat: 7, brake: 7, top: 25, press: 2 });
        e.pilot.leaveBe = (w) => w === p.v || w === m.ride || w.police;
        m.pilots.push(e.pilot);
      }
    } else if (car) car.drive(dt, { max: clamp(p.v.speed + (s - car.s) * 0.5, 0, 25) });
    else e.hold();
  }
}

/** Keeps him on his way when he is knocked about, and gives him a free street ahead. */
function helpAlong(m, dt) {
  const { prey: p, st, game: g } = m;
  const { v } = p;
  p.track.at(p.s, P);
  const off = (v.x - P.x) * Math.cos(P.h) - (v.z - P.z) * Math.sin(P.h);
  const over = Math.abs(off) - 4.5;
  if (over > 0 && v.speed > 2) {
    const k = -Math.sign(off) * Math.min(9, over * 3) * dt;
    v.vx += Math.cos(P.h) * k;
    v.vz -= Math.sin(P.h) * k;
  }
  // Wedged: works his way out along the street; for good: back on it, seen or not.
  if (p.s > (st.best ?? -9) + 2.5 || p.left < 6 || !st.gone) (st.best = p.s), (st.jam = 0);
  else st.jam += dt;
  if (st.jam > 2.5) {
    p.track.at(p.s + 7, P);
    const a = Math.atan2(P.x - v.x, P.z - v.z);
    v.h += clamp(wrapAngle(a - v.h), -1.6 * dt, 1.6 * dt);
    v.vx += (Math.sin(a) * 5 - v.vx) * Math.min(1, dt * 4);
    v.vz += (Math.cos(a) * 5 - v.vz) * Math.min(1, dt * 4);
  }
  if (st.jam > 7) {
    const s = Math.min(p.track.length - 3, p.s + 3 + (st.jam - 7) * 8);
    p.track.at(s, P);
    if (g.vehicles.isClear(P.x, P.z, 5)) {
      v.place(P.x, P.z, P.h);
      p.s = s;
      p.lost = p.stuck = p.back = p.off = p.side = st.jam = 0;
    }
  }
  st.clearT = (st.clearT || 0) - dt;
  if (st.clearT > 0) return;
  st.clearT = 0.7;
  for (const a of [35, 60, 90, 120]) {
    const q = p.track.at(p.s + a, P);
    for (const ai of [...g.traffic.list]) if (Math.hypot(ai.v.x - q.x, ai.v.z - q.z) < 17 && !g.isVisible(ai.v.x, 1, ai.v.z, 3)) g.traffic.despawn(ai);
  }
}

const hunt = {
  free: true,
  spot: (data, s) => ({ ...trackOf(data).at(Math.max(2, s.from - data.prey.lead)) }),

  enter(m, s) {
    const { data } = m;
    const { prey } = data;
    // The car that stood in the yard, with him at the wheel now.
    for (const v of m.yard || []) if (m.ownCars.includes(v)) (m.ownCars.splice(m.ownCars.indexOf(v), 1), m.game.vehicles.remove(v));
    m.yard = null;
    m.prey = carAt(m, trackOf(data), s.from, 0, prey, { lat: prey.lat, brake: 7, top: prey.fast, press: 2 });
    m.prey.v.frail = 0;
    m.mem.gauge = 100;
    m.escorts = m.escorts || [];
    m.st.slow = 0;
    m.st.idle = 0;
    m.ride.siren = true;
    // (After a save point there are no police cars yet.)
    while (m.escorts.length < s.cars && patrol(m)) m.escorts.at(-1).parked = true;
    // Those of the officers who are nearest go back to their cars.
    for (const e of m.escorts) {
      if (!e.parked) continue;
      const o = (m.law || []).filter((k) => k.fit && k.act === 'duty').sort((a, b) => dist(a.ch, e.v) - dist(b.ch, e.v))[0];
      if (!o || dist(o.ch, e.v) > 60) continue;
      const at = e.v.doorStandPoint();
      o.walkTo(at.x, at.z, 4.6, 0.9, () => {
        o.remove();
        m.law.splice(m.law.indexOf(o), 1);
        m.cast.splice(m.cast.indexOf(o), 1);
        if (!e.v.active) return;
        e.v.setDriverVisible(true);
        m.game.audio?.play('door', e.v.x, e.v.z);
      });
    }
  },

  tick(m, s, dt) {
    const { prey: p, st, data, mem, game: g } = m;
    const S = data.prey;
    const G = data.gauge;
    if (!p.ok) return m.lose('failShapourGone');
    pack(m, s.cars, dt);
    helpAlong(m, dt);
    const d = dist(p.v, g.player);
    st.d = d;
    st.slow -= dt;
    const whole = mem.gauge / 100;
    // Not before somebody is after him; then faster with them on his tail. A damaged car is slower.
    const k = clamp((d - 14) / 55, 0, 1);
    let max = (S.fast + (S.slow - S.fast) * k) * (0.66 + 0.34 * whole) * (st.slow > 0 ? 0.65 : 1);
    if (!m.riding && !st.gone) max = d > 34 ? 0 : 5;
    else st.gone = true;
    p.drive(dt, { max: Math.min(max, Math.sqrt(2 * 5 * Math.max(0, p.left - 1.5))), ignore: m.ride });
    p.v.siren = false;
    if (m.riding && d < G.close) mem.gauge = Math.max(0, mem.gauge - G.press * dt);
    if (whole < 0.5 && (st.smokeT = (st.smokeT || 0) - dt) <= 0) {
      st.smokeT = 0.12 + whole * 0.4;
      g.fx?.burst('smoke', p.v.x + Math.sin(p.v.h) * p.v.halfLength * 0.8, p.v.y + 1, p.v.z + Math.cos(p.v.h) * p.v.halfLength * 0.8, 1);
    }
    st.idle = m.riding ? 0 : st.idle + dt;
    st.far = d > G.lost ? (st.far || 0) + dt : 0;
    if (st.far > 7 || st.idle > 45) return m.lose('failShapourGone');
    if (p.left < 170) block(m);
    if (p.left < 120) people(m);
  },

  update(m) {
    const { prey: p, st, game: g } = m;
    g.missionTarget = m.riding ? { x: p.v.x, z: p.v.z } : { x: m.ride.x, z: m.ride.z };
    if (p.left > 3.5 || p.v.speed > 0.8) return false;
    st.there = true;
    return dist(p.v, g.player) < 40;
  },
  hit(m, s, speed, e) {
    if (e.other !== m.prey?.v || m.hitT > 0) return;
    m.hitT = 0.8;
    m.st.slow = 1.3;
    m.mem.gauge = Math.max(0, m.mem.gauge - 6 - Math.min(14, speed * 1.5));
    m.game.hud.toast(t('preyHit'), 'good', 1200);
  },
  leave(m) {
    m.mem.marks.push(Math.round(clamp(1.05 - m.mem.gauge / 100, 0.25, 1) * 100) / 100);
    const { v } = m.prey;
    m.prey.release();
    v.reservedBy = m;
    v.setDriverVisible(false);
    v.throttle = v.steer = 0;
    v.brake = 1;
    v.handbrake = true;
  },
  goal: (m, s) => (!m.riding ? t('objIntoCar') : m.st.there ? t('objHeStopped') : m.st.d > 62 ? t('objPreyFar') : m.words(s.goal, s)),
  bars: (m) => [{ label: t('preyBar'), k: m.mem.gauge / 100 }],
  blips(m, s, list) {
    if (m.prey) list.push({ x: m.prey.v.x, z: m.prey.v.z, symbol: m.id, state: 'active', size: 9, edge: true });
    policeDots(m, list);
  },
  skip: (m) => m.mem.marks.push(0.9),
};

// ================================================================== the end of the road
/** Two police cars across the street. */
function block(m) {
  if (m.wall) return;
  m.wall = m.data.wall.map(([x, z, h]) => {
    const v = m.spawnCar('interceptor', x, z, h, { parked: true });
    v.lent = v.jackReported = true;
    v.reservedBy = m;
    v.frail = 0;
    v.siren = true;
    return v;
  });
}

/** The neighbours have come out to see it. */
function people(m) {
  gather(m, m.data.watchers);
}

const nab = {
  free: true,
  loose: true,
  onFoot: true,

  enter(m, s) {
    const { data, game: g } = m;
    block(m);
    people(m);
    const T = trackOf(data);
    const p = T.at(T.length - 2, P);
    const v = m.prey?.v || m.spawnCar(data.prey.model, p.x, p.z, p.h, { color: data.prey.color });
    v.reservedBy = m;
    m.wreck = v;
    const at = v.groundPoint(v.halfWidth + 0.7, 0.3, {});
    m.man = suspect(m, at.x, at.z, v.h);
    g.audio?.play('door', v.x, v.z);
    m.man.run(s.path);
    m.sys.speak(...s.flees);
    // Captain Rad and one of his people run after him too.
    const w = m.wall[0];
    m.captain = officer(m, w.groundPoint(-(w.halfWidth + 0.8), 0.4, {}), w.h, 'rad');
    officer(m, m.wall[1].groundPoint(m.wall[1].halfWidth + 0.8, 0.4, {}), m.wall[1].h);
    m.foes = [];
  },

  tick(m, s, dt) {
    const { man, st, game: g } = m;
    for (const e of m.escorts || []) (e.pilot || e).hold();
    if (!man.ok) return m.lose('failNotAlive');
    const d = dist(man.ch, g.player);
    st.d = d;
    st.chaseT = (st.chaseT || 0) - dt;
    if (st.chaseT <= 0 && man.act === 'run') {
      st.chaseT = 0.5;
      for (const o of m.law) if (o.fit && dist(o.ch, man.ch) > 5) o.walkTo(man.ch.x, man.ch.z, 4.3, 4);
    }
    st.far = d > 60 ? (st.far || 0) + dt : 0;
    if (st.far > 10) return m.lose('failShapourGone');
  },

  update(m, s, dt) {
    const { man, st, game: g } = m;
    const p = g.player;
    g.missionTarget = { x: man.ch.x, z: man.ch.z };
    if (man.act === 'run') {
      if (p.state === 'foot' && st.d < LAW.grab && man.ped.state === 'chaos') {
        man.giveUp();
        g.audio?.play('punch', man.ch.x, man.ch.z);
        g.camRig.shake(0.12);
        m.pop(t('gotHim'));
      }
      return false;
    }
    if (man.ped.state !== 'chaos') return false;
    if (!st.gave) {
      st.gave = m.stageT;
      m.sys.speak(...s.gives);
      m.captain.walkTo(man.ch.x, man.ch.z, 5, 1.3);
    }
    // The handcuffs: the captain, or (if the captain is held up) the player.
    st.wait = (st.wait || 0) + dt;
    const by = m.captain.ok && dist(m.captain.ch, man.ch) < 1.9;
    if (by) m.captain.look = man.ch;
    if (!by && st.wait < 9) return false;
    st.held = (st.held || 0) + dt;
    if (st.held < 1.1) return false;
    man.cuff();
    m.sys.speak(...s.cuffs);
    m.mem.marks.push(man.cornered ? 0.5 : Math.round(clamp(1.3 - st.gave / s.par, 0.5, 1) * 100) / 100);
    return true;
  },
  goal: (m, s) => (m.st.gave ? t('objCuffs') : m.game.player.inVehicle ? t('objOutAfterHim') : m.words(s.goal, s)),
  bars: () => [],
  blips(m, s, list) {
    if (m.man?.ped) list.push({ x: m.man.ch.x, z: m.man.ch.z, symbol: m.id, state: 'active', size: 9, edge: true });
    policeDots(m, list);
  },
  skip: (m) => m.mem.marks.push(0.9),
};

function suspect(m, x, z, h) {
  return new Suspect(m.game, 'shapour', x, z, h);
}

const lead = {
  free: true,
  loose: true,
  onFoot: true,

  enter(m) {
    const { game: g } = m;
    block(m);
    people(m);
    if (!m.man) {
      const p = g.player;
      m.man = suspect(m, p.x + 1.2, p.z + 1, p.ch.heading);
      m.man.act = 'cuffed';
    }
    if (!m.captain?.ok) m.captain = officer(m, { x: g.player.x - 1.5, z: g.player.z + 1 }, 0, 'rad');
    const w = m.wall[0];
    const c = Math.cos(w.h);
    const n = Math.sin(w.h);
    const lx = w.halfWidth + 0.6;
    const lz = -w.halfLength * 0.25;
    // (The rear door on the side the crowd is on.)
    const doors = [1, -1].map((k) => ({ x: w.x + k * lx * c + lz * n, z: w.z - k * lx * n + lz * c }));
    m.st.door = doors.sort((a, b) => dist(a, m.crowd[0].ch) - dist(b, m.crowd[0].ch))[0];
    m.target(m.st.door.x, m.st.door.z, 2.6, null, 'drop');
    m.aimed = null;
  },

  tick(m, s, dt) {
    const { man, st, captain, game: g } = m;
    for (const e of m.escorts || []) (e.pilot || e).hold();
    if (st.in) return;
    if (!man.ok) return m.lose('failNotAlive');
    st.walkT = (st.walkT || 0) - dt;
    if (st.walkT <= 0) {
      st.walkT = 0.4;
      // One on either side of him.
      const h = man.ch.heading;
      let k = 1;
      for (const o of [captain, ...m.law.filter((q) => q !== captain && dist(q.ch, man.ch) < 45)].slice(0, 2)) {
        if (o.fit) o.walkTo(man.ch.x + Math.cos(h) * k * 1.2, man.ch.z - Math.sin(h) * k * 1.2, 3.3, 0.5);
        k = -k;
      }
    }
    if (!st.said && dist(man.ch, m.crowd[0].ch) < 17) {
      st.said = true;
      m.sys.speak(...s.words);
      cheer(m);
    }
    const d = dist(man.ch, g.player);
    st.far = d > 25 ? (st.far || 0) + dt : 0;
    if (st.far > 12) m.lose('failShapourGone');
  },

  update(m, s, dt) {
    const { man, st, game: g } = m;
    if (st.in) {
      st.in += dt;
      return st.in > 1.6 && (st.in > 14 || !m.sys.talking);
    }
    if (dist(man.ch, st.door) < 3.4) man.to = st.door;
    if (!man.to || (dist(man.ch, st.door) > 0.8 && (st.last = (st.last || 0) + dt) < 5)) return false;
    // Into the back of the car.
    g.audio?.play('door', m.wall[0].x, m.wall[0].z);
    man.remove();
    m.man = null;
    m.clearTarget();
    st.in = 0.01;
    cheer(m);
    if (!st.said) (st.said = true), m.sys.speak(...s.words);
    return false;
  },
  goal: (m, s) => (m.st.in ? t('objItIsOver') : m.st.far > 1 ? t('objStayWithHim') : m.words(s.goal, s)),
  bars: () => [],
  blips(m, s, list) {
    if (m.man?.ped) list.push({ x: m.man.ch.x, z: m.man.ch.z, type: 'dot', color: '#ff8c2e', size: 7, edge: true });
  },
  skip() {},
};

export const LAW_STEPS = { sign, carry, crowd, column, raid, hunt, nab, lead };

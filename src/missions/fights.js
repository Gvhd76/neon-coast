import { FOES } from '../config/tuning.js';
import { t, num } from '../core/i18n.js';
import { clamp } from '../core/math.js';
import { sendRound } from '../ai/Tactics.js';
import { carAt, escape, trackOf } from './action.js';
import { Foe, newGang } from './Foe.js';
import { Boards } from './props.js';

// The stages with a fight in them (see steps.js for what a stage is made of):
//   defend    waves of men arrive by car and smash up a shop
//   pursuit   after Shapour's car, all the way to where he gets out
//   arena     everybody at one place, with or without the boss
//   flee      like escape, in whatever car the player came with

const P = { x: 0, z: 0, h: 0 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export const looks = (g, i) => g.chaos.crookLooks[i % g.chaos.crookLooks.length];

/** Those of them who can still fight. */
export const left = (m) => (m.foes || []).filter((f) => f.fighting);

/** Who goes in from the front and who comes round the side, every now and then. */
function plan(m, dt) {
  m.planT = (m.planT || 0) - dt;
  if (m.planT > 0) return;
  m.planT = 1;
  const { game: g } = m;
  const L = left(m).filter((f) => f.hunting && !f.gun);
  for (const f of sendRound(g.player, L, g.peds.clock, ...FOES.flank)) g.talk?.say('gangFlank', f.ch);
}

/** Something to fight with, for whoever has nothing; enough rounds for whoever has. */
export function arm(m) {
  const { lend } = m.data;
  const c = m.game.combat;
  if (!lend) return;
  if (lend.rounds) {
    if (!c.hasGuns()) c.give(lend.weapon, lend.rounds), c.select(lend.weapon);
    else if (c.armed() && c.owned.has(lend.weapon) && c.total(lend.weapon) < lend.rounds) c.addAmmo(lend.weapon, lend.rounds - c.total(lend.weapon));
  } else {
    if (!c.owned.has(lend.weapon)) c.give(lend.weapon);
    if (c.cur === 'fist') c.select(lend.weapon);
  }
}

export const foeDots = (m, list) => {
  for (const f of m.foes || []) if (f.fighting) list.push(f.boss ? { x: f.ch.x, z: f.ch.z, symbol: 'event', state: 'active', size: 9, edge: true } : { x: f.ch.x, z: f.ch.z, type: 'diamond', color: '#ff3b4f', size: 6, edge: true });
};

// ================================================================== the shop
const defend = {
  free: true,
  loose: true,
  onFoot: true,

  enter(m, s) {
    const { data, game: g, mem } = m;
    const { shop } = data;
    if (!m.boards) m.props.push((m.boards = new Boards(g.scene, shop)));
    // Between two waves: the shutters are mended and there is something to eat.
    if (s.mend) {
      mem.gauge = Math.min(100, mem.gauge + s.mend);
      g.player.heal(s.heal);
      g.audio?.play('repair', data.shop.x, data.shop.z);
    }
    m.boards.set(mem.gauge / 100);
    arm(m);
    m.gang = newGang();
    m.foes = [];
    m.vans = m.vans || [];
    Object.assign(m.st, { cars: s.cars.map((c) => ({ ...c })), away: 0, came: 0 });
  },

  /** A blow against the front. */
  hit1(m, foe) {
    const { game: g, mem, data } = m;
    const { x, z } = foe.ch;
    const G = data.gauge;
    mem.gauge = Math.max(0, mem.gauge - (foe.weapon === 'bat' ? G.bat : G.fist) * (foe.boss ? 1.6 : 1));
    m.boards.set(mem.gauge / 100);
    g.fx?.burst(Math.random() < 0.5 ? 'glass' : 'dust', x - data.shop.nx * 0.7, 1.4, z - data.shop.nz * 0.7, 5);
    g.audio?.play('metal', x, z, 0.5);
    if (mem.gauge <= 0) m.lose('failShop');
  },

  tick(m, s, dt) {
    const { st, data, game: g } = m;
    const { shop } = data;
    for (const c of st.cars) {
      if (c.done) continue;
      if (!c.pilot) {
        if (m.stageT < c.after) continue;
        const T = trackOf(data, c.way);
        for (const from of [0, 12, 24, 36]) {
          const p = T.at(from, P);
          if ((g.isVisible(p.x, 1, p.z, 3) && dist(p, g.player) < 80) || !g.vehicles.isClear(p.x, p.z, 6)) continue;
          c.pilot = carAt(m, T, from, 0, c, { lat: 7, brake: 7, top: 15 });
          c.pilot.v.frail = 0.4;
          c.t = 0;
          m.vans.push(c.pilot);
          if (!st.came++ && s.come) m.sys.speak(...s.come);
          break;
        }
        // (No room out of sight: they come on foot in the end.)
        if (!c.pilot && m.stageT > c.after + 6) defend.unload(m, c, null);
        continue;
      }
      c.t += dt;
      const { pilot: p } = c;
      p.drive(dt, { max: Math.sqrt(2 * 3.5 * Math.max(0, p.left - 1)) });
      if ((p.left < 3 && p.v.speed < 0.7) || c.t > 22 || !p.ok || (c.t > 5 && p.v.speed < 0.3 && dist(p.v, shop) < 30)) defend.unload(m, c, p);
    }
    // The cars of the last lot are gone when nobody looks.
    m.vans = m.vans.filter((k) => {
      if (st.cars.some((c) => c.pilot === k) || (k.v.active && g.isVisible(k.v.x, 1, k.v.z, 3)) || k.v === g.player.vehicle) return true;
      if (m.ownCars.includes(k.v)) m.ownCars.splice(m.ownCars.indexOf(k.v), 1);
      if (k.v.active) g.vehicles.remove(k.v);
      return false;
    });
    plan(m, dt);
    // The shop is not to be left alone.
    st.away = dist(g.player, shop) > data.shop.stay ? st.away + dt : 0;
    if (st.away > 10) m.lose('failShopLeft');
  },

  unload(m, c, pilot) {
    const { game: g, data } = m;
    const { shop } = data;
    c.done = true;
    let v = null;
    if (pilot) {
      v = pilot.v;
      pilot.release();
      v.reservedBy = m;
      v.setDriverVisible(false);
      v.throttle = v.steer = 0;
      v.brake = 1;
      v.handbrake = true;
      g.audio?.play('door', v.x, v.z);
    }
    c.men.forEach((o, i) => {
      let at;
      if (v) {
        const k = v.halfWidth + 0.7;
        at = v.groundPoint(i % 2 ? k : -k, 0.9 - Math.floor(i / 2) * 1.5, {});
      } else at = { x: shop.x + shop.nx * 6 - shop.nz * (40 + i * 1.2), z: shop.z + shop.nz * 6 + shop.nx * (40 + i * 1.2) };
      // Everybody has a stretch of the front to themselves.
      const n = m.foes.length;
      const u = ((((n * 2) % 5) - 2) / 2) * (shop.w / 2 - 1.4);
      const foe = new Foe(g, m.gang, o.who ? o.who : looks(g, n), at.x, at.z, Math.atan2(shop.x - at.x, shop.z - at.z), {
        ...o,
        shop: { x: shop.x - shop.nz * u, z: shop.z + shop.nx * u, nx: shop.nx, nz: shop.nz, hit: (f) => !m.over && defend.hit1(m, f) },
      });
      foe.rank = n;
      m.foes.push(foe);
    });
  },

  update(m, s) {
    const { st, data } = m;
    m.game.missionTarget = null;
    if (m.stageT < 1 || st.cars.some((c) => !c.done) || left(m).length) return false;
    // A short breath before the next ones.
    st.calm = (st.calm || 0) + 1 / 60;
    if (st.calm < 1.6) return false;
    m.mem.marks.push(m.mem.gauge / 100);
    if (s.done) m.pop(t('waveDone'));
    return !!data;
  },
  goal(m, s) {
    const { st } = m;
    if (st.away > 0) return t('objBackToShop');
    const n = left(m).length;
    return n ? t('objFightOff', { n: num(n) }) : m.words(s.goal, s);
  },
  bars: (m) => [{ label: t('shopBar'), k: m.mem.gauge / 100 }],
  blips(m, s, list) {
    const { shop } = m.data;
    list.push({ x: shop.x, z: shop.z, symbol: m.id, state: 'active', size: 9, edge: true });
    foeDots(m, list);
    for (const c of m.st.cars || []) if (c.pilot && !c.done) list.push({ x: c.pilot.v.x, z: c.pilot.v.z, type: 'diamond', color: '#ff3b4f', size: 8, edge: true });
  },
  skip: (m) => m.mem.marks.push(0.9),
};

// ================================================================== after him
const pursuit = {
  spot: (data, s) => ({ ...trackOf(data).at(Math.max(2, s.from - data.prey.lead)) }),

  prepare(m, s) {
    if (m.prey) return;
    const { prey } = m.data;
    m.prey = carAt(m, trackOf(m.data), s.from, 0, prey, { lat: prey.lat, brake: 7, top: prey.fast, press: 2 });
    m.prey.v.frail = 0.1;
  },

  enter(m, s) {
    pursuit.prepare(m, s);
    m.mem.gauge = Math.max(m.mem.gauge, 80);
    m.hunters = [];
    m.st.wait = s.hunters?.after ?? 1e9;
    m.st.slow = 0;
  },

  tick(m, s, dt) {
    const { prey: p, st, data, mem, game: g } = m;
    const S = data.prey;
    const G = data.gauge;
    if (!p.ok) return m.lose('failShapourGone');
    const d = dist(p.v, g.player);
    st.d = d;
    st.slow -= dt;
    // Faster with somebody on his tail; a knock costs him some of it.
    const k = clamp((d - 15) / 55, 0, 1);
    p.drive(dt, { max: Math.min((S.fast + (S.slow - S.fast) * k) * (st.slow > 0 ? 0.7 : 1), Math.sqrt(2 * 5 * Math.max(0, p.left - 1.5))) });
    if (d > G.lost) mem.gauge -= G.gone * dt;
    else if (d > G.far) mem.gauge -= G.away * dt;
    else if (d < G.far * 0.6) mem.gauge = Math.min(100, mem.gauge + G.heal * dt);
    st.low = Math.min(st.low ?? 100, mem.gauge);
    if (mem.gauge <= 0) return m.lose('failShapourGone');
    if (s.hunters) escape.tick(m, s, dt);
  },

  update(m) {
    const { prey: p, st, game: g } = m;
    g.missionTarget = { x: p.v.x, z: p.v.z };
    if (p.left > 3.5 || p.v.speed > 0.8) return false;
    st.there = true;
    return dist(p.v, g.player) < 45;
  },
  hit(m, s, speed, e) {
    if (e.other === m.prey.v && !(m.hitT > 0)) {
      m.hitT = 0.8;
      m.st.slow = 1.6;
      m.mem.gauge = Math.min(100, m.mem.gauge + 6);
      m.game.hud.toast(t('preyHit'), 'good', 1200);
    }
    const h = m.hunters?.find((k) => k.v === e.other);
    if (h && h.rest <= 0) {
      h.hits++;
      h.hit();
    }
  },
  leave(m) {
    m.mem.marks.push(clamp((m.st.low ?? 100) / 100, 0, 1));
    const { v } = m.prey;
    m.prey.release();
    v.reservedBy = m;
    v.setDriverVisible(false);
    v.throttle = v.steer = 0;
    v.brake = 1;
    v.handbrake = true;
    m.game.audio?.play('door', v.x, v.z);
    for (const h of m.hunters) if (!h.done) (h.mode = 'off'), h.release(), h.v.setDriverVisible(false), (h.v.brake = 1), (h.v.handbrake = true);
  },
  goal: (m, s) => (m.st.there ? t('objHeStopped') : m.st.d > m.data.gauge.far ? t('objPreyFar') : m.words(s.goal, s)),
  bars: (m) => [{ label: t('trailBar'), k: m.mem.gauge / 100 }],
  blips(m, s, list) {
    if (m.prey) list.push({ x: m.prey.v.x, z: m.prey.v.z, symbol: m.id, state: 'active', size: 9, edge: true });
    for (const h of m.hunters || []) if (h.mode !== 'off' && !h.done) list.push({ x: h.v.x, z: h.v.z, type: 'diamond', color: '#ff3b4f', size: 7, edge: true });
  },
  skip: (m) => m.mem.marks.push(0.9),
};

// ================================================================== the square
export const arena = {
  free: true,
  loose: true,
  onFoot: true,

  enter(m, s) {
    const { data } = m;
    arm(m);
    m.ride.frail = 0; // (it has to take the player away again)
    if (!m.yard) {
      m.yard = data.yard.map(([x, z, h, model, color]) => m.spawnCar(model, x, z, h, { color }));
      if (!m.prey) {
        const T = trackOf(data);
        const p = T.at(T.length, P);
        m.yard.push(m.spawnCar(data.prey.model, p.x, p.z, p.h, { color: data.prey.color }));
      }
      for (const v of m.yard) v.reservedBy = m;
    }
    m.gang = newGang();
    m.foes = [];
    if (s.heal) m.game.player.heal(s.heal);
    arena.bring(m, s.men);
  },

  bring(m, men) {
    const { game: g } = m;
    for (const o of men) {
      const [x, z] = o.at;
      const f = new Foe(g, m.gang, o.who || looks(g, m.foes.length), x, z, Math.atan2(g.player.x - x, g.player.z - z), { ...o, home: { x: m.data.centre[0], z: m.data.centre[1] - 8 } });
      m.foes.push(f);
      if (o.boss) m.boss = f;
    }
  },

  tick(m, s, dt) {
    const { st, game: g } = m;
    plan(m, dt);
    const b = s.men.some((o) => o.boss) ? m.boss : null;
    if (b && !st.called && b.health < 0.55 && s.help) {
      // The boss is in trouble: he calls for the rest of them.
      st.called = true;
      m.sys.speak(...s.help.say);
      arena.bring(m, s.help.men);
    }
    const [x, z] = m.data.centre;
    const away = Math.hypot(g.player.x - x, g.player.z - z);
    st.away = away > m.data.stay ? (st.away || 0) + dt : 0;
    if (st.away > 14) m.lose('failShapourGone');
  },

  update(m, s, dt) {
    const { st, game: g } = m;
    const b = s.men.some((o) => o.boss) ? m.boss : null;
    const p = g.player;
    if (b?.yielded || (b && !b.ok)) {
      // He has given up: go and take what he carries.
      if (!b.ok) return arena.over(m, s);
      g.missionTarget = { x: b.ch.x, z: b.ch.z };
      if (!st.gave) {
        st.gave = true;
        for (const f of m.foes) if (f !== b && f.fighting) f.quit();
        m.sys.speak(...s.gives);
      }
      if (dist(p, b.ch) > 2.4 || p.state !== 'foot') return false;
      st.held = (st.held || 0) + dt;
      return st.held > 0.6 && arena.over(m, s);
    }
    if (b) return false;
    g.missionTarget = null;
    if (left(m).length) return false;
    st.calm = (st.calm || 0) + dt;
    return st.calm > 1.2 && arena.over(m, s);
  },

  /** The quicker, the better. */
  over(m, s) {
    m.mem.marks.push(Math.round(clamp(1.25 - m.stageT / s.par, 0.1, 1) * 100) / 100);
    return true;
  },
  leave(m) {
    m.ride.frail = 1;
  },
  goal(m, s) {
    const { st } = m;
    if (st.away > 0) return t('objBackToSquare');
    if (st.gave) return t('objTakeHim');
    const n = left(m).length;
    if (m.game.player.inVehicle) return t('objOutAndFight');
    return m.boss?.fighting ? m.words(s.goal, s) : n ? t('objFightOff', { n: num(n) }) : m.words(s.goal, s);
  },
  bars: (m) => (m.boss?.fighting ? [{ label: t('bossBar'), k: clamp((m.boss.ped.health - m.boss.spare) / (m.boss.hp - m.boss.spare), 0, 1) }] : []),
  blips(m, s, list) {
    list.push({ x: m.data.centre[0], z: m.data.centre[1], symbol: m.id, state: 'active', size: 9, edge: true });
    foeDots(m, list);
  },
  skip: (m) => m.mem.marks.push(0.9),
};

/** Away from there, with the rest of them behind. */
export const flee = {
  ...escape,
  keeps: undefined,
  spot: undefined,
  enter(m, s) {
    m.mem.gauge = 100;
    escape.enter(m, s);
  },
};

export const FIGHT_STEPS = { defend, pursuit, arena, flee };

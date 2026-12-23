import { t, num } from '../core/i18n.js';
import { clamp } from '../core/math.js';
import { inView } from '../ai/Mind.js';
import { segmentVsObb } from '../physics/Collision.js';
import { carAt, trackOf } from './action.js';

// Following somebody who must not notice (see steps.js for what a stage is made of):
//   follow   by car, behind their car
//   shadow   on foot, along a path with places where they look round
//   listen   near enough to hear two people talk, without being seen
// m.mem.gauge is how well hidden the player still is: 100 at first, at 0 the game is up.
//   onFoot   the stage begins on foot at `s.foot` [x, z, h] when it is played from a save point

const P = { x: 0, z: 0, h: 0 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Something has been seen or heard. */
function notice(m, n) {
  const { mem } = m;
  mem.gauge = Math.max(0, mem.gauge - n);
  m.st.risk = 0.6;
  if (mem.gauge <= 0) m.lose('failSeen');
}

/** Nothing suspicious: it is slowly forgotten. The lowest point counts for the stars. */
function rest(m, dt) {
  const { mem, st } = m;
  st.risk = Math.max(0, (st.risk || 0) - dt);
  st.low = Math.min(st.low ?? 100, mem.gauge);
  if (!st.risk) mem.gauge = Math.min(100, mem.gauge + m.data.gauge.calm * dt);
}

const mark = (m) => m.mem.marks.push(Math.round(m.st.low ?? 100) / 100);

/** Is there a car standing or driving between two points? */
function carBetween(g, x0, z0, x1, z1, a, b) {
  for (const v of g.vehicles.list) {
    if (!v.active || v === a || v === b || v.bike) continue;
    if (Math.abs(v.x - (x0 + x1) / 2) > Math.abs(x1 - x0) / 2 + 4 || Math.abs(v.z - (z0 + z1) / 2) > Math.abs(z1 - z0) / 2 + 4) continue;
    if (segmentVsObb(x0, z0, x1 - x0, z1 - z0, v.box) < 1) return true;
  }
  return false;
}

const distance = (m, d) => m.game.hud.setMissionExtra(`${t('gap')} ${num(Math.round(d))} ${t('metres')}`);

// ================================================================== by car
const follow = {
  spot: (data, s) => ({ ...trackOf(data).at(Math.max(2, s.from - data.suspect.lead)) }),

  prepare(m, s) {
    if (m.prey) return;
    const { suspect } = m.data;
    m.prey = carAt(m, trackOf(m.data), s.from, 0, suspect, { lat: 4.5, brake: 5, top: suspect.top, polite: true });
    m.prey.v.frail = 0;
  },

  enter(m, s) {
    follow.prepare(m, s);
    m.mem.gauge = 100;
    Object.assign(m.st, { halts: (s.halts || []).slice(), hold: 1.5, look: 0, warn: 0, next: s.glance[0], gone: 0, seeT: 0 });
  },

  tick(m, s, dt) {
    const { prey: p, st, data, game: g } = m;
    const G = data.gauge;
    const { v } = p;
    if (!p.ok) return m.lose('failSeen');
    // Now and then he stops for a moment.
    st.hold -= dt;
    if (st.halts.length && p.s > st.halts[0] - v.speed ** 2 / 8 - 1) {
      st.halts.shift();
      st.hold = s.wait;
    }
    p.drive(dt, { max: st.hold > 0 ? 0 : Math.min(data.suspect.top, Math.sqrt(2 * 2.2 * Math.max(0, s.to - p.s))) });
    // And looks into his mirror: a moment's warning, then he takes his time.
    if (st.look > 0) st.look -= dt;
    else if (st.warn > 0) {
      if ((st.warn -= dt) <= 0) st.look = s.looks;
    } else if ((st.next -= dt) <= 0) {
      st.next = s.glance[0] + Math.random() * (s.glance[1] - s.glance[0]);
      st.warn = 1.5;
      g.audio?.play('ui');
    }
    const me = g.player.driving || g.player;
    const d = dist(v, me);
    st.d = d;
    st.gone = d > data.suspect.lost ? st.gone + dt : 0;
    if (st.gone > 7) return m.lose('failTailLost');
    // What he can see: a cone behind the car, longer while he looks; less with a car in between.
    const reach = st.look > 0 ? G.mirror : G.close;
    const behind = inView(v.x, v.z, v.h + Math.PI, me.x, me.z, { range: reach, near: 5, cos: 0.72 });
    const ahead = inView(v.x, v.z, v.h, me.x, me.z, { range: 24, near: 0, cos: 0.5 });
    if (behind || ahead) {
      st.seeT -= dt;
      if (st.seeT <= 0) {
        st.seeT = 0.2;
        const k = (v.halfLength + 0.6) * (behind ? -1 : 1);
        st.hid = carBetween(g, v.x + Math.sin(v.h) * k, v.z + Math.cos(v.h) * k, me.x, me.z, v, me);
      }
      notice(m, G.seen * (1.25 - d / reach) * (st.hid ? 0.25 : 1) * (ahead ? 0.6 : 1) * dt);
    }
    if (m.over) return;
    if (me.horn && d < 30) notice(m, 22 * dt);
    if (!m.over) rest(m, dt);
    distance(m, d);
  },

  update(m, s) {
    const { prey: p, game: g } = m;
    g.missionTarget = { x: p.v.x, z: p.v.z };
    return p.s >= s.to - 2.5 && p.v.speed < 0.6;
  },
  hit(m, s, speed, e) {
    if (e.other === m.prey?.v) notice(m, 25 + speed * 8);
  },
  leave(m) {
    mark(m);
    m.game.hud.setMissionExtra('');
  },
  goal: (m, s) => (m.st.look > 0 || m.st.warn > 0 ? t('objMirror') : m.st.d > m.data.suspect.lost * 0.72 ? t('objTailFar') : m.st.risk ? t('objTailNear') : m.words(s.goal, s)),
  bars: (m) => [{ label: t('hidden'), k: m.mem.gauge / 100 }],
  blips(m, s, list) {
    if (m.prey) list.push({ x: m.prey.v.x, z: m.prey.v.z, symbol: m.id, state: 'active', size: 9, edge: true });
  },
  skip: (m) => m.mem.marks.push(0.9),
};

// ================================================================== on foot
/** How much of the player somebody notices: called for each of the people who must not. */
function watch(m, a, reach, dt, share = 1) {
  const { st, game: g } = m;
  const pl = g.player;
  const ch = a.ch;
  const d = dist(ch, pl);
  const riding = pl.inVehicle;
  if (inView(ch.x, ch.z, ch.heading, pl.x, pl.z, { range: riding ? reach * 1.4 : reach, near: 2.2, cos: 0.42 })) {
    a.seeT = (a.seeT || 0) - dt;
    if (a.seeT <= 0) {
      a.seeT = 0.15;
      a.sees = g.combat.clearShot(ch.x, ch.y + 1.6, ch.z, pl.x, (riding ? pl.vehicle.y : pl.ch.y) + 1.05, pl.z, riding ? pl.vehicle : null);
    }
    if (a.sees) {
      // Somebody who just stands there, some way off, is any passer-by.
      const still = !riding && pl.ch.horizontalSpeed < 0.4 && d > 9;
      notice(m, m.data.gauge.seen * 1.5 * (1.3 - d / reach) * (still ? 0.3 : 1) * (d < 6 ? 1.8 : 1) * share * dt);
    }
  }
  if (!m.over && !riding && d < 8 && pl.ch.horizontalSpeed > 3.6) notice(m, 20 * dt); // running feet
  return d;
}

/** His car waits where he got out of it. */
function parked(m) {
  if (m.prey) {
    const { v } = m.prey;
    if (v.ai === m.prey) {
      m.prey.release();
      v.reservedBy = m;
      v.setDriverVisible(false);
      v.throttle = v.steer = 0;
      v.brake = 1;
      v.handbrake = true;
      m.game.audio?.play('door', v.x, v.z);
    }
    return;
  }
  const s = m.data.stages.find((k) => k.do === 'follow');
  const { suspect } = m.data;
  const p = trackOf(m.data).at(s.to, P);
  const v = m.spawnCar(suspect.model, p.x, p.z, p.h, { color: suspect.color });
  v.reservedBy = m;
}

const shadow = {
  free: true,
  loose: true,
  onFoot: true,

  enter(m, s) {
    parked(m);
    const [x, z] = s.path[0];
    const [nx, nz] = s.path[1];
    m.mem.gauge = 100;
    const a = (m.st.actor = m.actor(s.who, x, z, Math.atan2(nx - x, nz - z)));
    a.ped.extra = true;
    Object.assign(m.st, { k: 0, gone: 0, stuck: 0, look: 0, warn: 0, off: false });
  },

  go(m, s) {
    const { st } = m;
    const a = st.actor;
    const [x, z] = s.path[st.k + 1];
    st.off = true;
    a.look = null;
    a.walkTo(x, z, s.speed, 0.6, () => {
      st.k++;
      st.stuck = 0;
      if (st.k >= s.path.length - 1) st.done = true;
      else if (s.path[st.k][2]) st.warn = 1.1;
      else shadow.go(m, s);
    });
  },

  tick(m, s, dt) {
    const { st, game: g, data } = m;
    const a = st.actor;
    if (!a.ok || a.hurt) return m.lose('failSeen');
    const ch = a.ch;
    if (!st.off) {
      // He locks the car and takes his time until somebody could follow.
      if ((g.player.state === 'foot' && m.stageT > 2.5 && dist(ch, g.player) < 60) || m.stageT > 14) shadow.go(m, s);
    } else if (st.warn > 0) {
      if (st.warn > 1) g.talk?.say('spyLook', ch, true);
      if ((st.warn -= dt) <= 0) {
        const [x, z] = s.path[st.k - 1];
        a.look = { x, z };
        st.look = s.looks;
      }
    } else if (st.look > 0) {
      if ((st.look -= dt) <= 0) shadow.go(m, s);
    } else if (!st.done) {
      // (Held up by something in the way: on from the next point, when nobody looks.)
      st.stuck = ch.horizontalSpeed < 0.3 ? st.stuck + dt : Math.max(0, st.stuck - dt);
      if (st.stuck > 5 && !g.isVisible(ch.x, 1, ch.z, 1)) {
        const [x, z] = s.path[st.k + 1];
        ch.teleport(x, z, ch.heading);
        st.stuck = 0;
      }
    }
    const d = watch(m, a, st.look > 0 ? s.sees[1] : s.sees[0], dt);
    if (m.over) return;
    st.d = d;
    st.gone = st.off && d > s.lost ? st.gone + dt : 0;
    if (st.gone > 7) return m.lose('failTailLost');
    rest(m, dt);
    distance(m, d);
  },

  update(m) {
    const { st, game: g } = m;
    g.missionTarget = { x: st.actor.ch.x, z: st.actor.ch.z };
    return !!st.done;
  },
  leave(m) {
    mark(m);
    m.game.hud.setMissionExtra('');
    m.man = m.st.actor; // (he stays for the talk)
    m.st.actor = null;
  },
  goal(m, s) {
    const { st } = m;
    if (m.game.player.inVehicle) return t('objOnFoot');
    if (st.warn > 0 || st.look > 0) return t('objHide');
    if (st.d > s.lost * 0.72) return t('objTailFar');
    return st.risk ? t('objTailNear') : m.words(s.goal, s);
  },
  bars: (m) => [{ label: t('hidden'), k: m.mem.gauge / 100 }],
  blips(m, s, list) {
    if (m.st.actor?.ped) list.push({ x: m.st.actor.ch.x, z: m.st.actor.ch.z, symbol: m.id, state: 'active', size: 9, edge: true });
  },
  skip: (m) => m.mem.marks.push(0.9),
};

/** Two people talking: near enough to hear every word, and out of their sight. */
const listen = {
  free: true,
  loose: true,
  onFoot: true,

  enter(m, s) {
    const { st } = m;
    const [a, b] = s.at2;
    m.mem.gauge = Math.max(60, m.mem.gauge);
    st.men = [m.man || m.actor(s.who, a[0], a[1], 0), m.actor(s.with, b[0], b[1], 0)];
    m.man = null;
    m.cast.push(...st.men);
    st.men[0].walkTo(a[0], a[1], 1.4, 0.4);
    st.men.forEach((k, i) => {
      k.ped.extra = true;
      k.gesture = 'talk';
      k.look = { x: s.at2[1 - i][0], z: s.at2[1 - i][1] };
    });
    Object.assign(st, { heard: 0, line: 0, next: s.glance[0], look: 0, warn: 0, who: 0 });
  },

  tick(m, s, dt) {
    const { st, game: g } = m;
    if (st.men.some((k) => !k.ok || k.hurt)) return m.lose('failSeen');
    // One of the two looks about from time to time.
    if (st.look > 0) {
      if ((st.look -= dt) <= 0) {
        const k = st.men[st.who];
        const o = s.at2[1 - st.who];
        k.look = { x: o[0], z: o[1] };
        k.gesture = 'talk';
        st.who = 1 - st.who;
      }
    } else if (st.warn > 0) {
      if ((st.warn -= dt) <= 0) {
        const k = st.men[st.who];
        const o = s.at2[1 - st.who];
        k.look = { x: k.ch.x * 2 - o[0], z: k.ch.z * 2 - o[1] };
        k.gesture = null;
        st.look = s.looks;
      }
    } else if ((st.next -= dt) <= 0) {
      st.next = s.glance[0] + Math.random() * (s.glance[1] - s.glance[0]);
      st.warn = 1.1;
      g.talk?.say('spyLook', st.men[st.who].ch, true);
    }
    let d = 99;
    for (const k of st.men) {
      d = Math.min(d, watch(m, k, s.sees, dt, 0.7));
      if (m.over) return;
    }
    rest(m, dt);
    st.d = d;
    st.near = d < s.hears;
    if (d > 70) return m.lose('failTailLost');
    if (!st.near) return;
    st.heard += dt;
    if (st.line < s.words.length && st.heard > (st.line * s.need) / s.words.length + 0.5 && !m.sys.talking) m.sys.speak(s.words[st.line++]);
  },

  update(m, s) {
    const { st, game: g } = m;
    g.missionTarget = { x: st.men[0].ch.x, z: st.men[0].ch.z };
    return st.heard >= s.need && st.line >= s.words.length && !m.sys.talking;
  },
  leave(m, s) {
    mark(m);
    m.pop(t('heardAll'));
    m.st.men.forEach((k, i) => {
      k.gesture = null;
      const [x, z] = s.away[i];
      k.walkTo(x, z, 1.8, 0.8);
      k.byeT = 12;
      m.leaving.push(k);
    });
  },
  goal: (m, s) => (m.st.warn > 0 || m.st.look > 0 ? t('objHide') : m.st.near ? t('objHear') : m.words(s.goal, s)),
  bars: (m, s) => [{ label: t('hidden'), k: m.mem.gauge / 100 }, { label: t('heard'), k: clamp(m.st.heard / s.need, 0, 1) }],
  blips(m, s, list) {
    for (const k of m.st.men || []) if (k.ped) list.push({ x: k.ch.x, z: k.ch.z, type: 'diamond', color: '#ff3b4f', size: 7, edge: true });
  },
  skip: (m) => m.mem.marks.push(0.9),
};

export const STEALTH_STEPS = { follow, shadow, listen };

import { GIGS, STORY } from '../config/tuning.js';
import { t, num } from '../core/i18n.js';
import { Actor } from './Actor.js';
import { routeLength, standSpot } from './stops.js';
import { ACTION_STEPS } from './action.js';
import { STEALTH_STEPS } from './stealth.js';
import { FIGHT_STEPS } from './fights.js';
import { LAW_STEPS } from './law.js';

// The kinds of stages a mission can be made of (`do:` in the data files). Each has
//   enter(m, s)       the stage begins
//   tick(m, s, dt)    every step, wherever the player is
//   update(m, s, dt)  every step while the player is in (or on) the mission's vehicle; true = done
//   leave(m, s)       it is over
//   skip(m, s)        pretend it was done well (starting from a later stage in the test menu)
//   goal(m, s)        the line at the top, when it is not simply s.goal
//   free              the player may be on foot
// `m` is the StoryMission, m.st what this stage needs only for itself, m.mem what a save point keeps.

const R = 6.5;

const near = (m, stop, r = R) => Math.hypot(m.ride.x - stop.x, m.ride.z - stop.z) < r;
const standing = (m) => m.ride.speed < STORY.stopSpeed;

/** Drive to a stop at the kerb. */
function headFor(m, s) {
  const stop = m.stop(s.at);
  m.st.stop = stop;
  m.aim(stop, R);
  if (m.data.pace) m.setClock(stop);
}

/** Whoever waits at a stop appears when the player gets near. */
function waiting(m, st, who, stop, gesture) {
  if (st.actor || Math.hypot(m.ride.x - stop.x, m.ride.z - stop.z) > 70) return;
  const at = standSpot(m.game, stop);
  st.actor = m.actor(who, at.x, at.z, stop.h - Math.PI / 2);
  st.actor.gesture = gesture;
  st.actor.look = m.ride;
}

/**
 * Which of the orders to take next: the first of the round that keeps the food warmest (and none
 * of it cold), at an ordinary speed. From where the player is; the ways between are measured once.
 */
export function nextOrder(m, s) {
  const left = m.mem.heat.map((h, i) => (h >= 0 ? i : -1)).filter((i) => i >= 0);
  const len = (m.st.len ||= {});
  const way = (a, b) => (len[`${a} ${b}`] ??= routeLength(m.game.world.roads, ...s.stops[a].at, ...s.stops[b].at));
  const first = left.map((i) => m.away(m.st.stops[i].stop));
  let best = -Infinity;
  let pick = left[0];
  const go = (rest, at, t, cold, sum, head) => {
    if (!rest.length) {
      const score = sum - cold * 100;
      if (score > best) [best, pick] = [score, head];
      return;
    }
    for (const i of rest) {
      const t2 = t + (at < 0 ? first[left.indexOf(i)] : way(at, i)) / 11 + 4;
      const warm = m.mem.heat[i] / 100 - t2 / s.stops[i].keep;
      go(rest.filter((k) => k !== i), i, t2, cold + (warm < 0.05 ? 1 : 0), sum + warm, head ?? i);
    }
  };
  go(left, -1, 0, 0, 0, null);
  return pick;
}

export const STEPS = {
  /** Get in (or on) the vehicle of the mission. */
  board: {
    free: true, // on foot is fine here
    enter() {},
    update: (m) => m.riding,
    skip() {},
  },

  /** Between two orders of the phone (GigMission). */
  rest: {
    free: true,
    enter(m) {
      m.game.missionTarget = null;
    },
    update: (m) => m.stageT > GIGS.rest,
    goal: () => t('gigRest'),
    skip() {},
  },

  /** Drive somewhere and stop. */
  drive: {
    enter: headFor,
    update(m, s, dt) {
      const st = m.st;
      if (!near(m, st.stop)) return false;
      if (!standing(m)) return m.hint('objStopHere');
      st.held = (st.held || 0) + dt;
      return st.held > (s.hold || 0.3);
    },
    skip() {},
  },

  /** A passenger waits at the kerb: stop, and they get in. */
  pickup: {
    enter(m, s) {
      headFor(m, s);
      m.mem.gauge = 100;
    },
    update(m, s, dt) {
      const st = m.st;
      waiting(m, st, s.who, st.stop, 'wave');
      const a = st.actor;
      if (!a) return false;
      if (!a.ok) return m.lose('failPassenger');
      if (a.seated) {
        m.passenger = a;
        st.actor = null; // stays with the mission now
        return true;
      }
      if (a.act === 'in') return m.hint('objGettingIn');
      if (a.act === 'board') {
        if (!near(m, st.stop, R + 6)) {
          // Drove off again: back to the kerb.
          a.walkTo(a.home.x, a.home.z, 1.6);
          return false;
        }
        return m.hint('objGettingIn');
      }
      if (!near(m, st.stop)) return false;
      if (!standing(m)) return m.hint('objStopHere');
      if (a.act === 'stand') a.board(m.ride);
      return false;
    },
    leave(m) {
      m.clock = null;
    },
    skip(m, s) {
      m.mem.gauge = 100;
      m.mem.rider = s.who;
    },
  },

  /** Take the passenger who is in the car to where they are going. */
  drop: {
    enter(m, s) {
      headFor(m, s);
      if (!m.passenger && m.mem.rider) m.seatPassenger(m.mem.rider);
    },
    update(m, s) {
      const st = m.st;
      const a = m.passenger;
      if (st.out) return st.done;
      if (!near(m, st.stop)) return false;
      if (!standing(m)) return m.hint('objStopHere');
      st.out = true;
      m.clock = null;
      m.mem.marks.push(Math.round(m.mem.gauge) / 100);
      m.mem.rider = null;
      m.passenger = null;
      m.pop(`${t('fareTip')} ${num(m.mem.gauge)}٪`);
      m.leaving.push(a);
      a.alight(() => {
        st.done = true;
        const to = standSpot(m.game, st.stop);
        a.walkTo(to.x + st.stop.rx * 1.2, to.z + st.stop.rz * 1.2, 1.4, 0.6, () => a.letGo());
      });
      return false;
    },
    skip(m) {
      m.mem.marks.push(1);
      m.mem.rider = null;
    },
  },

  /** Several stops, in whatever order the player likes; what is carried cools on the way. */
  visit: {
    enter(m, s) {
      const mem = m.mem;
      if (!mem.heat) mem.heat = s.stops.map(() => 100);
      m.st.stops = s.stops.map((o) => ({ o, stop: m.stop(o.at), actor: null }));
      m.st.held = 0;
      const left = STEPS.visit.left(m);
      if (!m.mem.marks.length || !left.includes(mem.pick)) mem.pick = nextOrder(m, s);
      m.aimAll();
    },
    left: (m) => m.mem.heat.map((h, i) => (h >= 0 ? i : -1)).filter((i) => i >= 0),
    /** Goes on whether the player is on the bike or not. */
    tick(m, s, dt) {
      const { heat } = m.mem;
      for (const i of STEPS.visit.left(m)) {
        heat[i] = Math.max(0, heat[i] - (100 / s.stops[i].keep) * dt);
        if (heat[i] <= 0) m.lose(m.data.gauge.empty, s.stops[i].dish);
      }
    },
    update(m, s, dt) {
      const { mem, st } = m;
      let at = -1;
      for (const i of STEPS.visit.left(m)) {
        const k = st.stops[i];
        waiting(m, k, k.o.who, k.stop, 'wave');
        if (near(m, k.stop)) at = i;
      }
      if (at < 0) {
        st.held = 0;
        return false;
      }
      if (!standing(m)) return m.hint('objStopHere');
      st.held += dt;
      if (st.held < STORY.handStart) return m.hint('objHandOver');
      // Handed over.
      const { o, actor } = st.stops[at];
      st.held = 0;
      mem.marks.push(mem.heat[at] / 100);
      m.pop(`${o.dish}: ${t('heat')} ${num(mem.heat[at])}٪`);
      m.sys.speak([o.who, o.say]);
      mem.heat[at] = -1;
      if (actor) {
        actor.gesture = 'talk';
        actor.after = null;
        m.leaving.push(actor);
        st.stops[at].actor = null;
        actor.byeT = 5;
      }
      const left = STEPS.visit.left(m);
      if (!left.length) return true;
      mem.pick = nextOrder(m, s);
      m.aimAll();
      m.save();
      return false;
    },
    leave(m) {
      m.sys.hideDrops();
    },
    goal(m, s) {
      const o = s.stops[m.mem.pick];
      return m.words(s.goal, o).replace('{dish}', o.dish);
    },
    skip(m, s) {
      m.mem.heat = s.stops.map(() => -1);
      for (let i = 0; i < s.stops.length; i++) m.mem.marks.push(0.8);
    },
  },

  /** Stand still while crates are put on, one by one. */
  load: {
    enter(m, s) {
      headFor(m, s);
      m.st.n = 0;
      m.st.gap = 0.7;
    },
    update(m, s, dt) {
      const st = m.st;
      waiting(m, st, s.who, st.stop, 'wave');
      if (!near(m, st.stop)) return false;
      if (!standing(m)) return m.hint('objStopHere');
      if (st.actor) st.actor.gesture = 'talk';
      m.clock = null;
      m.busy = true;
      st.gap -= dt;
      if (st.gap > 0) return false;
      if (st.n >= s.count) {
        if (st.actor) {
          st.actor.byeT = 6;
          m.leaving.push(st.actor);
          st.actor = null;
        }
        return true;
      }
      st.n++;
      st.gap = st.n >= s.count ? 1.6 : 0.85;
      m.mem.crates[m.mem.crates.indexOf(0)] = 1;
      m.prop?.set(m.mem.crates);
      m.game.audio?.play('thud', m.ride.x, m.ride.z, 0.8);
      return false;
    },
    skip(m, s) {
      for (let i = 0; i < s.count; i++) m.mem.crates[m.mem.crates.indexOf(0)] = 1;
    },
  },

  /** And taken off at the other end. */
  unload: {
    enter(m, s) {
      headFor(m, s);
      m.st.gap = 0.7;
    },
    update(m, s, dt) {
      const st = m.st;
      waiting(m, st, s.who, st.stop, 'wave');
      if (!st.off) {
        if (!near(m, st.stop)) return false;
        if (!standing(m)) return m.hint('objStopHere');
        st.off = m.mem.crates.slice();
        m.mem.marks.push(m.whole() / m.data.crates);
        m.clock = null;
        m.safe = true;
      }
      m.busy = true;
      st.gap -= dt;
      if (st.gap > 0) return false;
      const i = st.off.findIndex((c) => c > 0);
      if (i < 0) return true;
      st.off[i] = 0;
      m.prop?.set(st.off);
      st.gap = 0.32;
      m.game.audio?.play('thud', m.ride.x, m.ride.z, 0.7);
      return false;
    },
    skip(m) {
      m.mem.marks.push(1);
    },
  },

  // With other drivers in them, or on foot: action.js.
  ...ACTION_STEPS,
  ...STEALTH_STEPS,
  ...FIGHT_STEPS,
  ...LAW_STEPS,
};

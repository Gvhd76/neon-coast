import { waterDepthAt } from '../world/CityLayout.js';

// Fighting sense shared by gangs, crooks and police: where to hide and how to come round the side.

const VEH = [];

/**
 * The nearest place behind a standing car, out of the line of fire of `from`: { x, z, v } or null.
 * `side` shifts the spot along the car, so that two can hide behind the same one.
 */
export function coverSpot(game, ch, from, side = 0, reach = 15) {
  let best = null;
  let bd = reach;
  for (const v of game.vehicles.near(ch.x, ch.z, reach, VEH)) {
    if (v.speed > 1 || v.bike || v.driver === 'player') continue;
    const dx = v.x - from.x;
    const dz = v.z - from.z;
    const l = Math.hypot(dx, dz);
    if (l < 3) continue;
    const ux = dx / l;
    const uz = dz / l;
    const f = Math.abs(ux * Math.sin(v.h) + uz * Math.cos(v.h));
    const r = Math.abs(ux * Math.cos(v.h) - uz * Math.sin(v.h));
    const ext = Math.min(v.halfLength / Math.max(0.001, f), v.halfWidth / Math.max(0.001, r)) + 0.65;
    const x = v.x + ux * ext - uz * side;
    const z = v.z + uz * ext + ux * side;
    const d = Math.hypot(x - ch.x, z - ch.z);
    if (d < bd && waterDepthAt(x, z) < 0.2 && game.physics.lineOfSight(ch.x, ch.y + 1.2, ch.z, x, ch.y + 1.2, z)) {
      bd = d;
      best = { x, z, v };
    }
  }
  return best;
}

/**
 * A point `dist` metres from the target, `angle` radians round it from where the attacker's
 * friends come from (heading `base`, from the target to them).
 */
export function flankPoint(target, base, angle, dist) {
  const a = base + angle;
  return { x: target.x + Math.sin(a) * dist, z: target.z + Math.cos(a) * dist };
}

/**
 * Shares out the sides among the attackers of one target: whoever is nearest goes in from the
 * front, the others spread to the left and right of them. `list` holds { x, z }; returns the angle
 * for each (same order), measured from the front man's bearing.
 */
export function spreadAngles(target, list, step = 1.2, max = 2.4) {
  const bearing = list.map((c) => Math.atan2(c.x - target.x, c.z - target.z));
  const d = list.map((c) => Math.hypot(c.x - target.x, c.z - target.z));
  const front = d.indexOf(Math.min(...d));
  const rel = bearing.map((b) => {
    let a = b - bearing[front];
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  });
  const out = new Array(list.length).fill(0);
  const rest = list.map((_, i) => i).filter((i) => i !== front).sort((i, j) => Math.abs(rel[j]) - Math.abs(rel[i]));
  let left = 0;
  let right = 0;
  for (const i of rest) {
    // Everyone to the side they are already on, as long as both sides fill up evenly.
    let sd = rel[i] >= 0 ? 1 : -1;
    if (sd > 0 && right > left) sd = -1;
    else if (sd < 0 && left > right) sd = 1;
    const n = sd > 0 ? ++right : ++left;
    out[i] = sd * Math.min(max, n * step);
  }
  return { base: bearing[front] ?? 0, angles: out, front };
}

/**
 * Gives everyone in `list` (fighters with .ch) a side to come from, kept for a few seconds so that
 * they get there. The front man gets none. Returns those who have just been sent round.
 */
export function sendRound(target, list, now, step, max) {
  const sent = [];
  if (list.length < 2) {
    for (const p of list) p.flank = null;
    return sent;
  }
  const { base, angles } = spreadAngles(target, list.map((p) => p.ch), step, max);
  list.forEach((p, i) => {
    if (p.flank && now < p.flank.until) return;
    const was = p.flank;
    p.flank = angles[i] ? { a: base + angles[i], until: now + 9, there: false } : null;
    if (p.flank && !was) sent.push(p);
  });
  return sent;
}

/** Where a fighter sent round the side should run to now; null once there (or with no such job). */
export function flankGoal(p, target, dist, now) {
  const f = p.flank;
  if (!f || f.there || now > f.until - 2) return null;
  const x = target.x + Math.sin(f.a) * dist;
  const z = target.z + Math.cos(f.a) * dist;
  if (Math.hypot(x - p.ch.x, z - p.ch.z) < 2) {
    f.there = true;
    return null;
  }
  return { x, z };
}

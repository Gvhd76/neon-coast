import { Mission } from './Mission.js';
import { PathFollower, steerTo, steerBack, speedControl, obstacleAhead } from '../ai/Driver.js';
import { clamp, lerp, wrapAngle, formatTime } from '../core/math.js';
import { t } from '../core/i18n.js';
import { JOBS, MISSIONS, REWARDS } from '../config/tuning.js';

const TMP = { x: 0, z: 0 };
const TMP2 = { x: 0, z: 0 };
const H_EAST = Math.PI / 2;

/** One lap: Coral St, up Harbor St, along North Shore, down Ocean Drive, back via Marina & Central. */
const COURSE = [
  [92, -128],
  [92, -160],
  [30, -160],
  [-36, -160],
  [-100, -160],
  [-100, -96],
  [-100, -32],
  [-100, 32],
  [-36, 32],
  [28, 32],
  [41, -32], // round the Neon Circle
  [28, -96],
  [66, -96],
];
/** The racing line through the Neon Circle (counter-clockwise, south entry to north exit). */
const RING_LINE = [
  [31, -8],
  [33.5, -20.5],
  [38.6, -25.5],
  [40.8, -32],
  [38.6, -38.5],
  [33.5, -43.5],
  [31, -56],
];
const GRID = [
  [62, -93],
  [62, -99],
  [54, -93],
  [54, -99], // player: back row
];
const RACERS = [
  { model: 'vortex', color: '#ffd23f', skill: 0.95, off: -2.2 },
  { model: 'brawler', color: '#3a86ff', skill: 0.92, off: 2.2 },
  { model: 'vortex', color: '#8ac926', skill: 0.88, off: 0 },
];
const PRIZES = REWARDS.race;
const CP_R = 9.5;

/** City race against three AI drivers. */
export class RaceMission extends Mission {
  start() {
    const g = this.game;
    g.traffic?.clearArea(58, -96, 45);
    // Nothing parked on the starting grid.
    for (const v of [...g.vehicles.list]) if (v !== g.player.vehicle && !v.driver && Math.abs(v.z + 96) < 7 && Math.abs(v.x - 58) < 16) g.vehicles.remove(v);
    this.car = this.playerCar('vortex', GRID[3][0], GRID[3][1], H_EAST, { color: '#ff4f9a', parked: false });
    g.player.locked = true;
    g.camRig.snapBehind?.(H_EAST);
    // AI line: from just ahead of the grid, round the Harbor St corner, then the checkpoints.
    this.path = buildPath([[68, -96], [92, -96], ...COURSE.flatMap((p) => (p[0] === 41 && p[1] === -32 ? RING_LINE : [p]))]);
    this.racers = RACERS.map((r, i) => {
      const v = this.spawnCar(r.model, GRID[i][0], GRID[i][1], H_EAST, { color: r.color, npcDriver: true, parked: false });
      v.reservedBy = this;
      const f = new PathFollower();
      f.set(this.path.map(([x, z]) => ({ x, z })));
      const ai = { kind: 'racer', v, f, cp: 0, done: false, time: 0, off: r.off, skill: r.skill, stuck: 0, rev: 0 };
      v.ai = ai;
      v.driver = ai;
      return ai;
    });
    this.checkpoints = COURSE;
    this.cpIndex = 0;
    this.countdown = 3.6;
    this.lastCount = 4;
    this.finished = 0;
    this.outT = 0;
    this.showTarget();
    g.hud.setObjective(t('objRace'));
  }

  showTarget() {
    const i = this.cpIndex;
    const [x, z] = COURSE[i];
    const last = i === COURSE.length - 1;
    const nx = COURSE[i + 1];
    const next = nx ? { x: nx[0], z: nx[1], r: CP_R, kind: i + 1 === COURSE.length - 1 ? 'finish' : 'checkpoint', after: COURSE[i + 2] ? { x: COURSE[i + 2][0], z: COURSE[i + 2][1] } : null } : null;
    this.target(x, z, CP_R, last ? { x: x + 1, z } : next, last ? 'finish' : 'checkpoint');
  }

  progressOf(cp, x, z) {
    if (cp >= COURSE.length) return 1e6;
    const [cx, cz] = COURSE[cp];
    return cp * 1000 - Math.hypot(cx - x, cz - z);
  }

  update(dt) {
    const g = this.game;
    const p = g.player;
    // Countdown.
    if (this.countdown > 0) {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown - 0.6);
      if (n !== this.lastCount && n >= 0) {
        this.lastCount = n;
        if (n > 0) {
          g.hud.bigMessage(String(n), '', 'count', 0.9);
          g.audio?.play('countdown');
        } else {
          g.hud.bigMessage(t('go'), '', 'go', 0.8);
          g.audio?.play('go');
          p.locked = false;
          this.countdown = 0;
        }
      }
      for (const r of this.racers) {
        speedControl(r.v, 0);
        r.v.handbrake = true;
      }
      return;
    }
    this.t += dt;
    // Player checkpoints.
    if (p.vehicle === this.car) {
      this.outT = 0;
      const [cx, cz] = COURSE[this.cpIndex];
      if (Math.hypot(this.car.x - cx, this.car.z - cz) < CP_R) {
        this.cpIndex++;
        if (this.cpIndex >= COURSE.length) return this.finish();
        g.audio?.play('checkpoint');
        this.showTarget();
      }
    } else {
      this.outT += dt;
      g.hud.setObjective(t('objBackInCar'));
      if (this.outT > 12) return this.fail('failLeftCar');
    }
    if (this.car.wrecked) return this.fail('failWrecked');
    if (this.t > JOBS.race.limit[this.level - 1]) return this.fail('failTime');
    // AI racers.
    const pp = this.progressOf(this.cpIndex, this.car.x, this.car.z);
    for (const r of this.racers) this.driveRacer(r, dt, pp);
    // Position.
    let pos = 1;
    for (const r of this.racers) if (r.done || this.progressOf(r.cp, r.v.x, r.v.z) > pp) pos++;
    this.pos = pos;
    g.hud.setMissionTimer(formatTime(this.t));
    g.hud.setMissionExtra(`${t('position')} ${pos}/4  ·  ${t('checkpoint')} ${Math.min(this.cpIndex + 1, COURSE.length)}/${COURSE.length}`);
    if (p.vehicle === this.car) g.hud.setObjective(t('objRace'));
  }

  driveRacer(r, dt, playerProgress) {
    const v = r.v;
    if (!v.active || v.wrecked) return;
    if (r.done) {
      speedControl(v, 0);
      v.steer = 0;
      return;
    }
    r.time += dt;
    const [cx, cz] = COURSE[r.cp];
    if (Math.hypot(v.x - cx, v.z - cz) < CP_R + 3) {
      r.cp++;
      if (r.cp >= COURSE.length) {
        r.done = true;
        this.finished++;
        return;
      }
    }
    r.f.advance(v, 5);
    const la = r.f.lookahead(v, 6 + v.speed * 0.45, TMP);
    // Racing line offset.
    let ax = la.x - Math.cos(v.h) * r.off;
    let az = la.z + Math.sin(v.h) * r.off;
    const far = r.f.lookahead(v, 16 + v.speed * 1.45, TMP2);
    const turn = Math.abs(wrapAngle(Math.atan2(far.x - v.x, far.z - v.z) - v.h));
    const top = v.spec.maxSpeed * MISSIONS.race.aiPace * JOBS.race.pace[this.level - 1] * r.skill;
    let desired = lerp(top, 10, clamp(turn / 0.95, 0, 1));
    // Rubber band: ease off when far ahead of the player, push when far behind.
    const gap = this.progressOf(r.cp, v.x, v.z) - playerProgress;
    if (gap > 80) desired *= 0.82;
    else if (gap < -80) desired *= 1.12;
    // Overtake slower cars.
    const ob = obstacleAhead(v, this.game.vehicles.list, null, 24, 2.0);
    if (ob && ob.gap < 14) {
      ax += Math.cos(v.h) * 3.2 * (r.off >= 0 ? 1 : -1);
      az -= Math.sin(v.h) * 3.2 * (r.off >= 0 ? 1 : -1);
      if (ob.gap < 5) desired = Math.min(desired, 8);
    }
    if (desired > 3 && v.speed < 1) r.stuck += dt;
    else r.stuck = Math.max(0, r.stuck - dt);
    // Hopelessly stuck and out of sight: put it back on the course.
    r.lost = v.speed < 2 ? (r.lost || 0) + dt : 0;
    if (r.lost > 7 && !this.game.isVisible(v.x, 1, v.z, 3)) {
      const prev = r.cp > 0 ? COURSE[r.cp - 1] : [70, -96];
      const [nx, nz] = COURSE[r.cp];
      const h = Math.atan2(nx - prev[0], nz - prev[1]);
      v.x = prev[0] + Math.sin(h) * 6;
      v.z = prev[1] + Math.cos(h) * 6;
      v.h = h;
      v.vx = v.vz = v.w = 0;
      r.lost = 0;
      r.f.set(buildPath([[v.x, v.z], ...COURSE.slice(r.cp)]).map(([x, z]) => ({ x, z })));
      return;
    }
    if (r.stuck > 1.5) {
      r.stuck = 0;
      r.rev = 1.0;
    }
    if (r.rev > 0) {
      r.rev -= dt;
      v.throttle = 0;
      v.brake = 1;
      v.handbrake = false;
      v.steer = steerBack(v, ax, az);
      return;
    }
    speedControl(v, desired, 1.8);
    v.steer = steerTo(v, ax, az, 2.6);
  }

  finish() {
    const place = this.finished + 1;
    this.clearTarget();
    if (place > 3) return this.fail('failRaceLost');
    const prize = Math.round(PRIZES[place - 1] * JOBS.pay[this.level - 1]);
    this.pass(prize, { best: this.t, place }, `${t('place' + place)} · ${formatTime(this.t)}`);
  }

  blips(list) {
    for (const r of this.racers || []) if (r.v.active && !r.done) list.push({ x: r.v.x, z: r.v.z, type: 'dot', color: '#ffb02e', size: 3.5, edge: false });
  }
}

/** Polyline through the checkpoints with rounded corners for the AI. */
export function buildPath(points) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [px, pz] = points[i - 1];
    const [cx, cz] = points[i];
    const nxt = points[i + 1];
    if (!nxt) {
      out.push([cx, cz]);
      // Run-out past the finish line.
      const dx = cx - px;
      const dz = cz - pz;
      const l = Math.hypot(dx, dz) || 1;
      out.push([cx + (dx / l) * 40, cz + (dz / l) * 40]);
      break;
    }
    const ix = cx - px;
    const iz = cz - pz;
    const li = Math.hypot(ix, iz) || 1;
    const ox = nxt[0] - cx;
    const oz = nxt[1] - cz;
    const lo = Math.hypot(ox, oz) || 1;
    const cos = (ix * ox + iz * oz) / (li * lo);
    if (cos > 0.9) {
      out.push([cx, cz]);
      continue;
    }
    const k = Math.min(11, li * 0.4, lo * 0.4);
    const ax = cx - (ix / li) * k;
    const az = cz - (iz / li) * k;
    const bx = cx + (ox / lo) * k;
    const bz = cz + (oz / lo) * k;
    for (let s = 0; s <= 4; s++) {
      const u = s / 4;
      const x = (1 - u) * (1 - u) * ax + 2 * (1 - u) * u * cx + u * u * bx;
      const z = (1 - u) * (1 - u) * az + 2 * (1 - u) * u * cz + u * u * bz;
      out.push([x, z]);
    }
  }
  return out;
}

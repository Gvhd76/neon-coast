import { Mission } from './Mission.js';
import { formatTime } from '../core/math.js';
import { t } from '../core/i18n.js';
import { JOBS, MISSIONS, REWARDS } from '../config/tuning.js';

/** Down Ocean Drive over the canal, back over the Palm St bridge and round the Neon Circle. */
const ROUTE = [
  [-36, -96],
  [-68, -96],
  [-100, -96],
  [-100, -48],
  [-100, 0],
  [-100, 48],
  [-100, 96], // Ocean Drive bridge
  [-100, 160],
  [-36, 160],
  [-36, 96], // Palm St bridge
  [-36, 32],
  [28, 32],
  [41, -32], // round the Neon Circle
  [-36, -32],
  [-36, -66],
];
const START = { x: -33, z: -80, h: Math.PI };
const CP_R = 9;
const MEDALS = [
  { key: 'gold', time: MISSIONS.timed.gold, prize: REWARDS.timed.gold },
  { key: 'silver', time: MISSIONS.timed.silver, prize: REWARDS.timed.silver },
  { key: 'bronze', time: Infinity, prize: REWARDS.timed.bronze },
];

/** Sunset Rush: a checkpoint sprint where every gate adds a little time. */
export class TimedMission extends Mission {
  start() {
    const g = this.game;
    this.car = this.playerCar('vortex', START.x, START.z, START.h, { color: '#ff9f1c' });
    g.camRig.snapBehind?.(START.h);
    this.index = 0;
    this.haste = JOBS.timed.time[this.level - 1];
    this.timeLeft = MISSIONS.timed.start * this.haste;
    this.outT = 0;
    this.showTarget();
    g.hud.setObjective(t('objTimed'));
    g.audio?.play('go');
  }

  showTarget() {
    const i = this.index;
    const [x, z] = ROUTE[i];
    const last = i === ROUTE.length - 1;
    const n = ROUTE[i + 1];
    const next = n ? { x: n[0], z: n[1], r: CP_R, kind: i + 1 === ROUTE.length - 1 ? 'finish' : 'checkpoint', after: ROUTE[i + 2] ? { x: ROUTE[i + 2][0], z: ROUTE[i + 2][1] } : null } : null;
    this.target(x, z, CP_R, last ? { x: x, z: z - 1 } : next, last ? 'finish' : 'checkpoint');
  }

  update(dt) {
    const g = this.game;
    const p = g.player;
    this.t += dt;
    if (this.car.wrecked) return this.fail('failWrecked');
    if (p.vehicle !== this.car) {
      this.outT += dt;
      if (this.outT > 8) return this.fail('failLeftCar');
      g.hud.setObjective(t('objBackInCar'));
    } else {
      this.outT = 0;
      g.hud.setObjective(t('objTimed'));
      const [cx, cz] = ROUTE[this.index];
      if (Math.hypot(this.car.x - cx, this.car.z - cz) < CP_R) {
        const prev = this.index > 0 ? ROUTE[this.index - 1] : [START.x, START.z];
        this.index++;
        if (this.index >= ROUTE.length) return this.finish();
        // Bonus time for the next leg.
        const [nx, nz] = ROUTE[this.index];
        const bonus = Math.round((Math.hypot(nx - cx, nz - cz) / MISSIONS.timed.legSpeed + MISSIONS.timed.legBase) * this.haste * 10) / 10;
        this.timeLeft += bonus;
        g.audio?.play('checkpoint');
        g.hud.toast(`+${bonus}s`, 'good', 900);
        this.showTarget();
        void prev;
      }
    }
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) return this.fail('failTime');
    g.hud.setMissionTimer(formatTime(this.timeLeft), this.timeLeft < 5);
    g.hud.setMissionExtra(`${t('checkpoint')} ${Math.min(this.index + 1, ROUTE.length)}/${ROUTE.length}  ·  ${formatTime(this.t)}`);
  }

  finish() {
    const m = MEDALS.find((k) => this.t <= k.time);
    this.pass(Math.round(m.prize * JOBS.pay[this.level - 1]), { best: this.t, medal: m.key }, `${t(m.key)} · ${formatTime(this.t)}`);
  }
}

export { MEDALS as TIMED_MEDALS };

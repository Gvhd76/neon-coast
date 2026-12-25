import { Mission } from './Mission.js';
import { formatTime } from '../core/math.js';
import { t } from '../core/i18n.js';
import { course } from './courses.js';
import { JOBS, MISSIONS, REWARDS } from '../config/tuning.js';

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
    const { track, start, gates } = course('timed');
    this.checkpoints = gates;
    this.from = { ...track.at(start) };
    this.car = this.playerCar('vortex', this.from.x, this.from.z, this.from.h, { color: '#ff9f1c' });
    g.camRig.snapBehind?.(this.from.h);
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
    const [x, z] = this.checkpoints[i];
    const last = i === this.checkpoints.length - 1;
    const n = this.checkpoints[i + 1];
    const next = n ? { x: n[0], z: n[1], r: CP_R, kind: i + 1 === this.checkpoints.length - 1 ? 'finish' : 'checkpoint', after: this.checkpoints[i + 2] ? { x: this.checkpoints[i + 2][0], z: this.checkpoints[i + 2][1] } : null } : null;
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
      const [cx, cz] = this.checkpoints[this.index];
      if (Math.hypot(this.car.x - cx, this.car.z - cz) < CP_R) {
        this.index++;
        if (this.index >= this.checkpoints.length) return this.finish();
        // Bonus time for the next leg.
        const [nx, nz] = this.checkpoints[this.index];
        const bonus = Math.round((Math.hypot(nx - cx, nz - cz) / MISSIONS.timed.legSpeed + MISSIONS.timed.legBase) * this.haste * 10) / 10;
        this.timeLeft += bonus;
        g.audio?.play('checkpoint');
        g.hud.toast(`+${bonus}s`, 'good', 900);
        this.showTarget();
      }
    }
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) return this.fail('failTime');
    g.hud.setMissionTimer(formatTime(this.timeLeft), this.timeLeft < 5);
    g.hud.setMissionExtra(`${t('checkpoint')} ${Math.min(this.index + 1, this.checkpoints.length)}/${this.checkpoints.length}  ·  ${formatTime(this.t)}`);
  }

  finish() {
    const m = MEDALS.find((k) => this.t <= k.time);
    this.pass(Math.round(m.prize * JOBS.pay[this.level - 1]), { best: this.t, medal: m.key }, `${t(m.key)} · ${formatTime(this.t)}`);
  }
}

export { MEDALS as TIMED_MEDALS };

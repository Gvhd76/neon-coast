import { Mission } from './Mission.js';
import { formatTime } from '../core/math.js';
import { t } from '../core/i18n.js';
import { JOBS, MISSIONS, REWARDS } from '../config/tuning.js';
import { DROPS as NAMES } from '../config/names.js';

/** Curbside drop-off points (on the right-hand lane of quiet streets). */
export const DROPS = [
  { x: -33, z: -128, name: NAMES.palm },
  { x: 95, z: 64, name: NAMES.harbor },
  { x: 31.5, z: 130, name: NAMES.central },
  { x: -68, z: 35, name: NAMES.marina },
  { x: 125, z: -93, name: NAMES.coral },
  { x: 157, z: 0, name: NAMES.eastline },
  { x: -105.6, z: 128, name: NAMES.ocean },
  { x: -4, z: 163, name: NAMES.south },
  { x: 60, z: -157, name: NAMES.north },
];
const VAN_AT = { x: -4, z: 35, h: Math.PI / 2 };
const DROP_R = 6.5;

/** Coastal Courier: three deliveries against the clock; bumps damage the package. */
export class DeliveryMission extends Mission {
  start() {
    const g = this.game;
    const k = this.level - 1;
    this.count = JOBS.delivery.drops[k];
    this.haste = JOBS.delivery.time[k];
    this.van = this.spawnCar('parcel', VAN_AT.x, VAN_AT.z, VAN_AT.h, { color: '#f4f1e8' });
    this.van.reservedBy = null;
    // Three drops, each well away from the previous one.
    const pool = [...DROPS];
    this.drops = [];
    let px = VAN_AT.x;
    let pz = VAN_AT.z;
    while (this.drops.length < this.count && pool.length) {
      const cands = pool.filter((d) => Math.hypot(d.x - px, d.z - pz) > 90);
      const list = cands.length ? cands : pool;
      const d = list[Math.floor(Math.random() * list.length)];
      pool.splice(pool.indexOf(d), 1);
      this.drops.push(d);
      px = d.x;
      pz = d.z;
    }
    this.index = 0;
    this.condition = 100;
    this.timeLeft = Math.round(this.legTime(VAN_AT, this.drops[0]) + MISSIONS.delivery.startBonus * this.haste);
    this.outT = 0;
    this.onImpact = ({ v, speed }) => {
      if (v !== this.van || this.over) return;
      const dmg = Math.max(0, speed - MISSIONS.delivery.softHit) * MISSIONS.delivery.damage * JOBS.delivery.damage[k];
      if (dmg <= 0) return;
      this.condition = Math.max(0, this.condition - dmg);
      if (dmg > 6) g.hud.toast(`${t('packageHit')} ${Math.round(this.condition)}%`, 'bad', 1200);
    };
    g.bus.on('impact', this.onImpact);
    this.showTarget();
  }

  legTime(a, b) {
    return Math.round((Math.hypot(b.x - a.x, b.z - a.z) / MISSIONS.delivery.legSpeed + MISSIONS.delivery.legBase) * this.haste);
  }

  showTarget() {
    const d = this.drops[this.index];
    this.target(d.x, d.z, DROP_R, null, 'drop');
  }

  update(dt) {
    const g = this.game;
    const p = g.player;
    this.t += dt;
    if (this.van.wrecked) return this.fail('failWrecked');
    if (this.condition <= 0) return this.fail('failPackage');
    const inVan = p.vehicle === this.van && p.state === 'drive';
    if (!inVan) {
      if (this.entered) this.outT += dt;
      g.hud.setObjective(t(this.entered ? 'objBackInVan' : 'objGetInVan'));
      g.missionTarget = { x: this.van.x, z: this.van.z };
      this.cp.hide();
      this.wasOut = true;
      if (this.outT > 20) return this.fail('failLeftCar');
    } else {
      this.entered = true;
      if (this.wasOut) {
        this.wasOut = false;
        this.showTarget();
      }
      this.outT = 0;
      const d = this.drops[this.index];
      g.hud.setObjective(t('objDeliver', { place: d.name }));
      const dist = Math.hypot(this.van.x - d.x, this.van.z - d.z);
      if (dist < DROP_R && this.van.speed < 3) {
        this.index++;
        g.audio?.play('checkpoint');
        g.fx?.burst('cash', this.van.x, this.van.y + 1.5, this.van.z, 10);
        if (this.index >= this.drops.length) return this.finish();
        g.hud.toast(`${t('delivered')} ${this.index}/${this.count}`, 'good', 1600);
        const add = this.legTime(d, this.drops[this.index]);
        this.timeLeft += add;
        this.showTarget();
      } else if (dist < DROP_R + 4 && this.van.speed >= 3) g.hud.setObjective(t('objStopToDeliver'));
    }
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) return this.fail('failTime');
    g.hud.setMissionTimer(formatTime(this.timeLeft), this.timeLeft < 10);
    g.hud.setMissionExtra(`${t('package')} ${Math.round(this.condition)}%  ·  ${t('drop')} ${Math.min(this.index + 1, this.count)}/${this.count}`);
  }

  finish() {
    const pay = Math.round((REWARDS.delivery.base + REWARDS.delivery.condition * (this.condition / 100)) * JOBS.pay[this.level - 1] + this.timeLeft * REWARDS.delivery.perSecond);
    this.pass(pay, { best: this.t }, `${t('package')} ${Math.round(this.condition)}% · ${formatTime(this.t)}`);
  }

  cleanup() {
    this.game.bus.off?.('impact', this.onImpact);
    super.cleanup();
  }

  blips(list) {
    if (this.van && this.game.player.vehicle !== this.van) list.push({ x: this.van.x, z: this.van.z, symbol: 'ride', state: 'active', size: 8, edge: true });
  }
}

import { Mission } from './Mission.js';
import { formatTime } from '../core/math.js';
import { t } from '../core/i18n.js';
import { JOBS, REWARDS } from '../config/tuning.js';
import { POI } from '../world/CityLayout.js';
import { theRoads } from '../world/RoadNetwork.js';
import { JOB_PLACES } from './data/places.js';
import { kerbStop } from './stops.js';


/** Hot Pursuit: start with three stars or more right outside Police HQ and shake them off. */
export class HeatMission extends Mission {
  start() {
    const g = this.game;
    this.limit = JOBS.heat.limit[this.level - 1];
    const STARS = JOBS.heat.stars[this.level - 1];
    const at = kerbStop(theRoads(), ...JOB_PLACES.heat.car);
    this.car = this.spawnCar('brawler', at.x, at.z, at.h, { color: '#e63946' });
    const police = g.police;
    police.heat = Math.max(police.heat, STARS + 0.05);
    police.lastKnown.x = g.player.x;
    police.lastKnown.z = g.player.z;
    police.unseenT = 0;
    police.searching = false;
    police.spawnT = 2.5;
    g.audio?.play('star');
    g.bus.emit('wanted', { stars: police.stars });
    this.escaped = false;
    this.onWanted = ({ stars, reason }) => {
      if (stars === 0 && (reason === 'lost' || reason === 'respray')) this.escaped = true;
    };
    g.bus.on('wanted', this.onWanted);
    g.hud.setObjective(t('objHeat'));
    this.clearTarget();
  }

  update(dt) {
    const g = this.game;
    this.t += dt;
    const left = this.limit - this.t;
    if (this.escaped) return this.pass(Math.round(REWARDS.heat * JOBS.pay[this.level - 1]), { best: this.t }, formatTime(this.t));
    if (left <= 0) return this.fail('failTime');
    g.hud.setMissionTimer(formatTime(left), left < 15);
    g.hud.setMissionExtra(g.police.searching ? t('heatSearching') : t('heatChased'));
    // Point the GPS at the garage as a hint once the stars start flashing.
    g.missionTarget = g.police.searching ? { x: POI.garage.x, z: POI.garage.z } : null;
  }

  cleanup() {
    this.game.bus.off?.('wanted', this.onWanted);
    super.cleanup();
  }

  blips(list) {
    if (this.car && this.car.active && this.game.player.vehicle !== this.car && this.t < 30) list.push({ x: this.car.x, z: this.car.z, symbol: 'ride', state: 'active', size: 8, edge: false });
  }
}

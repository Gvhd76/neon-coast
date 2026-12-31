import { Vehicle } from './Vehicle.js';
import { Motorcycle } from './Motorcycle.js';
import { VEHICLES } from './VehicleCatalog.js';
import { FINE, STARTER } from '../config/tuning.js';
import { wantFine } from './FineCars.js';
import { RNG } from '../core/math.js';

const STEP = 1 / 60;
const _close = [];
/** A door that is where its springs want it. */
const still = (d) => Math.abs(d.open - d.target) < 0.002;

/**
 * Owns every vehicle in the world: spawning and removal, fixed-step physics, per-frame
 * visual updates with distance culling / detail LOD, and queries used by the player and AI.
 */
export class VehicleManager {
  constructor(game, system) {
    this.game = game;
    this.sys = system;
    this.list = [];
    this.rng = new RNG(77);
    this.acc = 0;
    this.nearest = Infinity; // how near (squared) a car has to be for the finest bodywork
  }

  spawn(model, x, z, heading, opts = {}) {
    if (!VEHICLES[model]) throw new Error(`unknown vehicle ${model}`);
    const v = new (VEHICLES[model].bike ? Motorcycle : Vehicle)(this.sys, model, opts.color, { x, z, heading, ...opts });
    if (opts.parked !== false) {
      v.handbrake = true;
      v.brake = 1;
    }
    this.list.push(v);
    this.game.physics.vehicles.push(v);
    return v;
  }

  remove(v) {
    const i = this.list.indexOf(v);
    if (i >= 0) this.list.splice(i, 1);
    const j = this.game.physics.vehicles.indexOf(v);
    if (j >= 0) this.game.physics.vehicles.splice(j, 1);
    v.dispose();
  }

  /**
   * Cars the player took and left behind go once they are far away and out of sight, so a long
   * session does not fill the city with them. The last one driven stays.
   */
  sweep(dt) {
    this.sweepT = (this.sweepT || 0) + dt;
    if (this.sweepT < 2) return;
    this.sweepT = 0;
    const g = this.game;
    const p = g.player;
    for (const v of this.list) {
      if (!v.stray || v.driver || v.reservedBy || v.showroom || v === g.lastCar) continue;
      if (Math.hypot(v.x - p.x, v.z - p.z) < 110 || g.isVisible(v.x, 1, v.z, 4)) continue;
      this.remove(v);
      return;
    }
  }

  clear() {
    for (const v of [...this.list]) this.remove(v);
  }

  /** Closest vehicle whose driver door the player can reach. */
  nearestEnterable(x, z, radius = 6) {
    let best = null;
    let bd = radius * radius;
    for (const v of this.list) {
      if (!v.active || v.wrecked || v.speed > 4) continue;
      if (v.reservedBy && v.reservedBy !== this.game.player) continue;
      if (v.driver === 'player') continue;
      const p = v.doorStandPoint();
      const d1 = (p.x - x) ** 2 + (p.z - z) ** 2;
      const d2 = (v.x - x) ** 2 + (v.z - z) ** 2 * 0.8;
      const d = Math.min(d1, d2 + 2);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  /** Vehicles inside a radius (used by AI, explosions, police). */
  near(x, z, r, out = []) {
    out.length = 0;
    const r2 = r * r;
    for (const v of this.list) if (v.active && (v.x - x) ** 2 + (v.z - z) ** 2 < r2) out.push(v);
    return out;
  }

  /** Is a spawn point free of other vehicles? */
  isClear(x, z, r = 5) {
    const r2 = r * r;
    for (const v of this.list) if (v.active && (v.x - x) ** 2 + (v.z - z) ** 2 < r2) return false;
    return true;
  }

  /** Fixed-step physics with an accumulator (stable handling regardless of frame rate). */
  step(dt) {
    this.acc = Math.min(this.acc + dt, STEP * 5);
    const physics = this.game.physics;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      for (const v of this.list) {
        if (!v.active) continue;
        v.keepPose();
        v.update(STEP);
      }
      physics.collideVehicles();
    }
  }

  /** Pose every moving car for this frame (between the last two physics steps). */
  blend() {
    const a = this.acc / STEP;
    for (const v of this.list) if (v.active) v.blendPose(a);
  }

  /** Visual update, culling and detail LOD. */
  postUpdate(dt, night, time, camX, camZ, quality) {
    const draw2 = (quality.drawDistance * 0.8) ** 2;
    const det2 = quality.carDetailDistance ** 2;
    const cab2 = det2 * 0.2; // the furniture inside
    const close2 = quality.closeCar ** 2; // the finest bodywork
    const soon2 = close2 * FINE.ahead ** 2; // where it is sent for
    const nightKey = night > 0.35;
    _close.length = 0;
    this.blend();
    for (const v of this.list) {
      if (!v.active) continue;
      const d2 = (v.x - camX) ** 2 + (v.z - camZ) ** 2;
      const visible = d2 < draw2;
      if (visible !== v.root.visible) v.setVisible(visible);
      if (!visible) continue;
      const near = d2 < det2;
      if (near !== v._near) {
        v._near = near;
        v.setDetail(near);
      }
      if (!v.bike || v.info.modelled) {
        // (The nearest few only; one that has it keeps it until another is clearly nearer.)
        const e2 = v.close ? d2 / 1.2 : d2;
        const rank = v.driver === 'player' ? 0 : e2;
        v.setClose(e2 < close2 && rank < this.nearest);
        if (e2 < close2) _close.push(rank);
        if (d2 < soon2) wantFine(v.model);
      }
      v.setCabin?.(near && (d2 < cab2 || v.driver === 'player'));
      // Parked, settled cars only need an update when something changes.
      if (v.sleeping && v.settled > 30 && still(v.doorL) && still(v.doorR) && v._nightKey === nightKey && !v.siren && !v.burning) continue;
      v._nightKey = nightKey;
      v.postUpdate(dt, night, time);
      v.settled = v.sleeping ? (v.settled || 0) + 1 : 0;
    }
    const n = quality.closeCars;
    this.nearest = _close.length > n ? (_close.sort((a, b) => a - b)[n - 1] + _close[n]) / 2 : Infinity;
  }

  /** Parked cars around the city plus the starter car. */
  populateParked(city, POI) {
    const rng = this.rng;
    const starter = this.spawn(STARTER.model, POI.starterCar.x, POI.starterCar.z, POI.starterCar.heading, { color: STARTER.color, fuel: 1, persistent: true });
    starter.setUpgrades(STARTER.up);
    starter.starter = true;
    const models = ['arya', 'nasim', 'c206', 'tidal', 'rakhsh', 'taxi', 'c131', 'vanet', 'kohan', 'c207', 'hauler', 'pars', 'vortex', 'c131', 'brawler', 'c206', 'parcel', 'nasim', 'cab', 'sable', 'dena', 'vanet'];
    const spots = [...(city.parkingSpots || [])];
    // Shuffle and fill roughly 40 % of the stalls.
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    const n = Math.floor(spots.length * 0.4);
    for (let i = 0; i < n; i++) {
      const s = spots[i];
      this.spawn(models[i % models.length], s.x, s.z, s.heading + (rng.next() - 0.5) * 0.06);
    }
    // Motorcycles, on their stands, in some of the stalls left over (now and then two together).
    const bikes = ['peyk', 'parvaneh', 'peyk', 'sahra', 'peyk', 'tondbad', 'parvaneh'];
    const nb = Math.min(spots.length - n, Math.max(4, Math.floor(spots.length * 0.09)));
    for (let i = 0, k = 0; i < nb; i++) {
      const s = spots[n + i];
      for (const dx of i % 3 === 0 ? [-0.6, 0.6] : [0]) this.spawn(bikes[k++ % bikes.length], s.x + dx * Math.cos(s.heading), s.z - dx * Math.sin(s.heading), s.heading + (rng.next() - 0.5) * 0.2);
    }
    for (const s of city.policeSpots || []) this.spawn('interceptor', s.x, s.z, s.heading);
    for (const s of city.taxiSpots || []) this.spawn('taxi', s.x, s.z, s.heading);
    return starter;
  }
}

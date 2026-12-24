import { Checkpoint } from './Markers.js';

/**
 * Base class for missions. A mission owns the vehicles and markers it creates and reports
 * the outcome through `this.pass(...)` / `this.fail(...)`; the MissionSystem does the rest
 * (rewards, records, HUD reset, saving).
 */
export class Mission {
  constructor(sys) {
    this.sys = sys;
    this.game = sys.game;
    this.level = 1; // of the free jobs (see MissionSystem)
    this.t = 0;
    this.over = false;
    this.ownCars = [];
    this.cp = sys.checkpoints[0];
    this.cpNext = sys.checkpoints[1];
  }

  get player() {
    return this.game.player;
  }

  /** Mission vehicle, removed on cleanup unless the player is using it. */
  spawnCar(model, x, z, h, opts = {}) {
    const g = this.game;
    g.traffic?.clearArea(x, z, 14);
    for (const v of [...g.vehicles.list]) {
      if (v === g.player.vehicle || v.driver || this.ownCars.includes(v)) continue;
      if (Math.hypot(v.x - x, v.z - z) < 7) g.vehicles.remove(v);
    }
    const v = g.vehicles.spawn(model, x, z, h, { fuel: 1, ...opts });
    this.ownCars.push(v);
    return v;
  }

  /**
   * The car to compete in: the player's own if they arrived in one they bought (upgrades and
   * all), else one is lent to them.
   */
  playerCar(model, x, z, h, opts = {}) {
    const g = this.game;
    const own = g.player.driving;
    if (!own?.ownedCar || own.wrecked) {
      const v = this.spawnCar(model, x, z, h, opts);
      g.player.warpInto(v);
      return v;
    }
    g.traffic?.clearArea(x, z, 14);
    for (const v of [...g.vehicles.list]) if (v !== own && !v.driver && Math.hypot(v.x - x, v.z - z) < 7) g.vehicles.remove(v);
    own.place(x, z, h);
    own.fuel = Math.max(own.fuel, 0.5);
    return own;
  }

  /** Mark a point as the current objective (checkpoint marker + GPS). */
  target(x, z, r, next = null, kind = 'checkpoint') {
    this.cp.place(x, z, r, next, kind);
    if (next && kind !== 'finish') this.cpNext.place(next.x, next.z, next.r || r, next.after || null, next.kind || 'checkpoint', true);
    else this.cpNext.hide();
    this.game.missionTarget = { x, z };
    this.game.routeTimer = 0;
  }

  clearTarget() {
    this.cp.hide();
    this.cpNext.hide();
    this.game.missionTarget = null;
  }

  pass(reward, record, sub = '') {
    if (this.over) return;
    this.over = true;
    this.sys.onPass(this, reward, record, sub);
  }

  fail(reasonKey) {
    if (this.over) return;
    this.over = true;
    this.sys.onFail(this, reasonKey);
  }

  /** Remove mission cars except the one the player sits in (they keep it). */
  cleanup() {
    const g = this.game;
    this.clearTarget();
    g.player.locked = false;
    for (const v of this.ownCars) {
      v.leftover = !v.ownedCar; // (gone before the next try)
      if (v === g.player.vehicle || !v.active) continue;
      if (g.isVisible(v.x, 1, v.z, 3) && Math.hypot(v.x - g.player.x, v.z - g.player.z) < 60) {
        // In view: leave it parked rather than popping out of existence.
        v.ai = null;
        if (v.driver !== 'player') v.driver = null;
        v.reservedBy = null;
        v.setDriverVisible(false);
        v.throttle = 0;
        v.brake = 1;
        v.handbrake = true;
        v.stray = true; // (cleared away once nobody sees it)
      } else g.vehicles.remove(v);
    }
    this.ownCars.length = 0;
  }

  update() {}

  blips() {}
}

export { Checkpoint };

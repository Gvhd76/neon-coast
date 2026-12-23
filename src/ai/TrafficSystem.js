import { VEHICLES, pickTrafficModel } from '../vehicles/VehicleCatalog.js';
import { PathFollower, steerTo, speedControl, obstacleAhead } from './Driver.js';
import { TrafficLights } from '../world/TrafficLights.js';
import { SQUARE } from '../world/SquareLayout.js';
import { RNG } from '../core/math.js';

const TMP = { x: 0, z: 0 };
const TURN_WEIGHTS = { straight: 5, right: 3, left: 2, uturn: 1 };

/**
 * Ambient traffic. Cars are spawned on lanes around the player (out of sight), follow the
 * lane graph with pure pursuit, obey the traffic signals, yield at busy intersections,
 * keep their distance, honk when blocked and are recycled when far away.
 */
export class TrafficSystem {
  constructor(game) {
    this.game = game;
    this.roads = game.world.roads;
    this.rng = new RNG(4242);
    this.list = [];
    this.spawnTimer = 0;
    this.lights = new TrafficLights(game.scene, this.roads, game.world.mats, game.physics);
    this.density = 1;
    this.sirens = [];
    game.bus.on('impact', ({ v, other, speed }) => {
      if (v.ai?.kind === 'traffic' && other && other.driver === 'player' && speed > 4) {
        v.ai.angry = 6;
        if (Math.random() < 0.7) this.honk(v.ai, true);
      }
    });
  }

  get clock() {
    return this.game.world.time;
  }

  // ------------------------------------------------------------------ spawning
  spawnOne(nearPlayer = false, forceModel = null) {
    const g = this.game;
    const p = g.player;
    for (let tries = 0; tries < 12; tries++) {
      const lp = this.roads.randomLanePoint(() => this.rng.next(), { x: p.x, z: p.z, r: 160 });
      const d = Math.hypot(lp.x - p.x, lp.z - p.z);
      if (d < (nearPlayer ? 35 : 70) || d > 160) continue;
      if (!nearPlayer && g.isVisible(lp.x, 1, lp.z, 4)) continue;
      if (!g.vehicles.isClear(lp.x, lp.z, 11)) continue;
      const e = lp.edge;
      if (this.roads.nodes[e.to].round && lp.lane !== 0) continue;
      const model = forceModel || pickTrafficModel(() => this.rng.next());
      const spec = VEHICLES[model];
      const v = g.vehicles.spawn(model, lp.x, lp.z, lp.h, {
        color: spec.colors[Math.floor(this.rng.next() * spec.colors.length)],
        npcDriver: true,
        parked: false,
        fuel: 1,
      });
      const ai = {
        kind: 'traffic',
        v,
        follower: new PathFollower(),
        lastEdge: e,
        lastLane: lp.lane,
        speedF: 0.82 + this.rng.next() * 0.25,
        stuck: 0,
        honkT: 0,
        reverseT: 0,
        angry: 0,
      };
      if (e.ring) ai.leave = lp.lane === 2; // the outer lane leads out at the next mouth
      this.follow(ai, e, e.lanes[lp.lane], lp.t);
      this.extend(ai);
      v.ai = ai;
      v.driver = ai;
      const sp = e.speed * 0.6;
      v.vx = Math.sin(v.h) * sp;
      v.vz = Math.cos(v.h) * sp;
      this.list.push(ai);
      return ai;
    }
    return null;
  }

  /** Takes a car (back) into the traffic, from wherever it stands. False when no lane is near. */
  adopt(v) {
    const fx = Math.sin(v.h);
    const fz = Math.cos(v.h);
    const n = this.roads.nearestLane(v.x, v.z, (e, l, dx, dz) => dx * fx + dz * fz > 0.2);
    if (!n || n.dist > 12) return false;
    const ai = { kind: 'traffic', v, follower: new PathFollower(), lastEdge: n.edge, lastLane: n.lane, speedF: 0.95, stuck: 0, honkT: 0, reverseT: 0, angry: 0 };
    if (n.edge.ring) ai.leave = n.lane === 2;
    this.follow(ai, n.edge, n.edge.lanes[n.lane], n.t);
    this.extend(ai);
    v.ai = ai;
    v.driver = ai;
    v.stray = false;
    v.setDriverVisible(true);
    this.list.push(ai);
    return true;
  }

  /** Trouble ahead and no way past: turn round and leave by the other side of the street. */
  turnBack(ai) {
    const e = ai.lastEdge;
    const v = ai.v;
    if (e.ring) return false;
    const fx = Math.sin(v.h);
    const fz = Math.cos(v.h);
    const n = this.roads.nearestLane(v.x + fx * 7, v.z + fz * 7, (k, l, dx, dz) => !k.ring && dx * fx + dz * fz < -0.8);
    if (!n || n.dist > 13 || n.t > 0.85) return false;
    ai.follower.set([]);
    ai.lastEdge = n.edge;
    ai.lastLane = n.lane;
    // Through the turn: out to the other lane, then along it.
    ai.follower.push({ x: (v.x + fx * 5 + n.x) / 2, z: (v.z + fz * 5 + n.z) / 2, turn: true });
    ai.follower.push({ x: n.x, z: n.z, turn: true });
    this.follow(ai, n.edge, n.edge.lanes[n.lane], n.t);
    this.extend(ai);
    return true;
  }

  /** Append the rest of a lane (from fraction t) to the plan, ending in its stop line. */
  follow(ai, e, l, t = 0) {
    const pts = this.roads.laneRest(l, t);
    const node = this.roads.nodes[e.to];
    pts.forEach(([x, z], i) => ai.follower.push(i < pts.length - 1 ? { x, z } : { x, z, stop: { node, dir: e.dir } }));
  }

  /** Plan the route a few intersections ahead (random turns). */
  extend(ai) {
    const R = this.roads;
    while (ai.follower.remaining() < 14) {
      let opts = R.nextOptions(ai.lastEdge);
      // On the Azadi ring the choice was made a mouth earlier, in time to take the right lane.
      if (ai.lastEdge.ring) opts = [opts[ai.leave ? 1 : 0]];
      let total = 0;
      for (const o of opts) total += TURN_WEIGHTS[o.turn];
      let x = this.rng.next() * total;
      let pick = opts[0];
      for (const o of opts) {
        x -= TURN_WEIGHTS[o.turn];
        if (x <= 0) {
          pick = o;
          break;
        }
      }
      if (pick.edge.ring) {
        const from = ai.lastEdge.ring ? ai.lastLane : ai.lastEdge.lanes.length > 1 && ai.lastLane === 0 ? 1 : 2;
        ai.leave = this.rng.next() < (ai.lastEdge.ring ? 0.42 : 0.22);
        const to = ai.leave ? 2 : ai.lastEdge.ring && this.rng.next() < 0.6 ? from : Math.floor(this.rng.next() * 2);
        for (const [x2, z2] of R.turnPath(ai.lastEdge, ai.lastLane, pick.edge, from, 5)) ai.follower.push({ x: x2, z: z2, turn: !ai.lastEdge.ring });
        const e = pick.edge;
        this.follow(ai, e, R.curve(to, SQUARE.lanes[from], SQUARE.lanes[to], e.t0, e.t1));
        ai.lastEdge = e;
        ai.lastLane = to;
        continue;
      }
      // Roundabouts are entered in single file from the inside lane.
      const lane = R.nodes[pick.edge.to].round ? 0 : R.laneFor(pick.edge, pick.turn, ai.lastLane);
      const fromLane = pick.turn === 'right' ? ai.lastEdge.lanes.length - 1 : pick.turn === 'left' ? 0 : ai.lastLane;
      const round = !!R.nodes[ai.lastEdge.to].round;
      for (const [x2, z2] of R.turnPath(ai.lastEdge, Math.min(fromLane, ai.lastEdge.lanes.length - 1), pick.edge, lane, 6)) ai.follower.push({ x: x2, z: z2, turn: round || pick.turn !== 'straight' });
      this.follow(ai, pick.edge, pick.edge.lanes[lane]);
      ai.lastEdge = pick.edge;
      ai.lastLane = lane;
    }
  }

  release(ai) {
    const i = this.list.indexOf(ai);
    if (i >= 0) this.list.splice(i, 1);
  }

  despawn(ai) {
    this.release(ai);
    this.game.vehicles.remove(ai.v);
  }

  honk(ai, force = false) {
    if (!force && ai.honkT > 0) return;
    ai.honkT = 3 + Math.random() * 3;
    this.game.audio?.play('horn', ai.v.x, ai.v.z);
  }

  // ------------------------------------------------------------------ driving
  people() {
    const g = this.game;
    const out = this.peopleBuf || (this.peopleBuf = []);
    out.length = 0;
    if (g.peds) for (const c of g.peds.characters()) out.push(c);
    g.police?.characters(out);
    if (g.player.state === 'foot' || g.player.state === 'knocked' || g.player.state === 'enter') out.push(g.player.ch);
    return out;
  }

  drive(ai, dt, people) {
    const v = ai.v;
    const R = this.roads;
    const f = ai.follower;
    if (v.reservedBy) {
      // Someone is pulling the driver out: stop.
      speedControl(v, 0);
      v.steer = 0;
      return;
    }
    f.advance(v, 3);
    if (f.remaining() < 10) this.extend(ai);
    ai.honkT -= dt;
    ai.angry = Math.max(0, ai.angry - dt);
    let desired = ai.lastEdge.speed * ai.speedF * (ai.angry > 0 ? 1.25 : 1);
    // Upcoming stop line (signals / yielding).
    const P = f.pts;
    for (let k = f.i; k < Math.min(P.length, f.i + 10); k++) {
      const p = P[k];
      if (p.turn && k === f.i) desired = Math.min(desired, 7.5);
      if (!p.stop) continue;
      const d = Math.hypot(p.x - v.x, p.z - v.z);
      if (d > 45) break;
      const node = p.stop.node;
      if (node.pass) continue; // the middle of a bridge, not a junction
      let stop = false;
      if (node.signal) {
        const st = R.signalFor(node, p.stop.dir, this.clock);
        if (st === 'red' || (st === 'yellow' && d > 10)) stop = true;
      }
      if (!stop && d < 14 && p.stop.dir !== 'R' && this.intersectionBusy(node, v)) stop = true;
      if (p.stop.dir === 'R') break; // the ring has right of way
      if (stop) desired = Math.min(desired, Math.sqrt(2 * 4.5 * Math.max(0, d - v.halfLength - 0.4)));
      else if (d < 18) desired = Math.min(desired, Math.max(8, desired * 0.85));
      break;
    }
    // A fight or a shoot-out on the way: stop short of it, then turn round.
    let hazard = false;
    for (const h of this.game.chaos?.hazards || []) {
      const rx = h.x - v.x;
      const rz = h.z - v.z;
      const along = rx * Math.sin(v.h) + rz * Math.cos(v.h);
      if (along < 0 || along > h.r + 32 || Math.abs(rx * Math.cos(v.h) - rz * Math.sin(v.h)) > h.r + 3) continue;
      const gap = along - h.r - v.halfLength;
      if (gap < -4) continue; // already in it: drive on out
      hazard = true;
      desired = Math.min(desired, Math.sqrt(2 * 4.5 * Math.max(0, gap - 3)));
    }
    ai.waitT = hazard && v.speed < 1.5 ? (ai.waitT || 0) + dt : 0;
    if (ai.waitT > 1.6 + (ai.speedF - 0.8) * 6) {
      ai.waitT = -4;
      this.turnBack(ai);
      ai.turnT = 7;
    }
    if (ai.turnT > 0) {
      ai.turnT -= dt;
      if (hazard) desired = Math.max(desired, 5);
    }
    // (For the staged pile-ups: one driver not looking, one dawdling.)
    if (ai.slowT > 0) {
      ai.slowT -= dt;
      desired = Math.min(desired, 3);
    }
    const blind = ai.blindT > 0;
    if (blind) {
      ai.blindT -= dt;
      desired = Math.min(9, Math.max(desired, 7));
    }
    // Keep distance from whatever is ahead.
    const ob = obstacleAhead(v, blind ? this.game.vehicles.list.filter((o) => o !== ai.blindTo) : this.game.vehicles.list, people, 30, v.bike ? 1.3 : 2.1);
    let blockedByPlayer = false;
    if (ob) {
      desired = Math.min(desired, Math.max(0, (ob.gap - 2.2) * 0.85), Math.sqrt(2 * 4.5 * Math.max(0, ob.gap - 2)));
      if (ob.gap < 1.2) desired = 0;
      blockedByPlayer = ob.other === this.game.player.vehicle || ob.other === this.game.player.ch;
    }
    // Stuck handling: honk at the player, back up from walls, or give up when unseen.
    if (desired > 2 && v.speed < 0.6 && !ob) ai.stuck += dt;
    else if (blockedByPlayer && v.speed < 0.6) {
      ai.stuck += dt * 0.5;
      if (ai.stuck > 2.5) this.honk(ai);
    } else ai.stuck = Math.max(0, ai.stuck - dt * 2);
    if (ai.reverseT > 0) {
      ai.reverseT -= dt;
      v.throttle = 0;
      v.brake = 0.8;
      v.handbrake = false;
      v.steer = -steerTo(v, f.next ? f.next.x : v.x, f.next ? f.next.z : v.z);
      return;
    }
    if ((ai.stuck > 4 && !ob) || (ai.still > 32 && ai.still % 8 < dt * 1.5)) {
      ai.reverseT = 1.6;
      ai.stuck = 0;
    }
    // Pull over for emergency vehicles coming up behind.
    let pull = 0;
    for (const s of this.sirens) {
      const rx = v.x - s.x;
      const rz = v.z - s.z;
      if (rx * rx + rz * rz > 900) continue;
      if (rx * Math.sin(s.h) + rz * Math.cos(s.h) > 0 && Math.sin(v.h) * Math.sin(s.h) + Math.cos(v.h) * Math.cos(s.h) > 0.5) pull = 1;
    }
    if (pull) desired = Math.min(desired, 3.5);
    speedControl(v, desired);
    const la = f.lookahead(v, 4.5 + v.speed * 0.45, TMP);
    if (v.bike && !pull) {
      // Riders keep to the right of their lane.
      la.x -= Math.cos(v.h) * 0.8;
      la.z += Math.sin(v.h) * 0.8;
    }
    if (pull) {
      la.x -= Math.cos(v.h) * 1.8;
      la.z += Math.sin(v.h) * 1.8;
    }
    v.steer = steerTo(v, la.x, la.z, 2.3);
  }

  intersectionBusy(node, self) {
    if (node.round) return this.ringBusy(node.round, self);
    if (node.ring) return this.roads.mergeBusy(node, self, this.game.vehicles.list);
    for (const o of this.game.vehicles.list) {
      if (o === self || !o.active || o.speed < 1.2) continue;
      if (Math.abs(o.x - node.x) < node.hx + 1 && Math.abs(o.z - node.z) < node.hz + 1) {
        // Crossing traffic only (not cars ahead going our way).
        const dot = Math.sin(o.h) * Math.sin(self.h) + Math.cos(o.h) * Math.cos(self.h);
        if (dot < 0.6) return true;
      }
    }
    return false;
  }

  /** Yield on entry: is anything circulating towards our entry point? */
  ringBusy(o, self) {
    // Angles with north as +90°, counter-clockwise increasing (the way the ring flows).
    const me = Math.atan2(-(self.z - o.z), self.x - o.x);
    for (const v of this.game.vehicles.list) {
      if (v === self || !v.active || v.speed < 1.2) continue;
      const d = Math.hypot(v.x - o.x, v.z - o.z);
      if (d > o.r + 0.5 || d < o.island) continue;
      const a = Math.atan2(-(v.z - o.z), v.x - o.x);
      let behind = me - a; // how far upstream of our entry it is
      while (behind < 0) behind += Math.PI * 2;
      while (behind > Math.PI * 2) behind -= Math.PI * 2;
      if (behind < 1.9 || behind > Math.PI * 2 - 0.35) return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ frame
  update(dt) {
    const g = this.game;
    const cam = this.game.camera.position;
    this.lights.update(dt, this.clock, cam.x, cam.z, this.game.settings.preset.drawDistance);
    this.sirens.length = 0;
    for (const o of g.vehicles.list) if (o.siren && o.speed > 4 && !o.wrecked) this.sirens.push(o);
    const p = g.player;
    const target = Math.round(g.settings.preset.traffic * this.density);
    // Maintain the population.
    this.spawnTimer -= dt;
    if (this.list.length < target && this.spawnTimer <= 0) {
      this.spawnTimer = 0.25;
      this.spawnOne();
    }
    const people = this.people();
    for (let i = this.list.length - 1; i >= 0; i--) {
      const ai = this.list[i];
      const v = ai.v;
      if (v.ai !== ai || !v.active) {
        this.release(ai);
        continue;
      }
      if (v.wrecked) {
        v.setDriverVisible(false);
        v.driver = null;
        v.ai = null;
        this.release(ai);
        continue;
      }
      const d = Math.hypot(v.x - p.x, v.z - p.z);
      if ((d > 185 && !g.isVisible(v.x, 1, v.z, 3)) || this.list.length > target + 3) {
        if (d > 60 && !g.isVisible(v.x, 1, v.z, 3)) {
          this.despawn(ai);
          continue;
        }
      }
      // (Longer than any red light: a jam nobody is going to sort out.)
      ai.still = v.speed < 0.5 ? (ai.still || 0) + dt : 0;
      if ((ai.stuck > 14 || ai.still > 40) && !g.isVisible(v.x, 1, v.z, 3)) {
        this.despawn(ai);
        continue;
      }
      this.drive(ai, dt, people);
    }
  }

  /** Fill the streets right away (new game / respawn). */
  populate() {
    const target = Math.round(this.game.settings.preset.traffic * this.density);
    for (let i = 0; i < target * 3 && this.list.length < target; i++) this.spawnOne(true);
  }

  reset() {
    for (const ai of [...this.list]) this.despawn(ai);
  }

  /** Remove every traffic car near a point (mission start areas). */
  clearArea(x, z, r) {
    for (const ai of [...this.list]) if (Math.hypot(ai.v.x - x, ai.v.z - z) < r) this.despawn(ai);
  }
}

import { VEHICLES, pickTrafficModel } from '../vehicles/VehicleCatalog.js';
import { PathFollower, steerTo, steerBack, speedControl, obstacleAhead, sideFree, crossingAhead } from './Driver.js';
import { AI } from '../config/tuning.js';
import { groundHeightAt } from '../world/CityLayout.js';
import { TrafficLights } from '../world/TrafficLights.js';
import { SQUARE } from '../world/SquareLayout.js';
import { RNG, damp } from '../core/math.js';

const TMP = { x: 0, z: 0 };
const TMP2 = { x: 0, z: 0 };
const desired0 = (ai) => ai.lastEdge.speed * ai.speedF;
const TURN_WEIGHTS = { straight: 5, right: 3, left: 2, uturn: 1 };

/**
 * Ambient traffic. Cars are spawned on lanes around the player (out of sight), follow the
 * lane graph with pure pursuit, obey the traffic signals, yield at busy intersections,
 * keep their distance and are recycled when far away. Every driver has a temper (AI.drivers): how
 * fast, how patient, how ready to overtake. They pass what is slow or broken down, brake hard for
 * whoever jumps out, stop after a crash, turn round where the road is blocked or shots are fired.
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
      for (const c of [v, other]) if (c?.ai?.kind === 'traffic' && other && speed > 3.5) this.crashed(c.ai, c === v ? other : v, speed);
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
      return this.place(forceModel || pickTrafficModel(() => this.rng.next()), e, lp.lane, lp.t, lp.h, lp.x, lp.z);
    }
    return null;
  }

  /** A new car with its driver in lane `lane` of edge `e`, fraction `t` along; `via` = the street it takes next. */
  place(model, e, lane, t, h, x, z, via = null) {
    const spec = VEHICLES[model];
    const v = this.game.vehicles.spawn(model, x, z, h, {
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
      lastLane: lane,
      via,
      stuck: 0,
      honkT: 0,
      reverseT: 0,
      angry: 0,
    };
    this.temper(ai);
    if (e.ring) ai.leave = lane === 2; // the outer lane leads out at the next mouth
    this.follow(ai, e, e.lanes[lane], t);
    this.extend(ai);
    v.ai = ai;
    v.driver = ai;
    const sp = e.speed * 0.6;
    v.vx = Math.sin(v.h) * sp;
    v.vz = Math.cos(v.h) * sp;
    this.list.push(ai);
    return ai;
  }

  /** What kind of driver this is. */
  temper(ai) {
    const D = Object.entries(AI.drivers);
    let x = this.rng.next() * D.reduce((s, [, d]) => s + d.w, 0);
    const [name, d] = D.find(([, k]) => (x -= k.w) <= 0) || D[0];
    ai.mood = name;
    ai.speedF = d.speed[0] + this.rng.next() * (d.speed[1] - d.speed[0]);
    ai.patience = d.patience * (0.8 + this.rng.next() * 0.5);
    ai.pass = null;
    ai.off = 0; // how far left of the lane they are driving (overtaking)
    ai.blockT = ai.crashT = ai.scareT = ai.brakeT = ai.lookT = 0;
    ai.skipT = 0;
    ai.id = this.nextId = (this.nextId || 0) + 1;
  }

  // ------------------------------------------------------------------ what happens around them
  /** After a crash the driver stops and takes stock; the hot ones have something to say. */
  crashed(ai, other, speed) {
    if (ai.crashT > 0 || ai.blindT > 0 || ai.slowT > 0 || ai.patrol) return;
    const hurried = ai.mood === 'hot' || ai.mood === 'hurried';
    ai.crashT = (speed > 9 ? 5 : 2.5) + this.rng.next() * (hurried ? 1.5 : 5);
    ai.crashSay = 0.6;
    ai.pass = null;
  }

  /** A shot, an explosion or a crash within earshot. */
  hear(type, x, z, loud) {
    for (const ai of this.list) {
      const v = ai.v;
      const d = Math.hypot(v.x - x, v.z - z);
      if (d > loud || ai.patrol || ai.blindT > 0) continue;
      const ahead = (x - v.x) * Math.sin(v.h) + (z - v.z) * Math.cos(v.h) > 0;
      if (type === 'crash') {
        if (ahead && d < 26) ai.lookT = 5; // drive past slowly and stare
        continue;
      }
      if (ai.scareT > 0) continue;
      ai.scareT = 7 + this.rng.next() * 5;
      if (ahead && d > 9 && v.speed < 16 && !v.bike) {
        // Not that way.
        ai.fleeT = 0.3 + this.rng.next() * 0.5;
      }
    }
  }

  /** Someone at the kerb waves: a free taxi close by, coming their way on the near side, stops. */
  hail(p, x, z) {
    for (const ai of this.list) {
      const v = ai.v;
      if (v.model !== 'taxi' || ai.pickup || ai.fare > 0 || ai.crashT > 0 || ai.scareT > 0 || ai.pass) continue;
      const rx = x - v.x;
      const rz = z - v.z;
      const along = rx * Math.sin(v.h) + rz * Math.cos(v.h);
      const right = -rx * Math.cos(v.h) + rz * Math.sin(v.h);
      if (along < 9 + v.speed * 0.9 || along > 48 || right < 1 || right > 7.5) continue;
      ai.pickup = { p, x, z, t: 0, here: false };
      return ai;
    }
    return null;
  }

  /** A free taxi comes along the street of someone who is waiting for one (in place of the next car). */
  sendCab(x, z) {
    const g = this.game;
    const n = this.roads.nearestLane(x, z);
    const e = n?.edge;
    if (!e || e.ring || n.dist > 6) return null;
    // Back along the streets that lead here, up to three junctions away; `way` = the streets to take.
    let tier = [{ e, way: [] }];
    for (let depth = 0; depth < 4 && tier.length; depth++) {
      const up = [];
      for (const { e: f, way } of tier) {
        const l = f.lanes[f.lanes.length - 1];
        for (const at of [0.85, 0.5, 0.15]) {
          if (!depth && (n.t - at) * l.len < 26) continue;
          const p = this.roads.laneAt(l, at);
          if (Math.hypot(p.x - g.player.x, p.z - g.player.z) < 30 || g.isVisible(p.x, 1, p.z, 4) || !g.vehicles.isClear(p.x, p.z, 9)) continue;
          return this.place('taxi', f, l.k, at, Math.atan2(p.dx, p.dz), p.x, p.z, way);
        }
        const node = this.roads.nodes[f.from];
        if (node.round) continue;
        for (const dir in node.inc) {
          const k = this.roads.edges[node.inc[dir]];
          const o = !k.ring && this.roads.nextOptions(k).find((q) => q.edge === f);
          if (o && (o.turn === 'straight' || o.turn === 'right')) up.push({ e: k, way: [f, ...way] });
        }
      }
      tier = up;
    }
    return null;
  }

  /** Is this vehicle not going anywhere: broken down, parked, or standing there with the player in it? */
  dead(o) {
    if (o.speed > 0.7) return false;
    if (!o.ai || o.wrecked) return true;
    return o.ai.kind === 'traffic' ? o.ai.crashT > 0 || !!o.ai.pickup : o.ai.state === 'stop' || o.ai.state === 'stopped' || o.ai.state === 'empty';
  }

  /** Room to go round `o`? Returns how far to the left (+) or right (-), or 0. */
  wayRound(ai, o, front) {
    const g = this.game;
    const v = ai.v;
    const fx = Math.sin(v.h);
    const fz = Math.cos(v.h);
    const rx = o.x - v.x;
    const rz = o.z - v.z;
    const along = rx * fx + rz * fz;
    const left = rx * fz - rz * fx;
    const turn = Math.abs(Math.sin((o.h || 0) - v.h));
    const need = (o.halfWidth || 0.4) + turn * ((o.halfLength || 0.4) - (o.halfWidth || 0.4)) + v.halfWidth + 0.55;
    for (const side of [1, -1]) {
      const lat = left + side * need;
      if (Math.abs(lat) > 5.4) continue;
      // Road all the way (never over the pavement), nothing solid, nobody coming.
      let ok = true;
      for (let k = 0; k <= along + 6 && ok; k += 3) {
        for (const e of [lat - v.halfWidth, lat + v.halfWidth]) if (groundHeightAt(v.x + fx * k + fz * e, v.z + fz * k - fx * e) > 0.08) ok = false;
      }
      if (!ok || !sideFree(v, lat, g.vehicles.list, Math.max(front, along + 7), 6, o)) continue;
      const x0 = v.x + fz * lat;
      const z0 = v.z - fx * lat;
      if (g.physics.raycast(x0, 0.7, z0, x0 + fx * (along + 6), 0.7, z0 + fz * (along + 6), 0.4) < 1) continue;
      return lat;
    }
    return 0;
  }

  /** Decides on overtaking and keeps the manoeuvre going. Returns the thing being passed, if any. */
  overtake(ai, ob, desired, stopIn, dt) {
    const v = ai.v;
    const P = ai.pass;
    if (P) {
      P.t += dt;
      const o = P.o;
      const along = (o.x - v.x) * Math.sin(v.h) + (o.z - v.z) * Math.cos(v.h);
      const past = along < -((o.halfLength || 0.5) + v.halfLength + 1);
      if (past || P.t > 14 || o.active === false || (o.speed || 0) > v.speed + 6) ai.pass = null;
      return ai.pass?.o || null;
    }
    if (!ob || ai.pickup || ai.lastEdge.ring || v.reservedBy) {
      ai.blockT = Math.max(0, ai.blockT - dt * 2);
      return null;
    }
    const o = ob.other;
    const car = !!o.halfLength;
    const os = car ? o.speed : o.horizontalSpeed || 0;
    const gone = car ? this.dead(o) : os < 0.3 && ai.blockT > 5;
    const slow = car && !gone && os > 0.8 && os < desired0(ai) * 0.62 && Math.cos(o.h - v.h) > 0.7;
    if (!gone && !slow) {
      ai.blockT = Math.max(0, ai.blockT - dt);
      return null;
    }
    ai.blockT += dt;
    const wait = gone ? (o === this.game.player.vehicle ? ai.patience : 0.6 + ai.patience * 0.12) : ai.patience * 0.7;
    if (ai.blockT < wait || ob.gap > 24) return null;
    // Not just before the lights, unless the way is really blocked.
    if (slow && (stopIn < 32 || ai.mood === 'timid')) return null;
    if (gone && ob.gap < 3.4 && v.speed < 1) {
      // Too close to swing out: a little backwards first, when there is room.
      if (ai.reverseT <= 0 && !(ai.backT > 0) && sideFree(v, 0, this.game.vehicles.list, 0, 4.5, o)) {
        ai.reverseT = 1.15;
        ai.straight = true;
        ai.backT = 4;
      }
      return null;
    }
    const lat = this.wayRound(ai, o, slow ? 24 : 10);
    if (lat) {
      ai.pass = { o, lat, t: 0 };
      ai.blockT = 0;
      this.passes = (this.passes || 0) + 1;
      return o;
    }
    // No way past at all: turn round.
    if (gone && ai.blockT > 5 + ai.patience * 1.5) {
      ai.blockT = -6;
      if (this.turnBack(ai)) ai.turnT = 7;
    }
    return null;
  }

  /** Takes a car (back) into the traffic, from wherever it stands. False when no lane is near. */
  adopt(v) {
    const fx = Math.sin(v.h);
    const fz = Math.cos(v.h);
    const n = this.roads.nearestLane(v.x, v.z, (e, l, dx, dz) => dx * fx + dz * fz > 0.2);
    if (!n || n.dist > 12) return false;
    const ai = { kind: 'traffic', v, follower: new PathFollower(), lastEdge: n.edge, lastLane: n.lane, stuck: 0, honkT: 0, reverseT: 0, angry: 0 };
    this.temper(ai);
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
      if (ai.via?.length) {
        const next = ai.via.shift();
        pick = opts.find((o) => o.edge === next) || pick;
        x = 1e9;
      }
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
    this.game.peds?.mind.noise('horn', ai.v.x, ai.v.z);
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
    ai.scareT = Math.max(0, ai.scareT - dt);
    ai.lookT = Math.max(0, ai.lookT - dt);
    ai.backT = Math.max(0, (ai.backT || 0) - dt);
    if (ai.fare > 0) ai.fare -= dt;
    if (ai.fleeT > 0 && (ai.fleeT -= dt) <= 0 && this.turnBack(ai)) ai.turnT = 6;
    let desired = desired0(ai) * (ai.angry > 0 ? 1.25 : 1) * (ai.scareT > 0 ? 1.35 : 1);
    if (ai.lookT > 0) desired = Math.min(desired, 6.5);
    let stopIn = 99;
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
      stopIn = d;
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
    const all = this.game.vehicles.list;
    let ob = obstacleAhead(v, blind ? all.filter((o) => o !== ai.blindTo) : all, people, 30, v.bike ? 1.3 : 2.1);
    const passing = blind ? null : this.overtake(ai, ob, desired, stopIn, dt);
    ai.swing = 1;
    if (passing) {
      // How far ahead it still is and how far out to its side we are, measured along whichever of the
      // two runs straight (our own nose points out of the lane while we swing).
      const o = passing;
      const turned = Math.abs(Math.sin((o.h || 0) - v.h));
      const ref = o.halfLength && turned < 0.6 ? o.h : v.h;
      const ahead = Math.abs((o.x - v.x) * Math.sin(ref) + (o.z - v.z) * Math.cos(ref)) - v.halfLength - (o.halfLength || 0.4);
      const side = Math.abs((o.x - v.x) * Math.cos(ref) - (o.z - v.z) * Math.sin(ref));
      const front = (o.x - v.x) * Math.sin(v.h) + (o.z - v.z) * Math.cos(v.h) > 0;
      if (front && side < v.halfWidth + (o.halfWidth || 0.4) + 0.12 + (ref === v.h ? turned * (o.halfLength || 0) : 0)) {
        // Not out far enough yet: slowly, turning harder, and back a little if there is no room left to swing.
        if (ahead < 5) ai.swing = 2.4;
        desired = Math.min(desired, Math.max(2, Math.min(8, (o.speed || 0) + ahead * 0.6)));
        if (ahead < 0.35) {
          desired = 0;
          if (v.speed < 0.5 && ai.reverseT <= 0 && !(ai.backT > 0) && sideFree(v, 0, all, 0, 4.5, o)) {
            // Backing up as we stand would only undo what has been won to the side: square up with
            // the lane on the way, and far enough to get past with the next go.
            ai.reverseT = sideFree(v, 0, all, 0, 8.5, o) ? 2.6 : 1.5;
            ai.straight = true;
            ai.square = o.halfLength && Math.cos(o.h - v.h) > 0.3 ? o.h : null;
            ai.backT = 4;
          }
        }
      } else desired = Math.min(desired * 1.15, (o.speed || 0) + 8);
      if (ob?.other === o) ob = null;
      // Somebody has turned up on that side after all.
      if (!sideFree(v, ai.pass.lat - ai.off, all, 7, 0, passing) && Math.abs(ai.off) < 1) ai.pass = null;
    }
    ai.off = damp(ai.off, ai.pass ? ai.pass.lat : 0, ai.pass ? 2.6 : 1.8, dt);
    let blockedByPlayer = false;
    if (ob) {
      desired = Math.min(desired, Math.max(0, (ob.gap - 2.2) * 0.85), Math.sqrt(2 * 4.5 * Math.max(0, ob.gap - 2)));
      if (ob.gap < 1.2) desired = 0;
      blockedByPlayer = ob.other === this.game.player.vehicle || ob.other === this.game.player.ch;
    }
    // Emergency stop: something is right in front, or about to be.
    let hard = false;
    if (v.speed > 4 && !blind) {
      if (ob) {
        const o = ob.other;
        const os = (o.vx || 0) * Math.sin(v.h) + (o.vz || 0) * Math.cos(v.h);
        const closing = v.speed - os;
        hard = closing > 3 && ob.gap - 0.8 < (closing * closing) / 13;
      }
      const cut = !hard && crossingAhead(v, this.crossers(people));
      if (cut) {
        desired = Math.min(desired, Math.max(0, (cut.gap - 1.5) * 1.1));
        if (cut.gap < 3 + v.speed * 0.75) (hard = true), (ob = cut);
      }
      if (hard && ai.brakeT <= 0) {
        ai.brakeT = 2.5;
        this.brakes = (this.brakes || 0) + 1;
        if (ai.mood !== 'timid') this.honk(ai);
        this.game.talk?.say(ob.other.halfLength ? 'driverHot' : 'driverPed', v);
      }
    }
    ai.brakeT = Math.max(0, ai.brakeT - dt);
    // After a crash: stop, a word or two, then on with it.
    if (ai.crashT > 0) {
      ai.crashT -= dt;
      desired = 0;
      if (ai.crashSay > 0 && (ai.crashSay -= dt) <= 0 && ai.mood !== 'timid') this.game.talk?.say('driverCrash', v);
    }
    // A fare at the kerb.
    let kerb = 0;
    if (ai.pickup) {
      const k = ai.pickup;
      k.t += dt;
      const along = (k.x - v.x) * Math.sin(v.h) + (k.z - v.z) * Math.cos(v.h) + v.halfLength * 0.22;
      kerb = 1.1;
      desired = Math.min(desired, Math.sqrt(2 * 3 * Math.max(0, along)));
      if (v.speed < 0.7 && (along < 1.4 || (along < 7 && k.t > 7))) k.here = true; // (or as near as they can get)
      if (k.here) desired = 0;
      if (k.t > 24 || along < -4 || k.p.act?.cab !== ai) ai.pickup = null;
    }
    // Stuck handling: honk at the player, back up from walls, or give up when unseen.
    if (desired > 2 && v.speed < 0.6 && !ob) ai.stuck += dt;
    else if (blockedByPlayer && v.speed < 0.6) {
      ai.stuck += dt * 0.5;
      if (ai.stuck > ai.patience * 0.5) {
        if (ai.honkT <= 0) this.game.talk?.say('driverHot', v);
        this.honk(ai);
      }
    } else ai.stuck = Math.max(0, ai.stuck - dt * 2);
    if (ai.reverseT > 0) {
      ai.reverseT -= dt;
      v.throttle = 0;
      v.brake = 0.8;
      v.handbrake = false;
      if (ai.straight) v.steer = ai.square != null ? steerBack(v, v.x + Math.sin(ai.square) * 9, v.z + Math.cos(ai.square) * 9) : 0;
      else v.steer = steerBack(v, f.next ? f.next.x : v.x, f.next ? f.next.z : v.z);
      if (ai.reverseT <= 0) {
        ai.straight = false;
        ai.square = null;
      }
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
    if (hard) {
      v.throttle = 0;
      v.brake = 1;
    }
    const la = f.lookahead(v, 4.5 + v.speed * 0.45, TMP);
    if (Math.abs(ai.off) > 0.05) {
      // Out of the lane to pass something, along the direction the lane runs here.
      const far = f.lookahead(v, 14 + v.speed * 0.5, TMP2);
      const l = Math.hypot(far.x - v.x, far.z - v.z) || 1;
      const px = l > 4 ? (far.x - v.x) / l : Math.sin(v.h);
      const pz = l > 4 ? (far.z - v.z) / l : Math.cos(v.h);
      la.x += pz * ai.off * ai.swing;
      la.z -= px * ai.off * ai.swing;
    }
    if (kerb) {
      la.x -= Math.cos(v.h) * kerb;
      la.z += Math.sin(v.h) * kerb;
    }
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

  /** What may cut across a driver's path: people on the road and the player's car. */
  crossers(people) {
    const out = this.crossBuf || (this.crossBuf = []);
    if (this.crossAt === this.frame) return out;
    this.crossAt = this.frame;
    out.length = 0;
    for (const c of people) if (c.horizontalSpeed > 1.2) out.push(c);
    const pv = this.game.player.driving;
    if (pv && pv.speed > 1.5) out.push(pv);
    return out;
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
    const w = g.peds?.mind.waiting();
    if (w) {
      // The taxi takes the place of a car nobody is looking at.
      if (this.list.length >= target) {
        const far = this.list.filter((a) => !a.patrol && !a.pickup && !(a.blindT > 0) && !(a.slowT > 0) && Math.hypot(a.v.x - p.x, a.v.z - p.z) > 60 && !g.isVisible(a.v.x, 1, a.v.z, 3));
        if (far.length) this.despawn(far[0]);
      }
      w.sent = this.sendCab(w.x, w.z);
    }
    const people = this.people();
    this.frame = (this.frame || 0) + 1;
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
      // Cars far off are steered every third frame.
      ai.skipT += dt;
      if (d < 95 || (this.frame + ai.id) % 3 === 0) {
        this.drive(ai, ai.skipT, people);
        ai.skipT = 0;
      }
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

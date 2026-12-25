import { StreetScenes } from './StreetScenes.js';
import { PedMind } from './PedMind.js';
import { sendRound, flankGoal } from './Tactics.js';
import { behind, leaveCover, eyeOf } from './Gunner.js';
import { Character } from '../entities/Character.js';
import { randomAppearance, gangAppearance, applyLook, prepareLook, archetypeWeight, ARCHETYPES } from '../entities/CharacterModel.js';
import { WEAPONS } from '../combat/Weapons.js';
import { holdWeapon } from '../combat/Weapons.js';
import { PedGraph } from './PedGraph.js';
import { RNG, clamp, damp, dampAngle, wrapAngle } from '../core/math.js';
import { MELEE, AI } from '../config/tuning.js';
import { HEALTH } from '../config/weapons.js';
import { groundHeightAt, waterDepthAt, zoneAt, LAKE_BOX, SERVICES, GANG_TURFS } from '../world/CityLayout.js';

const RUN = 5.0;
const NEAR_LOD = 26; // full face and clothing detail inside this distance
const SIT_TIME = [8, 26];
const VEH = [];
const IDLE_GESTURES = ['phone', 'cross', 'talk', null, null];

/**
 * Ambient pedestrians. They stroll the sidewalk network, wait for the walk signal at crossings,
 * sit on benches, jump out of the way of cars and can be knocked down (which counts as a crime when
 * the player is driving). What they notice and how each of them takes it is up to their mind
 * (PedMind.js). Characters are pooled.
 */
export class PedSystem {
  constructor(game) {
    this.game = game;
    this.graph = new PedGraph();
    this.rng = new RNG(9171);
    this.list = [];
    this.pool = [];
    this.standing = [];
    this.benchUsers = new Map();
    this.spawnTimer = 0;
    this.yelpT = 0;
    this.frame = 0;
    game.peds = this;
    this.mind = new PedMind(this);
    this.nextId = 0;
    this.riding = 0; // passengers sitting in the player's car (missions/Actor.js)
    this.scenes = new StreetScenes(game);
    this.gangs = GANG_TURFS.map((t, i) => ({ id: i, x: t.x, z: t.z, members: [], hostile: false, cool: 0, placed: false }));
    const bus = game.bus;
    bus.on('character-hit', (e) => e.ch.ped && this.onHit(e.ch.ped, e.v, e.speed, e.nx, e.nz));
    bus.on('explosion', ({ x, z }) => this.onExplosion(x, z));
    bus.on('carjack', ({ v }) => this.onCarjack(v));
    bus.on('rider-thrown', (e) => this.throwRider(e));
  }

  get clock() {
    return this.game.world.time;
  }

  /** Standing/walking pedestrians, for drivers to avoid. */
  characters() {
    return this.standing;
  }

  // ------------------------------------------------------------------ pool & spawning
  /** Which kinds of people fit a place: people in light clothes by the lake, office workers among the towers. */
  lookHint(x, z) {
    const off = Math.hypot(Math.max(LAKE_BOX.x0 - x, 0, x - LAKE_BOX.x1), Math.max(LAKE_BOX.z0 - z, 0, z - LAKE_BOX.z1));
    const beach = Math.max(0, 1 - off / 40);
    const city = { tall: 0.9, city: 0.35, bazaar: 0.5 }[zoneAt(x, z)] ?? 0;
    const hosp = SERVICES.find((s) => s.kind === 'heal');
    const medic = hosp ? Math.max(0, 1 - Math.hypot(x - hosp.x, z - hosp.z) / 45) : 0;
    return { beach, city: city * (1 - beach), medic };
  }

  /**
   * The town's people: a fixed cast, modelled once while the game loads and then used again and
   * again. Building a person on the spot costs a visible hitch on a phone.
   */
  async prepareCast(step) {
    const rng = () => this.rng.next();
    const kinds = Object.keys(ARCHETYPES);
    this.cast = [];
    this.gangCast = [];
    const total = this.game.settings.level === 'low' ? 18 : 28;
    for (let i = 0; i < total; i++) this.cast.push({ look: randomAppearance(rng, {}, i < kinds.length * 2 ? kinds[i % kinds.length] : null), users: 0 });
    for (let i = 0; i < 6; i++) this.gangCast.push({ look: gangAppearance(rng), users: 0 });
    let t = performance.now();
    for (const c of [...this.cast, ...this.gangCast]) {
      prepareLook(c.look);
      if (performance.now() - t < 40) continue;
      await step?.();
      t = performance.now();
    }
  }

  /** Someone from the cast who fits the place and is not already around. */
  pickCast(cast, hint) {
    let best = null;
    let score = -1;
    for (const c of cast) {
      const s = ((hint ? archetypeWeight(c.look.archetype, hint) : 1) * (0.15 + this.rng.next())) / (1 + c.users * c.users * 40);
      if (s > score) {
        score = s;
        best = c;
      }
    }
    return best;
  }

  wear(p, c) {
    if (p.cast) p.cast.users--;
    p.cast = c;
    c.users++;
    p.look = c.look;
  }

  obtain(x = this.game.player.x, z = this.game.player.z, gang = false, only = null) {
    let p = this.pool.pop();
    const who = only ? { look: only, users: 0 } : gang ? this.pickCast(this.gangCast) : this.pickCast(this.cast, this.lookHint(x, z));
    const look = who.look;
    if (!p) {
      const ch = new Character(this.game.scene, look, { shadow: false, lod: 1 });
      p = { ch, look, lod: 1 };
      ch.ped = p;
    } else {
      p.lod = 1;
      applyLook(p.ch.mesh, look, 1);
    }
    this.wear(p, who);
    p.ch.look = look;
    p.ch.anim.bulk = look.build || 1;
    const ch = p.ch;
    ch.mesh.castShadow = !!this.game.settings.preset.pedShadows;
    ch.setVisible(true);
    ch.ignoreVehicle = null;
    ch.animState.mode = 'locomotion';
    ch.animState.speed = 0;
    Object.assign(ch.animState, { aim: 0, atk: null, guard: false, gesture: null, recoil: 0, duck: 0, limp: 0, fall: null, reload: -1, crouch: 0, tuck: 0, cover: 0, lean: 0 });
    ch.legT = ch.armT = ch.loadT = 0;
    ch.mag = null;
    holdWeapon(ch, null);
    p.agent = null;
    Object.assign(p, {
      active: true,
      state: 'walk',
      t: 0,
      health: 100,
      prev: -1,
      node: -1,
      cross: null,
      hurry: false,
      laneOff: 0.1 + this.rng.next() * 0.4,
      walk: (1.1 + this.rng.next() * 0.55) * (look.pace || 1),
      fleeX: 0,
      fleeZ: 0,
      fleeT: 0,
      bench: null,
      hitCd: 0,
      animAcc: 0,
      senseT: this.rng.next() * 0.2,
      alert: 0.25 + this.rng.next() * 0.75,
      stuckT: 0,
      lastX: 0,
      lastZ: 0,
      detourT: 0,
      extra: false,
      outlaw: false, // one of those a mission is about: nobody calls the police for them
      far: false,
      deadT: 0,
      gang: null,
      scene: null, // the queue or stall they belong to (StreetScenes.js)
      weapon: null,
      dropped: false,
      fell: false,
      crimeAt: -1e9,
      faceH: undefined,
      los: false,
      losT: 0,
      provoked: false,
      fightT: 0,
      atkCd: 0,
      atkT: -1,
      atkName: null,
      phone: this.rng.chance(0.1),
      idleGesture: this.rng.pick(IDLE_GESTURES),
    });
    p.id = this.nextId++;
    p.skipT = 0;
    p.brokeAt = 0;
    p.saidCover = p.arriving = p.helped = false;
    p.flank = null;
    p.cover = null;
    p.coverT = p.noCover = p.blindT = 0;
    this.mind.init(p);
    this.list.push(p);
    return p;
  }

  release(p) {
    this.mind.drop(p);
    this.mind.turns.drop(p);
    this.game.talk?.hush(p.ch);
    if (p.agent) this.game.chaos.onReleased(p);
    if (p.bench) this.benchUsers.delete(p.bench);
    p.bench = null;
    if (p.gang) {
      const k = p.gang.members.indexOf(p);
      if (k >= 0) p.gang.members.splice(k, 1);
      p.gang = null;
    }
    holdWeapon(p.ch, null);
    if (p.cast) p.cast.users--;
    p.cast = null;
    p.active = false;
    p.ch.setVisible(false);
    const i = this.list.indexOf(p);
    if (i >= 0) this.list.splice(i, 1);
    this.pool.push(p);
  }

  spawnOne(initial = false) {
    const g = this.game;
    const px = g.player.x;
    const pz = g.player.z;
    for (let tries = 0; tries < 10; tries++) {
      const pt = this.graph.randomPoint(() => this.rng.next(), px, pz);
      const d = Math.hypot(pt.x - px, pt.z - pz);
      if (d > 95 || d < (initial ? 6 : 34)) continue;
      if (!initial && g.isVisible(pt.x, 1, pt.z, 1.5)) continue;
      const p = this.obtain(pt.x, pt.z);
      const e = pt.edge;
      const forward = this.rng.chance(0.5);
      p.prev = forward ? e.a : e.b;
      p.node = forward ? e.b : e.a;
      const A = this.graph.nodes[p.prev];
      const B = this.graph.nodes[p.node];
      p.ch.teleport(pt.x, pt.z, Math.atan2(B.x - A.x, B.z - A.z));
      this.setTarget(p);
      return p;
    }
    return null;
  }

  populate() {
    const target = this.targetCount();
    for (let i = 0; i < target * 2 && this.list.length < target; i++) this.spawnOne(true);
    this.scenes.update(0, true);
  }

  targetCount() {
    const h = this.game.world.hours;
    const night = h < 6 || h > 21.5 ? 0.55 : 1;
    return Math.round(this.game.settings.preset.peds * night) - this.riding;
  }

  reset() {
    for (const p of [...this.list]) this.release(p);
    this.scenes.reset();
    this.mind.reset();
    this.benchUsers.clear();
    for (const t of this.gangs) {
      t.members.length = 0;
      t.hostile = false;
      t.cool = 0;
    }
  }

  // ------------------------------------------------------------------ navigation
  /** Aim at the current node, offset to the right of the walking direction (two-way flow). */
  setTarget(p) {
    const N = this.graph.nodes;
    const B = N[p.node];
    const A = p.prev >= 0 ? N[p.prev] : null;
    let dx = A ? B.x - A.x : 0;
    let dz = A ? B.z - A.z : 1;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    p.dirX = dx;
    p.dirZ = dz;
    p.tx = B.x - dz * p.laneOff;
    p.tz = B.z + dx * p.laneOff;
  }

  /** Reached `p.node`: choose what to do next. */
  arrive(p) {
    const N = this.graph.nodes;
    const n = N[p.node];
    p.cross = null;
    p.hurry = false;
    if (this.mind.routine(p, n)) return;
    // Sometimes take a seat on a free bench nearby (after lunch more than in the rush hour).
    if (this.rng.chance(this.mind.day().sit)) {
      const b = this.freeBench(n.x, n.z, 9);
      if (b) {
        p.bench = b;
        this.benchUsers.set(b, p);
        p.state = 'toBench';
        const fx = Math.sin(b.rot);
        const fz = Math.cos(b.rot);
        const ax = Math.cos(b.rot);
        const az = -Math.sin(b.rot);
        const side = (n.x - b.x) * ax + (n.z - b.z) * az > 0 ? 1 : -1;
        p.tx = b.x + ax * side * 1.35 + fx * 0.55;
        p.tz = b.z + az * side * 1.35 + fz * 0.55;
        return;
      }
    }
    if (this.rng.chance(0.06)) {
      p.state = 'idle';
      p.t = 2 + this.rng.next() * 4;
      return;
    }
    this.chooseNext(p);
  }

  chooseNext(p, avoidCrossing = false) {
    const n = this.graph.nodes[p.node];
    let opts = n.links.filter((l) => l.to !== p.prev && !(avoidCrossing && l.cross));
    if (!opts.length) opts = n.links;
    // Not back to where something frightening happened a moment ago.
    const N = this.graph.nodes;
    const now = this.clock;
    const weight = (l) => (l.cross ? 0.7 : 1) * (p.mem.list.length ? 1.02 - p.mem.danger(N[l.to].x, N[l.to].z, now) : 1);
    let total = 0;
    for (const l of opts) total += weight(l);
    let x = this.rng.next() * total;
    let pick = opts[0];
    for (const l of opts) {
      x -= weight(l);
      if (x <= 0) {
        pick = l;
        break;
      }
    }
    p.prev = p.node;
    p.node = pick.to;
    this.setTarget(p);
    if (pick.cross) {
      p.cross = pick;
      p.state = 'wait';
      p.t = 0;
    } else p.state = 'walk';
  }

  freeBench(x, z, r) {
    const benches = this.game.world.props.items.bench;
    for (const b of benches) {
      if (b.broken || this.benchUsers.has(b)) continue;
      if ((b.x - x) ** 2 + (b.z - z) ** 2 < r * r) return b;
    }
    return null;
  }

  /** May a pedestrian waiting at `p.prev` start crossing towards `p.node`? */
  canCross(p) {
    const link = p.cross;
    if (!link) return true;
    const roads = this.game.world.roads;
    const rn = roads.nodes[link.cross.node];
    const w = roads.pedWindow(rn, link.cross.axis, this.clock);
    if (w === 0) return false;
    if (w > 0) return w > (link.edge.len / p.walk) * 0.7;
    // Unsignalled: look for approaching cars.
    const A = this.graph.nodes[p.prev];
    const B = this.graph.nodes[p.node];
    const mx = (A.x + B.x) / 2;
    const mz = (A.z + B.z) / 2;
    for (const v of this.game.vehicles.near(mx, mz, 30, VEH)) {
      const sp = v.speed;
      if (sp < 1.2) continue;
      const toward = ((mx - v.x) * v.vx + (mz - v.z) * v.vz) / sp;
      if (toward > 0 && toward / sp < 4.5) return false;
    }
    return true;
  }

  // ------------------------------------------------------------------ reactions
  flee(p, x, z, time = 6) {
    if (!p.active || p.state === 'dead' || p.state === 'down' || p.state === 'knocked' || p.state === 'getup' || p.state === 'fight' || p.gang || p.agent) return;
    if (p.state === 'sit') this.standUp(p);
    p.fleeX = x;
    p.fleeZ = z;
    p.fleeT = Math.max(p.fleeT, time * (0.7 + this.rng.next() * 0.6));
    if (p.state !== 'flee' && p.state !== 'dodge' && this.yelpT <= 0 && this.rng.chance(0.5)) {
      this.yelpT = 0.5;
      this.game.audio?.play('yelp', p.ch.x, p.ch.z);
    }
    if (p.state !== 'dodge') p.state = 'flee';
  }

  /**
   * Shots or worse: everyone within `radius` takes notice, each in their own way; with `gun` (the
   * player shooting) gangs nearby join the fight.
   */
  panic(x, z, radius, time, gun = false, type = 'gun') {
    const r2 = radius * radius;
    if (gun) {
      for (const p of this.list) if (p.gang && p.state !== 'dead' && (p.ch.x - x) ** 2 + (p.ch.z - z) ** 2 < Math.min(r2, 28 * 28)) this.gangAlert(p.gang);
    }
    this.mind.noise(type, x, z, { loud: radius, who: gun ? 'player' : null });
  }

  dodge(p, dx, dz, v) {
    if (p.state === 'sit') this.standUp(p);
    p.state = 'dodge';
    p.t = 0.75;
    p.dodgeX = dx;
    p.dodgeZ = dz;
    p.fleeX = v.x;
    p.fleeZ = v.z;
    p.fleeT = v.driver === 'player' && p.trait === 'timid' ? 4 + this.rng.next() * 3 : 0;
    p.dodged = v.driver === 'player' ? 'player' : 'car';
    if (this.yelpT <= 0) {
      this.yelpT = 0.4;
      this.game.audio?.play('yelp', p.ch.x, p.ch.z);
    }
  }

  standUp(p) {
    const b = p.bench;
    if (b) {
      this.benchUsers.delete(b);
      p.ch.teleport(b.x + Math.sin(b.rot) * 0.75, b.z + Math.cos(b.rot) * 0.75, b.rot);
    }
    p.bench = null;
    p.state = 'walk';
    this.setTarget(p);
  }

  onHit(p, v, speed, nx, nz) {
    if (!p.active || p.state === 'dead' || p.hitCd > 0) return;
    const g = this.game;
    if (p.state === 'sit') this.standUp(p);
    p.hitCd = 0.6;
    p.health -= Math.max(10, (speed - 2) * 9);
    // (In the city's own quarrels nobody dies; they are out of it.)
    if (p.agent) p.health = Math.max(p.agent.spare || (v.driver !== 'player' ? 12 : -1), p.health);
    const ch = p.ch;
    ch.ignoreVehicle = v;
    ch.vx = v.vx * 0.75 + nx * 2.5;
    ch.vz = v.vz * 0.75 + nz * 2.5;
    ch.vy = Math.min(6.5, 2 + speed * 0.18);
    ch.grounded = false;
    ch.y += 0.05;
    p.state = 'knocked';
    p.t = 0;
    g.audio?.play('hit', ch.x, ch.z);
    if (this.yelpT <= 0) {
      this.yelpT = 0.3;
      g.audio?.play('yelp', ch.x, ch.z);
    }
    g.fx?.burst('dust', ch.x, ch.y + 0.4, ch.z, 6);
    const byPlayer = v.driver === 'player';
    if (byPlayer) {
      g.camRig.shake(0.25);
      if (p.agent) g.chaos.onHurt(p, 40, p.health <= 0, true);
      else this.reportAttack(p, p.health <= 0);
      if (p.gang) this.gangAlert(p.gang);
    }
    if (p.health <= 0) this.onKilled(p);
    this.mind.noise('hurt', ch.x, ch.z, { victim: p, who: byPlayer ? 'player' : null, loud: 24 });
  }

  // ------------------------------------------------------------------ fighting
  /** Bullet, punch or bat hit (from the combat system). */
  /** Reports an attack by the player to the police: one assault per victim every few seconds, then the kill. */
  reportAttack(p, dead) {
    const g = this.game;
    const now = g.world.time;
    if (p.outlaw || (!dead && now - p.crimeAt < 4)) return;
    p.crimeAt = now;
    g.bus.emit('crime', { type: dead ? 'kill' : 'assault', x: p.ch.x, z: p.ch.z, victim: 'ped' });
  }

  damage(p, amount, dx, dz, byPlayer, kind, knock = false) {
    if (!p.active || p.state === 'dead' || p.fell) return;
    const g = this.game;
    const ch = p.ch;
    if (p.state === 'sit') this.standUp(p);
    else if (p.state === 'toBench') this.abandonBench(p);
    p.health -= amount;
    if (p.agent) p.health = Math.max(p.agent.spare || (byPlayer ? -999 : 12), p.health);
    const dead = p.health <= 0;
    if (dead && kind === 'bullet' && !knock) {
      // Shot: goes down where they stand, each time in another way.
      p.fell = true;
      ch.fall(dx, dz, g.combat.hitAt);
      p.state = 'down';
      p.t = 1;
      this.clearCombatAnim(p);
    } else if (dead || knock) {
      p.fell = dead;
      const f = kind === 'bullet' ? 1.8 : kind === 'bat' ? 4.2 : 3.2;
      ch.vx = dx * f;
      ch.vz = dz * f;
      ch.vy = dead && kind === 'bullet' ? 1.3 : 2.5;
      ch.grounded = false;
      ch.y += 0.03;
      p.state = 'knocked';
      p.t = 0;
      this.clearCombatAnim(p);
    } else if (p.atkT >= 0) {
      // A blow breaks off the one they were throwing.
      p.atkT = -1;
      ch.animState.atk = null;
      p.atkCd = Math.max(p.atkCd, 0.45);
    }
    if (this.yelpT <= 0) {
      this.yelpT = 0.35;
      g.audio?.play('yelp', ch.x, ch.z);
    }
    if (dead) this.onKilled(p);
    if (kind === 'bullet') this.panic(ch.x, ch.z, 26, 7);
    else this.mind.noise('fight', ch.x, ch.z, { victim: p, who: byPlayer ? 'player' : null });
    if (byPlayer) p.mem.add('attack', ch.x, ch.z, this.clock, 'player');
    if (p.agent) {
      g.chaos.onHurt(p, amount, dead, byPlayer);
      return;
    }
    if (byPlayer) {
      this.reportAttack(p, dead);
      if (!dead) this.provoke(p, kind);
    }
  }

  /** Cash (and a gang member's weapon) drops where someone falls. */
  onKilled(p) {
    const c = this.game.combat;
    if (!c || p.dropped) return;
    p.dropped = true;
    const ch = p.ch;
    if (p.gang) {
      c.dropPickup('cash', ch.x + 0.6, ch.z + 0.3, { amount: 20 + Math.round(this.rng.next() * 60) });
      if (p.weapon) c.dropPickup('weapon', ch.x - 0.5, ch.z - 0.4, { weapon: p.weapon, amount: p.weapon === 'pistol' ? 18 : 0 });
    } else if (this.rng.chance(p.look.archetype === 'business' ? 0.8 : 0.4)) {
      const rich = p.look.archetype === 'business' || p.look.archetype === 'tourist';
      c.dropPickup('cash', ch.x + 0.5, ch.z + 0.3, { amount: Math.round((rich ? 25 : 5) + this.rng.next() * (rich ? 70 : 30)) });
    }
  }

  /** The player attacked this person: tough types fight back, the rest run. */
  provoke(p, kind) {
    if (p.gang) {
      this.gangAlert(p.gang);
      return;
    }
    const pl = this.game.player;
    const armed = this.game.combat?.weapon.kind === 'gun';
    const tough = p.look.temper === 'fight' ? p.trait !== 'timid' : p.trait === 'hot' || (p.trait === 'brave' && this.rng.chance(0.5));
    if (tough && kind !== 'bullet' && !armed && p.health > 30) this.startFight(p);
    else {
      p.provoked = false;
      this.flee(p, pl.x, pl.z, 9);
    }
  }

  startFight(p) {
    if (p.state === 'dead') return;
    if (p.state === 'knocked' || p.state === 'down' || p.state === 'getup') {
      p.provoked = true;
      return;
    }
    if (p.state === 'sit') this.standUp(p);
    if (p.bench) this.abandonBench(p);
    p.state = 'fight';
    p.fightT = 0;
    p.atkCd = 0.3 + this.rng.next() * 0.5;
    p.provoked = false;
    p.cross = null;
  }

  endFight(p) {
    this.clearCombatAnim(p);
    this.mind.turns.drop(p);
    leaveCover(this.game, p);
    p.ch.animState.duck = 0;
    if (p.gang) {
      p.state = 'toSpot';
      p.tx = p.spotX;
      p.tz = p.spotZ;
    } else this.resume(p);
  }

  clearCombatAnim(p) {
    const s = p.ch.animState;
    s.aim = 0;
    s.atk = null;
    s.guard = false;
    p.atkT = -1;
  }

  /** Close combat or a gunfight with the player. Returns the desired velocity. */
  updateFight(p, dt) {
    const g = this.game;
    const ch = p.ch;
    const s = ch.animState;
    const pl = g.player;
    const combat = g.combat;
    p.fightT += dt;
    p.atkCd -= dt;
    const w = WEAPONS[p.weapon || 'fist'];
    const dx = pl.x - ch.x;
    const dz = pl.z - ch.z;
    const d = Math.hypot(dx, dz) || 1;
    const inCar = pl.inVehicle;
    const ride = pl.ride;
    const giveUp = !pl.alive || pl.state === 'busted' || d > 45 || (p.fightT > 30 && d > 10) || (inCar && w.kind !== 'gun' && d > 4);
    if (giveUp || !combat) {
      this.endFight(p);
      return [0, 0];
    }
    // Badly hurt: this one has had enough.
    if (p.health < AI.weakHealth && !p.brokeAt) {
      p.brokeAt = p.fightT || 0.01;
      this.lose(p);
      return [0, 0];
    }
    p.faceH = Math.atan2(dx, dz);
    const mind = this.mind;
    const now = this.clock;
    s.duck = Math.max(0, (s.duck || 0) - dt * 5);
    let tvx = 0;
    let tvz = 0;
    // Sent round the side: get there first.
    const side = !inCar && p.atkT < 0 ? flankGoal(p, pl, w.kind === 'gun' ? clamp(d, 7, 13) : 3.2, now) : null;
    if (side && d < 32) {
      s.aim = 0;
      s.guard = false;
      const v = mind.go(p, side.x, side.z, 5, 0.5);
      if (v[0] || v[1]) {
        p.faceH = undefined;
        return v;
      }
    }
    // Only a couple of them attack at a time; the others hide, come round the side or wait.
    const load = ch.loadT > 0;
    const wantTurn = w.kind === 'gun' ? d < w.range * 0.85 && !load : d < 7 && !inCar;
    const turn = p.atkT >= 0 || (wantTurn && mind.turns.ask(w.kind === 'gun' ? 'shoot' : 'melee', p, now, w.kind === 'gun' ? 2.4 : 2.8, w.kind === 'gun' ? 1.6 : 1.2));
    // Shooting from behind something, and loading there.
    let c = null;
    if (w.kind === 'gun') {
      p.blindT = p.los || !turn ? 0 : (p.blindT || 0) + dt;
      if (p.cover && (inCar || p.blindT > 2.5)) leaveCover(g, p, 4);
      c = !inCar && d < 27 ? behind(g, p, ch, pl, dt, turn, (x, z, v, stop) => mind.go(p, x, z, v, stop), 11) : null;
      if (c && (c.run || c.hid)) {
        s.aim = 0;
        s.guard = false;
        p.faceH = c.run ? undefined : c.face;
        if (!c.run && !p.saidCover) {
          p.saidCover = true;
          mind.say('gangCover', ch, true);
        }
        return [c.vx, c.vz];
      }
      if (load) {
        s.aim = 0;
        s.crouchTo = 1;
        return [0, 0];
      }
    }
    if (!turn && wantTurn) {
      s.aim = 0;
      if (w.kind !== 'gun') {
        // Circling with the fists up, out of reach.
        s.guard = d < 6;
        const side = p.id % 2 ? 1 : -1;
        const want = clamp((d - 3.4) * 1.6, -2.4, 3.4);
        if (d < 5 && this.rng.next() < dt * 0.12) mind.say('gangTaunt', ch);
        return [(dx / d) * want + (-dz / d) * 1.1 * side, (dz / d) * want + (dx / d) * 1.1 * side];
      }
    }
    if (w.kind === 'gun') {
      s.aim = w.hands === 1 ? 1 : 2;
      s.aimAt = p.faceH ?? null;
      if ((p.wallT = (p.wallT || 0) - dt) <= 0) {
        p.wallT = 0.15;
        s.wall = combat.gunWall(ch, s.aimAt ?? ch.heading, true, p.cover?.v);
      }
      s.guard = false;
      s.recoil = Math.max(0, (s.recoil || 0) - dt * 6);
      const py = ride ? ride.y + 0.9 : pl.ch.y + 1.25;
      s.aimPitch = Math.atan2(py - (ch.y + 1.36), d);
      p.losT = (p.losT || 0) - dt;
      if (p.losT <= 0) {
        p.losT = 0.4;
        const eye = eyeOf(p, ch);
        p.los = combat.clearShot(eye.x, ch.y + 1.4, eye.z, pl.x, py, pl.z, ride || p.cover?.v || null);
      }
      // Keep a fighting distance; close in without a clear shot.
      const want = p.los ? (d > 16 ? 1 : d < 5 ? -1 : 0) : 1;
      const sp = want > 0 ? 4.6 : want < 0 ? 2.2 : 0;
      tvx = (dx / d) * sp * want;
      tvz = (dz / d) * sp * want;
      if (want === 0) {
        // Side-step while shooting.
        const side = Math.sin(g.world.time * 0.9 + p.laneOff * 20) > 0 ? 1 : -1;
        tvx += (-dz / d) * 1.3 * side;
        tvz += (dx / d) * 1.3 * side;
      }
      if (c) {
        tvx = c.vx;
        tvz = c.vz;
      }
      const facing = (!c || c.ready) && Math.abs(wrapAngle(ch.heading - p.faceH)) < 0.35;
      if (p.los && facing && p.atkCd <= 0 && d < w.range * 0.85) {
        p.atkCd = w.rate * (w.id === 'smg' ? 1 : 1) + 0.7 + this.rng.next() * 0.8;
        const moving = (ride ? ride.speed : pl.ch.horizontalSpeed) > 3;
        combat.npcShoot(ch, w, { x: pl.x, y: py, z: pl.z, ch: pl.ch, v: ride, moving }, 'gang', p.cover?.v || null);
      }
    } else {
      s.aim = 0;
      s.guard = d < 5;
      const reach = w.range * 0.9;
      if (d > reach) {
        const sp = d > 3 ? 5.2 : 3;
        tvx = (dx / d) * sp;
        tvz = (dz / d) * sp;
      }
      if (d < w.range + 0.2 && p.atkCd <= 0 && p.atkT < 0 && !pl.inVehicle) {
        p.atkCd = (w.id === 'bat' ? 1.3 : 1) + this.rng.next() * 0.6;
        p.atkName = this.rng.pick(MELEE[w.id] || MELEE.fist);
        p.atkT = 0;
      }
      if (p.atkT >= 0) {
        const mv = MELEE.moves[p.atkName];
        const was = p.atkT;
        p.atkT += dt;
        if (was < mv.hit - 0.07 && p.atkT >= mv.hit - 0.07) g.audio?.play('swish', ch.x, ch.z);
        if (was < mv.hit && p.atkT >= mv.hit) combat.resolveMelee(ch, w, w.id === 'bat' ? 0.6 : 0.65, false, mv);
        s.atk = p.atkName;
        s.atkT = p.atkT;
        if (p.atkT >= mv.dur) {
          p.atkT = -1;
          s.atk = null;
        }
      }
    }
    return [tvx, tvz];
  }

  /** Too badly hurt to go on: calls for the others and runs for it. */
  lose(p) {
    const pl = this.game.player;
    const turf = p.gang;
    this.clearCombatAnim(p);
    leaveCover(this.game, p);
    p.ch.animState.duck = 0;
    this.mind.turns.drop(p);
    p.state = 'walk';
    p.provoked = false;
    if (turf) {
      this.mind.say('gangWeak', p.ch, true);
      this.callHelp(turf);
      const k = turf.members.indexOf(p);
      if (k >= 0) turf.members.splice(k, 1);
      p.gang = null;
      p.weapon = null;
      holdWeapon(p.ch, null);
    } else this.mind.say('surrender', p.ch, true);
    this.flee(p, pl.x, pl.z, 12);
  }

  /** Friends from round the corner (in place of passers-by further off, never on top of them). */
  callHelp(turf) {
    if (turf.helped) return;
    turf.helped = true;
    turf.helpT = 3.5;
    turf.helpers = AI.helpers;
  }

  bringHelp(turf) {
    const g = this.game;
    const px = g.player.x;
    const pz = g.player.z;
    for (let tries = 0; tries < 14; tries++) {
      const pt = this.graph.randomPoint(() => this.rng.next(), px, pz);
      const d = Math.hypot(pt.x - px, pt.z - pz);
      if (d < 24 || d > 60 || g.isVisible(pt.x, 1, pt.z, 1.5)) continue;
      if (this.list.length >= this.targetCount()) {
        let far = null;
        let best = 20;
        for (const q of this.list) {
          if (q.gang || q.agent || q.scene || q.state === 'fight') continue;
          const qd = Math.hypot(q.ch.x - px, q.ch.z - pz);
          if (qd > best && !g.isVisible(q.ch.x, 1, q.ch.z, 1.2)) (best = qd), (far = q);
        }
        if (!far) return;
        this.release(far);
      }
      const p = this.obtain(pt.x, pt.z, true);
      p.gang = turf;
      p.health = HEALTH.enemy;
      p.spotX = turf.x + this.rng.range(-1.5, 1.5);
      p.spotZ = turf.z + this.rng.range(-1.5, 1.5);
      p.weapon = this.rng.chance(0.5) ? 'pistol' : 'bat';
      holdWeapon(p.ch, p.weapon);
      p.ch.teleport(pt.x, pt.z, Math.atan2(px - pt.x, pz - pt.z));
      turf.members.push(p);
      this.startFight(p);
      p.arriving = true;
      turf.helpers--;
      return;
    }
  }

  /** Who goes in from the front and who comes round the sides. */
  planFight(turf) {
    const L = turf.members.filter((m) => m.state === 'fight');
    for (const m of sendRound(this.game.player, L, this.clock)) this.mind.say('gangFlank', m.ch);
  }

  // ------------------------------------------------------------------ gangs
  gangAlert(turf) {
    if (turf.hostile) return;
    turf.hostile = true;
    turf.planT = 0;
    if (turf.members[0]) this.mind.say('gangAlert', turf.members[0].ch, true);
    for (const m of turf.members) this.startFight(m);
    const m0 = turf.members[0];
    if (m0 && this.yelpT <= 0) {
      this.yelpT = 0.4;
      this.game.audio?.play('yelp', m0.ch.x, m0.ch.z);
    }
  }

  spawnGang(turf) {
    if (!turf.placed) {
      const [x, z] = this.game.combat ? this.game.combat.freeSpot(turf.x, turf.z) : [turf.x, turf.z];
      turf.x = x;
      turf.z = z;
      turf.placed = true;
    }
    const n = 3 + (this.rng.chance(0.4) ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rng.next() * 0.4;
      const x = turf.x + Math.cos(a) * 1.5;
      const z = turf.z + Math.sin(a) * 1.5;
      const p = this.obtain(x, z, true);
      p.gang = turf;
      p.state = 'hang';
      p.health = HEALTH.enemy;
      p.spotX = x;
      p.spotZ = z;
      p.weapon = i === 0 || this.rng.chance(0.35) ? 'pistol' : this.rng.chance(0.6) ? 'bat' : null;
      holdWeapon(p.ch, p.weapon);
      p.idleGesture = this.rng.pick(['talk', 'cross', 'talk', null]);
      p.ch.teleport(x, z, Math.atan2(turf.x - x, turf.z - z));
      turf.members.push(p);
    }
  }

  updateGangs(dt) {
    const g = this.game;
    const px = g.player.x;
    const pz = g.player.z;
    for (const turf of this.gangs) {
      turf.cool -= dt;
      const d = Math.hypot(turf.x - px, turf.z - pz);
      if (!turf.members.length) {
        turf.hostile = turf.helped = false;
        turf.helpers = 0;
        if (d < 85 && d > 30 && turf.cool <= 0 && !g.isVisible(turf.x, 1, turf.z, 3)) this.spawnGang(turf);
        continue;
      }
      const alive = turf.members.filter((m) => m.state !== 'dead');
      if (!alive.length) turf.cool = 240;
      if (turf.hostile) {
        turf.planT -= dt;
        if (turf.planT <= 0) {
          turf.planT = 1.5;
          this.planFight(turf);
          if (alive.length < turf.members.length) this.callHelp(turf); // one of them is down
          if (alive.length && !alive.some((m) => m.state === 'fight' || m.state === 'knocked' || m.state === 'down' || m.state === 'getup') && d > 45) turf.hostile = false;
        }
        if (turf.helpers > 0 && alive.length) {
          turf.helpT -= dt;
          if (turf.helpT <= 0) {
            turf.helpT = 1.2;
            this.bringHelp(turf);
          }
        }
        for (const m of alive) {
          if (!m.arriving || Math.hypot(m.ch.x - px, m.ch.z - pz) > 18) continue;
          m.arriving = false;
          this.mind.say('gangHelp', m.ch, true);
        }
      }
      // Gone out of range: everyone goes home (released when unseen).
      if (d > 130) {
        for (const m of [...turf.members]) if (!g.isVisible(m.ch.x, 1, m.ch.z, 1.2)) this.release(m);
      }
      // The player pointing a gun at one of them starts a fight.
      const tg = g.combat?.target;
      if (!turf.hostile && tg?.kind === 'ped' && tg.ref.gang === turf && g.combat.aimT > 0 && g.combat.weapon.kind === 'gun') this.gangAlert(turf);
    }
  }

  onExplosion(x, z) {
    for (const p of this.list) {
      const ch = p.ch;
      const d = Math.hypot(ch.x - x, ch.z - z);
      if (d < 7 && p.state !== 'dead') {
        const k = 1 - d / 7;
        const ux = (ch.x - x) / (d || 1);
        const uz = (ch.z - z) / (d || 1);
        if (p.state === 'sit') this.standUp(p);
        p.health -= 30 + 90 * k;
        ch.vx = ux * (4 + 8 * k);
        ch.vz = uz * (4 + 8 * k);
        ch.vy = 3 + 4 * k;
        ch.grounded = false;
        p.state = 'knocked';
        p.t = 0;
      } else if (d < 45) this.flee(p, x, z, 8);
    }
  }

  /** A motorcyclist comes off in a crash: the same person, sent tumbling. */
  throwRider(e) {
    const { v, vx, vz, vy, speed } = e;
    const g = this.game;
    const p = this.obtain(v.x, v.z, false, v.riderLook);
    const ch = p.ch;
    p.extra = true;
    ch.teleport(v.x, v.z, v.h, v.y + 0.35);
    ch.ignoreVehicle = v;
    ch.vx = vx;
    ch.vz = vz;
    ch.vy = vy;
    ch.grounded = false;
    const n = this.graph.nearestNode(v.x, v.z);
    p.node = n.id;
    p.prev = -1;
    this.setTarget(p);
    p.health = Math.max(20, 100 - (speed - 5) * 5);
    p.state = 'knocked';
    p.t = 0;
    p.fleeX = v.x;
    p.fleeZ = v.z;
    p.fleeT = 4;
    e.ped = p;
    if (this.yelpT <= 0) {
      this.yelpT = 0.4;
      g.audio?.play('yelp', v.x, v.z);
    }
    g.fx?.burst('dust', v.x, v.y + 0.4, v.z, 8);
    return p;
  }

  onCarjack(v) {
    if (v.police) return;
    const g = this.game;
    const c = Math.cos(v.h);
    const s = Math.sin(v.h);
    const [lx, lz] = v.info.doorStand;
    const ox = lx + Math.sign(lx || 1) * 1.1;
    const oz = lz - 0.6;
    const x = v.x + ox * c + oz * s;
    const z = v.z - ox * s + oz * c;
    const p = this.obtain(x, z, false, v.bike ? v.riderLook : null);
    p.extra = true;
    p.ch.teleport(x, z, v.h + Math.PI / 2);
    p.ch.y = Math.max(p.ch.y, v.y + 0.3);
    p.ch.ignoreVehicle = v;
    const n = this.graph.nearestNode(x, z);
    p.node = n.id;
    p.prev = -1;
    this.setTarget(p);
    // Thrown out of the car, then runs off.
    const ux = Math.sign(lx || 1) * c;
    const uz = -Math.sign(lx || 1) * s;
    p.ch.vx = ux * 3;
    p.ch.vz = uz * 3;
    p.ch.vy = 2.2;
    p.ch.grounded = false;
    p.state = 'knocked';
    p.t = 0;
    p.fleeX = g.player.x;
    p.fleeZ = g.player.z;
    p.fleeT = 10;
    if (this.yelpT <= 0) {
      this.yelpT = 0.4;
      g.audio?.play('yelp', x, z);
    }
  }

  // ------------------------------------------------------------------ per-frame
  update(dt) {
    const g = this.game;
    this.frame++;
    this.yelpT -= dt;
    this.spawnTimer -= dt;
    const px = g.player.x;
    const pz = g.player.z;
    const target = this.targetCount();
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 0.4;
      if (this.list.length < target) this.spawnOne(false);
    }
    this.updateGangs(dt);
    this.scenes.update(dt);
    this.mind.update(dt);
    const visDist = Math.min(120, g.settings.preset.drawDistance * 0.5);
    const standing = this.standing;
    standing.length = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      const ch = p.ch;
      const d = Math.hypot(ch.x - px, ch.z - pz);
      // Recycle pedestrians far away / out of sight.
      const seen = d < visDist && g.isVisible(ch.x, 1, ch.z, 1.2);
      const gang = (!!p.gang || !!p.agent) && p.state !== 'dead';
      if ((d > 110 && !seen && !gang) || (d > 160 && !p.agent) || (this.list.length > target + 2 && d > 50 && !seen && !p.gang && !p.agent && p.state !== 'fight') || (p.state === 'dead' && p.deadT > 25 && !seen)) {
        this.release(p);
        continue;
      }
      // Far away people live at a slower beat: every fourth frame, or every second one half-way.
      p.far = d > AI.far;
      p.mid = d > AI.mid;
      p.skipT += dt;
      const calm = p.state === 'walk' || p.state === 'wait' || p.state === 'idle' || p.state === 'sit' || p.state === 'hang' || p.state === 'act' || p.state === 'toBench' || p.state === 'toSpot';
      if (!calm || !p.mid || (this.frame + p.id) % (p.far ? 4 : 2) === 0) {
        const step = Math.min(0.1, p.skipT);
        p.skipT = 0;
        this.think(p, step);
        if (p.active) this.move(p, step);
        if (!p.active) continue;
      }
      // Visuals with distance-based animation rate.
      ch.group.visible = d < visDist;
      if (ch.group.visible) {
        // Full detail (face, clothing) only up close.
        const lod = d < NEAR_LOD ? 0 : d > NEAR_LOD + 4 ? 1 : p.lod;
        if (lod !== p.lod) {
          p.lod = lod;
          applyLook(ch.mesh, p.look, lod);
        }
        // Far away: flat-ground gait, no finger detail.
        ch.anim.lite = p.lod === 1;
        p.animAcc += dt;
        const every = d < 40 ? 1 : d < 75 ? 2 : 3;
        if ((this.frame + i) % every === 0) {
          ch.animate(p.animAcc);
          p.animAcc = 0;
        }
        ch.sync(dt);
      }
      if (ch.weaponMesh) ch.weaponMesh.visible = p.lod === 0 || d < 45;
      if (p.state !== 'dead' && p.state !== 'down' && p.state !== 'knocked' && p.state !== 'sit') standing.push(ch);
    }
    this.separate();
  }

  think(p, dt) {
    const ch = p.ch;
    const s = ch.animState;
    p.hitCd -= dt;
    p.t -= dt;
    // Watch for danger (staggered).
    p.senseT -= dt;
    if (p.senseT <= 0 && !p.far) {
      p.senseT = p.mid ? 0.3 : 0.12;
      if (p.state !== 'knocked' && p.state !== 'down' && p.state !== 'dead' && p.state !== 'getup' && p.state !== 'dodge' && p.state !== 'fight' && (p.state !== 'hang' || p.scene) && p.state !== 'chaos') this.sense(p);
    }
    this.mind.think(p, dt);
    switch (p.state) {
      case 'walk':
      case 'toBench':
      case 'flee':
      case 'dodge':
      case 'fight':
      case 'hang':
      case 'toSpot':
        s.mode = 'locomotion';
        break;
      case 'wait':
        s.mode = 'locomotion';
        p.desX = 0;
        p.desZ = 0;
        if (p.t < -0.25) {
          p.t = 0;
          if (this.canCross(p)) p.state = 'walk';
          else if (p.waitT > 45) this.chooseNext(p, true);
        }
        break;
      case 'idle':
        s.mode = 'locomotion';
        if (p.t <= 0) this.chooseNext(p);
        break;
      case 'sit':
        s.mode = 'bench';
        if (p.t <= 0) this.standUp(p);
        break;
      case 'knocked':
        s.mode = 'knocked';
        s.spin = -p.t * 2;
        if (ch.grounded && p.t < -0.15) {
          p.state = 'down';
          p.t = 2 + this.rng.next() * 2;
          ch.ignoreVehicle = null;
        } else if (p.t < -3) ch.grounded = true;
        break;
      case 'down':
        s.mode = p.health <= 0 ? 'dead' : 'down';
        if (p.health <= 0) {
          p.state = 'dead';
          p.deadT = 0;
        } else if (p.t <= 0) {
          p.state = 'getup';
          p.t = 0.6;
        }
        break;
      case 'getup':
        s.mode = 'locomotion';
        if (p.t <= 0) {
          if (p.agent) {
            p.state = 'chaos';
            break;
          }
          if (p.provoked || (p.gang && p.gang.hostile)) {
            p.state = 'walk';
            this.startFight(p);
            break;
          }
          if (p.gang) {
            p.state = 'toSpot';
            p.tx = p.spotX;
            p.tz = p.spotZ;
            break;
          }
          if (p.helped) {
            p.helped = false;
            p.fleeT = 0;
            this.resume(p);
            break;
          }
          if (p.fleeT <= 0) p.fleeT = 6;
          p.fleeX = p.fleeX || ch.x;
          p.state = 'flee';
        }
        break;
      case 'dead':
        s.mode = 'dead';
        p.deadT += dt;
        break;
      default:
        break;
    }
    if (p.state === 'wait') p.waitT = (p.waitT || 0) + dt;
    else p.waitT = 0;
    // Body language.
    const st = p.state;
    if (st === 'chaos' || st === 'act') return; // (posed by the ChaosSystem and the PedMind)
    if (st === 'fight' || st === 'knocked' || st === 'down' || st === 'dead') s.gesture = null;
    else if (st === 'hang' || st === 'idle' || st === 'wait') s.gesture = p.idleGesture;
    else if (st === 'walk' || st === 'toBench' || st === 'toSpot') s.gesture = p.phone ? 'phone' : null;
    else s.gesture = null;
    if (st !== 'fight') {
      s.aim = 0;
      s.guard = false;
      if (p.atkT >= 0) this.clearCombatAnim(p);
    }
  }

  /** Jump out of the way of cars heading at us; flinch at the player's horn. */
  sense(p) {
    const g = this.game;
    const ch = p.ch;
    for (const v of g.vehicles.near(ch.x, ch.z, 16, VEH)) {
      if (p.act?.cab?.v === v) continue; // their taxi pulling up
      const sp2 = v.vx * v.vx + v.vz * v.vz;
      const rx = ch.x - v.x;
      const rz = ch.z - v.z;
      if (v.driver === 'player' && v.horn && sp2 < 400) {
        const fx = Math.sin(v.h);
        const fz = Math.cos(v.h);
        if (rx * fx + rz * fz > 0 && rx * rx + rz * rz < 196) this.mind.notice(p, 'horn', v.x, v.z, 'player');
      }
      // A car creeping up on them: a step to the side is enough.
      if (sp2 > 0.5 && sp2 < 9 && !(p.act?.kind === 'aside') && !p.stim && this.mind.open(p) && p.state !== 'sit' && !p.scene) {
        const sp = Math.sqrt(sp2);
        const ahead = (rx * v.vx + rz * v.vz) / sp;
        if (ahead > 0 && ahead < v.halfLength + 2.2 && Math.abs(rx * v.vz - rz * v.vx) / sp < v.halfWidth + 0.5) {
          this.mind.begin(p, { what: 'aside', type: 'horn', x: v.x, z: v.z, who: v.driver === 'player' ? 'player' : null, sev: 1, n: 1 });
          return;
        }
      }
      if (sp2 < 9) continue;
      const tc = (rx * v.vx + rz * v.vz) / sp2;
      if (tc <= 0 || tc > 0.9 + p.alert * 0.6) continue;
      // Fast cars are harder to dodge; distracted people may not react at all.
      if (p.alert < Math.sqrt(sp2) / 32) continue;
      const cx = rx - v.vx * tc;
      const cz = rz - v.vz * tc;
      const miss = Math.hypot(cx, cz);
      if (miss > v.halfWidth + 1.3) continue;
      let dx = cx;
      let dz = cz;
      if (miss < 0.2) {
        dx = -v.vz;
        dz = v.vx;
        if (this.rng.chance(0.5)) (dx = -dx), (dz = -dz);
      }
      const l = Math.hypot(dx, dz) || 1;
      this.dodge(p, dx / l, dz / l, v);
      return;
    }
    this.mind.watchPlayer(p);
  }

  move(p, dt) {
    const g = this.game;
    const ch = p.ch;
    const state = p.state;
    let tvx = 0;
    let tvz = 0;
    let accel = 8;
    if (state === 'sit') {
      // Ease into the seat.
      const b = p.bench;
      ch.x = damp(ch.x, b.x - Math.sin(b.rot) * 0.05, 10, dt);
      ch.z = damp(ch.z, b.z - Math.cos(b.rot) * 0.05, 10, dt);
      ch.heading = dampAngle(ch.heading, b.rot, 10, dt);
      ch.y = b.y + 0.04;
      ch.vx = ch.vz = 0;
      ch.animState.speed = 0;
      return;
    }
    if (state === 'dead' || state === 'down') {
      if (!ch.grounded || ch.horizontalSpeed > 0.05) {
        ch.vx = damp(ch.vx, 0, 5, dt);
        ch.vz = damp(ch.vz, 0, 5, dt);
        g.physics.moveCharacter(ch, dt);
      }
      ch.animState.speed = 0;
      return;
    }
    if (state === 'knocked') {
      g.physics.moveCharacter(ch, dt);
      ch.vx *= 1 - dt * 0.4;
      ch.vz *= 1 - dt * 0.4;
      return;
    }
    let speed = 0;
    if (state === 'chaos') {
      if (!p.agent) {
        this.resume(p);
        return;
      }
      [tvx, tvz] = g.chaos.steer(p, dt);
      if (!p.active) return;
      accel = 10;
    } else if (state === 'fight') {
      [tvx, tvz] = this.updateFight(p, dt);
      if (!p.active) return;
      accel = 10;
    } else if (state === 'act') {
      [tvx, tvz] = this.mind.steer(p, dt);
      if (!p.active) return;
      accel = 10;
    } else if (state === 'hang') {
      const t = p.gang;
      if (t) p.faceH = Math.atan2(t.x - ch.x, t.z - ch.z);
      accel = 10;
    } else if (state === 'toSpot') {
      const dx = p.tx - ch.x;
      const dz = p.tz - ch.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.5) {
        p.state = 'hang';
      } else {
        tvx = (dx / dist) * 1.6;
        tvz = (dz / dist) * 1.6;
      }
    } else if (state === 'walk' || state === 'toBench') {
      speed = p.hurry ? 2.8 : p.walk;
      let dx = p.tx - ch.x;
      let dz = p.tz - ch.z;
      let dist = Math.hypot(dx, dz);
      // Arrived (or walked past the node).
      const passed = state === 'walk' && (dx * p.dirX + dz * p.dirZ < 0 || dist < 0.55);
      if (state === 'toBench' && dist < 0.45) {
        p.state = 'sit';
        p.t = SIT_TIME[0] + this.rng.next() * (SIT_TIME[1] - SIT_TIME[0]);
        if (this.rng.chance(0.4)) this.mind.say('sit', ch);
        return;
      }
      if (passed) {
        this.arrive(p);
        return;
      }
      if (p.cross) {
        // Mid-crossing: hurry if the signal is about to change.
        const roads = g.world.roads;
        const w = roads.pedWindow(roads.nodes[p.cross.cross.node], p.cross.cross.axis, this.clock);
        p.hurry = w === 0 || (w > 0 && w < dist / p.walk);
      }
      // Round a parked car or somebody standing in the way.
      p.wayT -= dt;
      if (p.wayT <= 0) {
        p.wayT = p.mid ? 0.6 : 0.2;
        this.findWay(p, dist);
      }
      if (p.wx !== undefined) {
        dx = p.wx - ch.x;
        dz = p.wz - ch.z;
        dist = Math.hypot(dx, dz);
        if (dist < 0.3) p.wx = undefined;
      }
      tvx = (dx / (dist || 1)) * speed;
      tvz = (dz / (dist || 1)) * speed;
      if (ch.blocked && !(p.detourT > 0) && dist > 0.8) {
        p.detourT = 0.8;
        p.detourSide = this.openSide(p, dx / dist, dz / dist);
      }
      if (p.detourT > 0) {
        p.detourT -= dt;
        tvx += -tvz * 0.9 * p.detourSide;
        tvz += (dx / (dist || 1)) * speed * 0.9 * p.detourSide;
      }
    } else if (state === 'wait') {
      // Face the crossing.
      const B = this.graph.nodes[p.node];
      ch.heading = dampAngle(ch.heading, Math.atan2(B.x - ch.x, B.z - ch.z), 5, dt);
      accel = 10;
    } else if (state === 'flee' || state === 'dodge') {
      let ux;
      let uz;
      if (state === 'dodge') {
        ux = p.dodgeX;
        uz = p.dodgeZ;
        speed = 6;
        accel = 16;
        if (p.t <= 0) {
          if (p.fleeT > 0) p.state = 'flee';
          else {
            this.resume(p);
            if (p.dodged) this.mind.notice(p, 'near', p.fleeX, p.fleeZ, p.dodged);
          }
          p.dodged = null;
        }
      } else {
        const dx = ch.x - p.fleeX;
        const dz = ch.z - p.fleeZ;
        const l = Math.hypot(dx, dz) || 1;
        ux = dx / l;
        uz = dz / l;
        if (ch.blocked) {
          // Slide along walls: turn the escape direction a little.
          const a = Math.atan2(ux, uz) + (p.laneOff > 0.3 ? 0.9 : -0.9);
          ux = Math.sin(a);
          uz = Math.cos(a);
        }
        speed = RUN;
        accel = 9;
        p.fleeT -= dt;
        if (p.fleeT <= 0) this.resume(p);
      }
      if (waterDepthAt(ch.x + ux, ch.z + uz) > 0.6) (ux = -ux), (uz = -uz);
      tvx = ux * speed;
      tvz = uz * speed;
    }
    if (state === 'fight' || state === 'hang' || ((state === 'chaos' || state === 'act') && p.faceH !== undefined)) {
      if (p.faceH !== undefined) ch.heading = dampAngle(ch.heading, p.faceH, state === 'hang' ? 4 : 12, dt);
    } else if (Math.abs(tvx) + Math.abs(tvz) > 0.05) ch.heading = dampAngle(ch.heading, Math.atan2(tvx, tvz), state === 'dodge' ? 14 : 8, dt);
    ch.vx = damp(ch.vx, tvx * ch.pace, accel, dt);
    ch.vz = damp(ch.vz, tvz * ch.pace, accel, dt);
    ch.blocked = false;
    if (p.far) {
      ch.x += ch.vx * dt;
      ch.z += ch.vz * dt;
      ch.y = groundHeightAt(ch.x, ch.z);
      ch.grounded = true;
    } else {
      g.physics.moveCharacter(ch, dt);
      g.physics.collideCharacterVehicles(ch);
    }
    ch.animState.speed = ch.horizontalSpeed;
    ch.animState.turn = 0;
    // Stuck detection: step around the obstacle, or skip ahead when nobody is looking.
    if (state === 'walk' || state === 'toBench') {
      p.stuckT += dt;
      if (p.stuckT > 1.5) {
        const moved = Math.hypot(ch.x - p.lastX, ch.z - p.lastZ);
        if (moved < 0.6) {
          if (!g.isVisible(ch.x, 1, ch.z, 1)) {
            ch.teleport(p.tx, p.tz, ch.heading);
          } else {
            p.detourT = 1.0;
            p.detourSide = this.rng.chance(0.5) ? 1 : -1;
            if (state === 'toBench') this.abandonBench(p);
          }
        }
        p.stuckT = 0;
        p.lastX = ch.x;
        p.lastZ = ch.z;
      }
    }
  }

  /** The next point to walk to on the way to the target, when a car or a person stands in between. */
  findWay(p, dist) {
    const ch = p.ch;
    p.wx = undefined;
    if (p.far) return;
    const w = this.game.chaos.roundCars(ch, p.tx, p.tz);
    if (w.x !== p.tx || w.z !== p.tz) {
      p.wx = w.x;
      p.wz = w.z;
      return;
    }
    const ux = (p.tx - ch.x) / (dist || 1);
    const uz = (p.tz - ch.z) / (dist || 1);
    const check = (o) => {
      const rx = o.x - ch.x;
      const rz = o.z - ch.z;
      const along = rx * ux + rz * uz;
      if (along < 0.2 || along > Math.min(2.4, dist - 0.4)) return false;
      const lat = rx * uz - rz * ux; // (+ = to the left of the way)
      if (Math.abs(lat) > 0.62) return false;
      const sd = lat > 0 ? -1 : 1;
      p.wx = o.x + uz * 0.85 * sd;
      p.wz = o.z - ux * 0.85 * sd;
      return true;
    };
    const pl = this.game.player;
    if (!pl.inVehicle && pl.ch.horizontalSpeed < 0.6 && check(pl.ch)) return;
    for (const c of this.standing) if (c !== ch && c.horizontalSpeed < 0.4 && check(c)) return;
  }

  /** Which side of a wall or post is open: +1 or -1 (for the detour). */
  openSide(p, ux, uz) {
    const ch = p.ch;
    const free = (sd) => this.game.physics.raycast(ch.x, ch.y + 0.8, ch.z, ch.x + (ux * 0.7 - uz * sd) * 1.8, ch.y + 0.8, ch.z + (uz * 0.7 + ux * sd) * 1.8, 0.3);
    const l = free(1);
    const r = free(-1);
    return Math.abs(l - r) < 0.05 ? (this.rng.chance(0.5) ? 1 : -1) : l > r ? 1 : -1;
  }

  abandonBench(p) {
    if (p.bench) this.benchUsers.delete(p.bench);
    p.bench = null;
    p.state = 'walk';
    this.setTarget(p);
  }

  /** Back to strolling: head for the nearest node of the network. */
  resume(p) {
    const ch = p.ch;
    const n = this.graph.nearestNode(ch.x, ch.z);
    p.prev = -1;
    p.node = n.id;
    p.cross = null;
    p.state = 'walk';
    this.setTarget(p);
    p.dirX = p.tx - ch.x;
    p.dirZ = p.tz - ch.z;
  }

  /** Keep people from walking through each other and the player. */
  separate() {
    const L = this.list;
    const pl = this.game.player;
    const pch = pl.inVehicle ? null : pl.ch;
    for (let i = 0; i < L.length; i++) {
      const a = L[i].ch;
      if (L[i].state === 'dead' || L[i].state === 'sit' || L[i].far) continue;
      for (let j = i + 1; j < L.length; j++) {
        if (L[j].state === 'dead' || L[j].state === 'sit') continue;
        const b = L[j].ch;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        if (Math.abs(dx) > 0.7 || Math.abs(dz) > 0.7) continue;
        const d = Math.hypot(dx, dz);
        if (d < 0.62 && d > 1e-4) {
          const push = (0.62 - d) * 0.5;
          a.x -= (dx / d) * push;
          a.z -= (dz / d) * push;
          b.x += (dx / d) * push;
          b.z += (dz / d) * push;
        }
      }
      if (pch) {
        const dx = a.x - pch.x;
        const dz = a.z - pch.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.64 && d > 1e-4) {
          const push = 0.64 - d;
          a.x += (dx / d) * push * 0.8;
          a.z += (dz / d) * push * 0.8;
          pch.x -= (dx / d) * push * 0.2;
          pch.z -= (dz / d) * push * 0.2;
          if (pch.horizontalSpeed > 1.8 && L[i].ch.horizontalSpeed < 4 && !(L[i].bumpT > this.clock)) {
            L[i].bumpT = this.clock + 2;
            this.mind.notice(L[i], 'bump', pch.x, pch.z, 'player');
          }
          // Sprinting into someone knocks them over.
          if (pch.horizontalSpeed > 5.5 && L[i].state !== 'knocked' && L[i].state !== 'down') {
            const p = L[i];
            if (p.state === 'sit') this.standUp(p);
            a.vx = pch.vx * 0.8;
            a.vz = pch.vz * 0.8;
            a.vy = 2;
            a.grounded = false;
            p.health -= 5;
            p.state = 'knocked';
            p.t = 0;
            p.fleeX = pch.x;
            p.fleeZ = pch.z;
            p.fleeT = 4;
            this.game.audio?.play('thud', a.x, a.z);
          }
        }
      }
    }
  }
}

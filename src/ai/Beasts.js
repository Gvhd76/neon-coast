import * as THREE from 'three';
import { BeastMesh, KINDS } from '../entities/BeastModel.js';
import { BEASTS as B } from '../config/tuning.js';
import { FOREST, HAUNTS, inForest, forestTrees, forestRoadDistance } from '../world/Wilds.js';
import { FIRES } from '../world/ForestPlaces.js';
import { groundHeightAt } from '../world/CityLayout.js';
import { clamp, lerp, wrapAngle, RNG } from '../core/math.js';
import { formatMoney, t } from '../core/i18n.js';

// What lives in the forest. By day deer and foxes that run from people; at night whoever goes in
// there is followed: wolves that circle and come one by one, a boar that charges, a bear that would
// have been better left alone, and from the tales Āl, who stands between the trees and then is
// somewhere else, and late at night the div, who only watches at first.
//
// There are never more than BEASTS.max of them, only near the player and only in the forest.

const NIGHT = new Set(['wolf', 'boar', 'bear', 'al', 'div']);
const TAU = Math.PI * 2;
const _m = new THREE.Matrix4();
const _t = new THREE.Matrix4();
const pick = (r, [a, b]) => a + r.next() * b;

class Beast {
  constructor(kind, x, z, h) {
    const K = KINDS[kind];
    Object.assign(this, { kind, K, C: B[kind], x, z, heading: h, y: groundHeightAt(x, z) });
    // (What the physics asks of anybody who walks about.)
    this.vx = this.vz = this.vy = 0;
    this.radius = K.r;
    this.height = K.h * 0.9;
    this.grounded = true;
    this.floor = this.y;
    // (And what the fighting code asks.)
    this.group = { visible: true };
    this.animState = { mode: 'beast' };
    this.look = { height: K.h / 1.85 };
    this.actor = { kind: 'beast', ref: this, ch: this, hostile: NIGHT.has(kind), down: false };
    this.health = this.full = this.C.health;
    this.state = 'roam';
    this.t = 0;
    this.speed = 0;
    this.want = 0; // speed it is after
    this.goal = [x, z];
    this.phase = Math.random() * TAU;
    this.run = 0;
    this.jaw = 0;
    this.jawTo = 0;
    this.rear = 0;
    this.rearTo = 0;
    this.nod = 0;
    this.fall = 0;
    this.here = 0; // how much of it is to be seen
    this.hereTo = 1;
    this.cool = 0; // until the next bite
    this.wait = 0;
    this.side = Math.random() < 0.5 ? 1 : -1;
    this.tilt = 0;
    this.stuck = 0;
    this.stride = 0;
  }

  /** The middle of its chest or head. */
  spot(zone, out = {}) {
    const { K } = this;
    const [f, y] = zone === 'head' ? (K.biped ? [0.2, K.h * 0.9] : [K.len, K.h * (this.kind === 'deer' ? 0.9 : this.kind === 'boar' ? 0.55 : 0.88)]) : [0, K.h * (K.biped ? 0.62 : 0.62)];
    const lie = 1 - this.fall * 0.7;
    out.x = this.x + Math.sin(this.heading) * f;
    out.z = this.z + Math.cos(this.heading) * f;
    out.y = this.y + (y + this.rear * K.len * 0.7) * lie;
    return out;
  }
}

export class Beasts {
  constructor(game) {
    this.game = game;
    this.rng = new RNG(31337);
    this.list = [];
    this.meshes = {};
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.in = 0; // how deep in the forest the player is, 0..1
    this.next = 10; // seconds to the next encounter
    this.calm = 4; // and to the next deer or fox
    this.air = 5; // and to the next sound
    this.pulse = 0;
    this.told = false; // warned about the nights
    this.beaten = 0; // divs
    this.watched = 0; // how often the div has been seen tonight
    game.bus.on('character-hit', ({ ch, v, speed, nx, nz }) => {
      if (ch.actor?.kind !== 'beast') return;
      if (ch.state === 'dead') return;
      this.hurt(ch, Math.max(0, speed - 3) * 9, -nx, -nz, v.driver === 'player');
      v.damage(speed * (ch.C.health / 60));
      game.audio?.play('thud', ch.x, ch.z);
      ch.vx = v.vx * 0.7;
      ch.vz = v.vz * 0.7;
      if (ch.state !== 'dead') this.stagger(ch, 0.7);
    });
  }

  mesh(kind) {
    let m = this.meshes[kind];
    if (!m) {
      m = this.meshes[kind] = new BeastMesh(kind, kind === 'wolf' ? 6 : 3);
      this.group.add(m.mesh);
    }
    return m;
  }

  /** Every kind once, before the game starts (their shaders are made then, not while playing). */
  prepare() {
    for (const k in KINDS) {
      const m = this.mesh(k);
      m.begin();
      m.put(_m.makeTranslation(0, -200, 0), [0, 0, 0, 0], [0, 0, 0, 1]);
      m.end();
    }
  }

  get dark() {
    return this.game.world.night > B.night;
  }

  // ---- being hit --------------------------------------------------------------------------------------

  /** Adds those that can be hit to the list of the fighting code. */
  actors(out) {
    for (const b of this.list) {
      if (b.state === 'dead' || b.here < 0.4) continue;
      b.actor.hostile = NIGHT.has(b.kind) && b.state !== 'flee';
      out.push(b.actor);
    }
  }

  /** Where a line of sight or a bullet meets it: { t, zone } (metres along the unit vector d) or null. */
  ray(b, ox, oy, oz, dx, dy, dz, max) {
    let best = null;
    const ball = (x, y, z, r, zone) => {
      const cx = x - ox;
      const cy = y - oy;
      const cz = z - oz;
      const along = cx * dx + cy * dy + cz * dz;
      if (along < 0 || along > max + r) return;
      const off = cx * cx + cy * cy + cz * cz - along * along;
      if (off > r * r) return;
      const at = Math.max(0, along - Math.sqrt(r * r - off));
      if (at < (best ? best.t : max)) best = { t: at, zone, side: 0 };
    };
    const { K } = b;
    const s = Math.sin(b.heading);
    const c = Math.cos(b.heading);
    if (K.biped) {
      for (const u of [0.2, 0.42, 0.62, 0.78]) ball(b.x, b.y + K.h * u, b.z, u > 0.5 ? K.r : K.r * 0.75, u > 0.5 ? 'chest' : 'leg');
    } else {
      for (const u of [-0.55, -0.15, 0.25]) {
        const up = b.rear * (u + 0.5) * K.len * 0.9;
        ball(b.x + s * u * K.len, b.y + K.h * (b.kind === 'deer' ? 0.58 : 0.62) + up, b.z + c * u * K.len, K.r * 1.05, 'chest');
      }
    }
    const h = b.spot('head');
    ball(h.x, h.y, h.z, K.biped ? 0.22 : Math.max(0.15, K.r * 0.62), 'head');
    return best;
  }

  /** What a bullet does where it hits. */
  wound(zone, dmg) {
    return dmg * (zone === 'head' ? B.headshot : zone === 'leg' ? 0.6 : 1);
  }

  stagger(b, s) {
    if (b.kind === 'div' && b.state === 'strike') return;
    b.wait = Math.max(b.wait, s);
    b.want = 0;
  }

  hurt(b, amount, dx, dz, byPlayer) {
    if (b.state === 'dead') return;
    const g = this.game;
    b.health -= amount;
    const big = b.kind === 'bear' || b.kind === 'div';
    if (!big) {
      b.vx += dx * 2;
      b.vz += dz * 2;
      if (amount > 12) this.stagger(b, 0.3);
    }
    if (b.health <= 0) return this.die(b, dx, dz, byPlayer);
    if (b.kind === 'deer' || b.kind === 'fox') return this.flee(b);
    if (b.kind === 'al') {
      // A blow scatters her; she comes back from elsewhere.
      g.audio?.play('al', b.x, b.z, 0.7);
      return this.vanish(b, 3 + this.rng.next() * 3);
    }
    g.audio?.play(b.kind === 'boar' ? 'squeal' : b.kind === 'wolf' ? 'yip' : 'growl', b.x, b.z, big ? 1 : 0.8);
    // Hit from afar while it was still lurking: now it comes.
    if (byPlayer && b.state !== 'hunt' && b.state !== 'strike' && b.state !== 'flee') this.set(b, 'hunt');
  }

  die(b, dx, dz, byPlayer) {
    const g = this.game;
    b.health = 0;
    this.set(b, 'dead');
    b.want = 0;
    b.vx += dx * 1.5;
    b.vz += dz * 1.5;
    b.actor.down = true;
    g.audio?.play({ wolf: 'yip', fox: 'yip', boar: 'squeal', bear: 'roar', div: 'divroar', al: 'al', deer: 'thud' }[b.kind], b.x, b.z, 0.8);
    if (b.kind === 'al') {
      b.hereTo = 0;
      g.fx?.burst('dust', b.x, b.y + 1, b.z, 14);
    }
    if (b.kind === 'div' && byPlayer) {
      this.beaten++;
      g.addMoney(B.divReward, 'div');
      g.hud.toast(t('divDown', { m: formatMoney(B.divReward) }), 'money', 5200);
      g.audio?.play('mission-pass');
      g.save.saveNow('div');
    }
    // A pack that has lost half its number gives up.
    if (b.kind === 'wolf') {
      const pack = this.list.filter((o) => o.pack === b.pack);
      const left = pack.filter((o) => o.state !== 'dead' && o.state !== 'flee');
      if (left.length * 2 <= pack.length) for (const o of left) this.flee(o);
    }
  }

  // ---- what they do ----------------------------------------------------------------------------------

  set(b, state) {
    b.state = state;
    b.t = 0;
  }

  flee(b) {
    if (b.state === 'dead' || b.state === 'flee') return;
    this.set(b, 'flee');
    b.jawTo = b.rearTo = 0;
    b.wait = Math.min(b.wait, 0.2);
  }

  /** Dissolves; it is back (somewhere else) in `s` seconds, or for good (0). */
  vanish(b, s) {
    this.set(b, 'gone');
    b.hereTo = 0;
    b.want = 0;
    b.back = s;
  }

  /** Whom they are after: { x, y, z, car, r } or null. */
  prey() {
    const p = this.game.player;
    if (p.state === 'dead' || p.state === 'busted' || this.game.state !== 'playing') return null;
    const v = p.vehicle;
    const P = this.preyBuf || (this.preyBuf = {});
    P.car = v || null;
    P.x = v ? v.x : p.ch.x;
    P.z = v ? v.z : p.ch.z;
    P.y = v ? v.y : p.ch.y;
    P.vx = v ? v.vx : p.ch.vx;
    P.vz = v ? v.vz : p.ch.vz;
    P.r = v ? (v.bike ? 0.5 : 1.5) : 0;
    if (!inForest(P.x) || P.x < FOREST.x0 + 4) return null;
    P.safe = this.byFire(P.x, P.z, B.fire - 3);
    return P;
  }

  byFire(x, z, r) {
    return this.dark && FIRES.some((f) => Math.hypot(x - f.x, z - f.z) < r);
  }

  /** Can the player's camera see this place (roughly)? */
  seen(x, z, d = 60) {
    const c = this.game.camera.position;
    const l = Math.hypot(x - c.x, z - c.z);
    if (l > d) return false;
    if (Math.abs(wrapAngle(Math.atan2(x - c.x, z - c.z) - this.game.camRig.yaw)) > 0.85) return false;
    return this.game.physics.lineOfSight(c.x, c.y, c.z, x, groundHeightAt(x, z) + 1.2, z);
  }

  /** A place in the forest `r0..r1` metres from (x, z), free of trees; in or out of sight. */
  place(x, z, r0, r1, view = false, spread = Math.PI, yaw = this.game.camRig.yaw) {
    for (let i = 0; i < 26; i++) {
      const a = yaw + (view ? 0 : Math.PI) + (this.rng.next() * 2 - 1) * (i < 16 ? spread * 0.6 : Math.PI);
      const r = lerp(r0, r1, this.rng.next());
      const px = x + Math.sin(a) * r;
      const pz = z + Math.cos(a) * r;
      if (px < FOREST.x0 + 14 || px > FOREST.x1 - 8 || pz < FOREST.z0 + 12 || pz > FOREST.z1 - 12) continue;
      if (this.byFire(px, pz, B.fire + 2) || forestRoadDistance(px, pz) < 6) continue;
      if (this.game.physics.queryStatic(px - 0.9, pz - 0.9, px + 0.9, pz + 0.9, []).length) continue;
      if (!view && i < 20 && this.seen(px, pz)) continue;
      return [px, pz];
    }
    return null;
  }

  add(kind, at, heading = null) {
    if (!at || this.list.length >= B.max) return null;
    const b = new Beast(kind, at[0], at[1], heading ?? this.rng.next() * TAU);
    this.list.push(b);
    return b;
  }

  /** Begins an encounter of the kind (near: at once and close, for the test menu). */
  encounter(kind, near = false) {
    const p = this.game.player;
    const { x, z } = p.vehicle || p.ch;
    const far = p.vehicle ? 1.5 : 1;
    const yaw = p.vehicle ? Math.atan2(p.vehicle.vx, p.vehicle.vz) : this.game.camRig.yaw;
    const face = (b) => b && (b.heading = Math.atan2(x - b.x, z - b.z));
    if (kind === 'wolf') {
      const at = this.place(x, z, near ? 16 : 34 * far, near ? 20 : 46 * far);
      if (!at) return false;
      const n = B.pack[0] + (this.rng.next() < 0.45 ? B.pack[1] - B.pack[0] : 0);
      const pack = {};
      for (let i = 0; i < n; i++) {
        const b = this.add('wolf', this.place(at[0], at[1], 1.5, 6, true) || at);
        if (!b) break;
        b.pack = pack;
        b.slot = i / n;
        b.wait = i * 0.4;
        b.patience = (near ? 2 : 7) + this.rng.next() * 6;
        this.set(b, 'stalk');
        face(b);
      }
      this.game.audio?.play('howl', at[0], at[1]);
      return true;
    }
    if (kind === 'boar' || kind === 'bear') {
      const b = this.add(kind, this.place(x, z, near ? 13 : 24 * far, near ? 17 : 34 * far, true, 0.8, yaw));
      if (!b) return false;
      this.set(b, 'lurk');
      return true;
    }
    if (kind === 'al') {
      const b = this.add('al', this.place(x, z, near ? 12 : 17 * far, near ? 15 : 24 * far, true, 0.45, yaw));
      if (!b) return false;
      this.set(b, 'haunt');
      b.times = 0;
      face(b);
      this.game.audio?.play('whisper', b.x, b.z);
      return true;
    }
    // The div: at first only his eyes, between the trees far off.
    const only = this.watched < 2 && !near;
    const b = this.add('div', this.behindTree(x, z, near ? 16 : 26 * far, near ? 24 : 38 * far, yaw) || this.place(x, z, 24 * far, 34 * far, true, 0.6, yaw));
    if (!b) return false;
    b.only = only;
    this.watched++;
    this.set(b, 'watch');
    face(b);
    return true;
  }

  /** A place beside a big tree, seen from (x, z). */
  behindTree(x, z, r0, r1, yaw) {
    const c = forestTrees().filter((T) => {
      if (!T.solid) return false;
      const d = Math.hypot(T.x - x, T.z - z);
      return d > r0 && d < r1 && Math.abs(wrapAngle(Math.atan2(T.x - x, T.z - z) - yaw)) < 0.7 && T.x > FOREST.x0 + 14 && !this.byFire(T.x, T.z, B.fire + 3);
    });
    if (!c.length) return null;
    const T = c[Math.floor(this.rng.next() * c.length)];
    const a = Math.atan2(T.x - x, T.z - z);
    return [T.x + Math.sin(a) * 1.1 + Math.cos(a) * 0.55, T.z + Math.cos(a) * 1.1 - Math.sin(a) * 0.55];
  }

  // ---- every frame -------------------------------------------------------------------------------------

  update(dt) {
    const g = this.game;
    const p = g.player;
    const px = p.vehicle ? p.vehicle.x : p.ch.x;
    const pz = p.vehicle ? p.vehicle.z : p.ch.z;
    this.in = clamp(this.in + (inForest(px) && px > FOREST.x0 + 12 ? dt : -dt) * 0.4, 0, 1);
    g.world.sky.wild = this.in * B.mist;
    if (!this.list.length && this.in <= 0) return;
    const P = this.prey();
    if (this.in > 0) this.direct(dt, px, pz, P);
    let threat = 0;
    for (const b of this.list) {
      this.think(b, dt, P);
      this.move(b, dt);
      if (P && (b.state === 'hunt' || b.state === 'strike' || b.state === 'watch')) threat = Math.max(threat, 1 - Math.hypot(b.x - px, b.z - pz) / (b.kind === 'div' ? 42 : 26));
    }
    this.list = this.list.filter((b) => !b.off);
    // The heart beats faster the nearer they are.
    if (threat > 0 && !P?.car) {
      this.pulse -= dt;
      if (this.pulse <= 0) {
        this.pulse = lerp(1.05, 0.45, threat);
        g.audio?.play('heart', undefined, undefined, 0.25 + threat * 0.5);
      }
    }
  }

  /** Who turns up, and when. */
  direct(dt, px, pz, P) {
    const g = this.game;
    const M = g.missions?.active;
    const busy = (M && !M.data?.wild) || (g.police?.stars || 0) > 0 || !P;
    const wild = this.list.some((b) => NIGHT.has(b.kind) && b.state !== 'flee' && b.state !== 'dead');
    if (!this.dark) {
      this.watched = 0;
      this.next = pick(this.rng, B.first);
      // Whatever belongs to the night goes when it ends.
      for (const b of this.list) if (NIGHT.has(b.kind) && b.state !== 'dead' && !b.test) b.kind === 'al' || b.kind === 'div' ? b.state !== 'gone' && this.vanish(b, 0) : this.flee(b);
    } else if (this.in > 0.5 && P) {
      if (!this.told) {
        this.told = true;
        g.hud.toast(t('beastWarn'), 'bad', 6500);
      }
      if (!busy && !wild) {
        this.next -= dt;
        if (this.next <= 0) {
          this.next = pick(this.rng, B.pause);
          this.encounter(this.choose(px, pz));
        }
      }
    }
    // Deer and foxes, when nothing else is about (at night only foxes).
    this.calm -= dt;
    if (this.calm <= 0) {
      this.calm = 9 + this.rng.next() * 14;
      if (!wild && this.in > 0.6 && this.list.length < 3) {
        const at = this.place(px, pz, 34, 58);
        if (at) {
          if (!this.dark && this.rng.next() < 0.7) {
            const n = 1 + Math.floor(this.rng.next() * 2.4);
            for (let i = 0; i < n; i++) this.add('deer', i ? this.place(at[0], at[1], 2, 6, true) : at);
          } else this.add('fox', at);
        }
      }
    }
    // Sounds of the night.
    this.air -= dt;
    if (this.air <= 0 && this.in > 0.5) {
      this.air = 6 + this.rng.next() * 11;
      if (this.dark) {
        const a = this.rng.next() * TAU;
        const r = 18 + this.rng.next() * 30;
        const k = this.rng.next();
        const name = k < 0.42 ? 'owl' : k < 0.72 ? 'twig' : k < 0.88 ? 'howl' : 'whisper';
        g.audio?.play(name, px + Math.sin(a) * (name === 'howl' ? 95 : r), pz + Math.cos(a) * (name === 'howl' ? 95 : r), name === 'twig' ? 0.5 : 0.7);
      }
    }
  }

  choose(px, pz) {
    const h = this.game.world.hours;
    const odds = { ...B.odds };
    if (h < B.divAt[0] && h > B.divAt[1]) odds.div = 0;
    // Each is more at home in one of the lonely places.
    const near = HAUNTS.find((q) => Math.hypot(q.x - px, q.z - pz) < 55)?.id;
    if (near === 'cave') odds.div *= 4;
    if (near === 'graves' || near === 'hut') odds.al *= 4;
    if (near === 'camp') odds.wolf *= 1.6;
    if (this.last) odds[this.last] *= 0.25;
    let k = this.rng.next() * Object.values(odds).reduce((a, b) => a + b, 0);
    for (const id in odds) {
      k -= odds[id];
      if (k <= 0 && odds[id] > 0) return (this.last = id);
    }
    return 'wolf';
  }

  think(b, dt, P) {
    b.t += dt;
    b.cool -= dt;
    b.here += clamp(b.hereTo - b.here, -dt * 2.2, dt * (b.kind === 'al' ? 1.1 : 2.2));
    const d = P ? Math.hypot(P.x - b.x, P.z - b.z) - P.r : 1e9;
    const cam = this.game.camera.position;
    if (b.state === 'dead') {
      b.fall = Math.min(1, b.fall + dt * 2.6);
      if (b.t > 14 || (b.kind === 'al' && b.here <= 0)) b.hereTo = 0;
      if (b.t > 1 && b.here <= 0) b.off = true;
      return;
    }
    if (Math.hypot(b.x - cam.x, b.z - cam.z) > B.gone) {
      b.off = true;
      return;
    }
    if (b.wait > 0) {
      b.wait -= dt;
      b.want = 0;
      return;
    }
    const [walk, run] = b.C.speed;
    const to = (x, z, v) => {
      b.goal[0] = x;
      b.goal[1] = z;
      b.want = v;
    };
    // Out of the forest, dead or by the fire: they lose interest.
    if (!P && NIGHT.has(b.kind) && b.state !== 'gone' && b.state !== 'flee') {
      if (b.kind === 'al' || b.kind === 'div') return this.vanish(b, 0);
      return this.flee(b);
    }
    switch (b.state) {
      case 'roam': {
        // Deer and foxes: graze, look up, wander on; run when anybody comes near.
        const scare = P?.car ? 34 : this.game.player.crouched ? 7 : 17;
        if (d < scare) return this.herd(b);
        if (b.t > b.till || b.till === undefined) {
          b.t = 0;
          b.till = 2.5 + this.rng.next() * 5;
          b.graze = this.rng.next() < 0.55;
          if (!b.graze) {
            const a = b.heading + (this.rng.next() - 0.5) * 2;
            to(b.x + Math.sin(a) * 9, b.z + Math.cos(a) * 9, walk);
          }
        }
        if (b.graze) b.want = 0;
        b.nodTo = b.graze && b.kind === 'deer' ? 1.15 : b.graze ? 0.4 : 0;
        break;
      }
      case 'flee': {
        const a = P ? Math.atan2(b.x - P.x, b.z - P.z) : Math.atan2(b.x - cam.x, b.z - cam.z);
        b.nodTo = 0;
        // (Not out into the town.)
        const gx = b.x + Math.sin(a + b.side * 0.35) * 12;
        to(Math.max(FOREST.x0 + 20, gx), b.z + Math.cos(a + b.side * 0.35) * 12, run * (NIGHT.has(b.kind) ? 0.9 : 1));
        if (b.t > 7 && !this.seen(b.x, b.z)) b.off = true;
        if (b.t > 13) b.hereTo = 0;
        if (b.here <= 0) b.off = true;
        break;
      }
      case 'stalk': {
        // Wolves go round and round, in and out of sight, their eyes on whoever it is.
        const r = P.car ? 15 : 14 + 4 * Math.sin(b.t * 0.4 + b.slot * TAU);
        const a = Math.atan2(b.x - P.x, b.z - P.z) + b.side * 0.5;
        to(P.x + Math.sin(a) * r, P.z + Math.cos(a) * r, d > 24 || P.car ? run * 0.85 : walk * 2.1);
        b.nodTo = 0.22;
        if (this.rng.next() < dt * 0.12) this.game.audio?.play('growl', b.x, b.z, 0.7);
        if (P.safe) break;
        // One at a time (two, once they are at it).
        const on = this.list.filter((o) => o.pack === b.pack && (o.state === 'hunt' || o.state === 'strike')).length;
        if (d < 26 && on < (b.t > 14 ? 2 : 1) && b.t > b.patience) this.set(b, 'hunt');
        else if (d < 5 && !P.car) this.set(b, 'hunt');
        break;
      }
      case 'lurk': {
        // Boar and bear mind their own business until somebody comes too near.
        b.want = 0;
        b.nodTo = b.kind === 'bear' ? 0.45 : 0.3;
        if (d < 30 && this.rng.next() < dt * 0.35) this.game.audio?.play('growl', b.x, b.z, 0.8);
        if (d < (P.car ? 20 : 15) || (d < 26 && b.t > 9)) {
          b.nodTo = 0;
          b.jawTo = 1;
          this.set(b, 'threat');
          this.game.audio?.play(b.kind === 'bear' ? 'roar' : 'squeal', b.x, b.z);
        }
        if (d > 60) this.flee(b);
        break;
      }
      case 'threat': {
        // The bear stands up; the boar scrapes the ground.
        b.want = 0;
        this.face(b, P.x, P.z, dt * 3);
        if (b.kind === 'bear') b.rearTo = b.t < 1.5 ? 1 : 0;
        if (b.t > (b.kind === 'bear' ? 2.1 : 1.0)) {
          b.rearTo = 0;
          this.set(b, 'hunt');
        }
        break;
      }
      case 'watch': {
        // The div looks on from beside a tree. Whoever comes near, or waits too long ...
        b.want = 0;
        this.face(b, P.x, P.z, dt * 2);
        if (b.t < 0.1) this.game.audio?.play('divbreath', b.x, b.z);
        if (b.only ? d < 17 || b.t > 11 : false) return this.vanish(b, 0);
        if (!b.only && (d < 19 || b.t > 6) && !P.safe) {
          this.game.audio?.play('divroar', b.x, b.z);
          b.jawTo = 1;
          b.wait = 1.1;
          this.set(b, 'hunt');
        }
        if (d > 70) this.vanish(b, 0);
        break;
      }
      case 'haunt': {
        // Āl: stands there. When one looks away, or comes near, she is nearer.
        b.want = 0;
        this.face(b, P.x, P.z, dt * 6);
        const close = d < 8;
        const look = this.seen(b.x, b.z, 70);
        if (!look) b.unseen = (b.unseen || 0) + dt;
        if (P.safe && b.t > 6) return this.vanish(b, 0);
        if (close || b.t > 5.5 || b.unseen > 1.4) {
          b.times++;
          b.unseen = 0;
          if (b.times > 2 && !P.safe) {
            this.game.audio?.play('al', b.x, b.z);
            b.jawTo = 1;
            this.set(b, 'hunt');
          } else this.vanish(b, 1.2 + this.rng.next() * 2);
        }
        break;
      }
      case 'gone': {
        b.want = 0;
        if (b.here > 0) break;
        if (!b.back) {
          b.off = true;
          break;
        }
        if (b.t < b.back) break;
        // Back again, behind them as often as not.
        if (!P) {
          b.off = true;
          break;
        }
        const at = this.place(P.x, P.z, P.car ? 20 : 9, P.car ? 34 : 15, this.rng.next() < 0.5, 0.5);
        if (!at) {
          b.off = b.t > b.back + 6;
          break;
        }
        [b.x, b.z] = at;
        b.y = groundHeightAt(b.x, b.z);
        b.vx = b.vz = 0;
        b.heading = Math.atan2(P.x - b.x, P.z - b.z);
        b.hereTo = 1;
        b.jawTo = 0;
        this.set(b, 'haunt');
        this.game.audio?.play('whisper', b.x, b.z);
        break;
      }
      case 'hunt':
        this.hunt(b, dt, P, d, to);
        break;
      case 'strike':
        this.strike(b, dt, P, d);
        break;
    }
  }

  /** One takes fright, and all of them run. */
  herd(b) {
    for (const o of this.list) if (o.kind === b.kind && o.state === 'roam' && Math.hypot(o.x - b.x, o.z - b.z) < 25) this.flee(o);
  }

  hunt(b, dt, P, d, to) {
    const [walk, run] = b.C.speed;
    const [, reach] = b.C.bite;
    if (P.safe) {
      // They stop where the light ends, and go on waiting for a while.
      b.jawTo = 0;
      const a = Math.atan2(b.x - P.x, b.z - P.z) + b.side * 0.4;
      to(P.x + Math.sin(a) * (B.fire + 7), P.z + Math.cos(a) * (B.fire + 7), walk * 1.6);
      if (b.t > 22) b.kind === 'al' || b.kind === 'div' ? this.vanish(b, 0) : this.flee(b);
      return;
    }
    b.nodTo = b.kind === 'boar' ? 0.35 : 0.05;
    // A car that gets away: not for ever.
    if (b.t > (P.car ? 14 : 40) || d > 65) return b.kind === 'al' || b.kind === 'div' ? this.vanish(b, 0) : this.flee(b);
    if (b.kind === 'boar') {
      // It picks its line and holds it; whoever steps aside lets it pass.
      if (!b.line || b.t > b.line.until) {
        const l = Math.hypot(P.x - b.x, P.z - b.z) || 1;
        b.line = { x: P.x + ((P.x - b.x) / l) * 7, z: P.z + ((P.z - b.z) / l) * 7, until: b.t + (l + 7) / run + 0.5 };
        this.face(b, P.x, P.z, 1);
      }
      to(b.line.x, b.line.z, run);
      if (Math.hypot(b.line.x - b.x, b.line.z - b.z) < 1.2) {
        b.line = null;
        b.wait = 0.7;
      }
    } else {
      // To where they will be.
      const lead = Math.min(0.6, d / 16);
      to(P.x + P.vx * lead, P.z + P.vz * lead, b.cool > 0.4 && b.kind === 'wolf' ? walk * 2 : run);
      if (b.cool > 0.4 && b.kind === 'wolf') {
        const a = Math.atan2(b.x - P.x, b.z - P.z) + b.side * 0.8;
        to(P.x + Math.sin(a) * 6, P.z + Math.cos(a) * 6, run * 0.7);
      }
    }
    b.jawTo = d < 7 ? 0.8 : 0.35;
    if (d < reach + 0.75 && b.cool <= 0) {
      const off = Math.abs(wrapAngle(Math.atan2(P.x - b.x, P.z - b.z) - b.heading));
      if (off < 0.9) {
        this.set(b, 'strike');
        b.done = false;
        this.game.audio?.play(b.kind === 'al' ? 'al' : b.kind === 'div' ? 'divroar' : 'growl', b.x, b.z, 0.9);
      } else this.face(b, P.x, P.z, dt * 7);
    }
  }

  strike(b, dt, P, d) {
    const [dmg, reach, pause] = b.C.bite;
    const g = this.game;
    const slow = b.kind === 'div' || b.kind === 'bear';
    const at = slow ? 0.48 : 0.2;
    if (b.kind === 'bear') b.rearTo = b.t < at ? 0.75 : 0;
    b.jawTo = b.t < at + 0.1 ? 1 : 0.2;
    if (b.kind !== 'boar') {
      if (b.t < at) this.face(b, P.x, P.z, dt * (slow ? 3 : 8));
      b.want = b.kind === 'wolf' && b.t < at + 0.1 ? b.C.speed[1] : b.t < at ? 2 : 0;
      b.goal[0] = P.x;
      b.goal[1] = P.z;
    }
    if (b.t >= at && !b.done) {
      b.done = true;
      const a = Math.atan2(P.x - b.x, P.z - b.z);
      const dy = Math.abs((P.car ? P.car.y : g.player.ch.y) - b.y);
      if (d < reach + 0.35 && Math.abs(wrapAngle(a - b.heading)) < 1.1 && dy < 2) {
        const dx = Math.sin(a);
        const dz = Math.cos(a);
        const p = g.player;
        g.audio?.play(P.car && !P.car.bike ? 'metal' : 'bite', P.x, P.z);
        g.camRig.shake(slow ? 0.5 : 0.25);
        if (P.car && !P.car.bike) {
          P.car.damage(b.C.car);
          if (b.kind === 'div') {
            P.car.vx += dx * 5;
            P.car.vz += dz * 5;
            P.car.w += (this.rng.next() - 0.5) * 2;
          }
        } else {
          if (P.car && p.state === 'drive' && !p.locked && b.C.knock) p.throwOff?.(dx * 3, dz * 3, 2.4);
          p.hurt(dmg, 'beast', dx, dz);
          if (p.state === 'foot') {
            p.ch.anim?.hit?.(dx, dz, 1, (this.rng.next() - 0.5) * 0.8, null, 0);
            if (b.C.knock && this.rng.next() < b.C.knock) p.knock(dx * 4.2, dz * 4.2, 3);
          }
          g.fx?.burst('hit', P.x, p.ch.y + 1, P.z, 5, { vx: dx, vz: dz });
          if (g.settings.get('vibration')) navigator.vibrate?.(60);
          g.hud.flashHurt?.();
        }
      }
    }
    if (b.t > at + (slow ? 0.55 : 0.3)) {
      b.cool = pause * (0.8 + this.rng.next() * 0.5);
      b.rearTo = 0;
      if (b.kind === 'al') return this.vanish(b, 3.5 + this.rng.next() * 4);
      b.side = this.rng.next() < 0.5 ? 1 : -1;
      this.set(b, 'hunt');
    }
  }

  /** Turns on the spot (or on the move) by at most `most`. */
  face(b, x, z, most) {
    b.heading = wrapAngle(b.heading + clamp(wrapAngle(Math.atan2(x - b.x, z - b.z) - b.heading), -most, most));
  }

  move(b, dt) {
    const g = this.game;
    const dead = b.state === 'dead';
    if (!dead) {
      const gx = b.goal[0] - b.x;
      const gz = b.goal[1] - b.z;
      const left = Math.hypot(gx, gz);
      let want = left < 0.5 ? 0 : b.want;
      if (want > 0) {
        let a = Math.atan2(gx, gz);
        // Round the trees: feel ahead, and turn to the freer side.
        b.feel = (b.feel || 0) - dt;
        if (b.feel <= 0) {
          b.feel = 0.14;
          const far = 1.4 + b.speed * 0.45;
          const free = (o) => g.physics.raycast(b.x, b.y + 0.6, b.z, b.x + Math.sin(a + o) * far, b.y + 0.6, b.z + Math.cos(a + o) * far, 0.7) >= 1;
          b.round = 0;
          if (!free(0)) for (const o of [0.45, -0.45, 0.95, -0.95, 1.6, -1.6]) if (free(o * b.side)) { b.round = o * b.side; break; }
          if (b.speed < want * 0.25) b.stuck += 0.14;
          else b.stuck = 0;
          if (b.stuck > 0.8) (b.side = -b.side), (b.stuck = 0), (b.round = b.side * 1.9), (b.feel = 0.5);
        }
        a += b.round || 0;
        // Fires.
        if (NIGHT.has(b.kind) && this.byFire(b.x + Math.sin(a) * 1.5, b.z + Math.cos(a) * 1.5, B.fire) && b.state !== 'flee') {
          want = 0;
        }
        const turn = b.K.biped ? 5 : b.kind === 'bear' ? 3.4 : b.kind === 'boar' && b.state === 'hunt' ? 1.3 : 5.5;
        b.heading = wrapAngle(b.heading + clamp(wrapAngle(a - b.heading), -turn * dt, turn * dt));
        want *= 0.35 + 0.65 * Math.max(0, Math.cos(wrapAngle(a - b.heading)));
      }
      const acc = want > b.speed ? 13 : 16;
      b.speed += clamp(want - b.speed, -acc * dt, acc * dt);
      const k = Math.min(1, dt * 9);
      b.vx += (Math.sin(b.heading) * b.speed - b.vx) * k;
      b.vz += (Math.cos(b.heading) * b.speed - b.vz) * k;
    } else {
      b.vx *= Math.exp(-dt * 4);
      b.vz *= Math.exp(-dt * 4);
    }
    const x0 = b.x;
    const z0 = b.z;
    if (b.state !== 'gone') {
      g.physics.moveCharacter(b, dt);
      if (!dead) g.physics.collideCharacterVehicles(b);
      if (b.x < FOREST.x0 + 3) b.x = FOREST.x0 + 3;
    }
    const went = Math.hypot(b.x - x0, b.z - z0) / Math.max(dt, 1e-3);
    if (!dead) b.speed = Math.min(b.speed, went + 2.5);
    // The pose.
    const run = clamp((went - b.C.speed[0] * 2.2) / (b.C.speed[1] * 0.75 - b.C.speed[0] * 2.2), 0, 1);
    b.run += (run - b.run) * Math.min(1, dt * 7);
    b.amp = (b.amp || 0) + (clamp(went / (b.C.speed[0] * 0.8), 0, 1) - (b.amp || 0)) * Math.min(1, dt * 8);
    const stride = lerp(b.K.stride[0], b.K.stride[1], b.run);
    const was = b.phase;
    b.phase += b.K.biped === 2 ? dt * (1.6 + b.run * 3) : (went * dt * TAU) / stride + (b.state === 'threat' && b.kind === 'boar' ? dt * 14 : 0);
    // (Heavy ones are heard coming.)
    if (b.kind === 'div' && went > 1 && Math.floor(was / Math.PI) !== Math.floor(b.phase / Math.PI)) {
      g.audio?.play('stomp', b.x, b.z);
      const near = Math.hypot(b.x - g.player.ch.x, b.z - g.player.ch.z);
      if (near < 18) g.camRig.shake(0.1 * (1 - near / 18));
    }
    if (b.phase > 1000) b.phase -= 1000 - (1000 % TAU);
    b.jaw += (b.jawTo - b.jaw) * Math.min(1, dt * 11);
    b.rear += (b.rearTo - b.rear) * Math.min(1, dt * 6);
    b.nod += ((b.nodTo || 0) - b.nod) * Math.min(1, dt * 4);
  }

  lateUpdate() {
    if (!this.list.length && !this.drawn) return;
    this.drawn = this.list.length > 0;
    BeastMesh.setNight(clamp(this.game.world.night, 0, 1));
    for (const k in this.meshes) this.meshes[k].begin();
    const c = this.game.camera.position;
    for (const b of this.list) {
      if (b.here <= 0.01) continue;
      const s = Math.sin(b.heading);
      const co = Math.cos(b.heading);
      let slope = 0;
      const l = b.K.len * 0.6;
      if (!b.K.biped && Math.hypot(b.x - c.x, b.z - c.z) < 60) slope = Math.atan2(groundHeightAt(b.x + s * l, b.z + co * l) - groundHeightAt(b.x - s * l, b.z - co * l), 2 * l);
      b.tilt += (slope - b.tilt) * 0.2;
      _m.makeRotationY(b.heading).setPosition(b.x, b.y, b.z);
      if (Math.abs(b.tilt) > 0.005) _m.multiply(_t.makeRotationX(-b.tilt));
      this.mesh(b.kind).put(_m, [b.phase % (TAU * 60), b.amp || 0, b.run, b.nod], [b.jaw, b.fall, b.rear, b.here]);
    }
    for (const k in this.meshes) this.meshes[k].end();
  }

  // ---- the rest ------------------------------------------------------------------------------------------

  clear() {
    this.list.length = 0;
    this.drawn = true;
  }

  onRespawn() {
    this.clear();
    this.next = pick(this.rng, B.pause);
  }

  reset() {
    this.clear();
    this.in = 0;
    this.watched = 0;
    this.told = false;
    this.beaten = 0;
    this.next = pick(this.rng, B.first);
  }

  /** From the test menu: to the forest at night, with one of them near (or none). */
  test(kind) {
    const g = this.game;
    const p = g.player;
    if (p.vehicle) p.exitVehicle();
    this.clear();
    g.world.hours = 23.2;
    const h = kind === 'div' ? HAUNTS[2] : HAUNTS[1];
    const at = kind === 'div' ? [h.x - 2, h.z + 17] : [650, 60];
    p.spawn(at[0], at[1], kind === 'div' ? Math.PI : 0);
    g.camRig.yaw = kind === 'div' ? Math.PI : 0;
    g.world.sky.update(0, g.world.hours, p.ch, 0, g.camera);
    this.told = true;
    this.next = pick(this.rng, B.first);
    if (kind) this.after = setTimeout(() => this.encounter(kind, true), 60);
  }

  serialize() {
    return { beasts: { told: this.told, beaten: this.beaten } };
  }

  load(data) {
    this.told = !!data.beasts?.told;
    this.beaten = Math.max(0, Math.floor(+data.beasts?.beaten || 0));
  }
}

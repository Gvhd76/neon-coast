import { Actor } from './Actor.js';
import { holdWeapon } from '../combat/Weapons.js';
import { MELEE, FOES } from '../config/tuning.js';
import { flankGoal } from '../ai/Tactics.js';
import { clamp, damp } from '../core/math.js';

/** Those who fight on one side in a mission: { agents } (what the ChaosSystem's fighting asks for). */
export const newGang = () => ({ agents: [], units: [] });

/**
 * One of Shapour's people. Fights like the crooks of the street (ChaosSystem: fists, bats, shooting
 * from cover, taking turns), but has a job from the mission: the player, or a shop to smash up.
 */
export class Foe extends Actor {
  /** o: { weapon: 'bat' | 'pistol' | ..., hp, shop: { x, z, nx, nz, hit(foe) }, boss, spare, wait, look } */
  constructor(game, gang, look, x, z, h, o = {}) {
    super(game, look, x, z, h);
    this.ev = gang;
    this.side = 'crook';
    this.state = 'cover'; // (for the ChaosSystem: somebody who fights)
    this.weapon = o.weapon || null;
    this.shop = o.shop || null;
    this.home = o.home || o.shop; // { x, z }: does not go far from it
    this.boss = !!o.boss;
    this.spare = o.spare || 0; // does not go below this: gives up instead
    this.hp = o.hp || 100;
    this.hostile = true;
    this.angry = 0;
    this.nerve = Math.random();
    this.atkCd = 0.5 + Math.random() * 0.6;
    this.atkT = -1;
    this.coverT = this.peekT = 0;
    this.fireT = 0.8;
    this.losT = 0;
    this.los = this.up = true;
    this.yielded = false;
    this.quiet = 0; // seconds since they last had the player in front of them
    this.press = 0;
    this.wait = o.wait || 0; // { metres }: stands about until the player is this near
    this.look = o.look || null; // whom they are leaning on meanwhile
    this.ped.health = this.hp;
    this.ped.extra = this.ped.outlaw = true;
    holdWeapon(this.ped.ch, this.weapon);
    gang.agents.push(this);
  }

  get gun() {
    return !!this.weapon && this.weapon !== 'bat';
  }

  get health() {
    return this.ped ? clamp(this.ped.health / this.hp, 0, 1) : 0;
  }

  /** Still in the fight? */
  get fighting() {
    return this.ok && !this.yielded;
  }

  /** One step (from the pedestrian system): the pose, and the speed they want. */
  steer(p, dt) {
    const g = this.game;
    const C = g.chaos;
    const pl = g.player;
    const ch = p.ch;
    const S = ch.animState;
    this.t += dt;
    this.atkCd -= dt;
    this.angry -= dt;
    S.mode = 'locomotion';
    S.gesture = null;
    p.faceH = undefined;
    const go = (x, z, speed, stop = 0.5) => (Math.hypot(x - ch.x, z - ch.z) < stop ? [0, 0] : this.go(p, x, z, speed));
    let out = [0, 0];
    let duck = 0;
    if (this.yielded) {
      this.calm(S);
      S.mode = 'surrender';
    } else if (!pl.alive || pl.state === 'busted') {
      this.calm(S);
    } else {
      const v = pl.inVehicle ? pl.vehicle : null;
      let f = { ch: pl.ch, x: pl.x, z: pl.z, y: v ? v.y + 0.9 : pl.ch.y + 1.2, v, d: Math.hypot(pl.x - ch.x, pl.z - ch.z), player: true };
      if (this.wait) {
        if (f.d > this.wait && !this.hurt) {
          this.calm(S);
          if (this.look) p.faceH = Math.atan2(this.look.x - ch.x, this.look.z - ch.z);
          S.gesture = 'talk';
          return [0, 0];
        }
        this.wait = 0;
        for (const k of this.ev.agents) k.wait = 0;
      }
      // The police are after them as well: whoever is nearest, with an eye on the player.
      for (const k of this.ev.law || []) {
        if (!k.fit) continue;
        const d = Math.hypot(k.ch.x - ch.x, k.ch.z - ch.z);
        if (d + 5 < f.d - (f.player ? 0 : 5)) f = { ch: k.ch, x: k.ch.x, z: k.ch.z, y: k.ch.y + 1.2, v: null, d };
      }
      // (Whoever has a shop to smash lets nobody but the person who hits them keep them from it.)
      this.hunting = !this.shop || this.gun || this.angry > 0 || (!v && f.d < FOES.notice);
      const far = this.home && Math.hypot(this.home.x - ch.x, this.home.z - ch.z) > FOES.range;
      if (this.gun) {
        // Nobody to shoot at from here for a while: out of the cover and after them.
        this.press -= dt;
        this.quiet = S.aim && this.los ? 0 : this.quiet + dt;
        if (this.quiet > FOES.patience) (this.press = 6), (this.quiet = 0);
        if (this.press > 0 && this.los && S.aim && f.d < 9) this.press = 0;
      }
      if (!this.hunting) out = this.smash(p, dt, go);
      else if (far && f.d > 8) {
        this.calm(S);
        this.cover = null;
        out = go(this.home.x, this.home.z, 4.4, 3);
      } else if (this.gun && this.press > 0) {
        this.cover = null;
        this.coverT = 1;
        [out, duck] = C.gunfight(this, p, f, dt, go);
        if (f.d > 4) out = go(f.x, f.z, 3.6);
      } else if (this.gun) [out, duck] = C.gunfight(this, p, f, dt, go);
      else {
        const side = v || !f.player || this.atkT >= 0 ? null : flankGoal(this, pl, 3.2, g.peds.clock);
        if (side) {
          this.calm(S);
          out = go(side.x, side.z, 4.8);
        } else out = C.punchUp(this, p, f, dt, go);
      }
    }
    S.duck = damp(S.duck || 0, duck, 9, dt);
    return out;
  }

  calm(S) {
    S.aim = 0;
    S.guard = false;
    S.atk = null;
    this.atkT = -1;
  }

  /** At the shop front, blow after blow. */
  smash(p, dt, go) {
    const { shop, game: g } = this;
    const ch = p.ch;
    const S = ch.animState;
    const front = (ch.x - shop.x) * shop.nx + (ch.z - shop.z) * shop.nz;
    const d = Math.hypot(shop.x + shop.nx * 1 - ch.x, shop.z + shop.nz * 1 - ch.z);
    const there = d < 0.9 || (front < 2.2 && this.stuckT > 1.2 && d < 5);
    if (!there) {
      this.calm(S);
      this.stuckT = ch.blocked ? (this.stuckT || 0) + dt : Math.max(0, (this.stuckT || 0) - dt * 0.3);
      return go(shop.x + shop.nx, shop.z + shop.nz, 4.4, 0.3);
    }
    p.faceH = Math.atan2(-shop.nx, -shop.nz);
    S.aim = 0;
    S.guard = true;
    if (this.atkCd <= 0 && this.atkT < 0) {
      const L = MELEE[this.weapon === 'bat' ? 'bat' : 'fist'];
      this.atkName = L[Math.floor(Math.random() * L.length)];
      this.atkT = 0;
      this.atkCd = 1.15 + Math.random() * 0.5;
    }
    if (this.atkT >= 0) {
      const mv = MELEE.moves[this.atkName];
      const was = this.atkT;
      this.atkT += dt;
      if (was < mv.hit && this.atkT >= mv.hit) {
        shop.hit(this);
        if (Math.random() < 0.18) g.talk?.say('robber', ch);
      }
      S.atk = this.atkName;
      S.atkT = this.atkT;
      if (this.atkT >= mv.dur) this.calm(S);
    }
    return [0, 0];
  }

  // ------------------------------------------------------------------ hurt
  onHurt(amount, dead, byPlayer) {
    const p = this.ped;
    this.hurt = true;
    if (byPlayer) this.angry = FOES.angry;
    if (this.atkT >= 0) {
      this.atkT = -1;
      this.atkCd = 0.5;
    }
    if (dead) {
      this.out = true;
      this.loot();
    } else if (this.spare && p.health <= this.spare) {
      this.yielded = true;
      this.hostile = false;
      this.game.turns.drop(this);
      holdWeapon(p.ch, null);
      this.game.talk?.say('surrender', p.ch, true);
    } else if (!this.boss && p.health < FOES.weak && this.nerve < FOES.runs) {
      this.game.talk?.say('gangWeak', p.ch, true);
      this.loot();
      this.quit();
    }
  }

  /** A gun is left lying where they fall (or run from). */
  loot() {
    if (!this.gun || this.dropped) return;
    this.dropped = true;
    const { x, z } = this.ped.ch;
    this.game.combat.dropPickup('weapon', x - 0.5, z - 0.4, { weapon: 'pistol', amount: FOES.rounds });
  }

  /** Runs for it, and is an ordinary passer-by from there on. */
  quit() {
    const p = this.ped;
    this.out = true;
    this.hostile = false;
    this.game.turns.drop(this);
    if (!p) return;
    this.ped = null;
    p.agent = null;
    if (!p.active) return;
    holdWeapon(p.ch, null);
    this.calm(p.ch.animState);
    p.ch.animState.duck = 0;
    if (p.state !== 'chaos') return;
    p.state = 'walk';
    this.game.peds.flee(p, this.game.player.x, this.game.player.z, 12);
  }

  letGo() {
    this.quit();
  }
}

import { Actor } from './Actor.js';
import { holdWeapon } from '../combat/Weapons.js';
import { damp } from '../core/math.js';
import { LAW } from '../config/tuning.js';

const away = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * A police officer on the player's side. Shoots from cover like everybody else in the street
 * (ChaosSystem.gunfight), but only at those the mission is after (m.foes); afterwards keeps an eye
 * on whoever has given up. Can be wounded, not killed.
 */
export class Officer extends Actor {
  constructor(m, look, x, z, h) {
    super(m.game, look, x, z, h);
    this.m = m;
    this.ev = m.squad = m.squad || { agents: [], units: [] };
    this.ev.agents.push(this);
    this.friend = true; // (the player's aim does not lock on them)
    this.side = 'cop';
    this.state = 'engage';
    this.weapon = 'pistol';
    this.spare = LAW.spare;
    this.atkT = -1;
    this.atkCd = 0;
    this.coverT = this.peekT = 0;
    this.fireT = 0.6 + Math.random();
    this.losT = 0;
    this.los = this.up = true;
    this.act = 'duty';
    this.ped.health = LAW.health;
    this.ped.extra = true;
    holdWeapon(this.ped.ch, 'pistol');
  }

  /** Can still take part in a fight? */
  get fit() {
    return this.ok && !this.wounded;
  }

  steer(p, dt) {
    const S = p.ch.animState;
    if (this.act !== 'duty') {
      S.aim = 0;
      S.duck = damp(S.duck || 0, 0, 9, dt);
      return super.steer(p, dt);
    }
    this.t += dt;
    S.mode = 'locomotion';
    S.gesture = null;
    p.faceH = undefined;
    let out = [0, 0];
    let duck = 0;
    const { ch } = p;
    const go = (x, z, speed, stop = 0.5) => (Math.hypot(x - ch.x, z - ch.z) < stop ? [0, 0] : this.go(p, x, z, speed));
    if (this.wounded) {
      S.aim = 0;
      duck = 1;
    } else {
      let f = null;
      let held = null;
      for (const k of this.m.foes) {
        if (!k.ok) continue;
        const d = away(k.ch, ch);
        if (k.fighting) !(f?.d <= d) && (f = { ch: k.ch, x: k.ch.x, z: k.ch.z, y: k.ch.y + 1.2, v: null, d });
        else if (!(held?.d <= d)) held = { x: k.ch.x, z: k.ch.z, d };
      }
      // No clear shot from here for a while: up to them, until there is one.
      this.blind = f && !this.los ? (this.blind || 0) + dt : 0;
      if (f && this.blind > 2.5 && f.d > 5) {
        S.aim = 0;
        out = go(f.x, f.z, 3.8);
        if ((this.losT -= dt) <= 0) {
          this.losT = 0.4;
          this.los = f.d < 30 && this.game.combat.clearShot(ch.x, ch.y + 1.4, ch.z, f.x, f.y, f.z, null);
          if (this.los) (this.cover = null), (this.coverT = 6);
        }
      } else if (f) [out, duck] = this.game.chaos.gunfight(this, p, f, dt, go);
      else if (held) {
        // Gun on those who have given up.
        p.faceH = Math.atan2(held.x - ch.x, held.z - ch.z);
        S.aim = held.d < 9 ? 1 : 0;
        S.aimPitch = 0;
        if (held.d > 4) out = go(held.x, held.z, 3.6, 3.4);
      } else S.aim = 0;
    }
    S.duck = damp(S.duck || 0, duck, 9, dt);
    return out;
  }

  onHurt(amount, dead, byPlayer) {
    this.hurt = true;
    if (byPlayer) this.game.peds.reportAttack(this.ped, dead);
    if (dead) this.out = true;
    else if (this.ped.health <= this.spare) this.wounded = true;
  }

  letGo() {
    const { ped } = this;
    if (ped) {
      holdWeapon(ped.ch, null);
      Object.assign(ped.ch.animState, { aim: 0, duck: 0 });
    }
    super.letGo();
  }
}

/**
 * Shapour without his car: runs along a path of points (slower when nobody is near: he is out of
 * breath), gives up when somebody gets hold of him, and walks in handcuffs beside whoever leads him.
 */
export class Suspect extends Actor {
  constructor(game, who, x, z, h) {
    super(game, who, x, z, h);
    this.spare = 40;
    this.ped.extra = this.ped.outlaw = true;
    this.act = 'wait';
    this.at = 0;
  }

  run(path) {
    this.act = 'run';
    this.path = path;
    this.at = 0;
  }

  /** Down on his knees. */
  giveUp() {
    this.act = 'give';
  }

  cuff() {
    this.act = 'cuffed';
    this.game.audio?.play('metal', this.ch.x, this.ch.z, 0.5);
  }

  steer(p, dt) {
    const S = p.ch.animState;
    const { ch } = p;
    const pl = this.game.player;
    if (this.act === 'walk' || this.act === 'stand') return super.steer(p, dt);
    this.t += dt;
    S.mode = 'locomotion';
    S.gesture = null;
    p.faceH = undefined;
    const d = away(pl, ch);
    if (this.act === 'give') {
      S.mode = 'surrender';
      return [0, 0];
    }
    if (this.act === 'cuffed') {
      S.gesture = 'cuffed';
      const to = this.to || pl;
      const r = away(to, ch);
      const stop = this.to ? 0.4 : LAW.lead;
      if (r < stop) {
        if (!this.to) p.faceH = pl.ch.heading;
        return [0, 0];
      }
      return this.go(p, to.x, to.z, Math.min(LAW.led, 0.9 + (r - stop) * 1.4));
    }
    if (this.act !== 'run') return [0, 0];
    const [x, z] = this.path[this.at];
    if (Math.hypot(x - ch.x, z - ch.z) < 1.3) {
      this.at++;
      if (this.at >= this.path.length) {
        this.cornered = true;
        this.giveUp();
        return [0, 0];
      }
    }
    const R = LAW.run;
    return this.go(p, x, z, d < R.near ? R.fast : d > R.far ? R.slow : R.fast + ((R.slow - R.fast) * (d - R.near)) / (R.far - R.near));
  }

  onHurt(amount, dead) {
    this.hurt = true;
    if (dead) this.out = true;
    else if (this.act === 'run') this.giveUp();
  }
}

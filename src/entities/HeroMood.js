import { FACE } from '../config/tuning.js';
import { WEAPONS } from '../combat/Weapons.js';

/**
 * What the hero feels about what happens to him, and what he looks at. Nothing here touches the
 * rules of the game: it listens to the event bus and leaves a mood (one of MOODS in HeroFace.js)
 * and a point to look at in his animation state, for his face.
 */
export class HeroMood {
  constructor(game) {
    this.game = game;
    this.now = null; // { mood, t, rank, then }
    this.spot = null; // what has just caught his eye
    this.spotT = 0;
    this.seeT = 0;
    this.who = null;
    const near = (e, d) => Math.hypot(e.x - game.player.x, e.z - game.player.z) < d;
    const own = (v) => v && v === game.player.ride;
    const on = (n, f) => game.bus.on(n, (e) => game.player && f(e || {}));
    on('impact', (e) => {
      if (own(e.v) && e.speed > 6) this.set('surprise', 0.7, 3, e.speed > 13 ? ['pain', 1.4] : null);
    });
    on('explosion', (e) => near(e, 45) && (this.set('surprise', 0.6, 4, ['fear', 2.6]), this.look(e.x, 1, e.z, 1.6)));
    on('gunshot', (e) => {
      if (e.mine || !near(e, 32)) return;
      this.set(this.armed ? 'anger' : 'fear', 2.6, 2);
      this.look(e.x, 1.4, e.z, 1.2);
    });
    on('hurt', () => this.set(game.player.health < FACE.low ? 'pain' : 'anger', 2.6, 3));
    on('character-hit', (e) => own(e.v) && this.set('surprise', 0.9, 3));
    on('mission-pass', () => this.set('smile', 5, 1));
    on('wanted', (e) => {
      if (e.stars > (this.stars || 0)) this.set('surprise', 0.8, 2, e.stars > 2 ? ['fear', 2] : null);
      this.stars = e.stars;
    });
  }

  get armed() {
    const w = WEAPONS[this.game.player.ch.weaponId];
    return !!w && w.kind === 'gun';
  }

  /** A feeling for some seconds; a weaker one does not push it aside. */
  set(mood, t, rank, then = null) {
    if (this.now && this.now.rank > rank) return;
    this.now = { mood, t, rank, then };
  }

  look(x, y, z, t) {
    this.spot = { x, y, z };
    this.spotT = t;
  }

  update(dt) {
    const g = this.game;
    const p = g.player;
    const s = p.ch.animState;
    const n = this.now;
    if (n && (n.t -= dt) < 0) this.now = n.then ? { mood: n.then[0], t: n.then[1], rank: n.rank } : null;
    const v = p.driving;
    s.mood = this.now?.mood || (s.mode === 'air' && s.vy < -9 ? 'fear' : p.health < FACE.low && p.alive ? 'pain' : v && Math.hypot(v.vx, v.vz) > 24 ? 'focus' : null);
    // Whoever speaks to him, whoever he fights, what has just banged, or somebody passing.
    if ((this.spotT -= dt) < 0) this.spot = null;
    if ((this.seeT -= dt) < 0) {
      this.seeT = 0.4;
      this.who = p.state === 'foot' ? this.someone(p) : null;
    }
    const w = this.who;
    s.lookAt = this.spot || (w && w.group?.visible !== false ? AT.at(w) : null);
  }

  someone(p) {
    const g = this.game;
    const d = (c) => Math.hypot(c.x - p.x, c.z - p.z);
    const t = p.ch.animState.guard && g.combat?.target?.ch;
    if (t) return t;
    for (const k of g.talk?.slots || []) if (k.who?.group && !k.who.halfLength && d(k.who) < 12) return k.who;
    for (const id in g.missions?.givers || {}) {
      const c = g.missions.givers[id].ch;
      if (c && d(c) < 9) return c;
    }
    // (The same passer-by for a while, not each of them in turn.)
    if (this.who && d(this.who) < FACE.see + 1 && this.rest > 0) return (this.rest -= 0.4), this.who;
    if ((this.rest = (this.rest || 0) - 0.4) > -3) return null;
    let best = null;
    let most = FACE.see;
    for (const q of g.peds?.list || []) {
      if (!q.active || q.state === 'dead') continue;
      const l = d(q.ch);
      const side = Math.sin(p.ch.heading) * (q.ch.x - p.x) + Math.cos(p.ch.heading) * (q.ch.z - p.z);
      if (l < most && side > l * 0.4) (most = l), (best = q.ch);
    }
    this.rest = best ? 1.6 : 0;
    return best;
  }
}

/** The eyes of a character, as a point. */
const AT = {
  x: 0,
  y: 0,
  z: 0,
  at(c) {
    this.x = c.x;
    this.y = c.y + 1.6 * (c.look?.height || 1) - (c.animState?.crouch || 0) * 0.5;
    this.z = c.z;
    return this;
  },
};

import { RNG } from '../core/math.js';
import { STREET_LIFE as T } from '../config/tuning.js';

// People with a reason to stand somewhere: the queue at a sangak bakery, greengrocers and street
// vendors by their goods, regulars at the tea house. The CityBuilder leaves a list of such places;
// the ones near the player are filled with ordinary pedestrians, who take part of the usual crowd
// (nobody is added on top of it). Anyone frightened off becomes a passer-by again.

/** Where each person stands: [u along the front, v out of the wall, the way they face (0 = the wall)]. */
const SPOTS = {
  bakery: (w) => [[0.55, 1.2, 0], [1.4, 0.95, -1], [2.2, 0.85, -1], [3.0, 0.9, -1]].filter(([u]) => u < w / 2 - 0.2),
  fruit: () => [[0, 0.55, 2]],
  vendor: () => [[0.2, -0.85, 2]],
  teahouse: () => [[0.35, 0.8, 1], [1.15, 0.8, -1]],
};
const GESTURES = { bakery: ['cross', null, 'phone', null], fruit: ['talk'], vendor: ['talk'], teahouse: ['talk', 'talk'] };

export class StreetScenes {
  constructor(game) {
    this.game = game;
    this.rng = new RNG(4242);
    this.scenes = game.world.city.scenes.map((s) => ({
      ...s,
      slots: SPOTS[s.kind] ? SPOTS[s.kind](s.w).map(([u, v, face], i) => {
        const turn = Math.atan2(-s.nx, -s.nz) + (face === 2 ? Math.PI : face * Math.PI * 0.5);
        return { x: s.x + s.nz * u + s.nx * v, z: s.z - s.nx * u + s.nz * v, h: turn, i, ped: null };
      }) : [],
      quietT: 0,
      serve: 6 + this.rng.next() * 12,
      callT: 2 + this.rng.next() * 6,
      smokeT: 0,
    }));
    this.near = [];
    this.scanT = 0;
  }

  open(kind) {
    const h = this.game.world.hours;
    const [from, to] = T.hours[kind];
    return h >= from && h < to;
  }

  reset() {
    for (const s of this.scenes) {
      s.quietT = 0;
      for (const k of s.slots) k.ped = null;
    }
    this.near.length = 0;
    this.scanT = 0;
  }

  /** People standing at their places right now. */
  get count() {
    let n = 0;
    for (const s of this.near) for (const k of s.slots) if (k.ped) n++;
    return n;
  }

  /** Put someone at a place: a passer-by who is close walks over, else a new face out of sight. */
  fill(scene, slot, initial) {
    const g = this.game;
    const peds = g.peds;
    const target = peds.targetCount();
    if (this.count >= target * T.share) return;
    const d = Math.hypot(slot.x - g.player.x, slot.z - g.player.z);
    if (!initial && (d < 30 || g.isVisible(slot.x, 1, slot.z, 1.2))) {
      if (scene.kind !== 'bakery') return;
      const p = peds.list.find((q) => q.state === 'walk' && !q.cross && !q.scene && !q.extra && Math.abs(q.ch.y - g.player.y) < 2 && Math.hypot(q.ch.x - slot.x, q.ch.z - slot.z) < 9);
      if (p) this.assign(scene, slot, p, false);
      return;
    }
    if (peds.list.length >= target) {
      // The crowd is complete: somebody out of sight makes room.
      let far = null;
      let best = 0;
      for (const q of peds.list) {
        if (q.scene || q.gang || q.agent || q.extra || q.state === 'dead' || q.state === 'fight') continue;
        const qd = Math.hypot(q.ch.x - g.player.x, q.ch.z - g.player.z);
        if (qd > best && (initial || !g.isVisible(q.ch.x, 1, q.ch.z, 1.2))) (best = qd), (far = q);
      }
      if (!far) return;
      peds.release(far);
    }
    this.assign(scene, slot, peds.obtain(slot.x, slot.z), true);
  }

  assign(scene, slot, p, place) {
    slot.ped = p;
    p.scene = scene;
    p.spotX = p.tx = slot.x;
    p.spotZ = p.tz = slot.z;
    p.faceH = slot.h;
    p.phone = false;
    p.idleGesture = GESTURES[scene.kind][slot.i % GESTURES[scene.kind].length];
    p.sceneT = 0;
    if (place) {
      p.state = 'hang';
      p.ch.teleport(slot.x, slot.z, slot.h);
    } else p.state = 'toSpot';
  }

  /** Give a person back to the pavement. */
  dismiss(slot) {
    const p = slot.ped;
    slot.ped = null;
    if (!p) return;
    p.scene = null;
    p.faceH = undefined;
    if (p.active && (p.state === 'hang' || p.state === 'toSpot')) this.game.peds.resume(p);
  }

  update(dt, initial = false) {
    const g = this.game;
    const { x: px, z: pz } = g.player;
    this.scanT -= dt;
    if (this.scanT <= 0 || initial) {
      this.scanT = 0.8;
      this.near = this.scenes.filter((s) => {
        s.d = Math.hypot(s.x - px, s.z - pz);
        return s.d < T.radius || s.slots.some((k) => k.ped);
      });
      this.near.sort((a, b) => a.d - b.d);
      for (const s of this.near) {
        const open = s.slots.length && this.open(s.kind) && s.d < T.radius;
        for (const k of s.slots) {
          const p = k.ped;
          if (p && (!p.active || p.scene !== s || (p.state !== 'hang' && p.state !== 'toSpot'))) {
            if (p.scene === s) p.scene = null;
            k.ped = null;
            // Something scared them off: nobody takes the place for a while.
            s.quietT = T.quiet;
          } else if (p && !open) this.dismiss(k);
          if (open && !k.ped && !(s.quietT > 0)) this.fill(s, k, initial);
        }
      }
    }
    for (const s of this.near) {
      if (s.quietT > 0) s.quietT -= dt;
      if (s.d > T.radius) continue;
      if (s.kind === 'bakery') this.queue(s, dt);
      else if (s.kind === 'vendor' || s.kind === 'fruit') {
        // Vendors cry their wares, never two at once.
        s.callT -= dt;
        if (s.callT <= 0) {
          s.callT = T.callEvery[0] + this.rng.next() * (T.callEvery[1] - T.callEvery[0]);
          const p = s.slots[0].ped;
          const now = g.world.time;
          if (p && p.state === 'hang' && s.d < 45 && now - (this.lastCall ?? -9) > 4) {
            this.lastCall = now;
            g.audio?.play('vendor', p.ch.x, p.ch.z);
            g.talk?.say(s.kind === 'fruit' ? 'fruit' : 'vendor', p.ch);
          }
        }
      } else if (s.kind === 'grill' && s.d < 45 && this.open('grill')) {
        s.smokeT -= dt;
        if (s.smokeT <= 0) {
          s.smokeT = 0.35;
          g.fx?.emit('grill', s.x + (this.rng.next() - 0.5) * 0.7, 1.15, s.z + (this.rng.next() - 0.5) * 0.3, s.nx * 0.12, 0.9, s.nz * 0.12);
        }
      }
    }
  }

  /** The queue moves: whoever is first takes their bread and goes, the rest step up. */
  queue(s, dt) {
    const q = s.slots;
    for (const k of q) {
      if (k.ped?.state !== 'toSpot') continue;
      k.ped.sceneT += dt;
      if (k.ped.sceneT > 12) this.dismiss(k); // something is in the way
    }
    s.serve -= dt;
    if (s.serve > 0) return;
    s.serve = T.serve[0] + this.rng.next() * (T.serve[1] - T.serve[0]);
    const talker = q[Math.floor(this.rng.next() * q.length)].ped;
    if (talker?.state === 'hang') this.game.talk?.say('queue', talker.ch);
    if (q[0].ped?.state === 'hang') this.dismiss(q[0]);
    for (let i = 1; i < q.length; i++) {
      const p = q[i].ped;
      if (!p || p.state !== 'hang' || q[i - 1].ped) continue;
      q[i].ped = null;
      this.assign(s, q[i - 1], p, false);
    }
  }
}

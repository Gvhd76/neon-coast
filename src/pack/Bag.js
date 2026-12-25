import { BACKPACK, FOOD } from '../config/tuning.js';
import { GUNS } from '../config/weapons.js';

/** How many squares a gun takes. */
export const gunSize = (id) => (GUNS[id].length > 0.3 ? 2 : 1);
/** The rounds of one gun that go into one square. */
export const ammoStack = (id) => GUNS[id].ammoPack * BACKPACK.boxes;

const size = (it) => (it.k === 'gun' ? gunSize(it.id) : 1);

/**
 * What is in the backpack: a list of
 *   { k: 'food', id, n }          n pieces of one kind of food
 *   { k: 'ammo', id, n }          n spare rounds for the gun `id`
 *   { k: 'gun', id, clip, ammo }  a gun with what is in it and the rounds that belong to it
 * (Only the bookkeeping: nothing here knows about the game, so that it can be tested by itself.)
 */
export class Bag {
  constructor(items = []) {
    this.items = items;
  }

  get used() {
    return this.items.reduce((n, it) => n + size(it), 0);
  }

  get free() {
    return BACKPACK.slots - this.used;
  }

  count(k, id) {
    return this.items.reduce((n, it) => n + (it.k === k && it.id === id ? it.n ?? 1 : 0), 0);
  }

  /** How many more would fit. */
  room(k, id) {
    if (k === 'gun') return this.free >= gunSize(id) ? 1 : 0;
    const max = k === 'food' ? FOOD[id].stack : ammoStack(id);
    return this.items.reduce((n, it) => n + (it.k === k && it.id === id ? max - it.n : 0), 0) + this.free * max;
  }

  /** Puts in food or ammunition, as much as fits: how much that was. */
  add(k, id, n) {
    const max = k === 'food' ? FOOD[id].stack : ammoStack(id);
    const all = (n = Math.min(n, this.room(k, id)));
    for (const it of this.items) {
      if (it.k !== k || it.id !== id) continue;
      const put = Math.min(n, max - it.n);
      it.n += put;
      n -= put;
    }
    while (n > 0) {
      const put = Math.min(n, max);
      this.items.push({ k, id, n: put });
      n -= put;
    }
    return all;
  }

  /** Takes out food or ammunition, the smallest heap first: how much that was. */
  take(k, id, n) {
    let got = 0;
    for (const it of this.items.filter((o) => o.k === k && o.id === id).sort((a, b) => a.n - b.n)) {
      const part = Math.min(n - got, it.n);
      it.n -= part;
      got += part;
    }
    this.items = this.items.filter((it) => it.k === 'gun' || it.n > 0);
    return got;
  }

  addGun(id, clip = 0, ammo = 0) {
    if (!this.room('gun', id)) return false;
    this.items.push({ k: 'gun', id, clip, ammo });
    return true;
  }

  /** Takes the gun out: the item, or null. */
  takeGun(id) {
    const i = this.items.findIndex((it) => it.k === 'gun' && it.id === id);
    return i < 0 ? null : this.items.splice(i, 1)[0];
  }

  /** What a save keeps; and back again, leaving out whatever this version does not know. */
  save() {
    return this.items.map((it) => ({ ...it }));
  }

  static from(list) {
    const bag = new Bag();
    for (const it of Array.isArray(list) ? list : []) {
      const n = Math.floor(Number(it?.n));
      if (it?.k === 'food' && Object.hasOwn(FOOD, it.id) && n > 0) bag.add('food', it.id, n);
      else if (it?.k === 'ammo' && Object.hasOwn(GUNS, it.id) && n > 0) bag.add('ammo', it.id, n);
      else if (it?.k === 'gun' && Object.hasOwn(GUNS, it.id) && !bag.count('gun', it.id)) {
        const g = GUNS[it.id];
        const clip = Math.min(g.clip, Math.max(0, it.clip | 0));
        bag.addGun(it.id, clip, Math.min(g.maxAmmo - clip, Math.max(0, it.ammo | 0)));
      }
    }
    return bag;
  }

  static starter() {
    const bag = new Bag();
    for (const id in BACKPACK.starter) bag.add('food', id, BACKPACK.starter[id]);
    return bag;
  }
}

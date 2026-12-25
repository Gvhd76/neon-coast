import test from 'node:test';
import assert from 'node:assert/strict';
import { Bag, gunSize, ammoStack } from '../src/pack/Bag.js';
import { BACKPACK, FOOD } from '../src/config/tuning.js';
import { GUNS } from '../src/config/weapons.js';
import { FOODS } from '../src/config/names.js';

test('every food has a name, a price and does some good', () => {
  assert.deepEqual(Object.keys(FOODS).sort(), Object.keys(FOOD).sort());
  for (const f of Object.values(FOOD)) assert.ok(f.price > 0 && f.heal > 0 && f.heal <= 50 && f.stack >= 1);
});

test('food goes on its heap, then into a new square, never beyond the room there is', () => {
  const bag = new Bag();
  assert.equal(bag.add('food', 'kebab', 3), 3);
  assert.equal(bag.add('food', 'kebab', 3), 3);
  assert.equal(bag.count('food', 'kebab'), 6);
  assert.equal(bag.used, Math.ceil(6 / FOOD.kebab.stack));
  const all = BACKPACK.slots * FOOD.kebab.stack;
  assert.equal(bag.add('food', 'kebab', 999), all - 6);
  assert.equal(bag.free, 0);
  assert.equal(bag.add('food', 'bread', 1), 0);
  assert.equal(bag.addGun('pistol', 1, 1), false);
  assert.equal(bag.take('food', 'kebab', 5), 5);
  assert.equal(bag.count('food', 'kebab'), all - 5);
  assert.equal(bag.take('food', 'kebab', 9999), all - 5);
  assert.equal(bag.items.length, 0);
  assert.equal(bag.take('food', 'kebab', 1), 0);
});

test('guns keep their rounds, long ones take two squares, spare rounds are separate', () => {
  const bag = new Bag();
  assert.equal(gunSize('pistol'), 1);
  assert.equal(gunSize('sniper'), 2);
  assert.ok(bag.addGun('rifle', 12, 60));
  assert.equal(bag.used, 2);
  assert.equal(bag.add('ammo', 'rifle', 100), 100);
  assert.equal(bag.used, 2 + Math.ceil(100 / ammoStack('rifle')));
  assert.deepEqual(bag.takeGun('rifle'), { k: 'gun', id: 'rifle', clip: 12, ammo: 60 });
  assert.equal(bag.takeGun('rifle'), null);
  assert.equal(bag.count('ammo', 'rifle'), 100);
});

test('all the guns together fit', () => {
  const bag = new Bag();
  for (const id in GUNS) assert.ok(bag.addGun(id, 0, 0), id);
  assert.ok(bag.free >= 1);
});

test('a save comes back the same; nonsense and saves from before the backpack are harmless', () => {
  const bag = Bag.starter();
  bag.addGun('shotgun', 4, 20);
  bag.add('ammo', 'pistol', 50);
  assert.deepEqual(Bag.from(JSON.parse(JSON.stringify(bag.save()))).items, bag.items);
  for (const bad of [undefined, null, {}, 'x', [null, 3, { k: 'food', id: 'stone', n: 2 }, { k: 'gun', id: 'toString' }, { k: 'ammo', id: 'pistol', n: -4 }, { k: 'food', id: 'bread' }]]) assert.equal(Bag.from(bad).items.length, 0);
  const cheat = Bag.from([{ k: 'gun', id: 'pistol', clip: 999, ammo: 9999 }, { k: 'gun', id: 'pistol' }, { k: 'food', id: 'bread', n: 1e6 }]);
  assert.equal(cheat.items[0].clip, GUNS.pistol.clip);
  assert.ok(cheat.items[0].ammo <= GUNS.pistol.maxAmmo);
  assert.equal(cheat.count('gun', 'pistol'), 1);
  assert.ok(cheat.used <= BACKPACK.slots);
});

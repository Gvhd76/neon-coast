import test from 'node:test';
import assert from 'node:assert/strict';
import { ROOFS, coverAt } from '../src/world/Covers.js';
import { forestTrees } from '../src/world/Wilds.js';
import { HELI, LOOK, POLICE, REWARDS, VEST } from '../src/config/tuning.js';
import { VEST_SPOTS, surfaceAt } from '../src/world/CityLayout.js';

test('roofs and forest trees hide the player from the sky, open ground does not', () => {
  for (const r of ROOFS) assert.equal(coverAt(r.x, r.z, 0), 'roof');
  const trees = forestTrees().filter((t) => t.solid);
  assert.ok(trees.length > 100);
  for (const t of trees.slice(0, 200)) assert.ok(coverAt(t.x + 0.8, t.z), `tree at ${t.x},${t.z}`);
  for (const [x, z] of [[40, -36], [-118, 20], [352, 60]]) assert.equal(coverAt(x, z, 0), null);
});

test('every star level up to six has its own police numbers and reward', () => {
  assert.equal(POLICE.maxStars, 6);
  assert.equal(REWARDS.escape.length, POLICE.maxStars + 1);
  for (let i = 1; i < REWARDS.escape.length; i++) assert.ok(REWARDS.escape[i] > REWARDS.escape[i - 1]);
  for (const [k, v] of Object.entries(POLICE)) if (Array.isArray(v) && v.length >= 6) assert.equal(v.length, POLICE.maxStars + 1, k);
  assert.ok(HELI.stars <= HELI.gunStars && HELI.gunStars <= POLICE.maxStars);
  // It looks less far while combing the area than while chasing: there is a way out.
  assert.ok(HELI.viewSearch < HELI.viewNight && HELI.viewNight <= HELI.view);
});

test('the vest never stops everything, and its places are dry land', () => {
  for (const s of Object.values(VEST.stops)) assert.ok(s > 0 && s < 1);
  assert.ok(VEST_SPOTS.length >= 3);
  for (const { x, z } of VEST_SPOTS) assert.notEqual(surfaceAt(x, z), 'water');
});

test('the look settings are sane', () => {
  assert.match(LOOK.asphalt, /^#[0-9a-f]{6}$/);
  for (const k of ['exposure', 'gamma', 'fill', 'sky']) assert.ok(LOOK[k] > 0.5 && LOOK[k] < 2, k);
});

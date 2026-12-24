import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld.js';
import { makeOBB, makeCircle, setOBB } from '../src/physics/Collision.js';
import { Covers, placeOn, topAt, isTall } from '../src/combat/Cover.js';
import { shellCast, shellOf, glassWithout, PANES } from '../src/vehicles/Shell.js';
import { behind, leaveCover } from '../src/ai/Gunner.js';
import { overCrouch, overTip } from '../src/entities/TakeCover.js';
import { COVER, CROUCH, NPC_COVER, GUNS } from '../src/config/weapons.js';

/** A bare street with these colliders and cars (far from any water). */
function street(colliders = [], cars = []) {
  const physics = new PhysicsWorld();
  for (const c of colliders) physics.addStatic(c);
  const game = { physics, vehicles: { list: cars, near: (x, z, r, out = []) => ((out.length = 0), cars.forEach((v) => Math.hypot(v.x - x, v.z - z) < r && out.push(v)), out) } };
  game.combat = { covers: new Covers(game), clock: 0 };
  return game;
}
const flat = (tris) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return g;
};
const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
/** A car of planks: body to 0.9 m, a cabin with glass all round from 0.9 to 1.35 m, z -1..1. */
function car(x, z, h = 0, extra = {}) {
  const w = 0.9;
  const l = 2.2;
  const deck = quad([-w, 0.9, -l], [-w, 0.9, l], [w, 0.9, l], [w, 0.9, -l]);
  const roof = quad([-w, 1.4, -1], [-w, 1.4, 1], [w, 1.4, 1], [w, 1.4, -1]);
  const G = (x0, z0, x1, z1) => quad([x0, 0.9, z0], [x1, 0.9, z1], [x1, 1.35, z1], [x0, 1.35, z0]);
  const v = { x, z, y: 0, h, halfWidth: w, halfLength: l, height: 1.4, speed: 0, active: true, driver: null, geo: { body: flat([deck, roof]), glass: flat([G(-w, 1, w, 1), G(w, -1, -w, -1), G(w, 1, w, -1), G(-w, -1, -w, 1)]) }, box: makeOBB(x, z, w, l, h), ...extra };
  setOBB(v.box, x, z, h);
  return v;
}

test('crouching and cover: the numbers of the spec', () => {
  assert.equal(CROUCH.speed, 0.45);
  assert.ok(CROUCH.height < 1.4 && CROUCH.camera > 0.3);
  for (const id of Object.keys(GUNS)) assert.ok(NPC_COVER.rounds[id] <= GUNS[id].clip, id);
  // Blind fire is far less exact than any aimed gun that is not a shotgun.
  assert.ok(COVER.blind > 3 * GUNS.smg.spread);
  // Something low is shot over from a crouch, something of the height of a car standing up.
  assert.ok(overCrouch(0.8) > 0.9 && overCrouch(1.4) === 0 && overTip(1.4) === 0 && overTip(1.55) === 1);
});

test('cover: found on the near side, low or tall, at the right distance; not behind rails or trees', () => {
  const g = street([makeOBB(0, 0, 1, 0.2, 0, 0, 0.95), makeOBB(10, 0, 1, 0.2, 0, 0, 2.4), Object.assign(makeOBB(20, 0, 3, 0.1, 0, 0, 1.1), { noRay: true }), makeCircle(30, 0, 0.2, 0, 6), makeOBB(40, 0, 1, 0.2, 0, 0, 0.4)]);
  const C = g.combat.covers;
  const low = C.nearest(0.3, 1, 0);
  assert.ok(low && !low.tall && Math.abs(low.z - 0.2 - COVER.gap) < 1e-6 && low.f.nz === 1);
  const tall = C.nearest(10, -1, 0);
  assert.ok(tall && tall.tall && tall.z < 0);
  for (const x of [20, 30, 40]) assert.equal(C.nearest(x, 0.8, 0), null, `at ${x}`);
  assert.equal(C.nearest(0, 3, 0), null, 'too far away');
  // `u` counts to the right of somebody facing the wall (here: looking along -z).
  assert.ok(placeOn(low.f, 0.5, 0, {}).x > 0.49);
});

test('cover: goes on along pieces of one wall, is open at its ends, and not into a corner', () => {
  const g = street([makeOBB(0, 0, 1, 0.2, 0, 0, 1), makeOBB(2, 0, 1, 0.2, 0, 0, 1), makeOBB(-1.4, 1, 0.3, 1.5, 0, 0, 3)]);
  const C = g.combat.covers;
  const s = C.nearest(0.3, 0.9, 0);
  const east = s.f.tx > 0 ? 1 : -1;
  const on = C.onward(s.f, east, 0);
  assert.ok(on && on.f.src.x === 2);
  assert.equal(C.open(s.f, east, 0), false, 'the wall goes on');
  assert.equal(C.open(s.f, -east, 0), false, 'a corner');
  assert.equal(C.open(on.f, east, 0), true, 'the end');
});

test('cover: a car is one while it stands; the bonnet is lower than the roof', () => {
  const v = car(0, 0);
  const g = street([], [v]);
  const C = g.combat.covers;
  const s = C.nearest(1.7, 0, 0);
  assert.ok(s && s.f.vehicle === v && !s.tall);
  assert.ok(Math.abs(topAt(s.f, 0, 0) - 1.4) < 0.05);
  assert.ok(topAt(s.f, 1.9, 0) < 1 && topAt(s.f, -1.9, 0) < 1);
  assert.ok(C.stands(s.f));
  v.speed = 4;
  assert.ok(!C.stands(s.f));
  assert.equal(C.nearest(1.7, 0, 0), null);
});

test('cover: no two fighters get the same place, and the cover is between them and the enemy', () => {
  const g = street([makeOBB(0, 0, 1.5, 0.2, 0, 0, 1), makeOBB(6, 0, 0.6, 0.2, 0, 0, 2.4)]);
  const C = g.combat.covers;
  const foe = { x: 0, z: 15 };
  const got = [];
  for (let i = 0; i < 6; i++) {
    const who = { i };
    const s = C.spot(who, { x: 1, z: -4, y: 0 }, foe, 0);
    if (!s) break;
    C.hold(who, s.x, s.z, 0);
    got.push(s);
  }
  assert.ok(got.length >= 3, `${got.length} places`);
  assert.ok(got.some((s) => s.tall && s.end));
  for (const s of got) assert.ok(s.z < 0, 'on the far side of the wall');
  for (let a = 0; a < got.length; a++) for (let b = a + 1; b < got.length; b++) assert.ok(Math.hypot(got[a].x - got[b].x, got[a].z - got[b].z) >= NPC_COVER.apart);
  // Held places are given up when nobody renews them.
  assert.ok(C.taken({}, got[0].x, got[0].z, 1));
  assert.ok(!C.taken({}, got[0].x, got[0].z, 9));
});

test('fighters: run to cover, stay down, come up to shoot and go down to load', () => {
  const g = street([makeOBB(0, 0, 1.5, 0.2, 0, 0, 1)]);
  const foe = { x: 0, z: 15 };
  const ch = { x: 0, z: -5, y: 0, pace: 1, loadT: 0, animState: { crouch: 0, tuck: 0 } };
  const who = {};
  const go = (x, z, v) => {
    const l = Math.hypot(x - ch.x, z - ch.z) || 1;
    return [((x - ch.x) / l) * v, ((z - ch.z) / l) * v];
  };
  const step = (up) => {
    const c = behind(g, who, ch, foe, 1 / 30, up, go);
    (ch.x += c.vx / 30), (ch.z += c.vz / 30);
    return c;
  };
  for (let i = 0; i < 90; i++) step(false);
  assert.ok(Math.abs(ch.z + 0.2 + COVER.gap) < 0.1 && who.cover);
  assert.ok(step(false).hid && ch.animState.crouchTo === 1 && ch.animState.tuckTo > 0.5);
  assert.ok(!step(true).hid && ch.animState.crouchTo < 1);
  ch.loadT = 1;
  assert.ok(step(true).hid, 'out of sight while loading');
  leaveCover(g, who, 3);
  assert.equal(behind(g, who, ch, foe, 1 / 30, false, go), null);
});

test('cars: the bodywork stops a bullet, windows let it through and break one by one', () => {
  for (const h of [0, 0.7, Math.PI / 2]) {
    const v = car(3, -2, h);
    // From its left side, across the middle.
    const n = { x: Math.cos(h), z: -Math.sin(h) };
    const shot = (y, full = false, over = false) => {
      const r = shellCast(v, v.x + n.x * 5, y, v.z + n.z * 5, -n.x * 10, 0, -n.z * 10, 1, full, over);
      return { t: r.t, panes: r.panes.map((p) => p[1]) };
    };
    assert.ok(Math.abs(shot(0.6).t - 0.41) < 0.02, 'door');
    assert.equal(shot(0.6).panes.length, 0);
    const w = shot(1.15);
    assert.equal(w.t, Infinity, 'window');
    assert.deepEqual(w.panes, [PANES.left, PANES.right]);
    assert.ok(shot(1.38).t < 1, 'roof');
    assert.equal(shot(1.38, false, true).t, Infinity, 'over the roof of the car one hides behind');
    assert.equal(shot(1.5).t, Infinity);
    assert.equal(shot(0.05).t, Infinity, 'under it');
    // Somebody sits in it: the bullet stays inside, but the window is gone.
    const f = shot(1.15, true);
    assert.ok(f.t < 0.5 && f.panes[0] === PANES.left);
  }
  const S = shellOf(car(0, 0));
  assert.ok(S.sill[0] === Infinity && S.sill[9] < 1);
});

test('cars: a broken window is gone from the picture, the others stay', () => {
  const { glass } = car(0, 0).geo;
  assert.equal(glassWithout(glass, 0), glass);
  const g = glassWithout(glass, 1 << PANES.left);
  assert.equal(g.index.count, 18);
  assert.equal(glassWithout(glass, 1 << PANES.left), g, 'shared by all cars of the model');
  assert.equal(glassWithout(glass, PANES.all).index.count, 0);
});

test('bullets: solid low things stop them, rails do not', () => {
  const box = Object.assign(makeOBB(0, 0, 1, 0.3, 0, 0, 1.3), { noRay: true, stops: true });
  const rail = Object.assign(makeOBB(0, 5, 1, 0.1, 0, 0, 1.1), { noRay: true });
  const { physics } = street([box, rail]);
  assert.ok(physics.bulletCast(0, 0.9, 3, 0, 0.9, -3) < 0.6);
  assert.equal(physics.bulletCast(0, 1.5, 3, 0, 1.5, -3), 1);
  assert.equal(physics.bulletCast(0, 0.9, 7, 0, 0.9, 3), 1);
  assert.ok(isTall(2) && !isTall(1.4));
});

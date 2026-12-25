import test from 'node:test';
import assert from 'node:assert/strict';
import { ARRIVE, DRESS, F0, F1, IN, SEAT, SLABS, SOLIDS, SPOTS, STEPS, floorAt, inside, rails, roomAt, toMap, toPlan, walls } from '../src/home/plan.js';
import { makeOBB } from '../src/physics/Collision.js';
import { PhysicsWorld } from '../src/physics/PhysicsWorld.js';
import { PLOT } from '../src/home/plan.js';
import { POI } from '../src/world/CityLayout.js';

const STEP_UP = 0.36; // physics/PhysicsWorld.js

/** The house as the game builds it (systems/HomeSystem.js), and somebody to walk in it. */
function house() {
  const w = new PhysicsWorld();
  const add = (x0, x1, z0, z1, y0, y1) => {
    const [x, z] = toMap((x0 + x1) / 2, (z0 + z1) / 2);
    w.addStatic(makeOBB(x, z, (x1 - x0) / 2, (z1 - z0) / 2, PLOT.h, y0, y1, 'home'));
  };
  for (const c of [...walls(), ...rails()]) add(...c);
  for (const s of SLABS) add(s.x0, s.x1, s.z0, s.z1, s.y0, s.y1);
  add(IN.x0, IN.x1, IN.z0, IN.z1, F0 - 0.2, F0);
  for (const s of STEPS) add(s.x0, s.x1, s.z0, s.z1, F0 - 0.2, s.top);
  for (const [x0, x1, z0, z1, h, y] of SOLIDS) add(x0, x1, z0, z1, y, y + h);
  const [x, z] = toMap(ARRIVE.x, ARRIVE.z);
  const ch = { x, z, y: F0, vx: 0, vy: 0, vz: 0, radius: 0.36, height: 1.8, grounded: true };
  const dt = 1 / 60;
  const at = () => toPlan(ch.x, ch.z);
  /** Walk straight to a point; false if they get stuck. */
  const go = (u, v, near = 0.25) => {
    const [gx, gz] = toMap(u, v);
    for (let i = 0; i < 60 * 12; i++) {
      const dx = gx - ch.x;
      const dz = gz - ch.z;
      const d = Math.hypot(dx, dz);
      if (d < near) return true;
      ch.vx = (dx / d) * 2.4;
      ch.vz = (dz / d) * 2.4;
      ch.vy -= 20 * dt;
      w.moveCharacter(ch, dt);
    }
    return false;
  };
  return { w, ch, go, at };
}

test('the steps can be climbed and lead to the first floor', () => {
  let y = F0;
  for (const s of STEPS) {
    assert.ok(s.top > y && s.top - y < STEP_UP / 1.5, `step ${s.k}`);
    assert.ok(Math.abs(floorAt((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, s.top) - s.top) < 1e-9, `floor of step ${s.k}`);
    y = s.top;
  }
  assert.ok(F1 - y < STEP_UP / 1.5);
});

test('nobody arrives, stands or sits inside the furniture', () => {
  for (const [name, p] of Object.entries({ ...SPOTS, arrive: { ...ARRIVE, y: F0 }, dress: { ...DRESS, y: F1 } })) {
    for (const [x0, x1, z0, z1, , y] of SOLIDS) {
      if (y !== p.y) continue;
      const d = Math.hypot(Math.max(x0 - p.x, 0, p.x - x1), Math.max(z0 - p.z, 0, p.z - z1));
      assert.ok(d > 0.3, `${name} is ${d.toFixed(2)} m from a piece at ${x0}, ${z0}`);
    }
    assert.ok(inside(p.x, p.z), name);
  }
  assert.ok(inside(SEAT.x, SEAT.z));
});

test('the home stands behind its door on the map', () => {
  const [u, v] = toPlan(POI.home.x, POI.home.z);
  assert.ok(u > IN.x1 && u < IN.x1 + 5 && Math.abs(v - ARRIVE.z) < 1.5, `${u}, ${v}`);
});

test('one can walk from the street door up the stairs, through the flat and back', () => {
  const { ch, go, at } = house();
  const way = [
    [9, 134.9], [8.6, 133.8], [4.2, 133.8, F0 + 1.9], [4.2, 132.3, F0 + 1.9], [8.6, 132.3, F1], [9.4, 136.6, F1],
    [9.4, 139.4, F1], // through the door of the flat
    [SPOTS.sofa.x, SPOTS.sofa.z, F1], [9.4, 139.6, F1], [9.4, 142.2, F1], [SPOTS.tv.x, SPOTS.tv.z, F1], [8.65, 142.5, F1],
    [8.65, 144.6, F1], [SPOTS.closet.x, SPOTS.closet.z, F1], [SPOTS.bed.x, SPOTS.bed.z, F1], [8.65, 145, F1], [8.65, 142.4, F1],
    [6.02, 142.4, F1], [6.02, 144.8, F1], [6.02, 142.4, F1], [SPOTS.tea.x, SPOTS.tea.z, F1], [8, 142, F1], [9.4, 139.4, F1],
    [9.4, 136.2, F1], [8.7, 132.3, F1], [4.2, 132.3], [4.2, 133.8], [9, 133.8, F0], [SPOTS.exit.x, SPOTS.exit.z, F0],
  ];
  for (const [u, v, y] of way) {
    assert.ok(go(u, v), `stuck on the way to ${u}, ${v}: at ${at().map((n) => n.toFixed(2))}, ${ch.y.toFixed(2)}`);
    if (y !== undefined) assert.ok(Math.abs(ch.y - y) < 0.25, `height at ${u}, ${v}: ${ch.y.toFixed(2)}, not ${y.toFixed(2)}`);
  }
});

test('nobody gets out through the walls, the rails or the floor', () => {
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const { ch, go, at } = house();
  for (let i = 0; i < 120; i++) {
    // (Every so often they start over upstairs.)
    if (i % 20 === 10) {
      const [x, z] = toMap(9.4, 139.4);
      Object.assign(ch, { x, z, y: F1, vy: 0 });
    }
    const a = rnd() * Math.PI * 2;
    const [u, v] = at();
    go(u + Math.cos(a) * 3, v + Math.sin(a) * 3);
    const [x, z] = at();
    assert.ok(inside(x, z, 0.02), `out at ${x.toFixed(2)}, ${z.toFixed(2)}`);
    assert.ok(ch.y > F0 - 0.05 && ch.y < F1 + 1, `height ${ch.y}`);
    const r = roomAt(x, z, ch.y);
    assert.ok(r, 'in a room');
  }
});

// The inside of the cars: there is a room round the driver, in every model.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { getVehicleGeometry } from '../src/vehicles/VehicleModels.js';
import { VEHICLES } from '../src/vehicles/VehicleCatalog.js';
import { cutOut } from '../src/vehicles/Cabin.js';
import { seatExtent } from '../src/entities/SeatPose.js';
import { steerBack } from '../src/ai/Driver.js';

const CARS = Object.keys(VEHICLES).filter((m) => !VEHICLES[m].bike && getSafe(m));
function getSafe(m) {
  return getVehicleGeometry(m, '#c02020').body;
}

/** Heights at which the vertical line through (x, z) meets the mesh. */
function heights(geo, x, z) {
  const P = geo.attributes.position.array;
  const out = [];
  for (let i = 0; i < P.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = P.slice(i, i + 9);
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-9) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
    const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    if (u < 0 || v < 0 || u + v > 1) continue;
    out.push(u * ay + v * by + (1 - u - v) * cy);
  }
  return out;
}

test('every car has a cabin with a wheel, dials and a gear stick', () => {
  assert.ok(CARS.length >= 15, CARS.join());
  for (const m of CARS) {
    const G = getVehicleGeometry(m, '#c02020');
    assert.ok(G.cabin && G.steer, m);
    assert.ok(G.info.cabin.gear && G.info.cabin.dials && G.info.cabin.fixed > 0, m);
    for (const g of [G.body, G.cabin, G.door]) assert.ok(g.attributes.position.array.every(Number.isFinite), `${m}: broken mesh`);
    const tris = G.cabin.attributes.position.count / 3;
    assert.ok(tris < 9000, `${m}: ${tris} triangles inside`);
  }
});

test('nobody sits in solid bodywork: free from the lap to the head, a floor under the shoes', () => {
  for (const m of CARS) {
    const { body, cabin, info } = getVehicleGeometry(m, '#c02020');
    const [sx, sy, sz] = info.seat;
    const E = seatExtent(info.sitLow || 0);
    for (const x of [sx - 0.1, sx, sx + 0.1]) {
      for (const z of [sz + 0.02, sz + 0.12, sz + 0.24]) {
        const hits = [...heights(body, x, z), ...heights(cabin, x, z)].filter((y) => y > sy + 0.62 && y < sy + 0.92);
        assert.equal(hits.length, 0, `${m}: something in the lap at ${z.toFixed(2)}: ${hits}`);
      }
      const floor = [...heights(body, x, sz + E.heelZ), ...heights(cabin, x, sz + E.heelZ)].filter((y) => y <= sy + E.low + 0.03);
      assert.ok(floor.length, `${m}: no floor under the shoes`);
      const seat = heights(cabin, x, sz + 0.02).filter((y) => y > sy + 0.2 && y < sy + 0.5);
      assert.ok(seat.length, `${m}: no seat`);
    }
  }
});

test('cutting a hole takes away just what lies in it', () => {
  const geo = { pos: [0, 0, 0, 4, 0, 0, 0, 0, 4], nrm: [0, 1, 0, 0, 1, 0, 0, 1, 0], col: new Array(9).fill(1), srf: [0, 0, 0] };
  const gone = { pos: [], nrm: [], col: [], srf: [] };
  const area = (g) => {
    let s = 0;
    for (let i = 0; i < g.pos.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map((o) => new THREE.Vector3(...g.pos.slice(i + o, i + o + 3)));
      s += b.sub(a).cross(c.sub(a)).length() / 2;
    }
    return s;
  };
  cutOut(geo, () => [[1, 0, 0, -0.5], [-1, 0, 0, 1.5], [0, 0, 1, -0.5], [0, 0, -1, 1.5]], gone);
  assert.ok(Math.abs(area(gone) - 1) < 1e-6, area(gone));
  assert.ok(Math.abs(area(geo) - 7) < 1e-6, area(geo));
  assert.equal(geo.srf.length * 3, geo.pos.length);
});

test('backing up brings the nose round to the point, before and after the car moves', () => {
  for (const forward of [0, -3]) {
    // A point to the left (+x with the car heading +z): in reverse that takes the wheel to the right.
    assert.ok(steerBack({ x: 0, z: 0, h: 0, forward }, 5, 5) > 0.5);
    assert.ok(steerBack({ x: 0, z: 0, h: 0, forward }, -5, 5) < -0.5);
  }
});

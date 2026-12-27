import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GUNS } from '../src/config/weapons.js';
import { gunModel } from '../src/combat/guns/models.js';
import { WEAPONS, ORDER, createWeaponMesh, weaponId } from '../src/combat/Weapons.js';
import { GunMotion } from '../src/combat/guns/GunMotion.js';

const IDS = Object.keys(GUNS);

test('eight guns, each with its numbers from the settings file', () => {
  assert.deepEqual([...IDS].sort(), ['ak', 'pistol', 'revolver', 'rifle', 'rpg', 'shotgun', 'smg', 'sniper']);
  for (const id of IDS) {
    assert.ok(ORDER.includes(id));
    assert.equal(WEAPONS[id].dmg, GUNS[id].dmg);
    assert.ok(Math.abs(WEAPONS[id].rate * GUNS[id].perSecond - 1) < 1e-9);
    assert.ok(GUNS[id].range > GUNS[id].eff);
  }
  assert.equal(weaponId('m4'), 'rifle');
  assert.equal(weaponId('smg'), 'smg');
});

/** Bounding box of the whole gun (without what only shows while loading). */
function box(id, lite) {
  const mesh = createWeaponMesh(id, lite);
  mesh.updateMatrixWorld(true);
  const b = new THREE.Box3();
  mesh.traverse((m) => {
    if (m.isMesh && m.visible) b.union(new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position).applyMatrix4(m.matrixWorld));
  });
  return b;
}

test('real sizes: every gun is as long as the settings say', () => {
  for (const id of IDS)
    for (const lite of [false, true]) {
      const b = box(id, lite);
      const len = b.max.z - b.min.z;
      assert.ok(Math.abs(len - GUNS[id].length) < 0.012, `${id}${lite ? ' lite' : ''}: ${len.toFixed(3)} m, wanted ${GUNS[id].length}`);
      assert.ok(b.max.x - b.min.x < 0.14, `${id} is ${(b.max.x - b.min.x).toFixed(3)} m wide`);
    }
});

test('every gun has its hand, muzzle, ejection and magazine points in sensible places', () => {
  for (const id of IDS) {
    const { points, parts } = gunModel(id);
    const b = box(id);
    for (const k of ['right', 'left', 'muzzle', 'eject', 'mag', 'charge', 'eye']) assert.equal(points[k]?.length, 3, `${id}: ${k}`);
    // (The rocket sticks out of its tube.)
    if (id === 'rpg') assert.ok(b.max.z - points.muzzle[2] > 0.25 && Math.abs(points.rear[2] - b.min.z) < 0.006, 'a rocket in front, an open tube behind');
    else assert.ok(Math.abs(points.muzzle[2] - b.max.z) < 0.004, `${id}: the muzzle is the front end`);
    assert.ok(id === 'revolver' || points.eject[0] < 0, `${id} throws its cases to the right`);
    if (WEAPONS[id].cls === 'rifle' && id !== 'rpg') assert.ok(Math.abs(points.stock[2] - b.min.z) < 0.006, `${id}: the butt is the back end`);
    for (const k of ['trigger', id === 'revolver' ? 'cylinder' : id === 'rpg' ? 'hammer' : 'slide', id === 'shotgun' ? 'round' : 'mag']) assert.ok(parts[k], `${id} has a ${k}`);
  }
});

test('the models are closed and lit from the right side, and light enough', () => {
  for (const id of [...IDS, 'bat'])
    for (const lite of [false, true]) {
      let n = 0;
      for (const [name, P] of Object.entries(gunModel(id, lite).parts)) {
        const p = P.geo.attributes.position;
        const q = P.geo.attributes.normal;
        const [a, b, c, f, m] = Array.from({ length: 5 }, () => new THREE.Vector3());
        let wrong = 0;
        for (let i = 0; i < p.count; i += 3) {
          a.fromBufferAttribute(p, i);
          b.fromBufferAttribute(p, i + 1);
          c.fromBufferAttribute(p, i + 2);
          f.crossVectors(b.sub(a), c.sub(a));
          m.fromBufferAttribute(q, i).add(c.fromBufferAttribute(q, i + 1)).add(c.fromBufferAttribute(q, i + 2));
          assert.ok(Number.isFinite(m.x + f.x), `${id}/${name}: bad number`);
          if (f.length() > 1e-10 && f.normalize().dot(m.normalize()) < -0.2) wrong++;
        }
        assert.ok(wrong <= (p.count / 3) * 0.01, `${id}/${name}${lite ? ' lite' : ''}: ${wrong} of ${p.count / 3} faces look inwards`);
        n += p.count / 3;
      }
      assert.ok(n < (lite ? 2600 : 14000), `${id}${lite ? ' lite' : ''}: ${n} triangles`);
      if (process.env.SHOW) console.log(id, lite ? 'lite' : 'full', n);
    }
});

test('the works move after a shot and come to rest', () => {
  for (const id of IDS.filter((k) => k !== 'rpg')) {
    const mesh = createWeaponMesh(id);
    const { parts, model } = mesh.userData;
    const M = new GunMotion(model, parts);
    for (let i = 0; i < 60; i++) M.update(1 / 60, false, true);
    const at = () => (id === 'revolver' ? parts.cylinder.rotation.z : parts.slide.position.z);
    const rest = at();
    M.shoot();
    let far = 0;
    let trig = 0;
    for (let i = 0; i < 240; i++) {
      M.update(1 / 120, false, true);
      far = Math.max(far, Math.abs(at() - rest));
      trig = Math.max(trig, parts.trigger.rotation.x);
    }
    assert.ok(trig > 0.2, `${id}: the trigger is pulled`);
    if (id === 'revolver') assert.ok(Math.abs(Math.abs(at() - rest) - Math.PI / 3) < 1e-6, 'one chamber on');
    else {
      assert.ok(far > model.slideTravel * 0.8, `${id}: moved ${far}`);
      assert.ok(Math.abs(at() - rest) < 1e-6, `${id} closes again`);
    }
    assert.ok(M.shotT < GUNS[id].reload + 9);
  }
});

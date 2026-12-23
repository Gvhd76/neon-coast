import test from 'node:test';
import assert from 'node:assert/strict';
import { GUNS, FEEL, HOLD } from '../src/config/weapons.js';
import { GRIPS } from '../src/combat/guns/grips.js';
import { THREE, gunModel, gunTris, heroHand, pose, sdf } from './hands.mjs';

const IDS = Object.keys(GUNS);
const hands = { R: heroHand('R'), L: heroHand('L') };

/** The hand on the gun: its points in the gun's frame, and how deep the deepest one is in it (m). */
function onGun(id, side, trigger = false) {
  const G = GRIPS[id][side];
  const H = { q: new THREE.Quaternion(...G.q).normalize(), k: new THREE.Vector3(...G.k) };
  const { out } = pose(H, hands[side], { f: G.f, tip: G.tip, i: trigger ? G.on : G.i, t: G.t });
  const lo = [1, 1, 1];
  const hi = [-1, -1, -1];
  for (let i = 0; i < out.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], out[i] - 0.01);
    hi[i % 3] = Math.max(hi[i % 3], out[i] + 0.01);
  }
  const f = sdf(gunTris(id).T, lo, hi, 0.004);
  let deep = 0;
  let touch = 0;
  const n = out.length / 3;
  for (let i = 0; i < n; i++) {
    const d = f(out[3 * i], out[3 * i + 1], out[3 * i + 2]);
    deep = Math.max(deep, -d);
    if (d < 0.004) touch++;
  }
  return { out, deep, touch: touch / n };
}

test('both hands lie on every gun: they touch it and do not sink into it', () => {
  for (const id of IDS)
    for (const side of ['R', 'L']) {
      const { deep, touch } = onGun(id, side);
      assert.ok(deep < 0.0055, `${id} ${side}: ${(deep * 1000).toFixed(1)} mm deep`);
      // (The left hand of a pistol lies on the right hand, not on the gun.)
      if (side === 'R' || gunModel(id).points.stock) assert.ok(touch > 0.05, `${id} ${side}: only ${(touch * 100).toFixed(0)}% touches`);
    }
});

test('the hands are at the points of the model made for them', () => {
  for (const id of IDS)
    for (const [side, name] of [['R', 'right'], ['L', 'left']]) {
      const d = new THREE.Vector3(...GRIPS[id][side].k).distanceTo(new THREE.Vector3(...gunModel(id).points[name]));
      assert.ok(d < (side === 'L' ? 0.045 : 0.07), `${id} ${name}: ${(d * 1000).toFixed(0)} mm away`);
    }
});

test('the index finger stays off the trigger until the shot', () => {
  for (const id of IDS) {
    const { geo, pivot } = gunModel(id).parts.trigger;
    geo.computeBoundingBox();
    const T = geo.boundingBox.getCenter(new THREE.Vector3()).add(new THREE.Vector3(...pivot));
    const near = (trigger) => {
      const { out } = onGun(id, 'R', trigger);
      let best = 1;
      hands.R.verts.forEach((v, i) => {
        if (v.W.index2 > 0.5) best = Math.min(best, T.distanceTo(new THREE.Vector3(out[3 * i], out[3 * i + 1], out[3 * i + 2])));
      });
      return best;
    };
    assert.ok(near(true) < near(false) - 0.004, `${id}: ${near(false).toFixed(3)} -> ${near(true).toFixed(3)}`);
  }
});

test('every gun kicks in its own way, and the shotgun is loaded shell by shell', () => {
  assert.deepEqual(Object.keys(FEEL).sort(), [...IDS].sort());
  assert.equal(new Set(IDS.map((id) => JSON.stringify(FEEL[id]))).size, IDS.length);
  assert.ok(FEEL.shotgun.body > FEEL.rifle.body && FEEL.rifle.body > FEEL.smg.body);
  const S = GUNS.shotgun.shells;
  assert.ok(Math.abs(S.start + S.each * GUNS.shotgun.clip + S.end - GUNS.shotgun.reload) < 0.01);
  assert.ok(HOLD.draw < 0.5 && HOLD.stow < 0.4);
});

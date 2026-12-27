import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import '../src/core/facing.js';
import { chestAt } from '../src/entities/GunHold.js';
import { GRIPS } from '../src/combat/guns/grips.js';
import { WEAPONS, wearGuns } from '../src/combat/Weapons.js';
import { gunTris, heroHand, pose, sdf } from './hands.mjs';

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : [`${dir}/${f.name}`]));

test('no shader asks the graphics chip which side of a cloth it sees (some phones get it wrong)', () => {
  assert.ok(!THREE.ShaderChunk.normal_fragment_begin.includes('gl_FrontFacing'));
  assert.match(THREE.ShaderChunk.normal_fragment_begin, /dot\( vNormal, vViewPosition \)/);
  for (const f of files('src')) if (f.endsWith('.js') && !f.endsWith('core/facing.js')) assert.ok(!readFileSync(f, 'utf8').includes('gl_FrontFacing'), f);
});

test('the bat goes through two closed fists', () => {
  for (const side of ['R', 'L']) {
    const G = GRIPS.bat[side];
    const hand = heroHand(side);
    const { out } = pose({ q: new THREE.Quaternion(...G.q).normalize(), k: new THREE.Vector3(...G.k) }, hand, { f: G.f, tip: G.tip, i: G.i, t: G.t });
    const f = sdf(gunTris('bat').T, [-0.12, -0.12, -0.12], [0.12, 0.12, 0.12], 0.004);
    let deep = 0;
    let round = 0;
    const seen = new Set();
    for (let i = 0; i < out.length; i += 3) {
      if (Math.max(Math.abs(out[i]), Math.abs(out[i + 1]), Math.abs(out[i + 2])) > 0.11) continue;
      const d = f(out[i], out[i + 1], out[i + 2]);
      deep = Math.max(deep, -d);
      if (d < 0.006) seen.add(Math.floor(((Math.atan2(out[i + 1], out[i]) + Math.PI) / (2 * Math.PI)) * 12));
    }
    round = seen.size;
    assert.ok(deep < 0.0055, `${side}: ${(deep * 1000).toFixed(1)} mm deep`);
    // (Skin on the handle nearly all the way round it: the hand is closed.)
    assert.ok(round >= 9, `${side}: touched on ${round} of 12 sides`);
  }
});

test('the fingers of every firing hand are closed round the grip', () => {
  for (const id of Object.keys(GRIPS)) {
    const { f, tip } = GRIPS[id].R;
    assert.ok(f[0] + f[1] + tip > 1.6, `${id}: bent by ${(f[0] + f[1] + tip).toFixed(2)}`);
  }
});

test('the front of the chest: rounded, falling away to the arm, nothing above the shoulder', () => {
  assert.ok(chestAt(-0.08, 0.15) > 0.165 && chestAt(-0.18, 0.15) < 0.1);
  assert.ok(chestAt(-0.12, 0.2) > chestAt(-0.12, 0.26) && chestAt(-0.12, 0.26) > chestAt(-0.12, 0.31));
  assert.equal(chestAt(-0.3, 0.2), -1);
  assert.equal(chestAt(-0.1, 0.4), -1);
  for (let y = -0.1; y < 0.33; y += 0.01) for (let x = -0.22; x < 0; x += 0.01) assert.ok(Math.abs(chestAt(x, y) - chestAt(x + 0.004, y)) < 0.02);
});

test('guns he does not hold are not hung on him, yet the hand knows where to go for them', () => {
  const ch = { mesh: { userData: {}, skeleton: { bones: [] } }, anim: {} };
  wearGuns(ch, Object.keys(WEAPONS).filter((id) => WEAPONS[id].kind === 'gun'), false);
  assert.equal(ch.worn.list.length, 0);
  assert.ok(ch.anim.packed);
  assert.ok(ch.anim.wornAt('pistol') && ch.anim.wornAt('ak') && ch.anim.wornAt('rpg'));
  assert.notEqual(ch.anim.wornAt('pistol'), ch.anim.wornAt('ak'));
  assert.equal(ch.anim.wornAt('bat'), null);
});

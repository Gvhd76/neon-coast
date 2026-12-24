import test from 'node:test';
import assert from 'node:assert/strict';
import { GUNS, ASSIST, SIGHTS, SOUND } from '../src/config/weapons.js';
import { CombatSystem } from '../src/combat/CombatSystem.js';
import { CameraRig } from '../src/camera/CameraRig.js';
import { AudioSystem } from '../src/audio/Audio.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** The camera at the origin, looking along +z, people `list` = [x, z, hostile]. */
function scene(list, { on = true } = {}) {
  const actors = list.map(([x, z, hostile = true, friend = false]) => ({ kind: 'ped', hostile, down: false, ch: { x, y: 0, z }, ref: { agent: friend ? { friend } : null } }));
  const cam = Object.assign(Object.create(CameraRig.prototype), {
    aimYaw: 0, aimPitch: 0, aimHelp: null, aimManual: false, recoilDebt: 0, low: 0, shoulder: 1, scopeIn: 0, aimScope: false, shakeAmt: 0,
  });
  const game = {
    camRig: cam,
    camera: { position: { x: 0, y: 1.3, z: 0 }, fov: 62 },
    settings: { get: () => on },
    player: { ch: { x: 0, y: 0, z: 0 }, hide: { on: null, eye: () => ({ x: 0, z: 0 }) } },
  };
  const C = Object.assign(Object.create(CombatSystem.prototype), {
    game, help: null, helpYaw: 0, openT: 0, target: null, aimScope: false,
    actors: () => actors, sky: () => null, clearShot: () => true, aimPoint: (a) => ({ x: a.ch.x, y: 1.3, z: a.ch.z }),
  });
  // What CameraRig.updateAim does with the help, without the camera itself.
  const step = (dt, look = 0) => {
    C.assist(dt, GUNS.rifle);
    const L = cam.aimHelp;
    cam.aimManual = Math.abs(look) > 1.5;
    cam.aimYaw -= look * 0.0048 * (L ? L.slow : 1);
    if (!L) return;
    cam.aimYaw = wrap(cam.aimYaw + L.turn * dt);
    if (cam.aimManual) return;
    const k = 1 - Math.exp(-L.pull * dt);
    cam.aimYaw += wrap(L.yaw - cam.aimYaw) * k;
    if (L.pitch !== null) cam.aimPitch += (L.pitch - cam.aimPitch) * k;
  };
  return { C, cam, actors, step };
}

test('aim assist: gentle, towards the chest, only near the sights, and off when switched off', () => {
  const { C, cam, actors, step } = scene([[0.45, 15]]);
  const want = Math.atan2(0.45, 15);
  step(1 / 60);
  assert.equal(C.help, actors[0]);
  assert.ok(cam.aimYaw > 0 && cam.aimYaw < want * 0.1, 'no jump');
  for (let i = 0; i < 90; i++) step(1 / 60);
  assert.ok(Math.abs(cam.aimYaw - want) < 0.003);
  // Far from the sights: nothing.
  const far = scene([[3, 15]]);
  for (let i = 0; i < 30; i++) far.step(1 / 60);
  assert.equal(far.cam.aimYaw, 0);
  // Switched off: nothing at all.
  const off = scene([[0.2, 15]], { on: false });
  for (let i = 0; i < 30; i++) off.step(1 / 60);
  assert.ok(off.cam.aimYaw === 0 && !off.C.help);
  // Friends are left alone.
  const pal = scene([[0.2, 15, false, true]]);
  pal.step(1 / 60);
  assert.equal(pal.C.help, null);
});

test('aim assist: sights on the head stay there; from beside the body they come to the chest', () => {
  const head = scene([[0, 15]]);
  head.cam.aimPitch = Math.atan2(0.35, 15);
  const was = head.cam.aimPitch;
  for (let i = 0; i < 120; i++) head.step(1 / 60);
  assert.equal(head.cam.aimPitch, was);
  const over = scene([[0, 8]]);
  over.cam.aimPitch = Math.atan2(0.68, 8); // over the head
  over.C.openT = 1;
  for (let i = 0; i < 40; i++) over.step(1 / 60);
  assert.ok(Math.abs(over.cam.aimPitch) < 0.01, 'the chest, not the head');
});

test('aim assist: the thumb always wins, and an enemy comes before a passer-by', () => {
  const { cam, step } = scene([[0, 15]]);
  for (let i = 0; i < 60; i++) step(1 / 60, 4);
  assert.ok(cam.aimYaw < -0.6, `${cam.aimYaw}`);
  const two = scene([[0.05, 15, false], [0.4, 15, true]]);
  two.step(1 / 60);
  assert.equal(two.C.help, two.actors[1]);
});

test('hit marks: a head shot outranks a kill, a kill a hit; each new shot shows', () => {
  const played = [];
  const C = Object.assign(Object.create(CombatSystem.prototype), { mark: { kind: '', t: 0, n: 0 }, game: { audio: { play: (n) => played.push(n) }, settings: { get: () => false } } });
  C.setMark('hit');
  C.setMark('hit');
  assert.deepEqual([C.mark.kind, C.mark.n], ['hit', 1]);
  C.setMark('kill');
  C.setMark('head');
  C.setMark('hit');
  assert.deepEqual([C.mark.kind, C.mark.n], ['head', 3]);
  C.mark.t = 0;
  C.setMark('hit');
  assert.deepEqual([C.mark.kind, C.mark.n], ['hit', 4]);
  assert.deepEqual(played, ['mark-hit', 'mark-kill', 'mark-head', 'mark-hit']);
});

test('the numbers of the sights and the assist make sense', () => {
  assert.ok(ASSIST.pull < 5 && ASSIST.cone < 0.08 && ASSIST.bystander < 1 && ASSIST.slow > 0.4 && ASSIST.follow < 1);
  assert.ok(SIGHTS.gap[0] < SIGHTS.gap[1] && SIGHTS.drag >= 8);
});

test('gun sounds: six different ones; later, softer and made of the far version with distance', () => {
  const ids = Object.keys(GUNS);
  assert.deepEqual(ids.filter((id) => !SOUND[id]?.crack), []);
  assert.equal(new Set(ids.map((id) => [SOUND[id].crack, SOUND[id].body, SOUND[id].tail].join())).size, ids.length);
  assert.ok(SOUND.sniper.carry > SOUND.rifle.carry && SOUND.rifle.carry > SOUND.smg.carry);
  const at = (d) => {
    const got = [];
    const A = Object.assign(Object.create(AudioSystem.prototype), { listener: { x: 0, z: 0, yaw: 0 }, spatial: (x, z, vol) => ({ vol }), sound: (name, out, late, rate) => got.push([name, out.vol, late, rate]) });
    A.gunshot('rifle', 0, d, 1);
    return got;
  };
  assert.deepEqual(at(3).map((g) => g[0]), ['rifle']);
  assert.deepEqual(at(25).map((g) => g[0]), ['rifle', 'rifle-far']);
  assert.deepEqual(at(80).map((g) => g[0]), ['rifle-far']);
  assert.ok(Math.abs(at(80)[0][2] - 80 / 343) < 1e-9 && at(80)[0][3] < at(25)[0][3]);
  const [near, far] = at(25);
  assert.ok(Math.abs(near[1] ** 2 + far[1] ** 2 - 1) < 1e-9);
});

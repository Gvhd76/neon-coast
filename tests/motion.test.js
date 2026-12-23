import test from 'node:test';
import assert from 'node:assert/strict';
import { Track, STRIKES, gait, swingHeight, swingTravel } from '../src/entities/Motion.js';
import { MELEE } from '../src/config/tuning.js';

test('a track passes through its keys and never overshoots them', () => {
  const k = [[0, 0], [0.1, 1], [0.12, 1], [0.4, -0.2], [1, 0]];
  const t = new Track(k);
  for (const [x, v] of k) assert.ok(Math.abs(t.at(x) - v) < 1e-9);
  for (let x = -0.2; x < 1.2; x += 0.003) assert.ok(t.at(x) <= 1 + 1e-9 && t.at(x) >= -0.2 - 1e-9);
});

test('gaits loop without a seam', () => {
  for (const [run, sprint] of [[0, 0], [1, 0], [1, 1], [0.5, 0]])
    for (const n of ['arm', 'elbow', 'yaw', 'roll', 'y', 'x', 'twist', 'lean']) {
      assert.ok(Math.abs(gait(n, 0.9999, run, sprint) - gait(n, 0.0001, run, sprint)) < 0.01, n);
    }
  for (const run of [0, 1]) {
    assert.equal(swingHeight(0, run), 0);
    assert.ok(Math.abs(swingHeight(1, run)) < 1e-9);
    assert.ok(Math.abs(swingTravel(1, run) - 1) < 1e-9);
  }
});

test('three different blows with fists and with the bat: wind-up, fast hit, slower return', () => {
  for (const w of ['fist', 'bat']) {
    assert.equal(new Set(MELEE[w]).size, 3);
    for (const n of MELEE[w]) {
      const m = MELEE.moves[n];
      const c = STRIKES[n];
      assert.ok(c && m.hit < m.next && m.next <= m.dur, n);
      assert.ok(m.dur - m.hit > m.hit, `${n} comes back slower than it goes out`);
      // The hand (or the grip) and the hips end where the stance has them; hips lead the arm.
      const tr = c.grip || (n === 'jabR' ? c.handR : c.handL);
      const a = tr.at(m.dur, [0, 0, 0]);
      const b = tr.at(m.dur + 1, [0, 0, 0]);
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6, n);
      assert.ok(Math.abs(c.hips.at(m.dur)) < 1e-6, n);
    }
  }
});

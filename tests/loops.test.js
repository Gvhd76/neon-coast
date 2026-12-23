import test from 'node:test';
import assert from 'node:assert/strict';
import { rotor, squeal, drops, surf } from '../src/audio/Loops.js';

test('the sounds that go on and on: no click where they start again, nothing cut off, never silent', () => {
  for (const [name, make] of Object.entries({ rotor, squeal, drops, surf })) {
    for (const rate of [24000, 44100, 48000]) {
      const d = make(rate);
      const n = d.length;
      let step = 0;
      let peak = 0;
      for (let i = 1; i < n; i++) {
        step = Math.max(step, Math.abs(d[i] - d[i - 1]));
        peak = Math.max(peak, Math.abs(d[i]));
      }
      assert.ok(d.every(Number.isFinite) && peak > 0.05 && peak <= 1, `${name} ${rate}: peak ${peak}`);
      assert.ok(Math.abs(d[0] - d[n - 1]) <= step, `${name} ${rate}: ${Math.abs(d[0] - d[n - 1])} at the seam, ${step} elsewhere`);
      if (name === 'drops') continue; // (single drops have gaps between them)
      const w = Math.round(rate / 5);
      for (let i = 0; i + w <= n; i += w) assert.ok(d.subarray(i, i + w).some((v) => Math.abs(v) > peak * 0.01), `${name}: a hole at ${i / rate} s`);
    }
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { clickAt, Samples } from '../src/audio/Samples.js';

const dir = new URL('../public/assets/', import.meta.url);
const index = JSON.parse(readFileSync(new URL('sounds.json', dir), 'utf8'));

test('the recorded sounds lie one behind the other, small enough for a phone', () => {
  const all = Object.values(index).flat();
  assert.ok(all.length >= 30);
  let end = 0;
  for (const [from, len] of all) {
    assert.ok(from >= end && len > 0.05 && len < 6, `${from} ${len}`);
    end = from + len;
  }
  assert.ok(end < 45, `${end} s`);
  assert.ok(statSync(new URL('sounds.mp3', dir)).size < 700 * 1024);
  for (const n of ['step-hard', 'step-grass', 'door', 'door-open', 'crash-soft', 'crash-hard', 'glass', 'explosion', 'fire', 'bird', 'horn']) assert.ok(index[n]?.length, n);
});

test('takes are cut out by the click in front, whatever silence the decoder adds', () => {
  const rate = 1000;
  const ctx = { createBuffer: (_, n) => ({ d: new Float32Array(n), getChannelData() { return this.d; } }) };
  for (const late of [0, 25, 50]) {
    const d = new Float32Array(2000);
    d[100 + late] = 0.9;
    d.fill(0.5, 100 + late + 200, 100 + late + 300);
    assert.equal(clickAt(d, rate), 100 + late);
    const s = new Samples({ ctx });
    s.index = { a: [[0.2, 0.1], [0.2, 0.05]] };
    s.cut(ctx, { sampleRate: rate, getChannelData: () => d });
    const [a, b] = s.takes.get('a');
    assert.ok(a.d.length === 100 && a.d.every((v) => v === 0.5));
    assert.equal(b.d.length, 50);
    const x = s.pick('a');
    assert.notEqual(s.pick('a'), x);
    assert.equal(s.pick('none'), null);
  }
});

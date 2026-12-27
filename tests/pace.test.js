import test from 'node:test';
import assert from 'node:assert/strict';
import { ladder, Pace } from '../src/core/Pace.js';
import { Settings } from '../src/core/Settings.js';
import { remove, writeJSON } from '../src/core/storage.js';

/** Plays `secs` on a phone whose frame takes cost(scale, shed, t) ms, shown at `hz`. */
function play(P, secs, cost, hz = 60) {
  const seen = [];
  let t = 0;
  while (t < secs) {
    const ms = cost(P.scale, P.shed, t);
    const dt = Math.max(1, Math.ceil((ms * hz) / 1000 - 1e-6)) / hz;
    t += dt;
    if (P.feed(dt)) seen.push([Math.round(t), P.scale, P.shed]);
  }
  return seen;
}
const pixels = (full, rest = 4) => (k, shed) => rest + full * k * k * (1 - shed * 0.12);

test('a fast phone keeps the whole picture, hitches or not', () => {
  const P = new Pace();
  // Every 1.5 s a part of town is built: 90 ms, and two more slow frames.
  let next = 1.5;
  let left = 0;
  const seen = play(P, 300, (k, s, t) => {
    if (t > next) [next, left] = [t + 1.5, 3];
    return left-- > 0 ? (left === 2 ? 90 : 30) : 11;
  });
  assert.deepEqual(seen, []);
});

test('a phone that shows 30 frames whatever one does gets its picture back', () => {
  const P = new Pace();
  const seen = play(P, 300, () => 9, 30);
  assert.deepEqual([P.scale, P.shed], [1, 0]);
  // The time spent with less than the full picture is short.
  let less = 0;
  for (let i = 0; i < seen.length; i++) if (seen[i][1] < 1 || seen[i][2]) less += (seen[i + 1]?.[0] ?? 300) - seen[i][0];
  assert.ok(less < 25, `${less} s of 300`);
});

test('a slow graphics chip: only as much is given up as it takes', () => {
  const P = new Pace();
  play(P, 60, pixels(17)); // 21 ms in full
  assert.ok(P.scale < 1 && P.scale >= 0.85 && P.shed <= 1, `${P.scale} ${P.shed}`);
  const Q = new Pace();
  play(Q, 60, pixels(30));
  assert.ok(Q.shed >= 1);
  assert.ok(Math.min(...ladder(5).map((r) => r[0])) >= 0.75, 'never very coarse');
  assert.deepEqual(ladder(0).map((r) => r[1]), [0, 0, 0, 0]);
});

test('a slow processor: the effects go, the resolution stays', () => {
  const P = new Pace();
  // 30 ms in full, 22 with everything given up, the resolution makes no difference.
  play(P, 40, (k, shed) => 30 - shed * 2, 240);
  assert.deepEqual([P.scale, P.shed], [1, 5]);
});

test('when it is easy again, the picture comes back', () => {
  const P = new Pace();
  play(P, 60, pixels(30));
  play(P, 300, pixels(8));
  assert.deepEqual([P.scale, P.shed], [1, 0]);
});

test('a low level learned before v1.36 is forgotten once, a chosen one is not', () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'Android', hardwareConcurrency: 8, deviceMemory: 8 } });
  const key = 'neoncoast.settings.v1';
  try {
    writeJSON(key, { quality: 'auto', autoKnown: true, autoLevel: 'low', autoCap: 'low', persian: true });
    const S = new Settings();
    assert.deepEqual([S.level, S.get('autoCap')], ['medium', undefined]);
    S.learn(-1);
    assert.equal(new Settings().level, 'low');
    // Some days later a higher level may be tried again.
    writeJSON(key, { ...S.values, autoCapAt: Date.now() - 4 * 864e5 });
    const later = new Settings();
    later.learn(1);
    assert.equal(new Settings().level, 'medium');
    writeJSON(key, { quality: 'low', autoKnown: true });
    assert.equal(new Settings().level, 'low');
  } finally {
    remove(key);
    if (had) Object.defineProperty(globalThis, 'navigator', had);
    else delete globalThis.navigator;
  }
});

test('a picture that takes over a quarter of a second is given up on too, a pause is not', () => {
  const p = new Pace(5);
  let t = 0;
  for (; t < 60 && p.scale === 1; t += 0.4) p.feed(0.4);
  assert.ok(p.scale < 1 && p.shed > 0, `after ${t.toFixed(0)} s: ${p.scale}, ${p.shed}`);
  const q = new Pace(5);
  for (let i = 0; i < 4000; i++) q.feed(i % 60 === 0 ? 0.9 : 1 / 60);
  assert.equal(q.rung, 0, 'now and then the tab was away');
});

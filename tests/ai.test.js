import test from 'node:test';
import assert from 'node:assert/strict';
import { Memory, Turns, Lines, TRAITS, REACT, pickTrait, reaction, inView, canSee, hears } from '../src/ai/Mind.js';
import { spreadAngles, flankPoint } from '../src/ai/Tactics.js';
import { sideFree, crossingAhead } from '../src/ai/Driver.js';
import { AI } from '../src/config/tuning.js';
import { LINES } from '../src/config/dialogue.js';
import { readdirSync, readFileSync } from 'node:fs';

const VIEW = { range: 30, near: 2.5, cos: Math.cos((75 * Math.PI) / 180) };
const open = { lineOfSight: () => true };
const walled = { lineOfSight: () => false };

test('sight: in front and near enough, never through a wall', () => {
  assert.ok(inView(0, 0, 0, 0, 20, VIEW)); // heading 0 looks along +z
  assert.ok(!inView(0, 0, 0, 0, 31, VIEW));
  assert.ok(!inView(0, 0, 0, 0, -10, VIEW));
  assert.ok(inView(0, 0, 0, 0, -2, VIEW)); // right behind: noticed all the same
  assert.ok(inView(0, 0, Math.PI / 2, 10, 0, VIEW));
  assert.ok(!inView(0, 0, 0, 20, 2, VIEW)); // out of the corner of the eye
  const eye = { x: 0, y: 1.6, z: 0 };
  const at = { x: 0, y: 1.2, z: 10 };
  assert.ok(canSee(open, eye, 0, at, VIEW));
  assert.ok(!canSee(walled, eye, 0, at, VIEW));
});

test('hearing: louder things carry further, walls muffle', () => {
  assert.ok(hears(open, 0, 1.6, 0, 40, 0, AI.loud.gun));
  assert.ok(!hears(open, 0, 1.6, 0, 40, 0, AI.loud.horn));
  assert.ok(hears(walled, 0, 1.6, 0, 20, 0, AI.loud.gun));
  assert.ok(!hears(walled, 0, 1.6, 0, 40, 0, AI.loud.gun));
});

test('memory: keeps what is fresh, counts repeats, forgets', () => {
  const m = new Memory(30, 3);
  m.add('bump', 0, 0, 0, 'player');
  assert.equal(m.add('bump', 1, 0, 5, 'player').n, 2);
  m.add('gun', 10, 0, 6);
  assert.ok(m.danger(10, 0, 6) > 0.95 && m.danger(200, 0, 6) === 0);
  assert.ok(m.danger(10, 0, 30) < 0.3);
  assert.ok(m.recall(20, (k) => k.type === 'gun'));
  assert.equal(m.recall(60, () => true), null);
  for (let i = 0; i < 6; i++) m.add('crash', i * 50, 0, 61);
  assert.equal(m.list.length, 3);
});

test('tempers: every kind occurs, and one event is taken in different ways', () => {
  const n = { timid: 0, curious: 0, hot: 0, brave: 0 };
  for (let i = 0; i < 400; i++) n[pickTrait('casual', i / 400)]++;
  for (const t of TRAITS) assert.ok(n[t] > 40, `${t}: ${n[t]}`);
  for (const type of ['crash', 'fight', 'theft']) assert.ok(new Set(TRAITS.map((t) => reaction(type, t))).size >= 3, type);
  for (const r of Object.values(REACT)) assert.equal(r.length, 4);
});

test('turns: never more attackers than allowed, and everyone gets a go', () => {
  const T = new Turns({ shoot: 2, melee: 1 });
  const gang = [1, 2, 3, 4, 5].map((id) => ({ id }));
  const had = new Set();
  for (let t = 0; t < 20; t += 0.1) {
    let n = 0;
    for (const g of gang) if (T.ask('shoot', g, t, 1.5, 1)) n++, had.add(g);
    assert.ok(n <= 2);
  }
  assert.equal(had.size, 5);
  T.ask('melee', gang[0], 30);
  assert.ok(!T.ask('melee', gang[1], 30.1));
  T.drop(gang[0]);
  assert.ok(T.ask('melee', gang[1], 30.2));
});

test('lines: each topic is used up before it repeats, never twice running', () => {
  for (const topic of Object.keys(LINES)) {
    const L = new Lines(LINES);
    let last = '';
    const seen = new Set();
    for (let i = 0; i < LINES[topic].length * 4; i++) {
      const s = L.next(topic);
      assert.notEqual(s, last, topic);
      if (i < LINES[topic].length) seen.add(s);
      last = s;
    }
    assert.equal(seen.size, LINES[topic].length, topic);
  }
});

test('lines: enough of them, short and Persian; every topic the code asks for exists', () => {
  for (const [k, L] of Object.entries(LINES)) {
    assert.ok(L.length >= 3, k);
    for (const s of L) assert.ok(s.length <= 40 && !/[A-Za-z]/.test(s), s);
  }
  for (const f of readdirSync('src/ai').filter((n) => n.endsWith('.js'))) {
    const src = readFileSync(`src/ai/${f}`, 'utf8');
    for (const m of src.matchAll(/say\(([^)]*?),/g)) for (const q of m[1].matchAll(/(?:^|[?:] ?)'(\w+)'/g)) assert.ok(LINES[q[1]], `${f}: ${q[1]}`);
  }
});

test('flanking: one from the front, the others spread to both sides', () => {
  const target = { x: 0, z: 0 };
  const { base, angles, front } = spreadAngles(target, [{ x: 0.5, z: 12 }, { x: 0, z: 9 }, { x: -0.6, z: 14 }]);
  assert.equal(front, 1);
  assert.equal(angles[1], 0);
  assert.ok(angles[0] * angles[2] < 0);
  const p = flankPoint(target, base, angles[0], 10);
  assert.ok(Math.abs(Math.hypot(p.x, p.z) - 10) < 1e-9);
});

const car = (x, z, h = 0, sp = 0) => ({ x, z, h, vx: Math.sin(h) * sp, vz: Math.cos(h) * sp, speed: sp, halfWidth: 0.9, halfLength: 2.2, active: true });

test('overtaking: only when the other side is clear', () => {
  const me = car(0, 0, 0, 10);
  // (left of a car looking along +z is +x)
  assert.ok(sideFree(me, 3.5, [me], 24, 6));
  assert.ok(!sideFree(me, 3.5, [me, car(3.5, 15)], 24, 6), 'something standing there');
  assert.ok(sideFree(me, 3.5, [me, car(-3.5, 15)], 24, 6), 'it is on the other side');
  assert.ok(!sideFree(me, 3.5, [me, car(3.5, 60, Math.PI, 12)], 24, 6), 'oncoming traffic');
  assert.ok(!sideFree(me, 3.5, [me, car(3.5, -9, 0, 18)], 24, 6), 'a faster car coming up');
  assert.ok(sideFree(me, 3.5, [me, car(3.5, -30, 0, 10)], 24, 6), 'far enough behind');
});

test('emergency braking: sees who runs into the way', () => {
  const me = car(0, 0, 0, 12);
  const kid = (x, z, vx) => ({ x, z, vx, vz: 0, active: true });
  assert.ok(crossingAhead(me, [kid(4, 12, -4)]));
  assert.equal(crossingAhead(me, [kid(4, 12, 4)]), null); // running away
  assert.equal(crossingAhead(me, [kid(4, -8, -4)]), null); // behind
  assert.equal(crossingAhead(me, [kid(20, 12, -2)]), null); // much too late to matter
});

test('the day is covered hour by hour', () => {
  for (let h = 0; h < 24; h += 0.25) assert.equal(AI.day.filter((d) => h >= d.from && h < d.to).length, 1);
});

test('a rider who keeps right of the lane stays beside it on a long straight', async () => {
  const { PathFollower, steerTo } = await import('../src/ai/Driver.js');
  const f = new PathFollower();
  f.set([{ x: 0, z: 0 }, { x: 0, z: 300 }]);
  const v = { x: 0, z: 0, h: 0, forward: 13 };
  let off = 0;
  for (let t = 0; t < 20; t += 1 / 60) {
    f.advance(v);
    const la = f.lookahead(v, 10, {});
    const s = steerTo(v, la.x - Math.cos(v.h) * 0.8, la.z + Math.sin(v.h) * 0.8);
    v.h -= s * 0.6 / 60;
    v.x += (Math.sin(v.h) * 13) / 60;
    v.z += (Math.cos(v.h) * 13) / 60;
    off = Math.max(off, Math.abs(v.x));
  }
  assert.ok(off < 1.5, `${off.toFixed(1)} m beside the lane`);
});

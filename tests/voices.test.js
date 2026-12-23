// The Persian voices: every line in the game has a recording by everyone who may say it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { spokenLines } from '../tools/voice/lines.mjs';
import { CAST } from '../src/missions/data/people.js';
import { PEOPLE } from '../src/config/names.js';
import { Voices } from '../src/audio/Voices.js';

const dir = new URL('../public/assets/', import.meta.url);
const index = JSON.parse(readFileSync(new URL('voices.json', dir), 'utf8'));
const size = statSync(new URL('voices.mp3', dir)).size;
const men = /^(cop|gang|robber|surrender)/;

test('every line is recorded, in all the voices that need it', () => {
  const missing = [];
  for (const { text, who, topic } of spokenLines()) {
    const by = who ? [who] : topic.startsWith('remark:') ? [] : men.test(topic) ? ['m1', 'm2'] : ['f', 'm1', 'm2'];
    if (!index[text]) missing.push(text);
    else for (const w of by) if (!index[text][w]) missing.push(`${w}: ${text}`);
  }
  assert.deepEqual(missing, [], 'run tools/voice/make.py for these');
});

test('the takes lie inside the file and last as long as such a line should', () => {
  let end = 0;
  for (const [text, L] of Object.entries(index)) {
    for (const [from, bytes, seconds] of Object.values(L)) {
      assert.ok(bytes > 500 && from >= 0 && from + bytes <= size, text);
      assert.ok(seconds > 0.2 && seconds < 2.2 + text.length * 0.16, `${text}: ${seconds} s`);
      end = Math.max(end, from + bytes);
    }
  }
  assert.equal(end, size);
  assert.ok(size < 7e6, 'small enough for phones');
});

test('each person keeps to a voice of their own kind', () => {
  const v = new Voices({ game: {} });
  v.index = index;
  const line = 'دستت رو بده من';
  assert.equal(v.take(line, 'minoo'), index[line].f);
  assert.notEqual(v.take(line, 'rahim'), index[line].f);
  assert.equal(v.take('این جمله در بازی نیست', 'f'), null);
  const woman = { look: { fem: true, age: 0 } };
  const old = { look: { fem: false, age: 2 } };
  assert.equal(Voices.of(woman).who, 'f');
  assert.equal(Voices.of(woman), Voices.of(woman));
  assert.equal(Voices.of(old).who, 'm2');
  woman.look = { fem: false }; // the same body in another role
  assert.notEqual(Voices.of(woman).who, 'f');
  for (const who of Object.keys(CAST)) assert.ok(PEOPLE[who], who);
});

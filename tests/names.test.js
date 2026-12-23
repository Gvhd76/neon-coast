import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/config/names.js';
import * as L from '../src/world/CityLayout.js';
import { SHOP_KIND, CITY_SHOPS, TEHRAN_SHOPS, GUIDES, signTexts } from '../src/world/Signs.js';
import { VEHICLES } from '../src/vehicles/VehicleCatalog.js';
import { STATIONS } from '../src/audio/Radio.js';
import { DROPS } from '../src/missions/DeliveryMission.js';
import { formatMoney, setLanguage, digits } from '../src/core/i18n.js';

const LATIN = /[A-Za-z]/;
const strings = (o) => (typeof o === 'string' ? [o] : Object.values(o).flatMap(strings));

test('every name is Persian and none is empty', () => {
  for (const s of strings({ ...N })) {
    assert.ok(s.trim().length > 0);
    assert.ok(!LATIN.test(s), `Latin letters in "${s}"`);
    assert.ok(!/[يك]/.test(s), `Arabic letter form in "${s}"`);
  }
});

test('every place and street on the map has its name in names.js', () => {
  for (const b of L.BLOCKS) assert.ok(N.PLACES[L.districtIdAt(b.cx, b.cz)], `${b.id} ${b.type}`);
  for (let x = L.WORLD.x0 + 5; x < L.WORLD.x1; x += 17) for (let z = L.WORLD.z0 + 5; z < L.WORLD.z1; z += 17) assert.ok(N.PLACES[L.districtIdAt(x, z)], `${x},${z}`);
  for (const r of [...L.V_ROADS, ...L.H_ROADS]) assert.ok(r.name && !LATIN.test(r.name), r.id);
  const names = new Set([...L.V_ROADS, ...L.H_ROADS].map((r) => r.name));
  for (const s of ['آزادی', 'انقلاب', 'ولیعصر', 'جمهوری', 'کارگر', 'ستارخان']) assert.ok(names.has(`خیابان ${s}`), s);
  assert.equal(L.streetNameAt(L.ROUNDABOUTS[0].x, 100), N.STREETS.central);
});

test('every sign has a text, and every shop on a list has a sign', () => {
  const texts = new Map(signTexts());
  for (const [id, text] of texts) assert.ok(text && !LATIN.test(text), id);
  for (const id of [...CITY_SHOPS, ...TEHRAN_SHOPS, ...Object.keys(SHOP_KIND)]) assert.ok(texts.has(id), id);
  for (const rows of Object.values(GUIDES)) for (const [, place] of rows) assert.ok(N.PLACES[place], place);
});

test('cars, stations and delivery stops take their names from names.js', () => {
  for (const id in VEHICLES) assert.equal(VEHICLES[id].name, N.CARS[id], id);
  for (const s of STATIONS) assert.ok(s.name && s.songs.length > 4, s.id);
  for (const d of DROPS) assert.ok(!LATIN.test(d.name) && d.name, JSON.stringify(d));
});

test('money is shown in tomans', () => {
  setLanguage('fa');
  assert.equal(formatMoney(500), '۵ میلیون تومان');
  assert.equal(formatMoney(57), '۵۷۰ هزار تومان');
  assert.equal(formatMoney(1250), '۱۲٫۵ میلیون تومان');
  assert.equal(formatMoney(0), '۰ تومان');
  assert.equal(formatMoney(250000), '۲٫۵ میلیارد تومان');
  assert.equal(digits('24/7'), '۲۴/۷');
});

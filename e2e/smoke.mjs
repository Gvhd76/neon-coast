// End-to-end smoke test: serves dist/, opens the game in a phone viewport with touch input,
// then plays it: walk, jump, enter a car, drive, drift, exit, pause, settings, map, services,
// police, missions, saving and combat. Fails on any console error or failed check.
// Screenshots go to e2e/shots/ (e2e/shots/portrait/ with PORTRAIT=1).
//
// PORTRAIT=1 runs the same test on a portrait screen, the way an in-app browser that never
// rotates shows the page. The game then turns itself to landscape. The test keeps using
// landscape (game) coordinates and maps every touch to the screen.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('..', import.meta.url).pathname;
const dist = join(root, process.env.DIST || 'dist');
const PORTRAIT = !!process.env.PORTRAIT;
const shots = join(root, PORTRAIT ? 'e2e/shots/portrait' : 'e2e/shots');
mkdirSync(shots, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = join(dist, p);
  if (!f.startsWith(dist) || !existsSync(f) || statSync(f).isDirectory()) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, r));
const url = `http://127.0.0.1:${server.address().port}/`;

// W x H is the game's landscape size. In portrait the screen is H wide and W tall.
const W = Number(process.env.W || 844);
const H = Number(process.env.H || 390);
const VW = PORTRAIT ? H : W;
const VH = PORTRAIT ? W : H;
// Game (landscape) <-> screen coordinates. The game is turned 90° clockwise in portrait.
const toScreen = (x, y) => (PORTRAIT ? { x: VW - y, y: x } : { x, y });
const toGameXY = (x, y) => (PORTRAIT ? { x: y, y: VW - x } : { x, y });
const quality = process.env.QUALITY || 'medium';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
  if (process.env.VERBOSE) console.log('[page]', m.type(), m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));
await page.addInitScript((q) => {
  localStorage.setItem('neoncoast.settings.v1', JSON.stringify({ quality: q, language: 'en', showFps: true }));
}, quality);

const cdp = await context.newCDPSession(page);
const touches = new Map();
async function touch(type, id, x, y) {
  if (type === 'touchEnd') touches.delete(id);
  else {
    const p = toScreen(x, y);
    touches.set(id, { x: p.x, y: p.y, id, radiusX: 4, radiusY: 4, force: 1 });
  }
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...touches.values()] });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const game = (fn, arg) => page.evaluate(fn, arg);
// Software rendering runs the game slower than real time: wait in game seconds.
async function gameSleep(sec) {
  const t0 = await game(() => __game.world.time);
  while ((await game(() => __game.world.time)) - t0 < sec) await sleep(50);
}
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
}
async function center(sel) {
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error(`no box for ${sel}`);
  return toGameXY(b.x + b.width / 2, b.y + b.height / 2);
}
async function tapEl(sel, id = 9) {
  const c = await center(sel);
  await touch('touchStart', id, c.x, c.y);
  await sleep(120);
  await touch('touchEnd', id);
}
// (How much longer to wait on a machine that draws slowly: measured once the game runs.)
let slow = 1;
async function waitFor(fn, ms, label, arg) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms * slow) {
    if (await game(fn, arg)) return true;
    await sleep(150);
  }
  console.log(`timeout waiting for ${label}`);
  return false;
}

try {
  const t0 = Date.now();
  await page.goto(url);
  const loaded = await waitFor(() => window.__game && window.__game.state === 'menu', 120000, 'menu');
  check('game loads to the start menu', loaded, `${((Date.now() - t0) / 1000).toFixed(1)}s`);
  const vp = await game(() => ({ rotated: document.documentElement.classList.contains('rotated'), w: innerWidth, h: innerHeight, cw: __game.engine.canvas.clientWidth, ch: __game.engine.canvas.clientHeight }));
  check(PORTRAIT ? 'portrait screen: game turns itself to landscape' : 'landscape screen: game is not turned', vp.rotated === PORTRAIT && vp.cw === W && vp.ch === H, `screen ${vp.w}x${vp.h}, game ${vp.cw}x${vp.ch}`);
  await sleep(1500);
  await page.screenshot({ path: join(shots, '01-menu.png') });

  await page.locator('[data-act="play"], [data-act="continue"]').first().click();
  const playing = await waitFor(() => window.__game.state === 'playing', 5000, 'playing');
  check('Play starts the game', playing);
  // (The city's own events would get in the way of the checks; they have their own one below.)
  await game(() => {
    const g = __game;
    g.chaos.wait = 1e9;
    // Places for the checks: a long straight street near the start. at(a, o): `a` metres along it,
    // `o` metres out from its kerb (less than 0: on the road); h: the way its right side drives.
    const L = g.lib.Layout;
    let best = null;
    for (const e of g.world.roads.edges) {
      if (e.ring || e.lanes.length < 2) continue;
      const [p, q] = [g.world.roads.laneAt(e.lanes[0], 0), g.world.roads.laneAt(e.lanes[0], 1)];
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      const far = Math.hypot(p.x - L.POI.spawn.x, p.z - L.POI.spawn.z);
      if (e.lanes[0].len > d * 1.0005 || far > 700) continue;
      const v = d - far * 0.08;
      if (!best || v > best.v) best = { v, d, e, p, q };
    }
    const { p, q, d, e } = best;
    const [dx, dz] = [(q.x - p.x) / d, (q.z - p.z) / d];
    const s = L.streetAt((p.x + q.x) / 2, (p.z + q.z) / 2);
    window.S = {
      len: d,
      h: Math.atan2(dx, dz),
      dx,
      dz,
      at: (a, o) => [s.x + dx * a - dz * (e.road.half + o), s.z + dz * a + dx * (e.road.half + o)],
      plot: (id, x, z) => L.plotPoint(L.plotOf(id), x, z),
      quarter: (id) => { const k = L.QUARTERS.find((n) => n.id === id); return [k.x, k.z]; },
    };
  });
  console.log('street', JSON.stringify(await game(() => [S.len, ...S.at(0, 0)])));
  await sleep(1500);
  await page.screenshot({ path: join(shots, '02-foot.png') });
  const clock = await game(() => __game.world.time);
  await sleep(3000);
  const rate = ((await game(() => __game.world.time)) - clock) / 3;
  slow = Math.min(4, Math.max(1, 0.4 / rate));
  console.log(`game runs at ${rate.toFixed(2)} of real time, waiting ${slow.toFixed(1)} times as long`);

  // ---- walk with the virtual joystick
  const p0 = await game(() => ({ x: __game.player.ch.x, z: __game.player.ch.z }));
  await touch('touchStart', 1, 150, H - 110);
  await touch('touchMove', 1, 150, H - 175);
  await gameSleep(1.5);
  const p1 = await game(() => ({ x: __game.player.ch.x, z: __game.player.ch.z, s: __game.player.ch.horizontalSpeed }));
  await touch('touchEnd', 1);
  const walked = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  check('joystick moves the character', walked > 2, `${walked.toFixed(1)} m, speed ${p1.s.toFixed(1)}`);

  // ---- look around (right-side drag)
  const yaw0 = await game(() => __game.camRig.yaw);
  await touch('touchStart', 2, W * 0.6, H * 0.4);
  for (let i = 1; i <= 6; i++) {
    await touch('touchMove', 2, W * 0.6 + i * 25, H * 0.4);
    await sleep(40);
  }
  await touch('touchEnd', 2);
  await sleep(200);
  const yaw1 = await game(() => __game.camRig.yaw);
  const dyaw = Math.atan2(Math.sin(yaw1 - yaw0), Math.cos(yaw1 - yaw0));
  check('drag on the right rotates the camera', Math.abs(dyaw) > 0.3, `${dyaw.toFixed(2)} rad`);

  // ---- jump
  await game(() => (window.__maxY = 0));
  const yBase = await game(() => __game.player.ch.y);
  await tapEl('.tb-jump');
  let maxY = yBase;
  for (let i = 0; i < 10; i++) {
    maxY = Math.max(maxY, await game(() => __game.player.ch.y));
    await sleep(60);
  }
  check('jump button jumps', maxY - yBase > 0.3, `${(maxY - yBase).toFixed(2)} m`);

  // ---- walk to the starter car and get in
  await game(() => {
    const v = __game.vehicles.list.find((c) => c.starter);
    const p = v.doorStandPoint();
    __game.debugTeleport(p.x + (p.x - v.x) * 0.3, p.z + (p.z - v.z) * 0.3);
  });
  // (A fixed wait here failed now and then: the software renderer may need longer for the next picture.)
  const canEnter = await waitFor(() => document.querySelector('.touch').classList.contains('can-enter'), 3000, 'enter button');
  const whyEnter = canEnter ? '' : await game(() => {
    const g = __game;
    const v = g.vehicles.list.find((c) => c.starter);
    const p = v.doorStandPoint();
    const ch = g.player.ch;
    return JSON.stringify({ state: g.player.state, me: [ch.x.toFixed(2), ch.z.toFixed(2)], door: [p.x.toFixed(2), p.z.toFixed(2)], car: [v.x.toFixed(2), v.z.toFixed(2)], active: v.active, speed: v.speed?.toFixed(2), reserved: !!v.reservedBy, driver: v.driver || null, near: !!g.vehicles.nearestEnterable(ch.x, ch.z, 6.5) });
  });
  check('enter-vehicle button appears next to a car', canEnter, whyEnter);
  await page.screenshot({ path: join(shots, '03-near-car.png') });
  await tapEl('.tb-enter');
  const inCar = await waitFor(() => __game.player.state === 'drive', 20000, 'drive');
  check('enter button gets into the car (with animation)', inCar);
  const mode = await game(() => document.querySelector('.touch').dataset.mode);
  check('touch controls switch to driving layout', mode === 'drive');

  // ---- drive: gas + steer. Move the car to the start of the long straight street.
  await game(() => {
    const v = __game.player.vehicle;
    [v.x, v.z] = S.at(8 - S.len / 2, -8);
    v.h = S.h;
    v.vx = v.vz = v.w = 0;
    v.syncBox();
  });
  await sleep(300);
  const gas = await center('.tb-gas');
  await touch('touchStart', 3, gas.x, gas.y);
  await gameSleep(2.5);
  const d1 = await game(() => ({ s: __game.player.vehicle.speed, x: __game.player.vehicle.x, z: __game.player.vehicle.z, kmh: document.querySelector('.sp-num').textContent }));
  check('gas pedal accelerates', d1.s > 8, `${(d1.s * 3.6).toFixed(0)} km/h, HUD ${d1.kmh}`);
  await page.screenshot({ path: join(shots, '04-driving.png') });
  const arrowsShown = await game(() => getComputedStyle(document.querySelector('.tb-left')).display !== 'none' && getComputedStyle(document.querySelector('.joy-zone')).display === 'none');
  check('driving shows left/right steering arrows instead of the joystick', arrowsShown);
  const h0 = await game(() => __game.player.vehicle.h);
  const la = await center('.tb-left');
  await touch('touchStart', 1, la.x, la.y);
  await gameSleep(0.8);
  const h1 = await game(() => __game.player.vehicle.h);
  const dh = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0));
  check('left arrow steers left', dh > 0.3, `${dh.toFixed(2)} rad`);
  // Handbrake drift.
  const hb = await center('.tb-hand');
  await touch('touchStart', 4, hb.x, hb.y);
  let maxSlip = 0;
  for (let i = 0; i < 8; i++) {
    maxSlip = Math.max(maxSlip, await game(() => __game.player.vehicle.slip));
    await sleep(80);
  }
  await page.screenshot({ path: join(shots, '05-drift.png') });
  await touch('touchEnd', 4);
  await touch('touchEnd', 1);
  await touch('touchEnd', 3);
  check('handbrake makes the car slide', maxSlip > 0.15, `slip ${maxSlip.toFixed(2)} rad`);

  // ---- brake to stop then exit
  const br = await center('.tb-brake');
  await touch('touchStart', 3, br.x, br.y);
  await game(() => {
    // (Seen between two looks from out here: braking on past the stop would drive the car backwards.)
    const g = __game;
    const up = g.update;
    window.slowest = 1e9;
    g.update = function (dt) {
      up.call(g, dt);
      const v = g.player.vehicle;
      if (v) window.slowest = Math.min(window.slowest, v.speed);
      if (!v || window.slowest < 1) g.update = up;
    };
  });
  await waitFor(() => window.slowest < 1, 12000, 'stop');
  await touch('touchEnd', 3);
  const roll = await game(() => {
    const v = __game.player.vehicle;
    return `slowest ${window.slowest.toFixed(1)}, now ${v?.speed.toFixed(1)}, brake ${v?.brake}, throttle ${v?.throttle}`;
  });
  await tapEl('.tb-exit');
  // (Up to 2.6 s of the game when the car still rolls: many seconds of the software renderer's.)
  const out = await waitFor(() => __game.player.state === 'foot', 15000, 'foot');
  check('exit button leaves the car', out, `${roll}, ${await game(() => __game.player.state)}`);

  // ---- HUD buttons: pause, settings, map
  await page.locator('.hb-pause').click();
  check('pause button opens pause menu', (await game(() => __game.state)) === 'paused');
  await page.screenshot({ path: join(shots, '06-pause.png') });
  await page.locator('[data-act="settings"]').click();
  await page.locator('[data-set="quality"][data-val="low"]').click();
  const q = await game(() => __game.settings.get('quality'));
  check('graphics setting changes quality', q === 'low');
  await page.screenshot({ path: join(shots, '07-settings.png') });
  await page.locator('[data-set="quality"][data-val="' + quality + '"]').click();
  await page.locator('[data-act="back"]').click();
  await page.locator('[data-act="resume"]').click();
  check('resume returns to play', (await game(() => __game.state)) === 'playing');
  await page.locator('.hb-map').click();
  await sleep(300);
  const mp = toScreen(W * 0.5, H * 0.72);
  await page.mouse.click(mp.x, mp.y);
  const wp = await game(() => __game.waypoint);
  check('tapping the map sets a waypoint', !!wp, wp ? `${wp.x.toFixed(0)}, ${wp.z.toFixed(0)}` : '');
  await page.screenshot({ path: join(shots, '08-map.png') });

  // Symbols: a tap opens the card, the button shows the way; filter, legend and states.
  const symbolAt = async (sym) => {
    const p = await game((sym) => {
      const M = __game.menus;
      const m = M.mapMarks.find((m) => m.b.symbol === sym);
      return { x: m.x / M.mapDpr, y: m.y / M.mapDpr };
    }, sym);
    const at = toScreen(p.x, p.y);
    await page.mouse.click(at.x, at.y);
    await sleep(80);
  };
  const cardText = () => game(() => (document.querySelector('.map-card').hidden ? '' : document.querySelector('.map-card').innerText.replace(/\s+/g, ' ')));
  const marks = await game(() => {
    const M = __game.menus;
    const a = M.mapMarks;
    let gap = Infinity;
    a.forEach((p, i) => a.slice(i + 1).forEach((q) => (gap = Math.min(gap, Math.hypot(p.x - q.x, p.y - q.y) / M.mapDpr))));
    return { n: a.length, kinds: new Set(a.map((m) => m.b.symbol)).size, gap };
  });
  check('every place and mission has its own symbol and none overlap', marks.n === 17 && marks.kinds === marks.n && marks.gap > 21, JSON.stringify(marks));
  await symbolAt('hospital');
  const c1 = await cardText();
  await symbolAt('race');
  const c2 = await cardText();
  await page.screenshot({ path: join(shots, '08b-card.png') });
  check('tapping a symbol opens its card', /بیمارستان/.test(c1) && /فاصله/.test(c1) && /مسیریابی/.test(c1) && /جایزه/.test(c2) && /آماده/.test(c2) && !/[A-Za-z]/.test(c1 + c2), c2);
  await symbolAt('home');
  await game(() => (__game.waypoint = null));
  await page.locator('[data-act="mapgo"]').click();
  const go = await game(() => ({ wp: __game.waypoint, home: __game.collectBlips().find((b) => b.symbol === 'home'), n: __game.route?.length || 0 }));
  check('the card button shows the way there', go.wp && Math.hypot(go.wp.x - go.home.x, go.wp.z - go.home.z) < 1 && go.n >= 2, `${go.n} points`);
  await page.locator('[data-act="mapfilter"][data-id="shop"]').click();
  const f1 = await game(() => __game.menus.mapMarks.filter((m) => m.b.cat === 'shop').length + '/' + __game.menus.mapMarks.length);
  await page.locator('[data-act="mapfilter"][data-id="shop"]').click();
  const f2 = await game(() => __game.menus.mapMarks.filter((m) => m.b.cat === 'shop').length);
  await page.locator('.map-side [data-act="maplegend"]').click();
  const lg = await game(() => document.querySelectorAll('.map-legend .sym').length);
  await page.screenshot({ path: join(shots, '08c-legend.png') });
  await page.locator('.map-legend [data-act="maplegend"]').click();
  check('filter and legend work', f1 === '0/13' && f2 === 4 && lg >= 12 && (await game(() => document.querySelector('.map-legend').hidden)), `${f1}, ${f2}, ${lg} in the legend`);
  const states = await game(() => {
    const M = __game.missions;
    const keep = M.records;
    const out = [M.state('race')];
    M.records = { race: { done: 5, level: 5, runs: {} } };
    out.push(M.state('race'));
    M.activeId = 'race';
    out.push(M.state('race'));
    M.activeId = null;
    M.records = keep;
    M.refreshMarkers();
    return out.join();
  });
  check('a mission is ready, done or active on the map', states === 'ready,done,active', states);
  await page.locator('[data-act="back"]').click();
  await sleep(1500);
  const route = await game(() => (__game.route ? __game.route.length : 0));
  check('GPS route is computed', route > 2, `${route} points`);
  await page.screenshot({ path: join(shots, '09-gps.png') });
  await game(() => (__game.waypoint = null));

  // ---- living city: pedestrians and traffic
  const life = await game(() => ({ peds: __game.peds.list.length, states: [...new Set(__game.peds.list.map((p) => p.state))].join(','), traffic: __game.traffic.list.length }));
  check('pedestrians and traffic populate the city', life.peds > 4 && life.traffic > 3, `${life.peds} peds (${life.states}), ${life.traffic} cars`);

  // ---- home: in at the green door, up the stairs, rest and save, and out again
  const home = await game(() => {
    const g = __game;
    const at = g.collectBlips().find((b) => b.symbol === 'home');
    const was = { x: g.player.x, z: g.player.z, h: g.world.hours };
    if (g.player.vehicle) return { car: true };
    const out = { stars: g.police.stars };
    const run = (n) => { for (let i = 0; i < n; i++) g.update(1 / 60); };
    const toPlan = (x, z) => g.lib.Layout.plotLocal(g.lib.Layout.plotOf('home'), x, z);
    const toMap = (x, z) => g.lib.Layout.plotPoint(g.lib.Layout.plotOf('home'), x, z);
    // Walks to a point of the plan (src/home/plan.js) with the keys, as a player would.
    const walk = (u, v) => {
      const [x, z] = toMap(u, v);
      for (let i = 0; i < 420; i++) {
        const d = Math.hypot(x - g.player.x, z - g.player.z);
        if (d < 0.35) break;
        g.camRig.yaw = Math.atan2(x - g.player.x, z - g.player.z);
        g.input.keys.add('KeyW');
        run(1);
      }
      g.input.keys.clear();
      run(12);
      return Math.hypot(x - g.player.x, z - g.player.z) < 0.9;
    };
    g.player.ch.teleport(at.x, at.z, 0);
    g.police.heat = 1.5;
    g.economy.context().run();
    run(60);
    out.wantedOut = !g.home.on; // (nobody goes home while the police are after them)
    g.police.reset();
    g.player.health = 30;
    out.label = g.economy.context().label;
    g.economy.context().run();
    run(60);
    out.in = g.home.on;
    out.way = [[8.7, 133.8], [4.2, 133.8], [4.2, 132.3], [8.7, 132.3], [9.4, 136.4], [9.4, 139.4], [8.65, 142.4], [8.65, 145.2], [10.2, 147]].map(([u, v]) => walk(u, v)).every(Boolean);
    out.up = g.player.ch.y;
    out.offer = g.home.context().prompt;
    out.fps0 = g.engine.info.calls;
    g.home.context().run();
    run(60);
    out.hp = g.player.health;
    out.slept = (g.world.hours - was.h + 24) % 24;
    const save = JSON.parse(localStorage['neoncoast.save.v1']);
    out.saved = Math.hypot(save.pos.x - at.x, save.pos.z - at.z) < 3 && Math.abs(save.hours - g.world.hours) < 0.2;
    // The sofa, the television, a glass of tea.
    out.way2 = [[8.65, 145.2], [8.65, 142.4], [9.6, 139.8], [11.8, 139.4]].map(([u, v]) => walk(u, v)).every(Boolean);
    g.home.context().run();
    run(60);
    out.sits = g.home.sitting && g.player.ch.animState.mode;
    g.home.context().run();
    out.tv = g.home.tvOn;
    g.input.keys.add('KeyW');
    run(20);
    g.input.keys.clear();
    out.stands = !g.home.sitting;
    out.way3 = [[9.4, 139.6], [7.4, 142.2], [4.3, 142.6]].map(([u, v]) => walk(u, v)).every(Boolean);
    g.player.health = 40;
    g.home.context().run();
    out.tea = g.player.health;
    // Out again.
    const [ex, ez] = toMap(12.7, toPlan(at.x, at.z)[1]);
    g.player.ch.teleport(ex, ez, 0, 0.2);
    run(5);
    out.exit = g.home.context().prompt;
    g.home.context().run();
    run(60);
    out.out = !g.home.on && Math.hypot(g.player.x - at.x, g.player.z - at.z) < 3;
    g.world.hours = was.h;
    g.player.ch.teleport(was.x, was.z, 0);
    return out;
  });
  check('one can go home: in, up the stairs, into the flat, and out again', home.wantedOut && home.in && home.way && home.up > 4 && home.way2 && home.way3 && home.out, JSON.stringify(home));
  check('resting in bed heals, passes time and saves on the doorstep', home.hp === 100 && Math.abs(home.slept - 8) < 0.5 && home.saved, JSON.stringify(home));
  check('sofa, television and samovar work at home', home.sits === 'bench' && home.tv && home.stands && home.tea === 65, JSON.stringify(home));

  // ---- service via the action button: drive into the gas station and refuel
  await game(() => {
    const g = __game;
    const v = g.vehicles.list.find((c) => c.starter);
    g.player.warpInto(v);
    const f = g.collectBlips().find((b) => b.symbol === 'gas');
    v.fuel = 0.3;
    v.x = f.x;
    v.z = f.z;
    v.vx = v.vz = v.w = 0;
    v.syncBox();
  });
  await gameSleep(1);
  const canAct = await game(() => document.querySelector('.touch').classList.contains('can-act'));
  check('action button appears at the gas station', canAct, await game(() => document.querySelector('.prompt')?.textContent || ''));
  const m0 = await game(() => __game.money);
  await tapEl('.tb-action2');
  await sleep(400);
  const fuel = await game(() => ({ fuel: __game.player.vehicle.fuel, money: __game.money }));
  check('refuel fills the tank and charges money', fuel.fuel > 0.95 && fuel.money < m0, `fuel ${(fuel.fuel * 100).toFixed(0)}%, $${m0} -> $${fuel.money}`);
  await page.screenshot({ path: join(shots, '10-gas.png') });

  // ---- wanted level: a reported crime shows stars, staying out of sight loses the cops
  await game(() => __game.police.onCrime({ type: 'ram-police', x: __game.player.x, z: __game.player.z }));
  await sleep(300);
  const stars1 = await game(() => document.querySelectorAll('.star.on').length);
  check('crime raises the wanted level on the HUD', stars1 >= 1, `${stars1} star(s)`);
  await game(() => {
    const v = __game.player.vehicle;
    [v.x, v.z] = S.quarter('vardavard');
    v.h = -Math.PI / 2;
    v.vx = v.vz = v.w = 0;
    v.syncBox();
  });
  const lost = await waitFor(() => __game.police.stars === 0, 150000, 'stars cleared');
  const why = lost
    ? `${await game(() => __game.money)}$ after escape bonus`
    : await game(() => {
        const P = __game.police;
        const p = __game.player;
        const far = (o) => Math.round(Math.hypot(o.x - p.x, o.z - p.z));
        return `stars ${P.stars}, seen ${P.seen}, unseen ${P.unseenT.toFixed(1)}s, units ${P.units.map((u) => `${u.state}${u.sees ? '*' : ''}@${far(u.v)}`)}, officers ${P.officers.map((o) => `${o.state}@${far(o.ch)}`)}, heli ${!!P.heli?.active}`;
      });
  check('hiding from the police clears the stars', lost, why);

  // ---- arrest: 2 stars, stand still on foot until the police bust the player
  await game(() => __game.player.exitVehicle());
  await waitFor(() => __game.player.state === 'foot', 6000, 'foot');
  await game(() => {
    const g = __game;
    const [x, z] = S.at(0, -8);
    g.debugTeleport(x, z);
    g.police.onCrime({ type: 'assault-cop', x, z });
  });
  await waitFor(() => __game.police.units.length >= 2, 30000, 'units');
  const units = await game(() => __game.police.units.length);
  check('police units respond to 2 stars', units >= 2, `${units} units`);
  const busted = await waitFor(() => __game.respawnKind === 'police' && __game.respawnTimer > 0, 180000, 'busted');
  await sleep(300);
  await page.screenshot({ path: join(shots, '11-busted.png') });
  check('standing still gets the player busted', busted, await game(() => document.querySelector('.bigmsg')?.textContent?.trim() || ''));
  await waitFor(() => __game.respawnTimer <= 0 && __game.police.stars === 0, 30000, 'respawn');
  check('player respawns at the police station with no stars', await game(() => __game.police.stars === 0 && __game.player.state === 'foot'));

  // ---- mission: walk into the race marker, open the briefing, start and win the race
  await game(() => {
    __game.debugTeleport(__game.missions.markers.race.x, __game.missions.markers.race.z);
  });
  await gameSleep(1);
  const mPrompt = await game(() => document.querySelector('.touch').classList.contains('can-act'));
  check('mission marker offers the action button', mPrompt);
  await tapEl('.tb-action');
  await page.waitForSelector('.screen-mission', { timeout: 10000 });
  await page.screenshot({ path: join(shots, '12-mission-intro.png') });
  check('action button opens the mission briefing', await game(() => __game.state === 'paused'));
  await page.locator('[data-act="mstart"]').click();
  await waitFor(() => __game.missions.active && __game.player.state === 'drive', 10000, 'race car');
  check('mission starts and seats the player on the grid', await game(() => __game.missions.activeId === 'race' && __game.player.state === 'drive'));
  await gameSleep(4);
  const cash0 = await game(() => __game.money);
  for (let i = 0; i < 15; i++) {
    await game(() => {
      const m = __game.missions.active;
      if (!m) return;
      const cp = m.checkpoints[m.cpIndex];
      const v = m.car;
      v.x = cp[0];
      v.z = cp[1];
      v.vx = v.vz = 0;
      v.syncBox();
    });
    await gameSleep(1);
    if (i === 3) await page.screenshot({ path: join(shots, '13-race.png') });
  }
  const passed = await waitFor(() => !__game.missions.active, 10000, 'race end');
  const won = await game(() => ({ money: __game.money, rec: __game.missions.records.race }));
  check('driving through every checkpoint wins the race', passed && won.money > cash0, `+$${won.money - cash0}, record ${JSON.stringify(won.rec)}`);
  await sleep(800);
  await page.screenshot({ path: join(shots, '14-passed.png') });
  await page.locator('.hb-pause').click();
  await page.locator('[data-act="missions"]').click();
  await page.waitForSelector('.screen-missions', { timeout: 5000 });
  const rows = await game(() => document.querySelectorAll('.screen-missions .mrow').length);
  check('pause menu lists the missions', rows >= 3, `${rows} missions`);
  await page.screenshot({ path: join(shots, '15-missions.png') });
  await page.locator('.screen-missions [data-act="back"]').click();
  await page.locator('[data-act="resume"]').click();
  check('save data records progress', await game(() => (localStorage.getItem('neoncoast.save.v1') || '').includes('"race"')));

  // ---- story missions: hidden test menu, briefing, save points, losing and trying again, stars
  await page.locator('.hb-pause').click();
  await game(() => { for (let i = 0; i < 5; i++) document.querySelector('.screen-pause [data-secret]').click(); });
  await page.waitForSelector('.screen-test', { timeout: 5000 });
  const testRows = await game(() => ({ missions: document.querySelectorAll('.screen-test .mrow').length, buttons: document.querySelectorAll('.screen-test [data-act="mtest"]').length }));
  check('five taps on the pause title open the test menu', testRows.missions === 16 && testRows.buttons > 85, JSON.stringify(testRows));
  await page.screenshot({ path: join(shots, '16-test-menu.png') });
  await page.locator('.screen-test [data-act="back"]').click();
  await page.locator('[data-act="resume"]').click();
  const order = await game(() => {
    const M = __game.missions;
    const was = [M.unlocked, M.records];
    M.unlocked = false;
    const chain = ['wedding', 'thief', 'stolen', 'nightrace', 'tail', 'defend', 'azadi', 'petition', 'arrest'];
    const list = () => {
      M.refreshMarkers();
      const map = __game.collectBlips().filter((b) => chain.includes(b.mission)).map((b) => b.mission);
      const seen = chain.filter((id) => M.markers[id].shown);
      return map.join() === seen.join() ? map.length : -1;
    };
    M.records = {};
    const out = [list()];
    for (const id of chain) {
      M.records[id] = { done: 1 };
      out.push(list());
    }
    [M.unlocked, M.records] = was;
    M.refreshMarkers();
    return out.join();
  });
  check('each chapter of the story appears on the map when the one before is won', order === '1,2,3,4,5,6,7,8,9,9', order);
  // The free jobs: a level won opens the next one, which pays more and is harder.
  const levels = await game(() => {
    const g = __game;
    const M = g.missions;
    const was = M.records;
    M.records = {};
    const out = {};
    for (const id of ['race', 'delivery', 'timed', 'heat', 'taxi', 'courier', 'vanet']) {
      M.openIntro(id);
      const open = document.querySelectorAll('.lvl:not(:disabled)').length;
      const pay = document.querySelector('.mission-meta b').textContent;
      g.resume();
      M.test(id, 0, 'win', 1);
      M.openIntro(id);
      const chips = [...document.querySelectorAll('.lvl')];
      out[id] = [open, chips.filter((c) => !c.disabled).length, chips.findIndex((c) => c.classList.contains('on')), pay !== document.querySelector('.mission-meta b').textContent].join();
      g.resume();
    }
    M.test('taxi', 0, '', 5);
    const m = M.active;
    out.last = [m.level, m.data.stages.length, g.world.hours > 20, m.data.wild].join();
    M.active.fail('missionAbort');
    M.records = was;
    M.lost = null;
    M.silence();
    g.world.hours = 12;
    return out;
  });
  check('free jobs have levels: winning one opens the next, which pays more', Object.entries(levels).every(([k, v]) => v === (k === 'last' ? '5,11,true,true' : '1,2,1,true')), JSON.stringify(levels));
  for (const id of ['taxi', 'courier', 'vanet', 'wedding', 'thief', 'stolen', 'nightrace', 'tail', 'defend', 'azadi', 'petition', 'arrest']) {
    await game((id) => {
      const g = __game;
      const m = g.missions.markers[id];
      if (g.player.driving) g.player.forceExitVehicle();
      g.debugTeleport(m.x, m.z);
      delete g.missions.giverRest[id]; // (whoever has just been sent away from there comes back after 20 s)
    }, id);
    const giver = await waitFor((id) => __game.missions.givers[id]?.ok, 12000, 'giver ' + id, id);
    await game((id) => __game.missions.openIntro(id), id);
    await page.waitForSelector('.story .brief p', { timeout: 5000 });
    await page.screenshot({ path: join(shots, `16-${id}-intro.png`) });
    // (Two of them are only at night: the briefing offers to wait.)
    const wait = page.locator('[data-act="mnight"]');
    if (await wait.count()) await wait.click();
    await page.locator('[data-act="mstart"]').click();
    const board = await game(() => ({ id: __game.missions.activeId, goal: document.querySelector('.objective').textContent }));
    await game(() => __game.missions.active.riding || __game.player.warpInto(__game.missions.active.ride));
    const under = await waitFor(() => __game.missions.active?.index === 1 && (__game.missions.activeId === 'nightrace' ? __game.world.hours > 20 && __game.missions.active.rivals.length === 3 
      : ['stolen', 'defend', 'arrest'].includes(__game.missions.activeId) || document.querySelectorAll('.gauge').length > 0), 10000, 'first stage ' + id);
    const cp = await game((id) => __game.missions.saved[id]?.stage === 1 && (localStorage.getItem('neoncoast.save.v1') || '').includes('missionPoints'), id);
    check(`${id}: offered by a person, starts, shows its gauge and saves its point`, giver && board.id === id && /[آ-ی]/.test(board.goal) && under && cp, JSON.stringify({ ...board, giver, under, cp }));
    await game((id) => __game.missions.test(id, 2, 'lose'), id);
    await page.waitForSelector('.screen-lost [data-act="mretry"]', { timeout: 10000 });
    if (id === 'taxi') await page.screenshot({ path: join(shots, '16-lost.png') });
    await page.locator('.screen-lost [data-act="mretry"]').click();
    const again = await game((id) => __game.state === 'playing' && __game.missions.activeId === id && __game.missions.active.index >= 1 && __game.player.state === (['tail', 'azadi', 'arrest'].includes(id) ? 'foot' : 'drive'), id);
    check(`${id}: losing offers the save point and goes on at once`, again);
    const money = await game(() => __game.money);
    await game((id) => __game.missions.test(id, 0, 'win'), id);
    const end = await game((id) => ({ active: __game.missions.activeId, money: __game.money, rec: __game.missions.bestRun(id), stars: document.querySelectorAll('.bm-stars.show svg.on').length, saved: !!__game.missions.saved[id], riding: __game.peds.riding }), id);
    check(`${id}: winning pays, gives stars and clears the save point`, !end.active && end.money > money && end.rec.stars === 3 && end.stars === 3 && !end.saved && end.riding === 0, JSON.stringify(end));
  }
  await gameSleep(1);
  // The car park of the stolen car: up both ramps to the top deck.
  const deck = await game(() => {
    const g = __game;
    g.world.hours = 12;
    g.missions.test('stolen', 5);
    const m = g.missions.active;
    const y = m.ride.y;
    const model = m.ride.model;
    m.fail('missionAbort');
    return { y, model };
  });
  check('the stolen car stands on the upper deck of the car park', deck.y > 5 && deck.model === 'rakhsh', JSON.stringify(deck));

  // Shapour's arrest: caught by hand he gives up, is handcuffed and taken to the police car.
  const caught = await game(() => {
    const g = __game;
    const M = g.missions;
    M.test('arrest', 4);
    const m = M.active;
    const step = (n, until) => {
      for (let i = 0; i < n && !until(); i++) g.update(1 / 60);
    };
    step(60, () => false);
    const runs = m.man.act;
    g.player.spawn(m.man.ch.x + 0.8, m.man.ch.z, 0);
    step(60 * 3, () => m.st.gave);
    const gave = m.man.act;
    step(60 * 14, () => m.index === 5);
    const cuffs = m.man?.act;
    g.player.spawn(m.st.door.x, m.st.door.z, 0);
    step(60 * 20, () => m.st.in);
    const out = { runs, gave, cuffs, inCar: !!m.st.in, wanted: g.wanted };
    M.active?.fail('missionAbort');
    return out;
  });
  check('Shapour is caught on foot, handcuffed and put into the police car', caught.runs === 'run' && caught.gave === 'give' && caught.cuffs === 'cuffed' && caught.inCar && caught.wanted === 0, JSON.stringify(caught));

  // The forest at night: every beast turns up, one can be shot, a fire and the morning keep them off.
  const wild = await game(() => {
    const g = __game;
    const out = {};
    const was = [g.player.x, g.player.z, g.money];
    const god = g.godMode;
    g.godMode = true;
    for (const [kind, x, z, h] of [['wolf', 650, 60, 0], ['boar', 650, 60, 0], ['bear', 650, 60, 0], ['al', 650, 60, 0], ['div', 820, -281, Math.PI]]) {
      g.beasts.clear();
      g.world.hours = 23.2;
      g.player.spawn(x, z, h);
      g.camRig.yaw = h;
      for (let i = 0; i < 30; i++) g.update(1 / 60);
      g.beasts.encounter(kind, true);
      for (let i = 0; i < 90; i++) g.update(1 / 60);
      out[kind] = g.beasts.list.filter((b) => b.kind === kind).length;
      if (kind === 'boar') {
        const b = g.beasts.list.find((o) => o.kind === 'boar');
        for (let i = 0; i < 12; i++) g.beasts.hurt(b, 60, 1, 0, true);
        out.dead = b.state;
      }
    }
    g.world.hours = 12;
    for (let i = 0; i < 60 * 25 && g.beasts.list.some((b) => out[b.kind]); i++) g.update(1 / 60);
    out.morning = g.beasts.list.filter((b) => out[b.kind]).length;
    g.beasts.clear();
    g.godMode = god;
    g.player.spawn(was[0], was[1], 0);
    for (let i = 0; i < 30; i++) g.update(1 / 60);
    return out;
  });
  check('beasts of the forest: all five turn up at night, can be killed, and are gone in the morning', wild.wolf >= 3 && wild.boar && wild.bear && wild.al && wild.div && wild.dead === 'dead' && wild.morning === 0, JSON.stringify(wild));

  // The shop defence and the last night: people to fight, and somebody who gives up in the end.
  const fight = await game(() => {
    const g = __game;
    const M = g.missions;
    const out = {};
    M.test('defend', 3);
    let m = M.active;
    const step = (n, until) => {
      for (let i = 0; i < n && !until(); i++) g.update(1 / 60);
    };
    step(60 * 30, () => m.foes.length === 3);
    out.wave = m.foes.length;
    for (const f of [...m.foes]) if (f.ped) g.peds.damage(f.ped, 500, 1, 0, true, 'melee');
    step(60 * 5, () => m.index === 4);
    out.next = m.index;
    M.test('azadi', 3);
    m = M.active;
    g.update(1 / 60);
    const boss = m.boss;
    g.peds.damage(boss.ped, 5000, 1, 0, true, 'bullet');
    out.alive = boss.ped.health > 0 && boss.yielded;
    g.player.spawn(boss.ch.x + 1, boss.ch.z, 0);
    step(60 * 3, () => m.index === 4);
    out.over = m.index;
    out.stars = g.wanted;
    m.fail('missionAbort');
    out.left = g.peds.list.filter((p) => p.outlaw && p.agent).length;
    // (What they lent is not part of the next checks.)
    for (const id of ['bat', 'pistol']) g.combat.owned.delete(id);
    g.combat.ammo.pistol = g.combat.clip.pistol = 0;
    g.combat.select('fist');
    g.world.hours = 12;
    return out;
  });
  check('waves come and go, the boss gives up instead of dying, and nobody is left behind', fight.wave === 3 && fight.next === 4 && fight.alive && fight.over === 4 && fight.stars === 0 && fight.left === 0, JSON.stringify(fight));

  // ---- combat: punch a pedestrian, shoot with a pistol, buy a gun at the shop
  await game(() => __game.player.exitVehicle());
  await waitFor(() => __game.player.state === 'foot', 6000, 'foot');
  await game(() => {
    __game.debugTeleport(...S.at(0, -2));
    __game.police.reset();
  });
  await gameSleep(0.5);
  const fist = await game(() => ({ fire: !!document.querySelector('.tb-fire')?.offsetParent, w: __game.hud.$.wpn.dataset.w }));
  check('on foot shows the attack button and the weapon widget', fist.fire && fist.w === 'fist', fist.w);
  // Stand a pedestrian in front of the player, in a direction with a clear line of fire,
  // and turn the player and the camera to face them.
  const placeVictim = (dist) =>
    game((dist) => {
      const g = __game;
      const pch = g.player.ch;
      let h = pch.heading;
      for (let k = 0; k < 16; k++) {
        const a = pch.heading + (k * Math.PI) / 8;
        const tx = pch.x + Math.sin(a) * dist;
        const tz = pch.z + Math.cos(a) * dist;
        if (g.combat.clearShot(pch.x, pch.y + 1.4, pch.z, tx, pch.y + 1.2, tz)) {
          h = a;
          break;
        }
      }
      pch.heading = h;
      g.camRig.snapBehind(h);
      const p = g.peds.list.find((q) => q.state !== 'dead' && !q.gang);
      p.state = 'idle';
      p.t = 30;
      p.health = 100;
      p.ch.teleport(pch.x + Math.sin(h) * dist, pch.z + Math.cos(h) * dist, h + Math.PI);
      window.__victim = p;
    }, dist);
  await placeVictim(1.1);
  const fire = await center('.tb-fire');
  await touch('touchStart', 3, fire.x, fire.y);
  await gameSleep(1.4);
  await touch('touchEnd', 3);
  const punched = await game(() => __victim.health);
  check('attack button punches a pedestrian', punched < 100, `health ${Math.round(punched)}`);
  await game(() => {
    __game.police.reset();
    __game.combat.give('pistol');
  });
  await gameSleep(0.3);
  await placeVictim(8);
  await touch('touchStart', 3, fire.x, fire.y);
  await gameSleep(1.2);
  await page.screenshot({ path: join(shots, '16-pistol.png') });
  await touch('touchEnd', 3);
  let shot = await game(() => ({ h: __victim.health, clip: __game.combat.clip.pistol, stars: __game.police.stars }));
  // Crimes are only reported when someone sees them (a random chance): fire again if unseen.
  for (let k = 0; k < 2 && shot.stars < 1; k++) {
    await placeVictim(8);
    await touch('touchStart', 3, fire.x, fire.y);
    await gameSleep(1.2);
    await touch('touchEnd', 3);
    const again = await game(() => ({ h: __victim.health, clip: __game.combat.clip.pistol, stars: __game.police.stars }));
    shot = { ...again, h: Math.min(shot.h, again.h) };
  }
  check('pistol shots hit and draw the police', shot.h < 100 && shot.clip < 12 && shot.stars >= 1, `health ${Math.round(shot.h)}, clip ${shot.clip}, ${shot.stars} star(s)`);
  await game(() => {
    const g = __game;
    g.police.reset();
    g.money = Math.max(g.money, 2000);
    const shop = g.collectBlips().find((b) => b.symbol === 'arms');
    g.player.spawn(shop.x, shop.z, 0);
  });
  await gameSleep(0.6);
  check('gun shop offers the action button', await game(() => document.querySelector('.touch').classList.contains('can-act')));
  await tapEl('.tb-action');
  const shopOpen = await waitFor(() => __game.menus.current === 'arms', 3000, 'gun shop');
  await sleep(300);
  await page.screenshot({ path: join(shots, '17-gun-shop.png') });
  const cash1 = await game(() => __game.money);
  if (shopOpen) await page.locator('[data-act="armsbuy"][data-id="smg"]').click();
  await sleep(300);
  const bought = await game(() => ({ smg: __game.combat.owned.has('smg'), money: __game.money }));
  check('the gun shop sells a weapon', shopOpen && bought.smg && bought.money === cash1 - 1500, `$${cash1} -> $${bought.money}`);
  if (shopOpen) await page.locator('[data-act="armsclose"]').click();
  await waitFor(() => __game.state === 'playing', 3000, 'shop closed');
  const w0 = await game(() => __game.combat.cur);
  await tapEl('.wpn');
  await sleep(200);
  const w1 = await game(() => __game.combat.cur);
  check('weapon button switches weapons', w0 !== w1, `${w0} -> ${w1}`);

  // Garage: buy a car, upgrade it, paint it, drive it out; all of it saved.
  await game(() => {
    const g = __game;
    g.police.reset();
    g.money = 9000;
    const d = g.collectBlips().find((b) => b.symbol === 'dealer');
    g.player.spawn(d.x, d.z, 0);
  });
  await gameSleep(0.6);
  await tapEl('.tb-action');
  const garage = await waitFor(() => __game.menus.current === 'dealer', 3000, 'garage');
  await sleep(300);
  const act = async (sel) => {
    await page.locator(sel).first().click();
    await sleep(200);
  };
  const model = await game(() => __game.dealer.model);
  await act('[data-act="dealerbuy"]');
  await act('[data-act="dealertab"][data-id="up"]');
  await act('[data-act="dealerup"][data-id="engine"]');
  await act('[data-act="dealertab"][data-id="paint"]');
  await act('.dl-colors .dl-sw:not(.on)');
  await act('[data-act="dealerpaint"]');
  await page.screenshot({ path: join(shots, '18-garage.png') });
  await act('[data-act="dealerdrive"]');
  await waitFor(() => __game.state === 'playing', 3000, 'garage closed');
  const own = await game((id) => {
    const g = __game;
    const v = g.player.vehicle;
    const saved = JSON.parse(localStorage.getItem('neoncoast.save.v1')).dealer;
    return { model: v?.model, own: v?.ownedCar, color: v?.color, faster: v ? v.spec.maxSpeed / v.gearTops.at(-1) : 0, saved: saved.owned[id], up: saved.up[id]?.engine };
  }, model);
  check('garage sells, upgrades and paints a car', garage && own.own === model && own.up === 1 && own.saved === own.color, JSON.stringify(own));

  // Motorcycle: ride it, lift the front wheel, and come off in a hard crash.
  const moto = await game(() => {
    const g = __game;
    const p = g.player;
    if (p.vehicle) p.forceExitVehicle();
    const v = g.vehicles.spawn('sahra', ...S.at(-20, -8), S.h, { parked: true });
    p.warpInto(v);
    const u = v.update;
    let c = { throttle: 1, handbrake: false };
    v.update = function (dt) {
      Object.assign(this, { brake: 0, steer: 0 }, c);
      return u.call(this, dt);
    };
    let top = 0;
    const step = (n) => {
      for (let i = 0; i < n; i++) {
        g.vehicles.step(1 / 60);
        top = Math.max(top, v.wheelie);
      }
    };
    step(40);
    c = { throttle: 1, handbrake: true };
    step(50);
    v.vx = 13 * S.dx;
    v.vz = 13 * S.dz;
    const seat = p.ch.animState.mode;
    v.vx0 = v.vx;
    v.vz0 = v.vz;
    g.physics.onVehicleImpact(v, null, 13, v.x + S.dx, v.z + S.dz, 'static');
    v.update = u;
    return { wheelie: top, seat, state: p.state, fallen: v.fallen };
  });
  check('motorcycle: ride, wheelie and a fall in a hard crash', moto.wheelie > 0.3 && moto.seat === 'ride' && moto.state === 'knocked' && moto.fallen, JSON.stringify(moto));

  // Moved across town at once: the camera cuts there instead of flying through the buildings.
  const cut = await game(() => {
    const g = __game;
    const p = g.player;
    if (p.vehicle) p.forceExitVehicle();
    p.spawn(...S.quarter('tajrish'), 0);
    let far = 0;
    for (let i = 0; i < 20; i++) {
      g.update(1 / 60);
      const c = g.engine.camera.position;
      far = Math.max(far, Math.hypot(c.x - p.ch.x, c.z - p.ch.z));
    }
    p.spawn(...S.at(0, 1), 0);
    g.update(1 / 60);
    return far;
  });
  check('camera cuts to a new place without flying through walls', cut < 9, `${cut.toFixed(1)} m from the player`);

  // City chaos: each kind of event can start near the player, and a reset leaves nothing behind.
  const chaos = await game(() => {
    const g = __game;
    const C = g.chaos;
    const out = {};
    for (const type of ['robbery', 'brawl', 'chase']) {
      let ev = null;
      for (let i = 0; i < 40 && !ev; i++) {
        ev = C.start(type);
        if (!ev) for (let k = 0; k < 20; k++) g.update(1 / 60);
      }
      if (!ev) continue;
      const states = new Set();
      for (let k = 0; k < 60 * 14 && !ev.gone; k++) {
        g.update(1 / 60);
        for (const a of ev.agents) states.add(a.state);
      }
      out[type] = { phase: ev.phase, people: ev.agents.length, cops: ev.units.filter((u) => u.side === 'cop').length, busy: states.size > 1 };
      C.reset();
      C.wait = 1e9;
    }
    out.left = g.peds.list.filter((p) => p.agent).length + C.events.length;
    return out;
  });
  check('city chaos: robbery, street fight and police chase take place', ['robbery', 'brawl', 'chase'].every((k) => chaos[k] && chaos[k].people > 0) && chaos.robbery.cops > 0 && chaos.robbery.busy && chaos.brawl.busy && chaos.chase.cops > 0 && chaos.left === 0, JSON.stringify(chaos));
  await sleep(2500);

  // Everything on the screen is Persian (the settings above were saved by an older, English version).
  const words = await game(() => {
    const bad = new Set();
    const g = __game;
    const read = () => {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const el = w.currentNode.parentElement;
        if (!el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName) || el.closest('.fps')) continue;
        const s = w.currentNode.data.trim();
        if (/[A-Za-z]/.test(s) && !['EN', 'English', 'N', 'R'].includes(s)) bad.add(s.slice(0, 40));
      }
    };
    read();
    for (const id of ['start', 'pause', 'settings', 'help', 'missions', 'map']) {
      g.menus.show(id);
      read();
    }
    g.menus.show('none');
    return { bad: [...bad], lang: g.settings.get('language'), area: g.mapRenderer.labels.map((l) => l.text).filter((t) => /[A-Za-z]/.test(t)) };
  });
  check('all texts and map names are Persian', words.lang === 'fa' && !words.bad.length && !words.area.length, JSON.stringify(words));

  // Street life: a queue at the bakery that moves, and runs from danger; vendors; number plates.
  const street = await game(() => {
    const g = __game;
    const S = g.peds.scenes;
    if (g.player.vehicle) g.player.forceExitVehicle();
    g.world.hours = 11;
    const b = S.scenes.filter((s) => s.kind === 'bakery').sort((a, c) => Math.hypot(a.x - g.player.x, a.z - g.player.z) - Math.hypot(c.x - g.player.x, c.z - g.player.z))[0];
    g.player.spawn(b.x + b.nx * 9, b.z + b.nz * 9, 0);
    b.quietT = 20; // (a scare from before must not outlive a restart)
    g.peds.reset();
    g.peds.populate();
    const run = (sec) => {
      for (let i = 0; i < sec * 60; i++) {
        g.world.hours = 11;
        g.update(1 / 60);
      }
    };
    const inQueue = () => b.slots.filter((k) => k.ped).length;
    run(1);
    const first = b.slots[0].ped;
    const out = { queue: inQueue(), people: g.peds.list.length, max: g.peds.targetCount() };
    run(30);
    out.moved = b.slots[0].ped !== first;
    g.peds.panic(b.x, b.z, 25, 5);
    run(2);
    out.scared = inQueue();
    const v = g.vehicles.spawn('peyk', b.x + b.nx * 14, b.z + b.nz * 14, 0, { parked: true });
    run(0.5);
    out.plates = !!v.plateSlots && g.vehicleSystem.plates.mesh.count > 0;
    g.world.hours = 3;
    S.update(1);
    out.night = inQueue();
    return out;
  });
  check('street life: bakery queue moves on and scatters, plates on cars', street.queue >= 3 && street.moved && street.scared === 0 && street.plates && street.night === 0 && street.people <= street.max + 6, JSON.stringify(street));

  // Minds: one crash, four tempers, four different reactions; somebody says something about it.
  const minds = await game(() => {
    const g = __game;
    const M = g.peds.mind;
    // Whether somebody brave helps is a matter of chance: a few crashes, one after the other.
    const does = {};
    const text = [];
    let saidAll = 0;
    let far = 0;
    for (let round = 0; round < 5; round++) {
      g.chaos.reset();
      g.chaos.wait = 1e9;
      g.police.reset();
      g.world.hours = 11;
      g.player.spawn(...S.at(0, -10), S.h - Math.PI / 2);
      g.camRig.snapBehind(S.h - Math.PI / 2);
      g.peds.reset();
      g.peds.populate();
      for (let i = 0; i < 5; i++) g.update(1 / 60);
      const L = g.peds.list.filter((p) => M.open(p) && !p.scene).slice(0, 8);
      L.forEach((p, i) => {
        if (p.state === 'sit') g.peds.standUp(p);
        if (p.act) M.done(p);
        p.trait = ['timid', 'curious', 'hot', 'brave'][i % 4];
        p.ch.teleport(...S.at((i - 3.5) * 1.6, 1.2), 0);
        p.far = false; // (they may have come from the other end of the street)
        g.peds.resume(p);
      });
      const said = g.talk.said;
      M.recent.length = 0;
      g.talk.quiet = 0; // (somebody may just have said something)
      M.noise('crash', ...S.at(0, -2.5));
      for (let i = 0; i < 50; i++) g.update(1 / 60);
      for (const p of L) (does[p.trait] = does[p.trait] || []).push(p.act?.kind || p.state);
      text.push(...[...document.querySelectorAll('.bubble.on')].map((b) => b.textContent));
      saidAll += g.talk.said - said;
      // Behind a wall and out of earshot nobody notices anything.
      M.recent.length = 0;
      const calm = L.filter((p) => p.active);
      for (const p of calm) p.mem.clear();
      M.noise('horn', ...S.at(110, 70));
      far += calm.filter((p) => p.mem.list.length).length;
    }
    return { does, said: saidAll, text, far };
  });
  check('people take the same crash in different ways and talk', new Set(Object.values(minds.does).flat()).size >= 3 && minds.does.timid.includes('flee') && minds.does.brave.includes('help') && minds.said > 0 && minds.text.length > 0 && minds.far === 0, JSON.stringify(minds));

  // Drivers get round a car that has broken down in their lane.
  const round = await game(() => {
    const g = __game;
    const R = g.world.roads;
    const T = g.traffic;
    const e = R.edges.find((k) => !k.ring && k.road.type === 'main' && k.lanes[0].len > 60 && Math.hypot(k.lanes[0].sx - S.at(0, 0)[0], k.lanes[0].sz - S.at(0, 0)[1]) < 500 && [k.from, k.to].every((n) => !R.nodes[n].round && !R.nodes[n].pass && !R.nodes[n].ring));
    const l = e.lanes[e.lanes.length - 1];
    const p = R.laneAt(l, 0.55);
    const h = Math.atan2(p.dx, p.dz);
    g.player.spawn(p.x - p.dz * 9, p.z + p.dx * 9, 0);
    T.reset();
    // (A chase nearby would make them wait for a good reason.)
    const calm = g.chaos.wait;
    g.chaos.reset();
    g.chaos.wait = 1e9;
    const density = T.density;
    T.density = 0;
    const w = g.vehicles.spawn('kohan', p.x, p.z, h, { parked: true });
    const q = R.laneAt(l, 0.08);
    let past = 0;
    const why = [];
    for (const model of ['pico', 'arya', 'pars', 'dena']) {
      const v = g.vehicles.spawn(model, q.x, q.z, h, { npcDriver: true });
      v.vx = p.dx * 7;
      v.vz = p.dz * 7;
      T.adopt(v);
      for (let i = 0; i < 60 * 12 && !v.passed; i++) {
        g.update(1 / 60);
        if ((v.x - p.x) * p.dx + (v.z - p.z) * p.dz > 6) v.passed = true;
      }
      if (v.passed) past++;
      else {
        const ai = v.ai;
        const near = [...g.vehicles.list, ...g.peds.characters()].filter((o) => o !== v && Math.hypot(o.x - v.x, o.z - v.z) < 16).map((o) => `${o.model || 'person'} ${(o.x - v.x).toFixed(1)},${(o.z - v.z).toFixed(1)}`);
        why.push({ model, x: v.x, z: v.z, off: ai?.off, pass: !!ai?.pass, block: ai?.blockT, still: ai?.still, scare: ai?.scareT, crash: ai?.crashT, turn: ai?.turnT, near });
      }
    }
    const out = { past, why, touched: Math.hypot(w.x - p.x, w.z - p.z) > 0.1 };
    g.chaos.wait = calm;
    T.density = density;
    T.reset();
    g.vehicles.remove(w);
    return out;
  });
  check('drivers go round a broken-down car', round.past === 4 && !round.touched, JSON.stringify(round));

  // Six stars: the helicopter comes, can be lost under a roof, and can be shot down.
  const sky = await game(() => {
    const g = __game;
    const p = g.player;
    const P = g.police;
    const H = P.heli;
    const calm = g.chaos.wait;
    const god = g.godMode;
    g.chaos.reset();
    g.chaos.wait = 1e9;
    g.godMode = true;
    const only = () => {
      for (const u of [...P.units]) P.removeUnit(u);
      for (const o of [...P.officers]) P.releaseOfficer(o);
      P.spawnT = P.blockT = P.patrolT = P.carPatrolT = 1e9;
    };
    const chase = () => {
      P.reset();
      g.world.hours = 12;
      p.spawn(...S.at(0, -4), 0);
      P.heat = 6.05;
      Object.assign(P.lastKnown, { x: p.x, z: p.z });
      let t = 0;
      for (; t < 25 && !H.sees; t += 1 / 60) {
        only();
        g.update(1 / 60);
      }
      return t;
    };
    const out = { came: chase(), stars: P.stars };
    out.hud = document.querySelectorAll('.star.on').length;
    p.ch.teleport(...S.plot('gas', -66.75, -61), 0); // under the roof of the petrol station
    out.found = 0;
    let t = 0;
    for (; t < 70 && P.stars > 0; t += 1 / 60) {
      only();
      g.update(1 / 60);
      if (t > 1 && H.sees) out.found++;
    }
    out.lost = t;
    chase();
    g.combat.give('rifle', 300);
    g.combat.select('rifle');
    const money = g.money;
    const held = g.input.held;
    g.input.held = (n) => n === 'aimHold' || n === 'attack' || held.call(g.input, n);
    t = 0;
    for (; t < 40 && H.state !== 'wreck'; t += 1 / 60) {
      // (It circles high up: the player keeps looking at it, roughly.)
      const eye = g.camera.position;
      g.camRig.yaw = g.camRig.aimYaw = Math.atan2(H.x - eye.x, H.z - eye.z) + Math.sin(t * 2.3) * 0.05;
      g.camRig.aimPitch = Math.atan2(H.y - eye.y, Math.hypot(H.x - eye.x, H.z - eye.z)) + Math.sin(t * 1.7) * 0.05;
      only();
      g.update(1 / 60);
    }
    g.input.held = held;
    out.down = t;
    out.state = H.state;
    out.paid = g.money - money;
    P.reset();
    g.godMode = god;
    g.chaos.wait = calm;
    return out;
  });
  check('six stars: the police helicopter finds the player', sky.came < 25 && sky.stars === 6 && sky.hud === 6, JSON.stringify(sky));
  check('the helicopter loses a player who hides under a roof', sky.lost < 70 && sky.found === 0, `${sky.lost.toFixed(0)} s`);
  check('the helicopter can be shot down and pays', sky.state === 'wreck' && sky.paid > 0, `${sky.down.toFixed(1)} s, +${sky.paid}`);

  // The bulletproof vest: takes most of a bullet, is worn, bought, saved, and gone when used up.
  const vest = await game(() => {
    const g = __game;
    const p = g.player;
    const out = {};
    const shot = () => {
      p.health = 100;
      p.hurt(20, 'gun');
      return 100 - p.health;
    };
    p.setArmor(0);
    out.bare = shot();
    g.money = 100000;
    g.combat.onMenuAct('armsvest');
    out.armor = p.armor;
    out.price = 100000 - g.money;
    out.worn = p.ch.mesh.userData.hero ? !!p.ch.mesh.userData.vest?.visible : 'plain';
    out.dressed = shot();
    out.left = p.armor;
    out.saved = g.combat.serialize().armor;
    g.update(1 / 60);
    out.bar = document.querySelector('.bar-vest').classList.contains('show');
    for (let i = 0; i < 12; i++) shot();
    out.gone = p.armor === 0 && !p.ch.mesh.userData.vest?.visible;
    g.combat.load({ arsenal: g.combat.serialize().arsenal });
    out.old = p.armor;
    p.health = 100;
    return out;
  });
  check('the vest stops bullets, wears out and is saved', vest.bare === 20 && vest.armor === 100 && vest.price > 0 && vest.worn && vest.dressed < 5 && vest.saved === Math.round(vest.left) && vest.bar && vest.gone && vest.old === 0, JSON.stringify(vest));

  // Sound: after an interruption (a call, another app) it comes back by itself.
  const sound = await game(async () => {
    const a = __game.audio;
    if (!a.ctx) return { none: true };
    await a.ctx.suspend();
    const off = a.ctx.state;
    for (let i = 0; i < 60 && a.ctx.state !== 'running'; i++) await new Promise((r) => setTimeout(r, 100));
    return { off, on: a.ctx.state };
  });
  check('sound wakes up after an interruption', sound.on === 'running', JSON.stringify(sound));

  // Radio: old saves keep "off", the Iranian stations play.
  const radio = await game(async () => {
    const a = __game.audio;
    a.load({ radio: 3 });
    const off = a.serialize().station;
    a.load({ radio: 1 });
    const kept = a.serialize().station;
    const played = [];
    for (const id of ['sonnati', 'shad', 'neon', 'chill']) {
      a.load({ station: id });
      // Two pieces of music get ready in the background, one right after the other, and are not silent.
      let ok = false;
      for (let i = 0; a.radio && i < 250 && !ok; i++) {
        a.radio.update(true, 0.1);
        const [p, q] = a.radio.queue;
        ok = !!q && Math.abs(q.at - p.end + 2.7) < 0.02 && /* (the echo rings on for 2.7 s) */ q.src.buffer.getChannelData(0).some((v) => Math.abs(v) > 0.02);
        await new Promise((r) => setTimeout(r, 100));
      }
      played.push(a.serialize().station + (ok ? '' : ' silent'));
    }
    a.load({ station: 'sonnati' });
    for (const n of ['vendor', 'talk']) a.play(n, __game.player.x, __game.player.z);
    return { off, kept, played };
  });
  check('radio: four stations play, old saves understood', radio.off === 'off' && radio.kept === 'off' && radio.played.join() === 'sonnati,shad,neon,chill', JSON.stringify(radio));

  const range = await game(() => {
    const g = __game;
    const C = g.combat;
    const run = (n) => {
      for (let i = 0; i < n; i++) g.update(1 / 60);
    };
    if (g.state === 'paused') g.resume();
    g.missions.active?.fail('missionAbort');
    run(10);
    const key = 'neoncoast.save.v1';
    const now = () => JSON.stringify([C.serialize().arsenal, g.money, g.player.armor]);
    const before = now();
    g.range.enter();
    run(30);
    const saved = localStorage.getItem(key);
    const guns = [...C.owned].filter((id) => id !== 'fist');
    const hits = {};
    for (const id of guns) {
      if (id === 'rpg') continue; // (its rocket: below)
      C.select(id);
      hits[id] = g.range.dummies.map((d) => {
        g.range.raise(d, true);
        g.range.last = null;
        for (let i = 0; i < 6 && !g.range.last; i++) {
          C.fire(g.player.ch, C.weapon, d.ch.x, d.ch.y + 1.1, d.ch.z, { byPlayer: true, spreadMul: 0.05 });
          run(1);
        }
        return g.range.last ? g.range.last.d : 0;
      });
    }
    // A rocket: smoke behind it, the farthest dummy thrown over, a car beside it wrecked.
    C.select('rpg');
    const D4 = g.range.dummies[3];
    g.range.raise(D4, true);
    const wreck = g.vehicles.spawn('nasim', D4.ch.x + 2.5, D4.ch.z, 0);
    const near = wreck.health;
    C.fire(g.player.ch, C.weapon, D4.ch.x, D4.ch.y + 1.1, D4.ch.z, { byPlayer: true, spreadMul: 0 });
    const rocket = { flying: C.rockets.list.length, took: 0 };
    while (C.rockets.list.length && rocket.took < 240) {
      run(1);
      rocket.took++;
    }
    rocket.fell = D4.state;
    rocket.dent = near - wreck.health;
    g.vehicles.remove?.(wreck);
    // (The rockets threw them over: they stand still again before their parts are aimed at.)
    for (const d of g.range.dummies) g.range.raise(d, true);
    run(40);
    // Every part of the body by its own number; a head from afar with the weakest gun.
    const parts = {};
    C.select('rifle');
    const D1 = g.range.dummies[1];
    const at = (zone, side, id = 'rifle', d = D1) => {
      C.select(id);
      g.range.raise(d, true);
      run(3);
      g.range.last = null;
      const q = C.bodyPoint(d.ch, zone, side);
      C.fire(g.player.ch, C.weapon, q.x, q.y, q.z, { byPlayer: true, spreadMul: 0 });
      const hurt = [d.ch.legT > 0, d.ch.armT > 0].map(Number).join('');
      run(1);
      return g.range.last ? `${g.range.last.zone}${g.range.last.d}${hurt}${d.state === 'dead' ? '!' : ''}` : '-';
    };
    for (const [zone, side] of [['chest', 0], ['belly', 0], ['leg', 1], ['arm', -1]]) parts[zone] = at(zone, side);
    parts.head = at('head', 0, 'pistol', g.range.dummies[3]);
    // Behind a low wall: the legs are safe, the chest is not. Behind a tall one: nothing gets through.
    const cover = [];
    const [px, pz] = [g.player.ch.x, g.player.ch.z];
    for (const [x, z, zone, side] of [[-1017.6, 188, 'leg', 1], [-1017.6, 188, 'chest', 0], [-1023.2, 200.5, 'chest', 0]]) {
      D1.x = x;
      D1.z = z - 1.2;
      g.player.ch.teleport(x, z + 5, Math.PI);
      run(40);
      cover.push(at(zone, side));
    }
    [D1.x, D1.z] = [-1018.6, 197];
    g.player.ch.teleport(px, pz, Math.PI);
    g.range.raise(D1, true);
    // The hands stay on every gun while it is drawn, aimed, run with, fired and loaded, and
    // no stock is in the body; the guns not in use are not seen.
    const hold = {};
    const ch = g.player.ch;
    const steady = (n, fn) => {
      for (let i = 0; i < n; i++) {
        fn?.();
        run(1);
        const e = ch.anim.gun.err;
        hold.deep = Math.max(hold.deep, ch.anim.gun.inside());
        if (!(Math.max(e[0], e[1]) <= hold.off)) hold.off = Math.max(e[0], e[1]) || 0;
      }
    };
    hold.off = 0;
    hold.worn = 0;
    hold.deep = 0;
    for (const id of guns) {
      C.select(id);
      hold.worn = Math.max(hold.worn, ch.worn.list.filter((w) => w.obj.visible).length);
      run(40);
      C.aimToggle = true;
      steady(30);
      C.clip[id] = 0;
      C.startReload();
      steady(Math.ceil(C.reloadLen * 60) + 5);
      if (C.clip[id] !== C.weapon.clip) hold.short = id;
      C.aimToggle = false;
      steady(20);
      if (!ch.anim.bones.every((b) => Number.isFinite(b.quaternion.w))) hold.nan = id;
    }
    // Two shells in, then the trigger: the rest can wait.
    C.select('shotgun');
    C.clip.shotgun = 0;
    C.reloadT = 0;
    C.startReload();
    run(80);
    hold.shells = C.clip.shotgun;
    C.reloadT = 0;
    const d = g.range.dummies[0];
    g.range.raise(d, true);
    C.damage(d.actor, 500, 0, -1, true, 'bullet');
    run(2);
    const fell = d.state;
    run(150);
    const up = d.state;
    // Crouching and cover, with the buttons.
    const H = g.player.hide;
    const P = g.player.ch;
    const tap = (a) => {
      g.input.press(a);
      run(1);
      g.input.release(a);
    };
    const show = (k) => {
      g.updateContext(1);
      return getComputedStyle(document.querySelector(`.tb-${k}`)).display !== 'none';
    };
    const hide = {};
    C.select('rifle');
    C.clip.rifle = 30;
    P.teleport(-1020.2, 213, Math.PI);
    g.camRig.yaw = Math.PI;
    run(30);
    hide.button = [show('cover')];
    const eye = g.camera.position.y;
    tap('crouch');
    run(60);
    hide.low = [P.height, +(eye - g.camera.position.y).toFixed(2), +P.animState.crouch.toFixed(2)];
    tap('crouch');
    run(40);
    hide.up = P.height;
    P.teleport(-1022.9, 212.2, Math.PI);
    run(20);
    hide.button.push(show('cover'));
    tap('cover');
    run(60);
    const head = () => C.bodyPoint(P, 'head').y - P.y;
    hide.on = [!!H.on, H.on?.tall, head() < 1.05];
    C.aimToggle = true;
    run(60);
    hide.over = [H.on?.mode, H.ready, head() > 1.2];
    C.aimToggle = false;
    run(60);
    hide.back = head() < 1.05;
    const n = C.clip.rifle;
    g.input.press('attack');
    run(40);
    g.input.release('attack');
    hide.blind = [n - C.clip.rifle > 1, head() < 1.1, Math.max(...P.anim.gun.err) < 0.03];
    P.teleport(-1017.8, 212.2, Math.PI);
    H.leave();
    run(20);
    tap('cover');
    run(60);
    C.aimToggle = true;
    run(60);
    hide.side = [H.on?.tall, H.on?.mode, Math.abs(P.x + 1017.6) > 0.6];
    C.aimToggle = false;
    run(50);
    tap('jump');
    run(20);
    hide.free = !H.on;
    // A car: its door stops a bullet, its windows break.
    const car = g.vehicles.spawn('sable', -1019.2, 192, Math.PI / 2);
    run(5);
    const ray = (y) => C.trace(car.x, car.y + y, 200, 0, 0, -1, 40, P);
    hide.door = ray(0.6).vehicle === car;
    hide.window = [ray(1.1).vehicle === null, C.glass.length];
    C.shatter(99, 0, -1);
    hide.panes = car.panes;
    g.vehicles.remove(car);
    // None of the buttons on foot lies on another one.
    g.touch.setContext({ canEnter: true, canAct: true, canCover: true });
    const rects = [...document.querySelectorAll('.foot-only .tb')].map((b) => [b.className, b.getBoundingClientRect()]).filter(([, r]) => r.width);
    hide.clash = [];
    rects.forEach(([a, r], i) => rects.slice(i + 1).forEach(([b, q]) => {
      if (Math.hypot(r.x + r.width / 2 - q.x - q.width / 2, r.y + r.height / 2 - q.y - q.height / 2) < (r.width + q.width) / 2) hide.clash.push(`${a}/${b}`);
    }));
    hide.shown = rects.length;
    g.updateContext(1);
    // The fire button: a tap shoots, sliding aims and shoots, and lets go of both. Reload, marks, sights.
    const ui = {};
    const el = document.querySelector('.touch');
    const pt = (sel, type, x, y, id) => document.querySelector(sel).dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    const lang = [g.settings.get('aimAssist'), g.settings.get('vibration')];
    g.settings.set('vibration', false);
    P.teleport(-1020.2, 213, Math.PI);
    g.camRig.yaw = Math.PI;
    C.select('rifle');
    C.reloadT = 0;
    C.clip.rifle = 30;
    run(60);
    pt('.tb-fire', 'pointerdown', 700, 300, 71);
    run(12);
    ui.tap = [30 - C.clip.rifle > 0, C.aiming];
    // (Whichever way the screen is turned: some way along both axes.)
    const yaw0 = g.camRig.yaw;
    for (let i = 1; i <= 20; i++) {
      pt('.tb-fire', 'pointermove', 700 - i * 4, 300 - i * 2, 71);
      run(1);
    }
    const left = C.clip.rifle;
    run(20);
    ui.slide = [C.aiming, left - C.clip.rifle > 0, Math.abs(g.camRig.yaw - yaw0) > 0.05];
    pt('.tb-fire', 'pointerup', 600, 250, 71);
    run(60);
    const rest = C.clip.rifle;
    run(20);
    ui.off = [C.aiming, g.input.held('attack') || g.input.held('aimDrag'), rest === C.clip.rifle];
    ui.mag = [el.dataset.mag];
    pt('.tb-reload', 'pointerdown', 0, 0, 72);
    run(1);
    pt('.tb-reload', 'pointerup', 0, 0, 72);
    run(1);
    ui.mag.push(el.dataset.mag);
    run(Math.ceil(C.reloadLen * 60) + 5);
    ui.mag.push(el.dataset.mag, C.clip.rifle);
    // Help towards the chest, only when switched on.
    const D = g.range.dummies[1];
    const beside = (zone, metres) => {
      for (let i = 0; i < 4; i++) {
        const q = C.bodyPoint(D.ch, zone);
        const o = g.camera.position;
        const d = Math.hypot(q.x - o.x, q.z - o.z);
        g.camRig.aimYaw = Math.atan2(q.x - o.x, q.z - o.z) + metres / d;
        g.camRig.aimPitch = Math.atan2(q.y - o.y, d);
        run(1);
      }
      return g.camRig.aimYaw;
    };
    ui.help = [true, false].map((on) => {
      g.settings.set('aimAssist', on);
      g.range.raise(D, true);
      C.aimToggle = true;
      run(60);
      const was = beside('chest', 0.4);
      run(60);
      return +Math.abs(g.camRig.aimYaw - was).toFixed(4);
    });
    // The marks: a hit, a kill, a head.
    const mark = (zone, health) => {
      g.range.raise(D, true);
      run(40);
      D.health = health;
      beside(zone, 0);
      const n = C.mark.n;
      C.clip.rifle = 30;
      const q = C.bodyPoint(D.ch, zone);
      C.fire(P, C.weapon, q.x, q.y, q.z, { byPlayer: true, spreadMul: 0 });
      g.hud.updateAim(C.aimHud());
      const m = document.querySelector('.hitmark');
      return `${C.mark.n > n && m.classList.contains('show') ? m.dataset.k : '-'}`;
    };
    ui.marks = [mark('chest', 100), mark('chest', 5), mark('head', 100)];
    // The sights are as wide as the cone.
    const wide = (id) => {
      C.select(id);
      run(60);
      for (let i = 0; i < 30; i++) g.hud.updateAim(C.aimHud());
      return parseFloat(document.querySelector('.reticle').style.getPropertyValue('--spread'));
    };
    ui.sights = ['pistol', 'smg', 'shotgun'].map(wide);
    g.player.crouched = true;
    ui.sights.push(wide('shotgun'));
    g.player.crouched = false;
    C.aimToggle = false;
    run(40);
    g.settings.set('aimAssist', lang[0]);
    g.settings.set('vibration', lang[1]);
    g.range.openView();
    const look = document.querySelector('.rg-view b')?.textContent;
    g.range.onMenuAct('rangeback');
    g.save.saveNow('test');
    const kept = localStorage.getItem(key) === saved;
    const wanted = g.wanted;
    g.range.leave();
    run(30);
    // A save from before v1.24, with the M4.
    const arsenal = { owned: ['fist', 'pistol', 'm4'], ammo: { pistol: 20, m4: 55 }, clip: { pistol: 12, m4: 30 }, cur: 'm4' };
    const here = C.serialize();
    const after = now();
    C.load({ arsenal, armor: 0 });
    const old = [C.cur, C.ammo.rifle, C.clip.rifle, C.ammo.pistol].join();
    C.load(here);
    return { before, after, parts, cover, rocket, hide, ui, guns: guns.length, hits, fell, up, look, hold, kept, wanted, on: g.range.on, saving: g.save.enabled, view: !!g.engine.view, old };
  });
  check('shooting range: the guns reach the dummies, which get up again', range.guns === 8 && Object.values(range.hits).every((h) => h[0] > 0 && h[1] > 0) && range.hits.sniper[3] > 0 && range.fell === 'dead' && range.up === 'up' && !!range.look, JSON.stringify(range.hits));
  check('damage: chest, belly, leg and arm count by their own share, a head shot kills at 60 m, wounds follow', Object.values(range.parts).join() === 'chest3000,belly2600,leg1810,arm1701,head10000!', JSON.stringify(range.parts));
  check('bullets do not pass through covers, low or tall', range.cover[0] === '-' && range.cover[1].startsWith('chest') && range.cover[2] === '-', JSON.stringify(range.cover));
  const { hide } = range;
  check('crouching: lower body and camera, up again', hide.low[0] < 1.3 && hide.low[1] > 0.35 && hide.low[2] > 0.95 && hide.up === 1.8, JSON.stringify(hide.low));
  check('cover: the button appears by a wall; hidden, up to shoot, back down, blind fire, round an end', hide.button.join() === 'false,true' && hide.on.join() === 'true,false,true' && hide.over.join() === 'over,true,true' && hide.back && hide.blind.join() === 'true,true,true' && hide.side.join() === 'true,side,true' && hide.free, JSON.stringify(hide));
  check('cars: the door stops bullets, the windows break', hide.door && hide.window.join() === 'true,2' && hide.panes > 0, JSON.stringify([hide.door, hide.window, hide.panes]));
  check('no two buttons on foot overlap', hide.shown >= 8 && !hide.clash.length, `${hide.shown}: ${hide.clash.join(' ')}`);
  const { ui } = range;
  check('fire button: a tap shoots, sliding aims as well, letting go ends both', ui.tap.join() === 'true,false' && ui.slide.join() === 'true,true,true' && ui.off.join() === 'false,false,true', JSON.stringify(ui));
  check('reload button: there when the magazine is not full, and loads', ui.mag.join() === 'some,loading,full,30', ui.mag.join());
  check('aim assist: draws towards the chest, and not when switched off', ui.help[0] > 0.012 && ui.help[1] < 0.003, ui.help.join());
  check('hit marks: hit, kill and head shot differ', ui.marks.join() === 'hit,kill,head', ui.marks.join());
  check('the sights open and close with the cone of the gun', ui.sights[0] < ui.sights[1] && ui.sights[1] < ui.sights[2] && ui.sights[3] < ui.sights[2] * 0.75, ui.sights.join());
  check('a rocket flies, throws people over and wrecks what is near', range.rocket.flying === 1 && range.rocket.took > 20 && range.rocket.took < 200 && range.rocket.fell === 'dead' && range.rocket.dent > 200, JSON.stringify(range.rocket));
  check('both hands stay on every gun, no stock is in the body, the others are out of sight, shells go in one by one', range.hold.off < 0.032 && range.hold.worn === 0 && range.hold.deep < 0.03 && !range.hold.short && !range.hold.nan && range.hold.shells >= 1 && range.hold.shells < 6, JSON.stringify(range.hold));
  check('shooting range: nothing done there is kept', range.before === range.after && range.kept && !range.wanted && !range.on && range.saving && !range.view, JSON.stringify([range.before, range.after, range.kept, range.wanted, range.saving]));
  check('old saves: the M4 is now the rifle, with its ammunition', range.old === 'rifle,55,30,20', range.old);

  // Software rendering is slow, so the guard has to give things up: the finest effects first, then
  // some of the resolution. (Seen from a fresh start: when nothing helps it takes all of it back.)
  await game(() => {
    const e = __game.engine;
    e.resetPace();
    window.paced = { scale: 1, shed: 0 };
    const was = e.adapt;
    e.adapt = function (dt) {
      was.call(e, dt);
      paced.scale = Math.min(paced.scale, e.dynScale);
      paced.shed = Math.max(paced.shed, e.settings.shed);
      if (paced.scale < 1) e.adapt = was;
    };
  });
  await waitFor(() => paced.scale < 1, 45000, 'a lower resolution');
  const dyn = await game(() => paced);
  check('adaptive resolution reacts to a low frame rate', dyn.scale < 1 && dyn.shed > 0, JSON.stringify(dyn));

  // (After the check above: choosing a level starts again from full resolution.)
  // ---- effects of shooting: made of what is there, from pools of a fixed size
  const fxs = await game(() => {
    const g = __game;
    const C = g.combat;
    const p = g.player.ch;
    const I = C.impacts;
    const mats = {};
    const shoot = (ox, oy, oz, tx, ty, tz) => {
      const l = Math.hypot(tx - ox, ty - oy, tz - oz);
      const d = [(tx - ox) / l, (ty - oy) / l, (tz - oz) / l];
      return I.land(C.trace(ox, oy, oz, ...d, 60, p), ox, oy, oz, ...d, true, 5);
    };
    I.clear();
    // The street, a car, and the walls round about.
    const down = shoot(p.x, p.y + 1.4, p.z, p.x + 1.5, p.y - 0.2, p.z + 1.5);
    mats.ground = down?.mat;
    // (A car with nothing between it and the place the shot comes from, 5 m to one side. One that is far
    // away is not drawn and has nothing to leave a mark on, so it is shown for the shot.)
    const open = (o, s) => {
      const [sx, sz] = [Math.cos(o.h) * s, -Math.sin(o.h) * s];
      const l = Math.hypot(5, 0.15);
      return C.trace(o.x + sx * 5, o.y + 0.7, o.z + sz * 5, (-sx * 5) / l, -0.15 / l, (-sz * 5) / l, 60, p).vehicle === o;
    };
    const cars = g.vehicles.list.filter((o) => o.active && !o.bike);
    const side = cars.some((o) => open(o, 1)) ? 1 : -1;
    const v = cars.find((o) => open(o, side));
    if (v) {
      const sx = Math.cos(v.h) * side;
      const sz = -Math.sin(v.h) * side;
      const cam = g.camera.position.clone();
      const [shown, near] = [v.root.visible, v.near];
      v.setVisible(true);
      v.setDetail(true);
      g.camera.position.set(v.x + sx * 5, 1.5, v.z + sz * 5);
      const h = shoot(v.x + sx * 5, v.y + 0.7, v.z + sz * 5, v.x, v.y + 0.55, v.z);
      mats.car = [h?.mat, !!h?.on];
      v.setDetail(near);
      v.setVisible(shown);
      g.camera.position.copy(cam);
    }
    const walls = new Set();
    for (const w of g.world.city.facades.grid.all.slice(0, 900)) {
      const ex = w.x1 - w.x0;
      const ez = w.z1 - w.z0;
      const l = Math.hypot(ex, ez);
      for (const u of [0.05, 0.3, 0.55]) {
        const y = w.y0 + (w.y1 - w.y0) * 0.4;
        const h = g.world.city.facades.hit(w.x0 + ex * u - (ez / l) * 2, y, w.z0 + ez * u + (ex / l) * 2, ez / l, 0, -ex / l, 2);
        if (h) walls.add(h.mat);
      }
    }
    mats.walls = [...walls].sort().join();
    // A storm of bullets: nothing new is made in the scene.
    const count = () => {
      let n = 0;
      g.scene.traverse(() => n++);
      return n;
    };
    const items = I.marks.items;
    const before = [count(), items.length, C.tracers.items.length, C.muzzle.items.length, g.engine.renderer.info.memory.geometries];
    for (let i = 0; i < 300; i++) {
      I.marks.add('metal', p.x, 0.1, p.z, { x: 0, y: 1, z: 0 }, 0.1);
      C.tracers.add(p.x, 1, p.z, p.x + 20, 1, p.z);
      C.muzzle.add('rifle', p.x, 1, p.z, 1, 0, 0);
    }
    const after = [count(), items.length, C.tracers.items.length, C.muzzle.items.length, g.engine.renderer.info.memory.geometries];
    const full = I.marks.live;
    I.marks.update(20);
    const kept = I.marks.live;
    I.marks.update(30);
    const gone = I.marks.live;
    C.tracers.clear();
    C.muzzle.clear();
    const S = g.settings;
    const was = S.get('quality');
    const levels = ['low', 'medium', 'high', 'ultra', 'auto'].map((q) => {
      S.set('quality', q);
      return [S.level, S.preset.traffic];
    });
    S.set('quality', was);
    return { mats, before, after, full, kept, gone, cap: I.marks.cap, levels, auto: S.autoLevel };
  });
  check('impacts know what they meet: ground, car and walls', ['asphalt', 'concrete', 'soil', 'sand', 'wood'].includes(fxs.mats.ground) && fxs.mats.car?.join() === 'metal,true' && fxs.mats.walls === 'concrete,glass,metal', JSON.stringify(fxs.mats));
  check('marks, tracers and flashes come from pools', fxs.before.join() === fxs.after.join() && fxs.full === fxs.cap, JSON.stringify([fxs.before, fxs.after, fxs.full, fxs.cap]));
  check('bullet marks fade away after a while', fxs.kept === fxs.cap && fxs.gone === 0, `${fxs.kept} ${fxs.gone}`);
  check('four graphics levels, and one chosen by the game', fxs.levels.map((l) => l[0]).join() === `low,medium,high,ultra,${fxs.auto}` && fxs.levels[0][1] < fxs.levels[2][1], JSON.stringify(fxs.levels));

  // Inside the car: a room with a seat and a dashboard; hands on the wheel and on the gear stick.
  const cabin = await game(() => {
    const g = __game;
    const p = g.player;
    const calm = g.chaos.wait;
    g.chaos.reset();
    g.chaos.wait = 1e9;
    g.traffic.reset();
    const density = g.traffic.density;
    g.traffic.density = 0;
    p.forceExitVehicle?.();
    p.spawn(...S.at(12 - S.len / 2, 1), 0);
    for (const o of [...g.vehicles.list]) if (Math.hypot(o.x - S.at(0, 0)[0], o.z - S.at(0, 0)[1]) < S.len / 2 + 20) g.vehicles.remove(o);
    const out = [];
    const held = g.input.held;
    for (const m of ['kohan', 'parcel']) {
      const v = g.vehicles.spawn(m, ...S.at(12 - S.len / 2, -8), S.h, {});
      const far = v.cabinMesh.visible;
      p.warpInto(v);
      const o = { m, far, hand: 0, off: 0, gears: 0, dial: 0 };
      const gear0 = v.gear;
      g.input.held = (n) => n === 'gas' || held.call(g.input, n);
      v.vx = 4 * S.dx;
      v.vz = 4 * S.dz;
      for (let i = 0; i < 420; i++) {
        g.update(1 / 60);
        o.hand = Math.max(o.hand, g.cabin.hand);
        o.gears = Math.max(o.gears, v.gear - gear0);
        const e = p.ch.anim.wheel?.err;
        if (i > 40 && e) o.off = Math.max(o.off, e[0], e[1]);
      }
      g.input.held = held;
      o.room = v.cabinMesh.visible;
      o.kmh = Math.round(v.speed * 3.6);
      o.live = g.cabin.car === v;
      p.forceExitVehicle?.();
      p.spawn(...S.at(12 - S.len / 2, 1), 0);
      g.update(1 / 60);
      o.left = g.cabin.car === null;
      out.push(o);
      g.vehicles.remove(v);
    }
    g.traffic.density = density;
    g.chaos.wait = calm;
    return out;
  });
  check('inside the car: the cabin, hands on the wheel and on the gear stick', cabin.every((c) => c.room && c.live && c.left && c.off < 0.03 && (!c.gears || c.hand > 0.9)) && cabin.some((c) => c.gears > 0), JSON.stringify(cabin));

  // The light of the night: every lamp, sign and headlight in one light map, none by day; a lamp that is broken goes dark.
  const lights = await game(async () => {
    const g = __game;
    const f = g.engine.field;
    const p = g.player;
    const hour = g.world.hours;
    const r = g.engine.renderer;
    // How much light the map holds at a place (its middle texel there).
    const at = (x, z) => {
      const T = f.target;
      const c = g.engine.field.mat.uniforms.uView.value;
      const u = Math.floor(((x - c.x) * c.z * 0.5 + 0.5) * T.width);
      const v = Math.floor(((z - c.y) * c.z * 0.5 + 0.5) * T.height);
      const b = new Uint16Array(4);
      r.readRenderTargetPixels(T, u, v, 1, 1, b);
      const h = (n) => (n >> 10 ? 2 ** ((n >> 10) - 15) * (1 + (n & 1023) / 1024) : 0);
      return h(b[0]) + h(b[1]) + h(b[2]);
    };
    p.spawn(...S.at(0, -6), 0);
    g.world.hours = 23;
    for (let i = 0; i < 30; i++) g.update(1 / 60);
    g.engine.render();
    const night = f.n;
    const range = f.range;
    const L = f.fixed.filter((l) => l.prop && !l.prop.broken).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    const on = at(L.x, L.z);
    L.prop.broken = true;
    g.engine.render();
    const off = at(L.x, L.z);
    L.prop.broken = false;
    g.world.hours = 12;
    for (let i = 0; i < 30; i++) g.update(1 / 60);
    g.engine.render();
    const day = g.world.mats.poolFrom.value;
    g.world.hours = hour;
    for (let i = 0; i < 5; i++) g.update(1 / 60);
    return { night, range, on: +on.toFixed(2), off: +off.toFixed(2), day };
  });
  check('the lights of the night light up what is round them, a broken lamp does not', lights.night > 10 && lights.range > 30 && lights.on > 1 && lights.off < lights.on * 0.6 && lights.day === 0, JSON.stringify(lights));

  // The recorded sounds: unpacked, cut up, and played in place of the recipes; without them the recipes stay.
  const sounds = await game(async () => {
    const a = __game.audio;
    const p = __game.player;
    for (let i = 0; i < 100 && !a.samples.takes.size; i++) await new Promise((ok) => setTimeout(ok, 100));
    if (a.ctx.state !== 'running') await Promise.race([a.ctx.resume(), new Promise((ok) => setTimeout(ok, 2000))]);
    const n = a.samples.played;
    const start = a.shots.size;
    a.play('door', p.x, p.z);
    a.play('step-grass', p.x, p.z);
    const shots = a.shots.size - start;
    const flat = [...a.samples.takes].filter(([, t]) => t.some((b) => !b.getChannelData(0).some((v) => Math.abs(v) > 0.02))).map(([k]) => k);
    const takes = a.samples.takes;
    a.samples.takes = new Map();
    let bare = true;
    try {
      a.play('door', p.x, p.z);
      a.play('step-grass', p.x, p.z);
      a.bird(0);
    } catch (e) {
      bare = String(e);
    }
    a.samples.takes = takes;
    return { state: a.ctx.state, names: takes.size, played: a.samples.played - n, shots, flat, bare };
  });
  check('recorded sounds: steps, doors, crashes, fire and birds, with the recipes behind them', sounds.names >= 15 && sounds.played === 2 && sounds.shots === 2 && !sounds.flat.length && sounds.bare === true, JSON.stringify(sounds));

  // The hero left alone: he blinks and does something now and then; a step breaks it off, a gun narrows his eyes.
  const alive = await game(() => {
    const ch = __game.player.ch;
    if (!ch.mesh.userData.hero) return { plain: true };
    const s = ch.animState;
    const held = __game.combat.cur;
    __game.combat.select('fist');
    const was = { mode: s.mode, speed: s.speed, aim: s.aim, gesture: s.gesture };
    const a = ch.anim;
    const step = (sec, fn) => {
      for (let t = 0; t < sec; t += 1 / 30) {
        a.update(1 / 30, s);
        fn?.();
      }
    };
    Object.assign(s, { mode: 'locomotion', speed: 0, aim: false, gesture: null });
    let blinks = 0;
    let shut = false;
    let did = 0;
    let busy = false;
    let bad = 0;
    step(60, () => {
      const lid = a.face.out[0] > 0.8;
      if (lid && !shut) blinks++;
      shut = lid;
      if (a.fidgetT !== null && !busy) did++;
      busy = a.fidgetT !== null;
      if (a.cur.some((v) => !Number.isFinite(v))) bad++;
    });
    s.speed = 2;
    step(1);
    const broken = a.fidgetT === null;
    s.speed = 0;
    s.aim = true;
    step(1);
    const squint = +a.face.out[1].toFixed(2);
    Object.assign(s, was);
    a.planned = false;
    const armed = !!a.weapon;
    __game.combat.select(held);
    return { blinks, did, broken, squint, bad, armed };
  });
  check('the hero is alive: he blinks, fidgets when left alone, narrows his eyes to aim', alive.plain || (alive.blinks >= 6 && !alive.armed && alive.did >= 2 && alive.broken && alive.squint > 0.4 && !alive.bad), JSON.stringify(alive));

  // The backpack and the phone, through their own buttons.
  await game(() => {
    const g = __game;
    if (g.missions.active) g.missions.active.fail('missionAbort');
    if (g.player.inVehicle) g.player.forceExitVehicle();
    g.player.spawn(...S.at(0, 1), 0);
    g.player.health = 40;
    g.pack.reset();
  });
  await sleep(300);
  await page.locator('.hb-pack').click();
  await page.waitForSelector('.pack-panel', { timeout: 5000 });
  await page.locator('.pack-panel [data-act="packpick"]').first().click();
  await page.locator('.pack-panel [data-act="packeat"]').click();
  const ate = await game(() => ({ health: Math.round(__game.player.health), left: __game.pack.bag.items.length }));
  check('the backpack opens from its button and food from it heals', ate.health > 40, JSON.stringify(ate));
  await game(() => __game.state !== 'playing' && __game.resume());
  await page.locator('.hb-phone').click();
  await page.waitForSelector('.phone', { timeout: 5000 });
  await page.locator('.phone [data-act="phoneapp"][data-id="courier"]').click();
  await page.screenshot({ path: join(shots, '30-phone.png') });
  await page.locator('.phone [data-act="phonetake"]').first().click();
  const gig = await game(() => ({ state: __game.state, gig: __game.missions.active?.gig, busy: __game.missions.busy }));
  check('an order taken on the phone starts at once', gig.state === 'playing' && gig.gig === 'courier' && gig.busy === false, JSON.stringify(gig));
  const paid = await game(() => {
    const g = __game;
    const m = g.missions.active;
    const cash = g.money;
    g.player.warpInto(m.ride);
    let n = 0;
    for (; n < 4000 && g.gigs.stats.courier.done < 1; n++) {
      const at = m.st?.stop || m.st?.stops?.[0].stop;
      if (at && Math.hypot(m.ride.x - at.x, m.ride.z - at.z) > 3) m.ride.place(at.x, at.z, at.h);
      g.update(1 / 60);
    }
    for (let i = 0; i < 400; i++) g.update(1 / 60);
    const r = { n, paid: g.money - cash, next: g.missions.active === m && m.index };
    m.fail('missionAbort');
    return r;
  });
  check('an order pays and the next one follows by itself', paid.paid > 0 && paid.next === 1, JSON.stringify(paid));

  const perf = await game(() => ({ calls: __game.engine.info.calls, tris: __game.engine.info.triangles, fps: __game.hud.fps, geo: __game.engine.renderer.info.memory.geometries, tex: __game.engine.renderer.info.memory.textures }));
  console.log('render stats', JSON.stringify(perf));
  check('no console errors', errors.length === 0, errors.slice(0, 5).join(' | '));
} catch (e) {
  console.error(e);
  check('test script ran to the end', false, String(e));
  await page.screenshot({ path: join(shots, 'error.png') }).catch(() => {});
} finally {
  await browser.close();
  server.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);

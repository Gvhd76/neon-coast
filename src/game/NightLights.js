import { LIGHTS as L } from '../config/tuning.js';
import { FIRES } from '../world/ForestPlaces.js';
import { forestHeight } from '../world/Wilds.js';
import { groundHeightAt } from '../world/CityLayout.js';

// What shines at night, handed to the light map (fx/LightField.js): the town's own lights once, and
// just before each picture whatever moves or flickers.

export class NightLights {
  constructor(game) {
    this.game = game;
    const f = game.engine.field;
    const w = game.world;
    const all = [];
    const lamp = L.lamp;
    const lamps = w.props.items.lamp || [];
    w.props.lampLights().forEach((l, i) => all.push({ x: l[0], z: l[2], h: l[1], r: lamp.reach, c: lamp.color, prop: lamps[i] }));
    for (const [x, y, z] of w.city.shopLights) all.push({ x, z, h: y, r: L.shop.reach, c: L.shop.color });
    for (const [x, y, z, size, r, g, b] of w.city.lightSpots) {
      const top = Math.max(r, g, b, 1e-3);
      const k = (L.sign.power * Math.min(1.4, 0.5 + size * 0.35)) / top;
      all.push({ x, z, h: y, r: L.sign.reach, c: [r * k, g * k, b * k] });
    }
    f.setFixed(all);
    game.engine.onLights = (field) => this.draw(field);
  }

  draw(f) {
    const g = this.game;
    const cam = g.camera.position;
    // Round the player (or the camera, in the menu), a little ahead of where one looks.
    const e = g.camera.matrixWorld.elements;
    const flat = Math.hypot(e[8], e[10]) || 1;
    const k = (f.size || 0) * 0.16;
    const home = g.home?.on ? g.home : null;
    if (!f.begin(cam.x - (e[8] / flat) * k, cam.z - (e[10] / flat) * k, g.world.night, home && ((l) => home.shuts(l.x, l.z)))) return void (g.world.mats.poolFrom.value = 0);
    g.world.mats.poolFrom.value = f.range * 0.62;
    home?.lamps(f);
    const t = g.world.time;
    for (const v of g.vehicles?.list || []) {
      if (v.burning) {
        const s = 0.8 + 0.2 * Math.sin(t * 13 + v.x) * Math.sin(t * 7.3);
        f.round(v.x, v.z, v.y + 1.4, L.fire.reach, L.fire.color[0] * s, L.fire.color[1] * s, L.fire.color[2] * s);
      }
      if (v.wrecked) continue;
      const sx = Math.sin(v.rh);
      const sz = Math.cos(v.rh);
      if (v.siren) {
        const red = Math.floor(t * 6) % 2;
        const p = L.siren.power;
        f.round(v.x, v.z, v.y + 1.8, L.siren.reach, red ? p : p * 0.05, p * 0.08, red ? p * 0.08 : p * 1.2);
      }
      if (!v.driver || !v.lightsOn || v.fallen) continue;
      const front = v.info.front;
      const h = L.head;
      const one = v.bike ? 0.7 : 1;
      f.cone(v.x + sx * front, v.z + sz * front, v.y + 0.7, sx, sz, h.reach * (v.bike ? 0.85 : 1), h.color[0] * one, h.color[1] * one, h.color[2] * one);
      const b = (v.brake > 0.1 && v.forward > 0.3 ? L.tail.brake : 1) * (v.bike ? 0.35 : 1);
      const c = L.tail.color;
      f.round(v.x - sx * (front + 0.4), v.z - sz * (front + 0.4), v.y + 0.7, L.tail.reach, c[0] * b, c[1] * b, c[2] * b);
    }
    FIRES.forEach((o, i) => {
      if (Math.abs(o.x - cam.x) > 110 || Math.abs(o.z - cam.z) > 110) return;
      const s = 0.85 + 0.1 * Math.sin(t * 9 + i) + 0.09 * Math.sin(t * 13.7);
      f.round(o.x, o.z, forestHeight(o.x, o.z) + 1, L.fire.reach, L.fire.color[0] * s, L.fire.color[1] * s, L.fire.color[2] * s);
    });
    const heli = g.police?.heli;
    if (heli?.active && heli.beam.visible) f.round(heli.lx, heli.lz, groundHeightAt(heli.lx, heli.lz) + 12, L.heli.reach, ...L.heli.color);
    f.end();
  }
}

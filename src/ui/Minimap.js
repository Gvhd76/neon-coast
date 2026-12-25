import { drawSymbol, spread } from './Symbols.js';
import { WORLD, WORLD_CENTER, STREET_PIECES, BLOCKS, PLOTS, EDGE, SHORE, LAKE_BOX, QUARTERS, plotPoint, inCity, FOREST } from '../world/CityLayout.js';
import { outskirts } from '../world/Outskirts.js';
import { GRID, forestHeight, forestRoadDistance, trackDistance, forestTrees, FOREST_ROAD, FOREST_TRACKS, LOOKOUT, HAUNTS, CLEARINGS } from '../world/Wilds.js';
import { PLACES, SHOPS } from '../config/names.js';
import { LANDMARKS } from '../world/Sites.js';
import { SQUARE, sqPoint } from '../world/SquareLayout.js';
import { Outline } from '../world/TownPlan.js';
import { obbCorners } from '../physics/Collision.js';

const PAD = 40; // metres of surroundings on the map image
const X0 = WORLD.x0 - PAD;
const Z0 = WORLD.z0 - PAD;
const PPM = 1.1; // pixels per metre in the base image
/** The map goes on east of the city: over the forest to the peaks. */
const EAST = 1130;
const W = Math.ceil((EAST - X0) * PPM);
const H = Math.ceil((WORLD.z1 - WORLD.z0 + PAD * 2) * PPM);
/** Width and height (metres) of what the full-screen map has to show, and its middle. */
const VIEW_EAST = 1010; // (behind it there are only peaks)
export const MAP_VIEW = { w: VIEW_EAST - WORLD.x0 + 8, h: WORLD.z1 - WORLD.z0 + 16, cx: (VIEW_EAST + WORLD.x0) / 2, cz: WORLD_CENTER.z };
/** Land west of the picture that wide screens show as well, kept small: one pixel per 8 m. */
const WEST = X0 - 640;

const SURF_COLORS = {
  water: '#2f84ad',
  sand: '#e9d6a3',
  wood: '#b0835a',
  grass: '#7dbb6a',
  concrete: '#cfcac0',
  asphalt: '#4b505a',
};

const OUTSIDE = '#b3a98c';
/** Neighbouring neighbourhoods get different ones of these, so that one sees where each ends. */
const TINTS = ['#ded3bd', '#e6cfb4', '#d3d9c0', '#d6cde0', '#cbdbe2', '#e6cbcb', '#e4ddb6'];
const LOTS = { park: '#8cc27c', lake: '#a9cd88', airport: '#c2c9d3', industry: '#c8c0b0' };
const ROAD_LINES = { highway: ['#f0b84a', 3.4], main: ['#f2e3b0', 1.8], minor: ['rgba(255, 255, 255, 0.3)', 0.8] };
const pxX = (x) => (x - X0) * PPM;
const pxZ = (z) => (z - Z0) * PPM;

/**
 * Pre-renders the city into one image, then draws a rotating, player-centred minimap and the
 * full-screen map from it. Blips (missions, services, police, waypoint, GPS route) are drawn
 * on top every frame.
 */
export class MapRenderer {
  constructor(physics) {
    this.base = document.createElement('canvas');
    this.base.width = W;
    this.base.height = H;
    const g = this.base.getContext('2d');
    g.fillStyle = OUTSIDE;
    g.fillRect(0, 0, W, H);
    paintWilds(g);
    this.west = landPicture(WEST, X0, 8);
    const shape = (pts, color) => {
      g.fillStyle = color;
      g.beginPath();
      pts.forEach(([x, z], i) => (i ? g.lineTo(pxX(x), pxZ(z)) : g.moveTo(pxX(x), pxZ(z))));
      g.closePath();
      g.fill();
    };
    shape(EDGE, SURF_COLORS.asphalt);
    const ids = QUARTERS.map((q) => q.id);
    for (const b of BLOCKS) {
      shape(b.pts, SURF_COLORS.concrete);
      for (const l of b.lots) shape(l, LOTS[b.zone] || TINTS[(ids.indexOf(b.quarter) * 3) % TINTS.length]);
    }
    shape(SHORE, SURF_COLORS.sand);
    const shore = new Outline(SHORE);
    shape(shore.S.slice(0, -1).map((k) => shore.at(k, 3.4)), SURF_COLORS.water);
    for (const p of PLOTS) {
      if (p.type !== 'park') continue;
      const { x0, x1, z0, z1 } = p.lot;
      shape([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((q) => plotPoint(p, ...q)), SURF_COLORS.grass);
    }
    // Middle lines, by the size of the street.
    g.lineCap = g.lineJoin = 'round';
    for (const type of ['minor', 'main', 'highway']) {
      [g.strokeStyle, g.lineWidth] = ROAD_LINES[type];
      g.beginPath();
      for (const p of STREET_PIECES) if (p.road.type === type) p.pts.forEach(([x, z], i) => (i ? g.lineTo(pxX(x), pxZ(z)) : g.moveTo(pxX(x), pxZ(z))));
      g.stroke();
    }
    g.strokeStyle = 'rgba(255, 214, 90, 0.55)';
    g.lineWidth = 1;
    // The Azadi square: smooth kerbs, the ring's middle lane and the water on the axis.
    const oval = (inset, width, color) => {
      g.save();
      g.lineWidth = width * PPM;
      g.strokeStyle = color;
      g.beginPath();
      g.ellipse(pxX(SQUARE.x), pxZ(SQUARE.z), (SQUARE.a - inset) * PPM, (SQUARE.b - inset) * PPM, 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    };
    oval(SQUARE.w + 2, 5, SURF_COLORS.concrete);
    oval(SQUARE.w / 2, SQUARE.w, SURF_COLORS.asphalt);
    g.beginPath();
    for (let i = 0; i <= 72; i++) {
      const [x, z] = sqPoint((i / 72) * Math.PI * 2, SQUARE.lanes[1]);
      if (i) g.lineTo(pxX(x), pxZ(z));
      else g.moveTo(pxX(x), pxZ(z));
    }
    g.stroke();
    g.fillStyle = SURF_COLORS.water;
    for (const s of [-74, 46]) g.fillRect(pxX(SQUARE.x + s), pxZ(SQUARE.z - 2.7), 28 * PPM, 5.4 * PPM);
    // Building footprints from the collision world.
    const c = new Float32Array(8);
    g.lineWidth = 0.8;
    for (const col of physics.grid.all) {
      if (col.tag !== 'building' || col.kind !== 0) continue;
      if (col.yMax - col.yMin < 2.5) continue;
      obbCorners(col, c);
      g.beginPath();
      g.moveTo(pxX(c[0]), pxZ(c[1]));
      for (let i = 2; i < 8; i += 2) g.lineTo(pxX(c[i]), pxZ(c[i + 1]));
      g.closePath();
      const tall = col.yMax > 30;
      g.fillStyle = tall ? 'rgba(120, 130, 150, 0.85)' : 'rgba(150, 150, 158, 0.6)';
      g.fill();
      g.strokeStyle = 'rgba(90, 96, 112, 0.7)';
      g.stroke();
    }
    // The tower, as a plan of its four legs.
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#2f8f9a';
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      g.beginPath();
      g.moveTo(pxX(SQUARE.x + sx * 20), pxZ(SQUARE.z + sz * 29));
      g.lineTo(pxX(SQUARE.x + sx * 8), pxZ(SQUARE.z + sz * 13));
      g.lineTo(pxX(SQUARE.x), pxZ(SQUARE.z));
      g.lineTo(pxX(SQUARE.x + sx * 14), pxZ(SQUARE.z + sz * 9));
      g.closePath();
      g.fill();
      g.stroke();
    }
    // A gold point where a well-known building stands.
    for (const l of LANDMARKS) {
      g.fillStyle = '#e0a21b';
      g.strokeStyle = '#ffffff';
      g.beginPath();
      g.arc(pxX(l.x), pxZ(l.z), 4 * PPM, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    // The names of the neighbourhoods. `from` = how far one has to zoom in to see one.
    this.labels = QUARTERS.map((q) => ({ x: q.x, z: q.id === 'square' ? SQUARE.z - SQUARE.b - 10 : q.z, text: q.name, rank: q.rank, from: [0, 0, 1, 2][q.rank] }));
    const add = (x, z, id, rank, from) => this.labels.push({ x, z, text: PLACES[id], rank, from });
    add((LAKE_BOX.x0 + LAKE_BOX.x1) / 2, (LAKE_BOX.z0 + LAKE_BOX.z1) / 2, 'lake', 2, 1);
    add(640, 60, 'forest', 1, 0);
    for (const l of LANDMARKS) this.labels.push({ x: l.x, z: l.z + 14, text: SHOPS[l.name], rank: l.rank + 1, from: l.rank, landmark: true });
    add(-1080, -545, 'mountains', 1, 0);
    add(LOOKOUT.x, LOOKOUT.z + 22, 'lookout', 2, 1);
    for (const h of HAUNTS) add(h.x, h.z + 14, h.id, 3, 2);
    CLEARINGS.forEach((c, i) => add(c.x, c.z + 16, ['spring', 'plane'][i], 3, 2));
    // Where names would cover each other the first in this list wins.
    this.labels.sort((a, b) => a.rank - b.rank);
  }

  /**
   * Draw a map view. view = { cx, cz, rot, scale (px per metre), w, h, round }
   * Returns a projector function world -> screen for the overlays.
   */
  drawBase(ctx, view) {
    const { cx, cz, rot, scale, w, h } = view;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(rot);
    ctx.scale(scale / PPM, scale / PPM);
    ctx.translate(-pxX(cx), -pxZ(cz));
    // Land goes on past the edge of the picture.
    ctx.fillStyle = OUTSIDE;
    ctx.fillRect(-1800, -1800, W + 3600, H + 3600);
    ctx.fillStyle = '#dfe3e6'; // snow
    ctx.fillRect(W - 2, pxZ(FOREST.z0), 1800, (FOREST.z1 - FOREST.z0) * PPM);
    ctx.imageSmoothingEnabled = true;
    if (cx - w / scale < X0) ctx.drawImage(this.west, pxX(WEST), 0, this.west.width * 8 * PPM + 2, this.west.height * 8 * PPM);
    ctx.drawImage(this.base, 0, 0);
    ctx.restore();
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    return (x, z) => {
      const dx = (x - cx) * scale;
      const dz = (z - cz) * scale;
      return { x: w / 2 + dx * cos - dz * sin, y: h / 2 + dx * sin + dz * cos };
    };
  }
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));

/** The land from x0 to x1, one pixel per `S` metres: shaded by a light from the north-west, snow on top. */
function landPicture(x0, x1, S) {
  const w = Math.ceil((x1 - x0) / S);
  const h = Math.ceil((WORLD.z1 - WORLD.z0 + PAD * 2) / S);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const k = c.getContext('2d');
  const img = k.createImageData(w, h);
  // Heights in the corners of the cells.
  const E = [];
  for (let j = 0; j <= h; j++) {
    for (let i = 0; i <= w; i++) {
      const [x, z] = [x0 + i * S, Z0 + j * S];
      if (x > GRID.x0 && x < GRID.x0 + GRID.nx * GRID.cell - 8 && Math.abs(z) < 384) E.push(forestHeight(x, z));
      else E.push(inCity(x, z) ? 0 : outskirts(x, z));
    }
  }
  const slope = 0.208 / S;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const o = i + j * (w + 1);
      const e = E[o];
      const light = Math.min(1.25, Math.max(0.55, 0.98 + (E[o + 1] - e + E[o + w + 1] - e) * slope));
      // Green in the east, dry steppe round the rest of the city.
      const dry = Math.max((Math.abs(Z0 + j * S) - 350) / 60, (620 - x0 - i * S) / 100, 0);
      let q = mix(mix([126, 168, 98], [98, 140, 82], e / 60), [179, 169, 140], x0 + i * S > GRID.x0 && Math.abs(Z0 + j * S) < 350 ? 0 : dry);
      q = mix(q, [156, 146, 126], (e - 85) / 60);
      q = mix(q, [238, 242, 246], (e - 200) / 60);
      const n = (i + j * w) * 4;
      for (let b = 0; b < 3; b++) img.data[n + b] = q[b] * light;
      img.data[n + 3] = 255;
    }
  }
  k.putImageData(img, 0, 0);
  return c;
}

function paintLand(g, x0, x1, S) {
  const c = landPicture(x0, x1, S);
  g.imageSmoothingEnabled = true;
  g.drawImage(c, pxX(x0), pxZ(Z0), c.width * S * PPM, c.height * S * PPM);
}

/** Land, forest and mountains round the city, trees, the road. */
function paintWilds(g) {
  paintLand(g, X0, FOREST.x0 + 8, 8);
  paintLand(g, FOREST.x0, EAST, 4);
  // Crowns, two tones, thinned out so that they read as trees and not as a texture.
  forestTrees().forEach((t, i) => {
    if (i % 2 || forestRoadDistance(t.x, t.z) < 10 || trackDistance(t.x, t.z) < 6) return;
    g.fillStyle = 'rgba(28, 58, 30, 0.35)';
    g.beginPath();
    g.arc(pxX(t.x + 1), pxZ(t.z + 1.4), 3.6 * PPM, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = t.kind ? '#3f6f45' : '#5d9350';
    g.beginPath();
    g.arc(pxX(t.x), pxZ(t.z), 3.2 * PPM, 0, Math.PI * 2);
    g.fill();
  });
  const path = (pts, width, color) => {
    g.strokeStyle = color;
    g.lineWidth = width * PPM;
    g.beginPath();
    pts.forEach(([x, z], i) => (i ? g.lineTo(pxX(x), pxZ(z)) : g.moveTo(pxX(x), pxZ(z))));
    g.stroke();
  };
  g.save();
  g.lineJoin = 'round';
  for (const t of FOREST_TRACKS) path(t, 4.5, '#c9a873');
  // From the wall on; the part before it is drawn with the city.
  const road = FOREST_ROAD.filter(([x]) => x > 506);
  path(road, 11, 'rgba(240, 236, 224, 0.85)');
  path(road, 8.4, SURF_COLORS.asphalt);
  path(road, 0.6, 'rgba(255, 214, 90, 0.55)');
  g.fillStyle = SURF_COLORS.asphalt;
  g.beginPath();
  g.arc(pxX(LOOKOUT.x), pxZ(LOOKOUT.z), LOOKOUT.r * PPM, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Plain shapes for things that move or are small (places and missions have symbols: Symbols.js). */
export function drawBlip(ctx, p, type, color, size = 7) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(10, 12, 24, 0.9)';
  ctx.fillStyle = color;
  if (type === 'circle') {
    ctx.beginPath();
    ctx.arc(0, 0, size, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (type === 'square') {
    ctx.fillRect(-size, -size, size * 2, size * 2);
    ctx.strokeRect(-size, -size, size * 2, size * 2);
  } else if (type === 'diamond') {
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-size * 0.8, -size * 0.8, size * 1.6, size * 1.6);
    ctx.strokeRect(-size * 0.8, -size * 0.8, size * 1.6, size * 1.6);
  } else if (type === 'heli') {
    // Seen from above, the rotor turning.
    ctx.rotate(performance.now() / 90);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = color;
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.moveTo(-size, 0);
      ctx.lineTo(size, 0);
      ctx.stroke();
      ctx.rotate(Math.PI / 2);
    }
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(10, 12, 24, 0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (type === 'dot') {
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.55, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'pin') {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-size * 0.8, -size * 1.4);
    ctx.arc(0, -size * 1.6, size * 0.85, Math.PI * 0.8, Math.PI * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function drawArrow(ctx, p, angle, size = 9, color = '#ffffff') {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.72, size * 0.8);
  ctx.lineTo(0, size * 0.38);
  ctx.lineTo(-size * 0.72, size * 0.8);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(10, 12, 24, 0.95)';
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawRoute(ctx, project, pts, color = '#b45cff', width = 4) {
  if (!pts || pts.length < 2) return;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  const p0 = project(pts[0].x, pts[0].z);
  ctx.moveTo(p0.x, p0.y);
  for (let i = 1; i < pts.length; i++) {
    const p = project(pts[i].x, pts[i].z);
    ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = 'rgba(10, 12, 24, 0.6)';
  ctx.lineWidth = width + 3;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

/** Half the width of a symbol on the minimap, in CSS pixels. */
const SYMBOL = 9.5;

/** Rotating minimap in the HUD corner. */
export class Minimap {
  constructor(canvas, mapRenderer) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.map = mapRenderer;
    this.size = 0;
    this.timer = 0;
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const s = Math.round(this.canvas.offsetWidth * dpr); // layout size: unaffected by the landscape turn
    if (s > 0 && s !== this.size) {
      this.size = s;
      this.canvas.width = this.canvas.height = s;
      this.dpr = dpr;
    }
  }

  /** state: { x, z, heading, camYaw, speed, blips: [{ x, z, edge, symbol, state } or { x, z, edge, type, color, size }], route, time } */
  draw(dt, state) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 1 / 30;
    if (!this.size) this.resize();
    const s = this.size;
    if (!s) return;
    const ctx = this.ctx;
    const dpr = this.dpr;
    ctx.clearRect(0, 0, s, s);
    ctx.save();
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s / 2 - 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = OUTSIDE;
    ctx.fillRect(0, 0, s, s);
    // Zoom out with speed.
    const scale = (1.25 - Math.min(0.55, state.speed * 0.012)) * dpr;
    // Rotate so the camera's forward direction points up.
    const rot = -Math.PI / 2 - Math.atan2(Math.cos(state.camYaw), Math.sin(state.camYaw));
    const project = this.map.drawBase(ctx, { cx: state.x, cz: state.z, rot, scale, w: s, h: s });
    if (state.route) drawRoute(ctx, project, state.route, '#c06bff', 3.2 * dpr);
    const R = s / 2 - 9 * dpr;
    // Symbols first gathered, then moved apart where they would cover each other, then drawn on top.
    const marks = [];
    for (const b of state.blips) {
      let p = project(b.x, b.z);
      const dx = p.x - s / 2;
      const dy = p.y - s / 2;
      const d = Math.hypot(dx, dy);
      if (d > R) {
        if (!b.edge) continue;
        p = { x: s / 2 + (dx / d) * R, y: s / 2 + (dy / d) * R };
      }
      if (b.symbol) marks.push({ b, p });
      else drawBlip(ctx, p, b.type, b.color, (b.size || 6) * dpr);
    }
    const at = spread(marks.map((m) => m.p), 2 * SYMBOL * dpr);
    marks.forEach(({ b }, i) => drawSymbol(ctx, at[i], b.symbol, b.state || 'ready', (b.size || SYMBOL) * dpr, state.time));
    // North marker.
    const n = project(state.x, state.z - 1000);
    const ndx = n.x - s / 2;
    const ndy = n.y - s / 2;
    const nd = Math.hypot(ndx, ndy) || 1;
    const np = { x: s / 2 + (ndx / nd) * (s / 2 - 9 * dpr), y: s / 2 + (ndy / nd) * (s / 2 - 9 * dpr) };
    ctx.restore();
    ctx.save();
    ctx.fillStyle = 'rgba(10,12,24,0.85)';
    ctx.beginPath();
    ctx.arc(np.x, np.y, 7.5 * dpr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${11 * dpr}px Vazirmatn, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ش', np.x, np.y + 0.5);
    ctx.restore();
    // Player arrow.
    const pa = rot + Math.atan2(Math.cos(state.heading), Math.sin(state.heading)) + Math.PI / 2;
    drawArrow(ctx, { x: s / 2, y: s / 2 }, pa, 8 * dpr, '#ffffff');
  }
}

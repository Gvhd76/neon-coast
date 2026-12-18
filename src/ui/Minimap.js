import { surfaceAt, WORLD_HALF, V_ROADS, H_ROADS, BLOCKS, ROUNDABOUTS, BRIDGES, CANAL, districtAt, isStreet } from '../world/CityLayout.js';
import { obbCorners } from '../physics/Collision.js';

const EXT = 250; // map image covers [-EXT, EXT] in x and z
const PPM = 2; // pixels per metre in the base image
const SIZE = EXT * 2 * PPM;

const SURF_COLORS = {
  water: '#2f84ad',
  sand: '#e9d6a3',
  wood: '#b0835a',
  grass: '#7dbb6a',
  concrete: '#cfcac0',
  asphalt: '#4b505a',
};

const toPx = (v) => (v + EXT) * PPM;

/**
 * Pre-renders the city into one image, then draws a rotating, player-centred minimap and the
 * full-screen map from it. Blips (missions, services, police, waypoint, GPS route) are drawn
 * on top every frame.
 */
export class MapRenderer {
  constructor(physics) {
    this.base = document.createElement('canvas');
    this.base.width = this.base.height = SIZE;
    const g = this.base.getContext('2d');
    // Ground surfaces (2 m cells).
    const cell = 2;
    for (let z = -EXT; z < EXT; z += cell) {
      for (let x = -EXT; x < EXT; x += cell) {
        const out = Math.abs(x) > WORLD_HALF + 4 || Math.abs(z) > WORLD_HALF + 4;
        let s = surfaceAt(x + 1, z + 1);
        if (out && s !== 'water') s = 'outside';
        g.fillStyle = s === 'outside' ? '#8f9a86' : SURF_COLORS[s];
        g.fillRect(toPx(x), toPx(z), cell * PPM + 0.5, cell * PPM + 0.5);
      }
    }
    // Road centre lines.
    g.strokeStyle = 'rgba(255, 214, 90, 0.55)';
    g.lineWidth = 1;
    for (const r of V_ROADS) {
      g.beginPath();
      g.moveTo(toPx(r.x), toPx(-166));
      g.lineTo(toPx(r.x), toPx(166));
      g.stroke();
    }
    for (const r of H_ROADS) {
      if (!isStreet(r)) continue;
      g.beginPath();
      g.moveTo(toPx(-108), toPx(r.z));
      g.lineTo(toPx(166), toPx(r.z));
      g.stroke();
    }
    // Roundabouts: the ring's centre line over the straight ones, and the island.
    for (const o of ROUNDABOUTS) {
      g.fillStyle = SURF_COLORS.asphalt;
      g.beginPath();
      g.arc(toPx(o.x), toPx(o.z), o.r * PPM, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(toPx(o.x), toPx(o.z), (o.island + o.r) * 0.5 * PPM, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = SURF_COLORS.grass;
      g.beginPath();
      g.arc(toPx(o.x), toPx(o.z), o.island * PPM, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ff3c8e';
      g.beginPath();
      g.arc(toPx(o.x), toPx(o.z), 2.4 * PPM, 0, Math.PI * 2);
      g.fill();
    }
    // Bridge parapets over the canal.
    g.fillStyle = '#e9e2d6';
    for (const b of BRIDGES) {
      for (const x of [b.x0, b.x1 - 0.8]) g.fillRect(toPx(x), toPx(CANAL.z - CANAL.half), 0.8 * PPM + 0.5, CANAL.half * 2 * PPM);
    }
    // Building footprints from the collision world.
    const c = new Float32Array(8);
    g.lineWidth = 1.5;
    for (const col of physics.grid.all) {
      if (col.tag !== 'building' || col.kind !== 0) continue;
      if (col.yMax - col.yMin < 2.5) continue;
      obbCorners(col, c);
      g.beginPath();
      g.moveTo(toPx(c[0]), toPx(c[1]));
      for (let i = 2; i < 8; i += 2) g.lineTo(toPx(c[i]), toPx(c[i + 1]));
      g.closePath();
      const tall = col.yMax > 30;
      g.fillStyle = tall ? '#8792a3' : '#a5adb9';
      g.fill();
      g.strokeStyle = '#6c7584';
      g.stroke();
    }
    this.labels = [];
    for (const b of BLOCKS) this.labels.push({ x: b.cx, z: b.cz, text: districtAt(b.cx, b.cz) });
    for (const o of ROUNDABOUTS) this.labels.push({ x: o.x, z: o.z - o.r - 6, text: o.name });
    this.labels.push({ x: 60, z: CANAL.z, text: 'Neon Canal' });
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
    ctx.translate(-toPx(cx), -toPx(cz));
    ctx.imageSmoothingEnabled = true;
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

/** Icon shapes for blips. */
export function drawBlip(ctx, p, type, color, size = 7, label = '') {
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
  if (label) {
    ctx.fillStyle = '#0b0d18';
    ctx.font = `bold ${Math.round(size * 1.25)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, type === 'pin' ? -size * 1.6 : 0.5);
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

  /** state: { x, z, heading, camYaw, speed, blips: [{x,z,type,color,label,edge}], route } */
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
    ctx.fillStyle = '#2f84ad';
    ctx.fillRect(0, 0, s, s);
    // Zoom out with speed.
    const scale = (1.25 - Math.min(0.55, state.speed * 0.012)) * dpr;
    // Rotate so the camera's forward direction points up.
    const rot = -Math.PI / 2 - Math.atan2(Math.cos(state.camYaw), Math.sin(state.camYaw));
    const project = this.map.drawBase(ctx, { cx: state.x, cz: state.z, rot, scale, w: s, h: s });
    if (state.route) drawRoute(ctx, project, state.route, '#c06bff', 3.2 * dpr);
    const R = s / 2 - 9 * dpr;
    for (const b of state.blips) {
      let p = project(b.x, b.z);
      const dx = p.x - s / 2;
      const dy = p.y - s / 2;
      const d = Math.hypot(dx, dy);
      if (d > R) {
        if (!b.edge) continue;
        p = { x: s / 2 + (dx / d) * R, y: s / 2 + (dy / d) * R };
      }
      drawBlip(ctx, p, b.type, b.color, (b.size || 6) * dpr, b.label || '');
    }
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
    ctx.font = `bold ${10 * dpr}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', np.x, np.y + 0.5);
    ctx.restore();
    // Player arrow.
    const pa = rot + Math.atan2(Math.cos(state.heading), Math.sin(state.heading)) + Math.PI / 2;
    drawArrow(ctx, { x: s / 2, y: s / 2 }, pa, 8 * dpr, '#ffffff');
  }
}

export const MAP_EXTENT = EXT;

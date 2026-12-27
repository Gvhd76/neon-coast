import * as THREE from 'three';

// How the parts of a finely modelled body travel from the worker that builds them (FineWorker.js)
// to the game (FineCars.js): plain arrays, equal corners welded.

const PARTS = ['body', 'glass', 'glassOpen', 'pane', 'door', 'lights', 'brake'];

/** Welds a flat geometry: { position, normal, color, surf, index }. */
export function weld(geo) {
  const P = geo.attributes.position.array;
  const N = geo.attributes.normal.array;
  const C = geo.attributes.color.array;
  const S = geo.attributes.aSurf.array;
  const n = S.length;
  let size = 1024;
  while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const kept = new Int32Array(n); // corner -> the vertex it becomes
  const first = new Int32Array(n); // vertex -> the corner it was made from
  const next = new Int32Array(n).fill(-1);
  let count = 0;
  const q = (v, k) => Math.round(v * k) | 0;
  const same = (a, b) => {
    for (let i = 0; i < 3; i++) {
      if (Math.abs(P[a * 3 + i] - P[b * 3 + i]) > 1e-5 || Math.abs(N[a * 3 + i] - N[b * 3 + i]) > 2e-3 || Math.abs(C[a * 3 + i] - C[b * 3 + i]) > 1e-5) return false;
    }
    return S[a] === S[b];
  };
  for (let i = 0; i < n; i++) {
    const h = (Math.imul(q(P[i * 3], 1e4), 73856093) ^ Math.imul(q(P[i * 3 + 1], 1e4), 19349663) ^ Math.imul(q(P[i * 3 + 2], 1e4), 83492791)) >>> 0;
    const slot = h & (size - 1);
    let v = table[slot];
    while (v >= 0 && !same(first[v], i)) v = next[v];
    if (v < 0) {
      v = count++;
      first[v] = i;
      next[v] = table[slot];
      table[slot] = v;
    }
    kept[i] = v;
  }
  const position = new Float32Array(count * 3);
  const normal = new Int16Array(count * 4); // (four, so that they lie on whole words)
  const color = new Float32Array(count * 3);
  const surf = new Float32Array(count);
  for (let v = 0; v < count; v++) {
    const i = first[v];
    for (let k = 0; k < 3; k++) {
      position[v * 3 + k] = P[i * 3 + k];
      normal[v * 4 + k] = Math.round(N[i * 3 + k] * 32767);
      color[v * 3 + k] = C[i * 3 + k];
    }
    surf[v] = S[i];
  }
  const index = count < 65536 ? Uint16Array.from(kept) : Uint32Array.from(kept);
  return { position, normal, color, surf, index };
}

/** { parts, rest, buffers } of a skin (VehicleModels.buildFine), ready to be sent. */
export function packSkin(skin) {
  const parts = {};
  const buffers = [];
  for (const k of PARTS) {
    parts[k] = weld(skin[k]);
    for (const a of Object.values(parts[k])) buffers.push(a.buffer);
  }
  return { parts, rest: { shut: skin.shut, hingeX: skin.hingeX }, buffers };
}

/** The skin again, as geometries. */
export function unpackSkin({ parts, rest }) {
  const out = { ...rest };
  for (const k of PARTS) {
    const p = parts[k];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(p.normal, 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(p.color, 3));
    g.setAttribute('aSurf', new THREE.BufferAttribute(p.surf, 1));
    g.setIndex(new THREE.BufferAttribute(p.index, 1));
    g.computeBoundingSphere();
    out[k] = g;
  }
  return out;
}

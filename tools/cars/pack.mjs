// Packs the cars that export.py wrote into GLB files the game loads:
//   public/assets/cars/cars.glb    all cars, seen from some way off and from afar, and their wheels
//   public/assets/cars/<name>.glb  one car in full detail (fetched when the player comes close)
//   public/assets/cars/bikes.glb   what cars.glb is, for the motorcycles (of export_bike.py)
// node tools/cars/pack.mjs <dir of export.py> [--raw]   (--raw: without meshopt compression)
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptEncoder } from 'meshoptimizer/encoder';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const [src, ...flags] = process.argv.slice(2);
const raw = flags.includes('--raw');
const outDir = raw ? join(src, 'raw') : join(root, 'public/assets/cars');
mkdirSync(outDir, { recursive: true });
await MeshoptEncoder.ready;

/** Equal corners welded: { P, N, T(int), idx }. Tint: colour as its square root, kind of surface + 16 for "times the paint". */
function weld(bin, r) {
  const f = (o, n) => new Float32Array(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + n * 4));
  const n = r.verts;
  const P = f(r.at, n * 3);
  const N = f(r.at + n * 12, n * 3);
  const C = f(r.at + n * 24, n * 3);
  const S = f(r.at + n * 36, n);
  const I = new Uint32Array(bin.buffer.slice(bin.byteOffset + r.at + n * 40, bin.byteOffset + r.at + n * 40 + r.tris * 12));
  const tint = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const paint = C[i * 3] < 0;
    for (let k = 0; k < 3; k++) tint[i * 4 + k] = Math.min(255, Math.round(Math.sqrt(Math.min(1, Math.abs(C[i * 3 + k]))) * 255));
    tint[i * 4 + 3] = Math.round(S[i]) + (paint ? 16 : 0);
  }
  // Every triangle faces the way its corners' normals point (Blender shows both sides, the game one).
  let turned = 0;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
    const u = [0, 1, 2].map((k) => P[b + k] - P[a + k]);
    const v = [0, 1, 2].map((k) => P[c + k] - P[a + k]);
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if ([0, 1, 2].reduce((s, k) => s + f[k] * (N[a + k] + N[b + k] + N[c + k]), 0) < 0) {
      [I[t + 1], I[t + 2]] = [I[t + 2], I[t + 1]];
      turned++;
    }
  }
  r.turned = turned;
  const map = new Map();
  const at = new Uint32Array(n);
  const keep = [];
  for (let i = 0; i < n; i++) {
    const key = [Math.round(P[i * 3] * 2e4), Math.round(P[i * 3 + 1] * 2e4), Math.round(P[i * 3 + 2] * 2e4), Math.round(N[i * 3] * 60), Math.round(N[i * 3 + 1] * 60), Math.round(N[i * 3 + 2] * 60), tint[i * 4], tint[i * 4 + 1], tint[i * 4 + 2], tint[i * 4 + 3]].join();
    let v = map.get(key);
    if (v === undefined) {
      v = keep.length;
      keep.push(i);
      map.set(key, v);
    }
    at[i] = v;
  }
  const idx = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = at[I[t]], b = at[I[t + 1]], c = at[I[t + 2]];
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  const q = new Uint32Array(idx);
  const [map2, uniq] = MeshoptEncoder.reorderMesh(q, true, true);
  const out = { P: new Float32Array(uniq * 3), N: new Float32Array(uniq * 3), tint: new Uint8Array(uniq * 4), idx: q, count: uniq };
  keep.forEach((i, v) => {
    const w = map2[v];
    if (w === 0xffffffff) return;
    for (let k = 0; k < 3; k++) {
      out.P[w * 3 + k] = P[i * 3 + k];
      out.N[w * 3 + k] = N[i * 3 + k];
    }
    for (let k = 0; k < 4; k++) out.tint[w * 4 + k] = tint[i * 4 + k];
  });
  return out;
}

function glb(items, extras) {
  const views = [];
  const accessors = [];
  const meshes = [];
  const nodes = [];
  const chunks = [];
  let at = 0;
  let rawAt = 0;
  const add = (bytes, count, stride, mode, filter, target) => {
    const data = raw ? bytes : MeshoptEncoder.encodeGltfBuffer(bytes, count, stride, mode, 0);
    const pad = (4 - (data.length % 4)) % 4;
    const view = { buffer: raw ? 0 : 1, byteOffset: raw ? at : rawAt, byteLength: count * stride, target };
    if (mode === 'ATTRIBUTES') view.byteStride = stride;
    if (!raw) view.extensions = { EXT_meshopt_compression: { buffer: 0, byteOffset: at, byteLength: data.length, byteStride: stride, count, mode, ...(filter ? { filter } : {}) } };
    chunks.push(Buffer.from(data), Buffer.alloc(pad));
    at += data.length + pad;
    rawAt += count * stride + ((4 - ((count * stride) % 4)) % 4);
    views.push(view);
    return views.length - 1;
  };
  for (const { name, m } of items) {
    let R = 0;
    for (const v of m.P) R = Math.max(R, Math.abs(v));
    const p16 = new Int16Array(m.count * 4);
    const min = [1e9, 1e9, 1e9];
    const max = [-1e9, -1e9, -1e9];
    for (let i = 0; i < m.count; i++) {
      for (let k = 0; k < 3; k++) {
        const q = Math.round((m.P[i * 3 + k] / R) * 32767);
        p16[i * 4 + k] = q;
        min[k] = Math.min(min[k], q);
        max[k] = Math.max(max[k], q);
      }
    }
    const n4 = new Float32Array(m.count * 4);
    for (let i = 0; i < m.count; i++) for (let k = 0; k < 3; k++) n4[i * 4 + k] = m.N[i * 3 + k];
    let nb;
    if (raw) {
      const n16 = new Int16Array(m.count * 4);
      for (let i = 0; i < n16.length; i++) n16[i] = Math.round(n4[i] * 32767);
      nb = new Uint8Array(n16.buffer);
    } else nb = MeshoptEncoder.encodeFilterOct(n4, m.count, 8, 12);
    const vp = add(new Uint8Array(p16.buffer), m.count, 8, 'ATTRIBUTES', null, 34962);
    const vn = add(nb, m.count, 8, 'ATTRIBUTES', 'OCTAHEDRAL', 34962);
    const vt = add(m.tint, m.count, 4, 'ATTRIBUTES', null, 34962);
    const small = m.count < 65536;
    const idx = small ? Uint16Array.from(m.idx) : m.idx;
    const vi = add(new Uint8Array(idx.buffer), idx.length, small ? 2 : 4, 'TRIANGLES', null, 34963);
    const a = accessors.length;
    accessors.push(
      { bufferView: vp, componentType: 5122, normalized: true, count: m.count, type: 'VEC3', min, max },
      { bufferView: vn, componentType: 5122, normalized: true, count: m.count, type: 'VEC3' },
      { bufferView: vt, componentType: 5121, normalized: false, count: m.count, type: 'VEC4' },
      { bufferView: vi, componentType: small ? 5123 : 5125, count: idx.length, type: 'SCALAR' },
    );
    meshes.push({ name, primitives: [{ attributes: { POSITION: a, NORMAL: a + 1, _TINT: a + 2 }, indices: a + 3 }] });
    nodes.push({ name, mesh: meshes.length - 1, scale: [R, R, R] });
  }
  const json = {
    asset: { version: '2.0', generator: 'luti tools/cars' }, extras,
    extensionsUsed: ['KHR_mesh_quantization', ...(raw ? [] : ['EXT_meshopt_compression'])],
    extensionsRequired: ['KHR_mesh_quantization', ...(raw ? [] : ['EXT_meshopt_compression'])],
    scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, accessors, bufferViews: views,
    buffers: raw ? [{ byteLength: at }] : [{ byteLength: at }, { byteLength: rawAt, extensions: { EXT_meshopt_compression: { fallback: true } } }],
  };
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + js.length + bin.length, 8);
  head.writeUInt32LE(js.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const bh = Buffer.alloc(8);
  bh.writeUInt32LE(bin.length, 0);
  bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, js, bh, bin]);
}

const packs = { cars: [], bikes: [] };
const told = { cars: {}, bikes: {} };
for (const f of readdirSync(src).filter((n) => n.endsWith('.json')).sort()) {
  const meta = JSON.parse(readFileSync(join(src, f), 'utf8'));
  const bin = readFileSync(join(src, f.replace('.json', '.bin')));
  const own = [];
  const kind = meta.bike ? 'bikes' : 'cars';
  for (const [key, r] of Object.entries(meta.parts)) {
    const item = { name: `${meta.name}/${key}`, m: weld(bin, r) };
    // (All wheels travel with the pack: they are drawn for every car that is near.)
    (key.startsWith('0/') && !key.startsWith('0/wheel') ? own : packs[kind]).push(item);
  }
  console.log('turned round:', Object.entries(meta.parts).filter(([, r]) => r.turned).map(([k, r]) => `${k} ${r.turned}/${r.tris}`).join(', '));
  told[kind][meta.name] = { wheels: meta.wheels, info: meta.info };
  const b = glb(own, { car: meta.name });
  writeFileSync(join(outDir, `${meta.name}.glb`), b);
  console.log(`${meta.name}.glb ${(b.length / 1024).toFixed(0)} KB, ${own.reduce((s, i) => s + i.m.idx.length / 3, 0)} triangles`);
}
for (const [kind, items] of Object.entries(packs)) {
  if (!items.length) continue;
  const b = glb(items, { cars: told[kind] });
  writeFileSync(join(outDir, `${kind}.glb`), b);
  console.log(`${kind}.glb ${(b.length / 1024).toFixed(0)} KB`);
}

import * as THREE from 'three';

// The animals and the other things that live in the forest. Each kind is one mesh, drawn once for
// all of its kind (instances): the legs, the head, the jaw and the tail are moved in the vertex shader
// from a few numbers per animal (see POSE). Bodies are lofted: rings of ellipses along a line.

const X = new THREE.Vector3(1, 0, 0);
const hex = (h) => new THREE.Color(h);
const PART = { body: 0, head: 1, fl: 2, fr: 3, bl: 4, br: 5, tail: 6, jaw: 7 };

class Build {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.col = [];
    this.part = [];
    this.hip = [];
    this.knee = [];
    this.set('body', [0, 0, 0]);
  }

  /** What follows belongs to a part that turns about `hip`; `knee` (with low = 1) about that as well. */
  set(part, hip, knee = [0, 0, 0], low = 0) {
    this.now = [PART[part], hip, [...knee, low]];
    return this;
  }

  vert(p, n, c) {
    this.pos.push(p.x, p.y, p.z);
    this.nrm.push(n.x, n.y, n.z);
    this.col.push(c.r, c.g, c.b);
    this.part.push(this.now[0]);
    this.hip.push(...this.now[1]);
    this.knee.push(...this.now[2]);
  }

  tri(a, b, c, na, nb, nc, ca, cb = ca, cc = ca) {
    this.vert(a, na, ca);
    this.vert(b, nb, cb);
    this.vert(c, nc, cc);
  }

  /**
   * A body along rings [x, y, z, across, up, colour of the back?, of the belly?]: closed at both ends.
   * n sides; colours of a ring hold until the next one that has its own.
   */
  loft(rings, n, back, belly = back) {
    const P = rings.map((r) => new THREE.Vector3(r[0], r[1], r[2]));
    const out = [];
    let [cb, cu] = [hex(back), hex(belly)];
    rings.forEach((r, i) => {
      const t = P[Math.min(P.length - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize();
      const up = t.clone().cross(X).normalize();
      // (Upright bodies: what is "up" across the line is their front or back.)
      const side = up.clone().cross(t).normalize();
      if (r[5]) cb = hex(r[5]);
      if (r[6] || r[5]) cu = hex(r[6] || r[5]);
      const ring = [];
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const p = P[i].clone().addScaledVector(side, c * r[3]).addScaledVector(up, s * r[4]);
        const nr = side.clone().multiplyScalar(c / Math.max(0.02, r[3])).addScaledVector(up, s / Math.max(0.02, r[4])).normalize();
        ring.push([p, nr, cu.clone().lerp(cb, THREE.MathUtils.smoothstep(s, -0.55, 0.25))]);
      }
      out.push(ring);
    });
    // Normals lean the way the body narrows.
    for (let i = 0; i + 1 < out.length; i++) {
      for (let k = 0; k < n; k++) {
        const [a, b, c, d] = [out[i][k], out[i][(k + 1) % n], out[i + 1][(k + 1) % n], out[i + 1][k]];
        this.quad(a, b, c, d);
      }
    }
    for (const [ring, at, s] of [[out[0], P[0], -1], [out[out.length - 1], P[P.length - 1], 1]]) {
      const t = P[Math.min(P.length - 1, 1)].clone().sub(P[0]);
      const d = s < 0 ? t.negate().normalize() : P[P.length - 1].clone().sub(P[P.length - 2]).normalize();
      for (let k = 0; k < n; k++) {
        const [a, b] = [ring[k], ring[(k + 1) % n]];
        const mid = [at, d, a[2].clone().lerp(ring[(k + n / 2) % n | 0][2], 0.5)];
        const [u, v] = s < 0 ? [a, b] : [b, a];
        this.face(mid, u, v, d);
      }
    }
    return this;
  }

  quad(a, b, c, d) {
    const m = a[1].clone().add(c[1]);
    this.face(a, b, c, m);
    this.face(a, c, d, m);
  }

  /** A triangle of [point, normal, colour], wound to face `m`. */
  face(a, b, c, m) {
    const f = b[0].clone().sub(a[0]).cross(c[0].clone().sub(a[0]));
    if (f.dot(m) < 0) [b, c] = [c, b];
    this.tri(a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]);
  }

  /** Any geometry, moved into place. */
  add(g, x, y, z, color, r = [0, 0, 0], s = [1, 1, 1]) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
    const G = g.index ? g.toNonIndexed() : g;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const c = hex(color);
    const [p, n] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < G.attributes.position.count; i++) this.vert(p.fromBufferAttribute(G.attributes.position, i).applyMatrix4(m), n.fromBufferAttribute(G.attributes.normal, i).applyMatrix3(nm).normalize(), c);
    return this;
  }

  /** Tufts of hair standing off the body: [x, y, z] root, direction, length, width. */
  tuft(root, dir, len, w, color, tip = color) {
    const p = new THREE.Vector3(...root);
    const d = new THREE.Vector3(...dir).normalize();
    const s = Math.abs(d.x) > 0.8 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3().crossVectors(d, new THREE.Vector3(0.2, 0.3, 1)).normalize();
    const n = new THREE.Vector3(d.x, Math.abs(d.y) + 0.4, d.z).normalize();
    const e = p.clone().addScaledVector(d, len);
    const [a, b] = [p.clone().addScaledVector(s, w), p.clone().addScaledVector(s, -w)];
    const [c0, c1] = [hex(color), hex(tip)];
    this.tri(a, b, e, n, n, n, c0, c0, c1);
    this.tri(b, a, e, n, n, n, c0, c0, c1);
    return this;
  }

  /** An eye: its own part number (8), so that it can shine and be seen from afar. */
  eye(part, hip, x, y, z, r, color) {
    const was = this.now;
    this.now = [PART[part] + 10, hip, [x, y, z, 0]];
    this.add(new THREE.OctahedronGeometry(r, 1), x, y, z, color);
    this.now = was;
    return this;
  }

  done(extra) {
    const g = new THREE.BufferGeometry();
    const put = (name, a, n) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(a), n));
    put('position', this.pos, 3);
    put('normal', this.nrm, 3);
    put('color', this.col, 3);
    put('aPart', this.part, 1);
    put('aHip', this.hip, 3);
    put('aKnee', this.knee, 4);
    g.userData = extra;
    return g;
  }
}

// ---- four legs -----------------------------------------------------------------------------------------

/**
 * L: { body, neck, jaw, tail } rings, legs: { front, back } = [hip, knee, foot] with the thickness at
 * each, eyes, ears ... (see KINDS). Measures in metres, the nose to +z.
 */
function fourLegs(L) {
  const b = new Build();
  const n = L.sides || 10;
  b.loft(L.body, n, L.back, L.belly);
  const hipOf = (r) => [r[0], r[1], r[2]];
  const neck = hipOf(L.neck[0]);
  b.set('head', neck).loft(L.neck, n, L.back, L.throat || L.belly);
  const J = hipOf(L.jaw[0]);
  b.set('jaw', neck, J, 1).loft(L.jaw, 7, L.muzzle || L.belly);
  for (const s of [-1, 1]) {
    b.set('head', neck);
    if (L.ear) {
      const [x, y, z, h, w, out] = L.ear;
      b.add(new THREE.ConeGeometry(w, h, 5), s * x, y + h / 2, z, L.earColor || L.back, [-0.12, 0, -s * out], [1, 1, 0.45]);
    }
    const [ex, ey, ez, er] = L.eye;
    b.eye('head', neck, s * ex, ey, ez, er, L.eyeColor);
  }
  if (L.nose) b.add(new THREE.IcosahedronGeometry(1, 1), ...L.nose.slice(0, 3), '#14110f', [0, 0, 0], [L.nose[3], L.nose[3] * 0.8, L.nose[3]]);
  for (const s of [-1, 1]) {
    for (const [k, name] of [['front', s < 0 ? 'fr' : 'fl'], ['back', s < 0 ? 'br' : 'bl']]) {
      const [hip, knee, foot] = L.legs[k].map((p) => [p[0] * s, ...p.slice(1)]);
      const hp = hip.slice(0, 3);
      const kn = knee.slice(0, 3);
      // Thigh or shoulder, down into the knee; then the shank and the paw.
      b.set(name, hp).loft([[hip[0] * 0.86, hip[1] + hip[3] * 0.5, hip[2], hip[3] * 0.55, hip[4] * 0.7], hip, [(hip[0] + knee[0]) / 2, (hip[1] + knee[1]) / 2, (hip[2] + knee[2]) / 2 + (L.bulge || 0), (hip[3] + knee[3]) * 0.5, (hip[4] + knee[4]) * 0.52], knee], 8, L.legColor || L.back, L.legColor || L.belly);
      b.set(name, hp, kn, 1).loft([knee, [foot[0], foot[1] + (knee[1] - foot[1]) * 0.3, foot[2] * 0.75 + knee[2] * 0.25, foot[3], foot[4]], [foot[0], foot[1] + 0.05 * L.paw, foot[2] + 0.01, foot[3] * 1.1, foot[4] * 1.2]], 7, L.sock || L.legColor || L.back);
      b.loft([[foot[0], foot[1] + 0.035 * L.paw, foot[2] - 0.03 * L.paw, foot[3] * 1.2, 0.032 * L.paw], [foot[0], foot[1] + 0.03 * L.paw, foot[2] + 0.05 * L.paw, foot[3] * 1.35, 0.03 * L.paw], [foot[0], foot[1] + 0.018 * L.paw, foot[2] + 0.1 * L.paw, foot[3] * 0.9, 0.018 * L.paw]], 7, L.hoof || L.sock || L.legColor || L.back);
      if (L.claws) for (const c of [-1, 0, 1]) b.add(new THREE.ConeGeometry(0.012 * L.paw, 0.06 * L.paw, 4), foot[0] + c * foot[3] * 0.7, 0.02, foot[2] + 0.12 * L.paw, '#2a2521', [Math.PI / 2 + 0.3, 0, 0]);
    }
  }
  if (L.tail) b.set('tail', hipOf(L.tail[0])).loft(L.tail, 7, L.back, L.belly);
  b.set('body', [0, 0, 0]);
  // Hackles down the back, a ruff round the neck.
  const rnd = (i) => ((Math.sin(i * 91.7) * 43758.5) % 1 + 1) % 1;
  for (let i = 0; i < (L.hackles || 0); i++) {
    const u = i / L.hackles;
    const k = u * (L.body.length - 1.001);
    const [p, q] = [L.body[Math.floor(k)], L.body[Math.floor(k) + 1]];
    const m = p.map((v, j) => (typeof v === 'number' ? v + (q[j] - v) * (k % 1) : v));
    for (const a of [-0.9, -0.35, 0, 0.35, 0.9]) b.tuft([Math.sin(a) * m[3] * 0.92, m[1] + Math.cos(a) * m[4] * 0.95, m[2] + (rnd(i * 7 + a) - 0.5) * 0.06], [Math.sin(a) * 0.55, 0.5, -1], L.hair * (0.6 + rnd(i * 3 + a * 5) * 0.7), L.hair * 0.24, L.back, L.tip || L.belly);
  }
  b.set('head', neck);
  for (let i = 0; i < (L.ruff || 0); i++) {
    const a = (i / L.ruff) * Math.PI * 2 * 2.6;
    const r = L.neck[i % 3 ? 1 : 0];
    b.tuft([Math.cos(a) * r[3] * 0.92, r[1] + Math.sin(a) * r[4] * 0.9, r[2] + (rnd(i) - 0.4) * 0.12], [Math.cos(a) * 0.8, Math.sin(a) * 0.6 - 0.35, -0.75], L.hair * 1.25, L.hair * 0.32, L.back, L.tip || L.belly);
  }
  L.more?.(b, neck);
  return b;
}

const scaled = (rows, s) => rows.map((r) => r.map((v) => (typeof v === 'number' ? v * s : v)));

/** Wolf and fox are built alike. */
function dog({ s = 1, back, belly, sock, tip, eye, thin = 1, bush = 1, ear = 1, hackles = 10 }) {
  const k = (rows) => scaled(rows.map((r) => r.map((v, i) => ((i === 3 || i === 4) && typeof v === 'number' ? v * thin : v))), s);
  return fourLegs({
    back, belly, sock, tip, muzzle: belly, eyeColor: eye, paw: 1 * s, hair: 0.13 * s, hackles, ruff: hackles ? 34 : 14, sides: 11,
    body: k([[0, 0.7, -0.57, 0.05, 0.07], [0, 0.71, -0.5, 0.125, 0.155], [0, 0.7, -0.3, 0.14, 0.17], [0, 0.69, -0.05, 0.135, 0.185], [0, 0.665, 0.2, 0.16, 0.245], [0, 0.68, 0.38, 0.155, 0.25], [0, 0.75, 0.52, 0.1, 0.16]]),
    neck: k([[0, 0.76, 0.36, 0.145, 0.2], [0, 0.86, 0.52, 0.125, 0.16], [0, 0.955, 0.65, 0.11, 0.13], [0, 0.985, 0.745, 0.105, 0.105], [0, 0.985, 0.82, 0.085, 0.08], [0, 0.962, 0.885, 0.052, 0.05], [0, 0.948, 0.99, 0.038, 0.035], [0, 0.942, 1.05, 0.026, 0.026]]),
    jaw: k([[0, 0.93, 0.79, 0.055, 0.03], [0, 0.915, 0.89, 0.038, 0.02], [0, 0.912, 1.02, 0.024, 0.014]]),
    nose: [0, 0.955 * s, 1.056 * s, 0.024 * s],
    eye: [0.062 * s, 1.012 * s, 0.832 * s, 0.017 * s],
    ear: [0.062 * s, 1.055 * s, 0.735 * s, 0.13 * s * ear, 0.045 * s * ear, 0.18],
    legs: {
      front: k([[0.115, 0.6, 0.33, 0.062, 0.095], [0.105, 0.34, 0.3, 0.036, 0.045], [0.105, 0, 0.33, 0.026, 0.028]]),
      back: k([[0.115, 0.66, -0.42, 0.075, 0.13], [0.115, 0.3, -0.56, 0.032, 0.045], [0.115, 0, -0.47, 0.026, 0.028]]),
    },
    tail: k([[0, 0.74, -0.55, 0.035, 0.035], [0, 0.62, -0.66, 0.062 * bush, 0.062 * bush], [0, 0.46, -0.74, 0.072 * bush, 0.072 * bush], [0, 0.3, -0.76, 0.02, 0.02, tip]]),
    // Teeth.
    more(b, neck) {
      for (const sd of [-1, 1]) for (const z of [0.93, 0.99, 1.02]) b.add(new THREE.ConeGeometry(0.007 * s, 0.03 * s, 4), sd * 0.024 * s, 0.918 * s, z * s, '#e8e0cc', [Math.PI, 0, 0]);
      void neck;
    },
  });
}

function bear() {
  const back = '#3d2a1c';
  return fourLegs({
    back, belly: '#2c1e14', muzzle: '#7d6347', tip: '#5c4129', eyeColor: '#ffb347', paw: 2.1, claws: true, hair: 0.17, hackles: 15, ruff: 44, sides: 13, bulge: 0,
    body: [[0, 0.95, -0.98, 0.12, 0.16], [0, 0.98, -0.85, 0.34, 0.38], [0, 0.99, -0.5, 0.42, 0.46], [0, 0.96, -0.05, 0.42, 0.46], [0, 1.0, 0.35, 0.4, 0.5], [0, 1.04, 0.62, 0.34, 0.44], [0, 1.02, 0.82, 0.22, 0.28]],
    neck: [[0, 1.05, 0.6, 0.3, 0.36], [0, 1.08, 0.85, 0.25, 0.28], [0, 1.1, 1.05, 0.205, 0.215], [0, 1.1, 1.18, 0.185, 0.175], [0, 1.06, 1.3, 0.12, 0.115, '#6d553c'], [0, 1.02, 1.42, 0.085, 0.08], [0, 1.0, 1.52, 0.06, 0.058]],
    jaw: [[0, 0.96, 1.14, 0.11, 0.05], [0, 0.93, 1.3, 0.075, 0.035], [0, 0.93, 1.46, 0.045, 0.024]],
    nose: [0, 1.025, 1.53, 0.045],
    eye: [0.1, 1.15, 1.265, 0.02],
    ear: [0.14, 1.23, 1.08, 0.12, 0.075, 0.45],
    legs: {
      front: [[0.27, 0.9, 0.5, 0.16, 0.2], [0.25, 0.45, 0.48, 0.11, 0.125], [0.25, 0, 0.52, 0.085, 0.09]],
      back: [[0.27, 0.92, -0.62, 0.18, 0.26], [0.26, 0.42, -0.72, 0.11, 0.13], [0.26, 0, -0.66, 0.085, 0.09]],
    },
    tail: [[0, 1.1, -0.95, 0.06, 0.06], [0, 1.0, -1.06, 0.05, 0.05], [0, 0.93, -1.08, 0.02, 0.02]],
    more(b) {
      for (const sd of [-1, 1]) for (const z of [1.38, 1.47]) b.add(new THREE.ConeGeometry(0.013, 0.055, 4), sd * 0.05, 0.945, z, '#e8e0cc', [Math.PI, 0, 0]);
    },
  });
}

function boar() {
  const back = '#33281f';
  return fourLegs({
    back, belly: '#241c16', muzzle: '#4a3b30', tip: '#6b5846', sock: '#1d1713', eyeColor: '#ff8a3c', paw: 0.8, hoof: '#171210', hair: 0.16, hackles: 16, ruff: 24, sides: 11,
    body: [[0, 0.62, -0.62, 0.06, 0.09], [0, 0.6, -0.54, 0.16, 0.2], [0, 0.6, -0.25, 0.2, 0.25], [0, 0.6, 0.05, 0.21, 0.28], [0, 0.63, 0.3, 0.2, 0.32], [0, 0.64, 0.48, 0.16, 0.26]],
    neck: [[0, 0.64, 0.38, 0.18, 0.27], [0, 0.6, 0.55, 0.15, 0.2], [0, 0.54, 0.7, 0.11, 0.135], [0, 0.47, 0.83, 0.07, 0.08], [0, 0.42, 0.94, 0.05, 0.052], [0, 0.4, 1.0, 0.05, 0.05, '#6b4d40']],
    jaw: [[0, 0.46, 0.72, 0.07, 0.035], [0, 0.4, 0.84, 0.048, 0.025], [0, 0.365, 0.94, 0.03, 0.018]],
    nose: [0, 0.4, 1.0, 0.042],
    eye: [0.092, 0.6, 0.74, 0.014],
    ear: [0.1, 0.68, 0.6, 0.13, 0.05, 0.55],
    legs: {
      front: [[0.13, 0.5, 0.3, 0.07, 0.11], [0.12, 0.26, 0.29, 0.04, 0.045], [0.12, 0, 0.31, 0.028, 0.03]],
      back: [[0.13, 0.52, -0.42, 0.08, 0.14], [0.12, 0.25, -0.52, 0.036, 0.05], [0.12, 0, -0.45, 0.028, 0.03]],
    },
    tail: [[0, 0.68, -0.6, 0.014, 0.014], [0, 0.56, -0.67, 0.011, 0.011], [0, 0.42, -0.66, 0.026, 0.026]],
    // Tusks.
    more(b) {
      for (const sd of [-1, 1]) b.add(new THREE.ConeGeometry(0.013, 0.12, 5), sd * 0.06, 0.455, 0.9, '#e6dcc2', [0.35, 0, -sd * 0.5]);
    },
  });
}

function deer() {
  const back = '#8a5f38';
  return fourLegs({
    back, belly: '#cdb291', throat: '#a88058', muzzle: '#cdb291', sock: '#5d4128', eyeColor: '#2a1a10', paw: 0.75, hoof: '#1e1712', hair: 0.05, sides: 10,
    body: [[0, 1.04, -0.62, 0.06, 0.08, '#d8c6ab', '#d8c6ab'], [0, 1.02, -0.54, 0.15, 0.18, back, '#cdb291'], [0, 1.0, -0.3, 0.17, 0.2], [0, 0.98, 0, 0.17, 0.22], [0, 1.0, 0.3, 0.16, 0.24], [0, 1.06, 0.48, 0.11, 0.17]],
    neck: [[0, 1.08, 0.36, 0.13, 0.18], [0, 1.25, 0.52, 0.09, 0.115], [0, 1.45, 0.63, 0.07, 0.085], [0, 1.58, 0.7, 0.075, 0.08], [0, 1.57, 0.79, 0.06, 0.062], [0, 1.52, 0.9, 0.04, 0.042], [0, 1.49, 0.98, 0.032, 0.03]],
    jaw: [[0, 1.52, 0.76, 0.04, 0.025], [0, 1.48, 0.87, 0.028, 0.016], [0, 1.465, 0.95, 0.02, 0.012]],
    nose: [0, 1.495, 0.985, 0.026],
    eye: [0.06, 1.6, 0.775, 0.016],
    ear: [0.085, 1.64, 0.68, 0.17, 0.045, 1.0],
    legs: {
      front: [[0.11, 0.92, 0.36, 0.055, 0.1], [0.1, 0.5, 0.36, 0.03, 0.036], [0.1, 0, 0.37, 0.02, 0.022]],
      back: [[0.12, 0.96, -0.44, 0.075, 0.15], [0.11, 0.46, -0.6, 0.028, 0.042], [0.11, 0, -0.5, 0.02, 0.022]],
    },
    tail: [[0, 1.1, -0.6, 0.04, 0.03], [0, 1.0, -0.67, 0.045, 0.03], [0, 0.92, -0.67, 0.012, 0.01, '#efe6d6', '#efe6d6']],
    // Antlers: a beam each, with tines.
    more(b, neck) {
      const beam = (p, q, r0, r1) => {
        const d = new THREE.Vector3(...q).sub(new THREE.Vector3(...p));
        const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
        b.add(new THREE.CylinderGeometry(r1, r0, d.length(), 5), (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, '#a58c68', [e.x, e.y, e.z]);
      };
      b.set('head', neck);
      for (const s of [-1, 1]) {
        const P = [[0.04, 1.65, 0.69], [0.12, 1.82, 0.6], [0.24, 1.99, 0.56], [0.27, 2.18, 0.64]].map(([x, y, z]) => [x * s, y, z]);
        for (let i = 0; i < 3; i++) beam(P[i], P[i + 1], 0.02 - i * 0.004, 0.016 - i * 0.004);
        beam(P[0], [s * 0.07, 1.78, 0.84], 0.013, 0.004);
        beam(P[1], [s * 0.15, 1.96, 0.76], 0.012, 0.004);
        beam(P[2], [s * 0.36, 2.12, 0.5], 0.011, 0.004);
      }
    },
  });
}

// ---- two legs ------------------------------------------------------------------------------------------

/** The div of the tales: taller than any man, shaggy, horned, with arms down to its knees. */
function div() {
  const b = new Build();
  const fur = '#17130f';
  const skin = '#3a2f29';
  b.loft([[0, 0.98, -0.05, 0.22, 0.17], [0, 1.15, -0.05, 0.3, 0.22], [0, 1.42, -0.03, 0.27, 0.2], [0, 1.72, 0.0, 0.38, 0.26], [0, 1.98, 0.0, 0.46, 0.27], [0, 2.14, 0.03, 0.34, 0.2], [0, 2.22, 0.08, 0.16, 0.13]], 13, fur, skin);
  const neck = [0, 2.1, 0.06];
  b.set('head', neck).loft([[0, 2.1, 0.06, 0.16, 0.15], [0, 2.2, 0.16, 0.15, 0.15], [0, 2.32, 0.23, 0.165, 0.17], [0, 2.45, 0.24, 0.15, 0.15], [0, 2.54, 0.2, 0.08, 0.08]], 11, fur, skin);
  // A long face: brow, cheeks, muzzle.
  b.loft([[0, 2.36, 0.33, 0.13, 0.06], [0, 2.28, 0.42, 0.095, 0.075], [0, 2.2, 0.47, 0.07, 0.055], [0, 2.16, 0.48, 0.03, 0.03]], 9, skin);
  b.loft([[0, 2.42, 0.31, 0.15, 0.035], [0, 2.4, 0.4, 0.145, 0.032], [0, 2.38, 0.42, 0.1, 0.015]], 8, '#221b17');
  b.set('jaw', neck, [0, 2.2, 0.28], 1).loft([[0, 2.16, 0.28, 0.1, 0.045], [0, 2.1, 0.4, 0.075, 0.035], [0, 2.1, 0.48, 0.045, 0.025]], 8, skin);
  for (const s of [-1, 1]) for (const [z, h] of [[0.46, 0.1], [0.42, 0.06], [0.38, 0.05]]) b.add(new THREE.ConeGeometry(0.012, h, 5), s * (0.03 + (0.48 - z) * 0.5), 2.13 + h / 2, z, '#d9cfb4');
  b.set('head', neck);
  for (const s of [-1, 1]) {
    b.eye('head', neck, s * 0.072, 2.355, 0.4, 0.021, '#ff2a10');
    // Horns: out, back and up again.
    const P = [[0.1, 2.48, 0.2, 0.052], [0.22, 2.58, 0.12, 0.046], [0.32, 2.72, 0.1, 0.037], [0.35, 2.88, 0.17, 0.024], [0.32, 3.0, 0.26, 0.006]];
    b.loft(P.map(([x, y, z, r]) => [x * s, y, z, r, r]), 8, '#4d453b', '#2c2620');
    b.add(new THREE.ConeGeometry(0.05, 0.2, 5), s * 0.2, 2.36, 0.2, skin, [0, 0, -s * 1.25], [1, 1, 0.5]);
  }
  for (const s of [-1, 1]) {
    const arm = s < 0 ? 'fr' : 'fl';
    const leg = s < 0 ? 'br' : 'bl';
    const sh = [s * 0.45, 2.0, 0.0];
    const el = [s * 0.6, 1.45, -0.05];
    b.set(arm, sh).loft([[s * 0.36, 2.06, 0, 0.12, 0.14], [s * 0.46, 1.98, 0, 0.145, 0.15], [s * 0.54, 1.72, -0.02, 0.115, 0.12], [...el, 0.085, 0.09]], 9, fur, skin);
    b.set(arm, sh, el, 1).loft([[...el, 0.085, 0.09], [s * 0.62, 1.2, 0.03, 0.095, 0.1], [s * 0.61, 0.95, 0.1, 0.06, 0.065], [s * 0.6, 0.83, 0.13, 0.075, 0.05]], 9, fur, skin);
    for (let k = 0; k < 4; k++) b.loft([[s * (0.545 + k * 0.036), 0.84, 0.13, 0.017, 0.02], [s * (0.545 + k * 0.038), 0.72, 0.16 + k * 0.004, 0.014, 0.016], [s * (0.55 + k * 0.036), 0.62, 0.2, 0.01, 0.011, '#0c0a08'], [s * (0.55 + k * 0.034), 0.53, 0.23, 0.002, 0.002]], 5, skin);
    const hp = [s * 0.17, 1.05, -0.04];
    const kn = [s * 0.21, 0.56, 0.08];
    b.set(leg, hp).loft([[s * 0.14, 1.14, -0.05, 0.13, 0.16], [s * 0.18, 0.95, 0, 0.15, 0.17], [...kn, 0.085, 0.095]], 9, fur);
    // Goat's legs: back at the hock, and hooves.
    b.set(leg, hp, kn, 1).loft([[...kn, 0.085, 0.095], [s * 0.21, 0.36, -0.08, 0.06, 0.07], [s * 0.21, 0.12, -0.02, 0.05, 0.055], [s * 0.21, 0.07, 0.02, 0.075, 0.085, '#0d0b09'], [s * 0.21, 0.0, 0.05, 0.085, 0.1]], 8, fur);
  }
  const rnd = (i) => ((Math.sin(i * 57.3) * 43758.5) % 1 + 1) % 1;
  // Shaggy shoulders, back, hips and shins.
  b.set('body', [0, 0, 0]);
  for (let i = 0; i < 150; i++) {
    const a = rnd(i) * Math.PI * 2;
    const y = 1.0 + rnd(i + 200) * 1.15;
    const w = y > 1.6 ? 0.42 : 0.29;
    if (Math.sin(a) > 0.45 && y > 1.15) continue; // (a bare chest)
    b.tuft([Math.cos(a) * w, y, Math.sin(a) * w * 0.6 - 0.02], [Math.cos(a) * 0.5, -1, Math.sin(a) * 0.5], 0.2 + rnd(i + 400) * 0.16, 0.05, fur, '#3b2f25');
  }
  for (const s of [-1, 1]) {
    b.set(s < 0 ? 'fr' : 'fl', [s * 0.45, 2.0, 0.0]);
    for (let i = 0; i < 26; i++) {
      const u = rnd(i + 500);
      const a = rnd(i + 600) * 6.28;
      b.tuft([s * (0.44 + u * 0.14) + Math.cos(a) * 0.11, 2.02 - u * 0.5, Math.sin(a) * 0.11], [Math.cos(a) * 0.6, -1, Math.sin(a) * 0.6], 0.2, 0.045, fur, '#3b2f25');
    }
  }
  return b;
}

/** Āl: a gaunt woman in a torn shroud, hair to her waist, floating a hand's breadth over the ground. */
function al() {
  const b = new Build();
  const cloth = '#b9b4a6';
  const dim = '#6f6b62';
  const skin = '#a9a493';
  b.loft([[0, 0.62, -0.1, 0.3, 0.26, dim], [0, 0.85, -0.05, 0.24, 0.2, '#8e8a7e'], [0, 1.1, 0, 0.165, 0.13, cloth], [0, 1.32, 0.0, 0.175, 0.13], [0, 1.5, 0.0, 0.2, 0.12], [0, 1.58, 0.02, 0.1, 0.08], [0, 1.63, 0.03, 0.05, 0.05, skin]], 12, cloth);
  const neck = [0, 1.58, 0.02];
  b.set('head', neck).loft([[0, 1.58, 0.03, 0.045, 0.045], [0, 1.66, 0.06, 0.06, 0.07], [0, 1.72, 0.07, 0.082, 0.095], [0, 1.81, 0.06, 0.088, 0.105], [0, 1.88, 0.04, 0.05, 0.06]], 11, skin);
  // Sunken eyes with a spark in them, a mouth that opens too far.
  for (const s of [-1, 1]) {
    b.add(new THREE.SphereGeometry(1, 8, 6), s * 0.034, 1.785, 0.146, '#0b0a09', [0, 0, 0], [0.021, 0.025, 0.013]);
    b.eye('head', neck, s * 0.034, 1.784, 0.158, 0.007, '#d8f4ff');
  }
  b.add(new THREE.SphereGeometry(1, 8, 6), 0, 1.7, 0.138, '#0b0a09', [0, 0, 0], [0.02, 0.036, 0.014]);
  b.set('jaw', neck, [0, 1.7, 0.08], 1).loft([[0, 1.665, 0.07, 0.05, 0.02], [0, 1.65, 0.13, 0.035, 0.014]], 7, skin);
  const rnd = (i) => ((Math.sin(i * 77.7) * 43758.5) % 1 + 1) % 1;
  b.set('head', neck);
  for (let i = 0; i < 46; i++) {
    const a = -0.35 + (i / 45) * (Math.PI + 0.7);
    // Round the back, a few strands before the face.
    const [x, z] = [Math.cos(a) * 0.09, -Math.sin(a) * 0.1 + 0.05];
    b.tuft([x, 1.88 - Math.abs(x) * 0.5, z], [x * 1.3, -1, (z - 0.05) * 1.1], 0.62 + rnd(i) * 0.3, 0.032, '#0d0b0b', '#1a1614');
    b.tuft([x * 0.6, 1.9, z * 0.7], [x * 6, -1.2, (z - 0.05) * 5], 0.34, 0.035, '#0d0b0b', '#141110');
  }
  for (const s of [-1, 1]) {
    const sh = [s * 0.18, 1.5, 0];
    const el = [s * 0.26, 1.2, 0.05];
    b.set(s < 0 ? 'fr' : 'fl', sh).loft([[s * 0.15, 1.52, 0, 0.055, 0.06], [s * 0.21, 1.42, 0, 0.055, 0.06], [...el, 0.055, 0.075]], 8, cloth);
    b.set(s < 0 ? 'fr' : 'fl', sh, el, 1).loft([[...el, 0.05, 0.075, '#8e8a7e'], [s * 0.27, 1.05, 0.13, 0.05, 0.095, dim], [s * 0.27, 1.02, 0.15, 0.022, 0.022, skin], [s * 0.27, 0.86, 0.22, 0.02, 0.02], [s * 0.27, 0.8, 0.24, 0.032, 0.018]], 7, skin);
    for (let k = 0; k < 4; k++) b.loft([[s * (0.245 + k * 0.017), 0.8, 0.24, 0.008, 0.009], [s * (0.24 + k * 0.02), 0.71, 0.27, 0.007, 0.007], [s * (0.238 + k * 0.021), 0.62, 0.3, 0.002, 0.002, '#1a1614']], 4, skin);
  }
  // The torn hem.
  b.set('tail', [0, 0.9, -0.05]);
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    b.tuft([Math.cos(a) * 0.27, 0.72, Math.sin(a) * 0.23 - 0.08], [Math.cos(a) * 0.25, -1, Math.sin(a) * 0.25 - 0.25], 0.34 + rnd(i) * 0.32, 0.055, '#7b776c', '#3a3833');
  }
  return b;
}

/**
 * How big each kind is and how it moves. gait: [swing of the legs, bend of the knees, bob], stride: metres
 * per turn of the legs (walking, running). rear: [y, z] it stands up about; side: half its width (lying).
 */
export const KINDS = {
  wolf: { make: () => dog({ back: '#55524d', belly: '#a39a8b', sock: '#8b8273', tip: '#2b2927', eye: '#ffd24a' }), gait: [0.62, 1.0, 0.03], stride: [1.15, 2.9], rear: [0.55, -0.4], side: 0.15, h: 1.05, len: 0.95, r: 0.3 },
  fox: { make: () => dog({ s: 0.52, back: '#b0561f', belly: '#ddd2c0', sock: '#2a201b', tip: '#efe7da', eye: '#ffe08a', thin: 0.92, bush: 1.75, ear: 1.35, hackles: 0 }), gait: [0.62, 1.0, 0.02], stride: [0.6, 1.6], rear: [0.3, -0.2], side: 0.08, h: 0.58, len: 0.5, r: 0.2 },
  bear: { make: bear, gait: [0.48, 0.75, 0.04], stride: [1.7, 3.1], rear: [0.75, -0.62], side: 0.42, h: 1.45, len: 1.4, r: 0.55 },
  boar: { make: boar, gait: [0.6, 0.9, 0.025], stride: [0.95, 2.2], rear: [0.5, -0.4], side: 0.2, h: 0.95, len: 0.85, r: 0.32 },
  deer: { make: deer, gait: [0.55, 1.1, 0.05], stride: [1.5, 4.2], rear: [0.9, -0.4], side: 0.16, h: 1.75, len: 0.85, r: 0.3 },
  div: { make: div, biped: 1, gait: [0.6, 0.85, 0.05], stride: [2.0, 3.6], rear: [1, 0], side: 0.25, h: 2.55, len: 0.35, r: 0.45 },
  al: { make: al, biped: 2, gait: [0, 0, 0.05], stride: [2, 4], rear: [1, 0], side: 0.15, h: 1.85, len: 0.25, r: 0.3 },
};

const MOVE = /* glsl */ `
attribute float aPart;
attribute vec3 aHip;
attribute vec4 aKnee;
attribute vec4 iA; // where the legs are in their turn, how far they swing, how much of a run it is, nod
attribute vec4 iB; // opened jaw or raised arms, fallen, standing up, how much of it is there
uniform vec4 uGait; // swing, bend, bob, 0 four legs | 1 two | 2 floating
uniform vec3 uRear; // y and z it stands up about, half its width
varying vec3 vFur;
varying float vEye;
varying float vHere;
vec3 turnX(vec3 p, vec3 c, float a) {
  float s = sin(a), k = cos(a);
  p -= c;
  return vec3(p.x, p.y * k - p.z * s, p.y * s + p.z * k) + c;
}
vec3 turnZ(vec3 p, vec3 c, float a) {
  float s = sin(a), k = cos(a);
  p -= c;
  return vec3(p.x * k - p.y * s, p.x * s + p.y * k, p.z) + c;
}
/** One point of the body in its present pose (o = 1), or a direction (o = 0). */
vec3 pose(vec3 p, float o) {
  float part = aPart > 9.5 ? aPart - 10.0 : aPart;
  float ph = iA.x;
  float amp = iA.y;
  float run = iA.z;
  float legs = 1.0 - iB.y;
  vec3 hip = aHip * o;
  vec3 knee = aKnee.xyz * o;
  if (uGait.w < 0.5) {
    if (part > 1.5 && part < 5.5) {
      bool front = part < 3.5;
      bool right = part < 2.5 ? false : part < 3.5 ? true : part > 4.5;
      float walk = (front ? 0.0 : 1.5708) + (right ? 3.1416 : 0.0);
      float gallop = (front ? 0.0 : 3.3) + (right ? 0.55 : 0.0);
      float a = ph + mix(walk, gallop, run);
      float swing = sin(a) * amp * uGait.x * mix(0.7, 1.25, run) * legs;
      float bend = max(0.0, cos(a)) * amp * uGait.y * mix(0.8, 1.35, run) * legs;
      bend += iB.z * (front ? 0.9 : 0.0) + iB.y * (front ? 0.5 : 0.25);
      if (aKnee.w > 0.5) p = turnX(p, knee, bend);
      p = turnX(p, hip, -swing - iB.z * (front ? 0.5 : -1.05) + iB.y * (front ? -0.35 : 0.3));
    } else if (part > 5.5 && part < 6.5) {
      p = turnX(p, hip, -0.5 * run * amp - 0.18 * sin(ph * 2.0) * amp);
      p.x += sin(ph + (aHip.z * o - p.z) * 3.0) * (aHip.z * o - p.z) * 0.25 * amp * o;
    } else if (part > 0.5 && (part < 1.5 || part > 6.5)) {
      if (part > 6.5) p = turnX(p, knee, iB.x * 0.6);
      p = turnX(p, hip, iA.w - 0.06 * sin(ph * 2.0) * amp + iB.z * 0.9);
    }
    p = turnX(p, vec3(0.0, 0.6, 0.0) * o, sin(ph + 0.6) * amp * run * 0.13);
    p = turnX(p, vec3(0.0, uRear.x, uRear.y) * o, -iB.z * 1.12);
    p.y += o * (abs(sin(ph)) * uGait.z * amp * (1.0 + run * 2.5));
    p.x *= 1.0;
  } else {
    if (part > 3.5 && part < 5.5) {
      float a = ph + (part > 4.5 ? 3.1416 : 0.0);
      if (aKnee.w > 0.5) p = turnX(p, knee, max(0.0, cos(a)) * amp * uGait.y * legs);
      p = turnX(p, hip, -sin(a) * amp * uGait.x * legs);
    } else if (part > 1.5 && part < 3.5) {
      float a = ph + (part > 2.5 ? 0.0 : 3.1416);
      float s = part > 2.5 ? -1.0 : 1.0;
      // Raised to strike, or (floating) held out in front.
      float up = uGait.w > 1.5 ? 0.95 + 0.12 * sin(ph * 1.3 + s) : 0.0;
      if (aKnee.w > 0.5) p = turnX(p, knee, -0.35 - iB.x * 0.75 - 0.3 * amp * run);
      p = turnX(p, hip, -sin(a) * amp * uGait.x * 0.7 * legs - up * legs - iB.x * 2.1);
      p = turnZ(p, hip, s * (0.10 * run + iB.x * 0.25));
    } else if (part > 0.5 && (part < 1.5 || part > 6.5)) {
      if (part > 6.5) p = turnX(p, knee, iB.x * 0.55);
      p = turnX(p, hip, iA.w + 0.04 * sin(ph) * amp);
    } else if (part > 5.5) {
      float d = max(0.0, aHip.y * o - p.y);
      p.x += sin(ph * 2.0 + p.z * 9.0) * d * 0.14;
      p.z += (sin(ph * 1.6 + p.x * 8.0) * 0.12 - run * 0.55) * d;
    }
    // Bent forward, the more the faster.
    p = turnX(p, vec3(0.0, 0.9, 0.0) * o, (0.12 + 0.32 * run) * legs * step(0.6, p.y + 1.0 - o));
    p.y += o * (uGait.w > 1.5 ? 0.12 + sin(ph) * 0.05 : abs(sin(ph)) * uGait.z * amp * 2.0);
  }
  // Fallen on its side.
  if (iB.y > 0.0) p = turnZ(p, vec3(uRear.z, 0.0, 0.0) * o, -1.5 * iB.y) + vec3(0.0, uRear.z * 0.35 * iB.y * o, 0.0);
  return p;
}
`;

const NOISE = /* glsl */ `
varying vec3 vFur;
varying float vEye;
varying float vHere;
uniform float uDark;
float fh(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float fn(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fh(i), fh(i + vec3(1, 0, 0)), f.x), mix(fh(i + vec3(0, 1, 0)), fh(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(fh(i + vec3(0, 0, 1)), fh(i + vec3(1, 0, 1)), f.x), mix(fh(i + vec3(0, 1, 1)), fh(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`;

const DARK = { value: 0 };

function patch(m, uniforms, look) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${MOVE}`);
    if (look) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = pose(normal, 0.0);');
    sh.vertexShader = sh.vertexShader.replace(
      '#include <begin_vertex>',
      `vEye = step(9.5, aPart);
vHere = iB.w;
vFur = position;
vec3 at = position;
#ifdef USE_INSTANCING
if (vEye > 0.5) {
  // Eyes catch the light: from far away they are larger than they are.
  float far = distance((modelMatrix * instanceMatrix * vec4(aKnee.xyz, 1.0)).xyz, cameraPosition);
  at = aKnee.xyz + (position - aKnee.xyz) * (1.0 + max(0.0, far - 7.0) * 0.10);
}
#endif
vec3 transformed = pose(at, 1.0);`,
    );
    if (!look) return;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
if (vHere < 0.999 && fn(vFur * 22.0) * 0.98 + 0.01 > vHere) discard;
float hair = fn(vFur * vec3(85.0, 60.0, 22.0)) * 0.6 + fn(vFur * vec3(31.0, 24.0, 9.0)) * 0.4;
diffuseColor.rgb *= 0.62 + 0.76 * hair;`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vEye * mix(0.15, 2.6, uDark);');
  };
  m.customProgramCacheKey = () => `nc-beast-${look ? 1 : 0}`;
  return m;
}

/** Draws all animals of one kind. */
export class BeastMesh {
  constructor(kind, max) {
    const K = KINDS[kind];
    const geo = K.make().done();
    this.max = max;
    const at = (n) => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
    this.a = at(4);
    this.b = at(4);
    geo.setAttribute('iA', this.a);
    geo.setAttribute('iB', this.b);
    const U = { uGait: { value: new THREE.Vector4(...K.gait, K.biped || 0) }, uRear: { value: new THREE.Vector3(...K.rear, K.side) }, uDark: DARK };
    const mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), U, true);
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.customDepthMaterial = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), U, false);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.name = `beast-${kind}`;
  }

  begin() {
    this.n = 0;
  }

  put(matrix, a, b) {
    if (this.n >= this.max) return;
    this.mesh.setMatrixAt(this.n, matrix);
    this.a.array.set(a, this.n * 4);
    this.b.array.set(b, this.n * 4);
    this.n++;
  }

  end() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) this.mesh.instanceMatrix.needsUpdate = this.a.needsUpdate = this.b.needsUpdate = true;
  }

  static setNight(v) {
    DARK.value = v;
  }
}

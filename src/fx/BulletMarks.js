import * as THREE from 'three';
import { MARKS } from '../config/weapons.js';

// Bullet marks: one instanced mesh of small squares laid on whatever was hit, used round and round
// (the oldest makes room). They fade by themselves in the shader. A mark on a car, or on a thing in
// the street that can be knocked over, belongs to it: it rides along, and goes when the thing does.

const KINDS = ['concrete', 'metal', 'glass', 'wood', 'soil'];
const CELL = 128;

/** The pictures side by side, a small number apart so they do not bleed into each other. */
function picture() {
  const c = document.createElement('canvas');
  c.width = CELL * 8;
  c.height = CELL;
  const g = c.getContext('2d');
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // An uneven blob round the middle of the cell.
  const blob = (r, rough, fill, n = 26) => {
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const q = r * (1 - rough + rnd() * rough * 2);
      if (i === n) g.closePath();
      else g.lineTo(CELL / 2 + Math.cos(a) * q, CELL / 2 + Math.sin(a) * q);
    }
    g.fillStyle = fill;
    g.fill();
  };
  const soft = (r, inner, color, a) => {
    const q = g.createRadialGradient(CELL / 2, CELL / 2, inner, CELL / 2, CELL / 2, r);
    q.addColorStop(0, `rgba(${color},${a})`);
    q.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = q;
    g.fillRect(0, 0, CELL, CELL);
  };
  const cell = (i, fn) => {
    g.save();
    g.translate(i * CELL, 0);
    g.beginPath();
    g.rect(0, 0, CELL, CELL);
    g.clip();
    fn();
    g.restore();
  };
  const line = (a, r0, r1, w, color, bend = 0) => {
    g.strokeStyle = color;
    g.lineWidth = w;
    g.beginPath();
    for (let i = 0; i <= 5; i++) {
      const r = r0 + ((r1 - r0) * i) / 5;
      const b = a + (i ? (rnd() - 0.5) * bend : 0);
      g.lineTo(CELL / 2 + Math.cos(b) * r, CELL / 2 + Math.sin(b) * r);
    }
    g.stroke();
  };
  // Concrete and plaster: a pale chipped crater with a dark hole.
  cell(0, () => {
    soft(58, 10, '40,38,36', 0.4);
    blob(33, 0.24, 'rgba(188,182,172,0.95)');
    blob(25, 0.26, 'rgba(142,136,128,0.95)');
    blob(15, 0.24, 'rgba(70,66,62,1)');
    blob(9, 0.15, 'rgba(14,13,13,1)');
    for (let i = 0; i < 6; i++) line(rnd() * 6.28, 26, 38 + rnd() * 20, 1.6, 'rgba(60,57,54,0.6)', 0.25);
  });
  // Metal: a clean hole with a bright rim where the paint has gone.
  cell(1, () => {
    soft(60, 20, '18,18,20', 0.5);
    blob(42, 0.1, 'rgba(120,122,128,0.95)');
    blob(35, 0.07, 'rgba(205,208,214,1)');
    blob(27, 0.07, 'rgba(66,68,74,1)');
    blob(21, 0.05, 'rgba(6,6,7,1)');
  });
  // Glass: a star of cracks and two rings round a small hole.
  cell(2, () => {
    soft(30, 4, '235,245,250', 0.75);
    const arms = Array.from({ length: 11 }, (_, i) => (i / 11) * 6.28 + rnd() * 0.4);
    for (const a of arms) line(a, 5, 34 + rnd() * 28, 1.7, 'rgba(236,245,250,0.9)', 0.12);
    for (const r of [15, 29])
      for (let i = 0; i < arms.length; i++) {
        if (rnd() < 0.25) continue;
        const a = arms[i];
        const b = arms[(i + 1) % arms.length] + (i === arms.length - 1 ? 6.28 : 0);
        const q = r * (0.85 + rnd() * 0.3);
        g.strokeStyle = 'rgba(230,242,248,0.65)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(CELL / 2 + Math.cos(a) * q, CELL / 2 + Math.sin(a) * q);
        g.lineTo(CELL / 2 + Math.cos(b) * q, CELL / 2 + Math.sin(b) * q);
        g.stroke();
      }
    blob(6, 0.25, 'rgba(8,10,12,1)');
  });
  // Wood: a torn hole, longer along the grain.
  cell(3, () => {
    g.save();
    g.translate(0, CELL * 0.18);
    g.scale(1, 0.64);
    soft(62, 16, '30,18,8', 0.5);
    blob(42, 0.3, 'rgba(214,176,124,0.95)', 34);
    blob(26, 0.28, 'rgba(96,62,34,1)');
    blob(15, 0.15, 'rgba(16,10,6,1)');
    g.restore();
    for (let i = 0; i < 7; i++) {
      const y = CELL / 2 + (rnd() - 0.5) * 30;
      g.fillStyle = 'rgba(222,188,138,0.8)';
      g.fillRect(CELL / 2 - 50 + rnd() * 30, y, 26 + rnd() * 34, 1.8);
    }
  });
  // Earth and sand: a dark dent with soft edges.
  cell(4, () => {
    soft(60, 6, '36,25,14', 0.62);
    blob(26, 0.35, 'rgba(38,27,17,0.6)');
    blob(13, 0.35, 'rgba(16,11,7,0.85)');
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const _m = new THREE.Matrix4();
const _inv = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const GONE = new THREE.Matrix4().makeScale(0, 0, 0);

export class BulletMarks {
  constructor(scene, level = 'medium') {
    const n = (this.max = Math.max(...Object.values(MARKS.count)));
    this.time = 0;
    const U = (this.uniforms = { uNow: { value: 0 } });
    const geo = new THREE.PlaneGeometry(1, 1);
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(n * 2).fill(-1e6), 2).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aMark', this.info); // (the picture, and when it was made)
    const mat = new THREE.MeshLambertMaterial({ map: picture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aMark;\nuniform highp float uNow;\nvarying float vFade;')
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
vMapUv = vec2((aMark.x + 0.02 + uv.x * 0.96) / 8.0, uv.y);
vFade = 1.0 - smoothstep(${MARKS.life.toFixed(1)}, ${(MARKS.life + MARKS.fade).toFixed(1)}, uNow - aMark.y);`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vFade;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vFade;\nif (diffuseColor.a < 0.02) discard;');
    };
    mat.customProgramCacheKey = () => 'nc-marks';
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
    this.mesh.visible = false;
    scene.add(this.mesh);
    // on: the car or thing it belongs to, and its place there.
    this.items = Array.from({ length: n }, () => ({ born: -1e6, on: null, local: new THREE.Matrix4() }));
    this.setLevel(level);
  }

  setLevel(level) {
    const cap = MARKS.count[level] || MARKS.count.medium;
    if (cap === this.cap) return;
    this.clear();
    this.cap = cap;
    this.next = 0;
    this.mesh.count = cap;
  }

  /**
   * One mark at (x, y, z) on a surface facing n. on: { matrixWorld, alive() } if it belongs to
   * something. far: how far the camera is (the shader needs more air between the two far off).
   */
  add(kind, x, y, z, n, size, on = null) {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    const it = this.items[i];
    // Turned any way round on the surface, except that the grain of wood lies flat.
    _z.set(n.x, n.y, n.z).normalize();
    _x.crossVectors(Math.abs(_z.y) > 0.9 ? _x.set(1, 0, 0) : UP, _z).normalize();
    _y.crossVectors(_z, _x);
    const a = kind === 'wood' ? 0 : Math.random() * Math.PI * 2;
    const s = size * (0.8 + Math.random() * 0.45);
    const c = Math.cos(a) * s;
    const d = Math.sin(a) * s;
    _m.set(
      _x.x * c + _y.x * d, _y.x * c - _x.x * d, _z.x * s, x + _z.x * 0.006,
      _x.y * c + _y.y * d, _y.y * c - _x.y * d, _z.y * s, y + _z.y * 0.006,
      _x.z * c + _y.z * d, _y.z * c - _x.z * d, _z.z * s, z + _z.z * 0.006,
      0, 0, 0, 1,
    );
    this.mesh.setMatrixAt(i, _m);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.info.setXY(i, KINDS.indexOf(kind), this.time);
    this.info.needsUpdate = true;
    it.born = this.time;
    it.on = on;
    if (on) it.local.multiplyMatrices(_inv.copy(on.matrixWorld).invert(), _m);
  }

  /** How many can still be seen. */
  get live() {
    let n = 0;
    for (const it of this.items) if (this.time - it.born < MARKS.life + MARKS.fade) n++;
    return n;
  }

  /** After the cars have moved. */
  update(dt) {
    this.time += dt;
    this.uniforms.uNow.value = this.time;
    let any = false;
    for (let i = 0; i < this.cap; i++) {
      const it = this.items[i];
      if (this.time - it.born > MARKS.life + MARKS.fade) {
        it.on = null;
        continue;
      }
      any = true;
      if (!it.on) continue;
      if (it.on.alive()) this.mesh.setMatrixAt(i, _m.multiplyMatrices(it.on.matrixWorld, it.local));
      else {
        this.mesh.setMatrixAt(i, GONE);
        it.on = null;
        it.born = -1e6;
      }
      this.mesh.instanceMatrix.needsUpdate = true;
    }
    this.mesh.visible = any;
  }

  clear() {
    for (const it of this.items) {
      it.born = -1e6;
      it.on = null;
    }
    this.mesh.visible = false;
  }
}

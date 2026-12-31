import * as THREE from 'three';
import { RNG } from '../core/math.js';

// Iranian number plates for every vehicle near the camera, in one draw call: a texture holds a few
// dozen plates and each instance shows one of them. The numbers are random.

const TEX_W = 1024;
const TEX_H = 640;
const CAR = { w: 256, h: 54, cols: 4 };
const BIKE = { w: 128, h: 96, cols: 8, y: 9 * 54 + 2 };
const PRIVATE = 26; // cells 0..25
const TAXI = 6; // 26..31
const POLICE = 4; // 32..35
const CAP = 64;

const fa = (s) => String(s).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);

function flag(g, x, y, w, h) {
  ['#239f40', '#ffffff', '#da0000'].forEach((c, i) => {
    g.fillStyle = c;
    g.fillRect(x, y + (h * i) / 3, w, h / 3);
  });
}

function carPlate(g, x, y, r, bg, ink, letter) {
  const { w, h } = CAR;
  g.fillStyle = bg;
  g.fillRect(x, y, w, h);
  g.fillStyle = '#17479e';
  g.fillRect(x, y, 24, h);
  flag(g, x + 4, y + 7, 16, 11);
  g.fillStyle = '#ffffff';
  g.font = '700 10px Vazirmatn, Tahoma, sans-serif';
  g.fillText('ایران', x + 12, y + 38);
  g.fillStyle = ink;
  g.font = '700 38px Vazirmatn, Tahoma, sans-serif';
  // Read from the left: two digits, the letter, three digits, then the province code in its box.
  g.fillText(fa(r.int(11, 99)), x + 53, y + 30);
  g.font = `700 ${letter.length > 1 ? 22 : 32}px Vazirmatn, Tahoma, sans-serif`;
  g.fillText(letter, x + 97, y + 27);
  g.font = '700 38px Vazirmatn, Tahoma, sans-serif';
  g.fillText(fa(r.int(111, 999)), x + 156, y + 30);
  g.fillRect(x + 197, y, 2, h);
  g.font = '700 12px Vazirmatn, Tahoma, sans-serif';
  g.fillText('ایران', x + 227, y + 11);
  g.font = '700 30px Vazirmatn, Tahoma, sans-serif';
  g.fillText(fa(r.pick([10, 11, 20, 21, 22, 33, 40, 44, 50, 55, 66, 77, 88, 99])), x + 227, y + 35);
  g.strokeStyle = ink;
  g.lineWidth = 3;
  g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
}

function bikePlate(g, x, y, r, bg, ink) {
  const { w, h } = BIKE;
  g.fillStyle = bg;
  g.fillRect(x, y, w, h);
  g.fillStyle = '#17479e';
  g.fillRect(x, y, 20, h / 2);
  flag(g, x + 3, y + 8, 14, 10);
  g.fillStyle = ink;
  g.font = '700 40px Vazirmatn, Tahoma, sans-serif';
  g.fillText(fa(r.int(111, 999)), x + w / 2 + 10, y + 27);
  g.fillText(fa(r.int(11111, 99999)), x + w / 2, y + 71);
  g.strokeStyle = ink;
  g.lineWidth = 3;
  g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
}

function paint() {
  const c = document.createElement('canvas');
  c.width = TEX_W;
  c.height = TEX_H;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#e8e8e8';
  g.fillRect(0, 0, TEX_W, TEX_H);
  const r = new RNG(1402);
  const letters = ['ب', 'ج', 'د', 'س', 'ص', 'ط', 'ق', 'ل', 'م', 'ن', 'و', 'هـ', 'ی'];
  for (let i = 0; i < PRIVATE + TAXI + POLICE; i++) {
    const x = (i % CAR.cols) * CAR.w;
    const y = Math.floor(i / CAR.cols) * CAR.h;
    if (i < PRIVATE) carPlate(g, x, y, r, '#f7f7f4', '#15171b', r.pick(letters));
    else if (i < PRIVATE + TAXI) carPlate(g, x, y, r, '#f7c723', '#15171b', 'ت');
    else carPlate(g, x, y, r, '#1c6b3c', '#ffffff', 'پ');
  }
  for (let i = 0; i < BIKE.cols; i++) bikePlate(g, i * BIKE.w, BIKE.y, r, i === 7 ? '#1c6b3c' : '#f7f7f4', i === 7 ? '#ffffff' : '#15171b');
  return c;
}

/** The part of the texture (u, v, width, height) with plate `n` for a vehicle. */
function cell(vehicle) {
  const n = Math.abs(Math.imul(vehicle.id + 7, 2654435761 | 0)) >>> 8;
  const spec = vehicle.spec;
  if (spec.bike) {
    const i = spec.police ? 7 : n % 7;
    return [(i * BIKE.w) / TEX_W, 1 - (BIKE.y + BIKE.h) / TEX_H, BIKE.w / TEX_W, BIKE.h / TEX_H];
  }
  const i = spec.police ? PRIVATE + TAXI + (n % POLICE) : spec.kind === 'taxi' ? PRIVATE + (n % TAXI) : n % PRIVATE;
  return [((i % CAR.cols) * CAR.w) / TEX_W, 1 - ((Math.floor(i / CAR.cols) + 1) * CAR.h) / TEX_H, CAR.w / TEX_W, CAR.h / TEX_H];
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

export class PlateSet {
  constructor(scene) {
    const tex = new THREE.CanvasTexture(paint());
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshLambertMaterial({ map: tex });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aCell;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = aCell.xy + uv * aCell.zw;');
    };
    const geo = new THREE.PlaneGeometry(1, 1);
    this.cells = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
    geo.setAttribute('aCell', this.cells);
    this.mesh = new THREE.InstancedMesh(geo, mat, CAP);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < CAP; i++) this.mesh.setMatrixAt(i, ZERO);
    this.mesh.count = 0;
    this.used = new Uint8Array(CAP);
    scene.add(this.mesh);
  }

  /** Slots for a vehicle's plates (its `info.plates`), or null when all are taken. */
  alloc(vehicle) {
    const out = [];
    const uv = cell(vehicle);
    for (const p of vehicle.info.plates || []) {
      const s = this.used.indexOf(0);
      if (s < 0) break;
      this.used[s] = 1;
      this.cells.setXYZW(s, ...uv);
      out.push({ s, p });
    }
    this.cells.needsUpdate = true;
    this.fit();
    return out;
  }

  free(slots) {
    for (const { s } of slots) {
      this.used[s] = 0;
      this.mesh.setMatrixAt(s, ZERO);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fit();
  }

  fit() {
    this.mesh.count = this.used.lastIndexOf(1) + 1;
  }

  hide(slots) {
    for (const { s } of slots) this.mesh.setMatrixAt(s, ZERO);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Pose the plates of a body whose world matrix is `world`. */
  place(slots, world) {
    for (const { s, p } of slots) {
      _q.setFromEuler(_e.set(p.tilt || 0, p.f > 0 ? 0 : Math.PI, 0, 'XYZ'));
      _m.compose(_p.set(p.x || 0, p.y, p.z), _q, _s.set(p.w, p.h, 1)).premultiply(world);
      this.mesh.setMatrixAt(s, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

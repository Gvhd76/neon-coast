import { PRICES } from '../config/tuning.js';
import * as THREE from 'three';

/**
 * Weapon catalog. Every weapon fires while its button is held, at `rate` seconds per shot.
 * Guns are hitscan; `spread` (radians) is the aimed cone, `hip` multiplies it when firing
 * without aiming. `cls` picks the carry and aim poses: 'pistol' (one hand, two-handed aim) or
 * 'rifle' (carried by the grip, shouldered to aim). `scope` guns aim through a scope.
 */
export const WEAPONS = {
  fist: { id: 'fist', kind: 'melee', dmg: 11, range: 1.35, rate: 0.4, knock: 0.18, hands: 0 },
  bat: { id: 'bat', kind: 'melee', dmg: 30, range: 1.85, rate: 0.72, knock: 0.65, hands: 1, price: PRICES.weapons.bat },
  pistol: { id: 'pistol', kind: 'gun', cls: 'pistol', dmg: 25, range: 55, rate: 0.3, clip: 12, spread: 0.012, hip: 2, pellets: 1, reload: 1.1, hands: 1, kick: 0.035, price: PRICES.weapons.pistol, ammoPrice: PRICES.ammo.pistol, ammoPack: 36, maxAmmo: 240, start: 48 },
  smg: { id: 'smg', kind: 'gun', cls: 'rifle', dmg: 14, range: 45, rate: 0.085, clip: 30, spread: 0.03, hip: 1.8, pellets: 1, reload: 1.5, hands: 2, kick: 0.018, price: PRICES.weapons.smg, ammoPrice: PRICES.ammo.smg, ammoPack: 90, maxAmmo: 480, start: 120 },
  shotgun: { id: 'shotgun', kind: 'gun', cls: 'rifle', dmg: 14, range: 26, rate: 0.85, clip: 6, spread: 0.085, hip: 1.25, pellets: 8, reload: 1.9, hands: 2, kick: 0.11, price: PRICES.weapons.shotgun, ammoPrice: PRICES.ammo.shotgun, ammoPack: 18, maxAmmo: 96, start: 24 },
  m4: { id: 'm4', kind: 'gun', cls: 'rifle', dmg: 22, range: 80, rate: 0.105, clip: 30, spread: 0.014, hip: 2.4, pellets: 1, reload: 1.7, hands: 2, kick: 0.022, price: PRICES.weapons.m4, ammoPrice: PRICES.ammo.m4, ammoPack: 90, maxAmmo: 360, start: 90 },
  sniper: { id: 'sniper', kind: 'gun', cls: 'rifle', scope: true, dmg: 110, range: 200, rate: 1.3, clip: 5, spread: 0.0015, hip: 30, pellets: 1, reload: 2.4, hands: 2, kick: 0.09, price: PRICES.weapons.sniper, ammoPrice: PRICES.ammo.sniper, ammoPack: 10, maxAmmo: 50, start: 15 },
};

export const ORDER = ['fist', 'bat', 'pistol', 'smg', 'shotgun', 'm4', 'sniper'];

// ------------------------------------------------------------------ geometry
// Models are built in a "gun frame": origin at the centre of the grip (where the right hand
// holds it), +z along the barrel, +y up, +x the gun's left side. Each model also reports where
// the muzzle, the support (left) hand and the butt of the stock are, for the pose solver.
// Moving parts are separate meshes: `slide` (slide, bolt, pump or cocking handle: runs back on
// each shot), `mag` (comes out on a reload) and `handle` (charging handle pulled on a reload).

const C = {
  black: '#1b1d21',
  blackHi: '#2b2e34',
  metal: '#3b4048',
  steel: '#7d848e',
  polymer: '#24272c',
  tan: '#a8916b',
  tanDark: '#8a7656',
  wood: '#7a4a2a',
  woodDark: '#5a341c',
  olive: '#4a5238',
  glass: '#203458',
  neon: '#ff3d8b',
  rubber: '#121214',
  brass: '#c9a04a',
};

// Metalness, roughness per colour (metalness -1: glowing sight dot / reticle).
const SURF = {
  [C.black]: [0.55, 0.42],
  [C.blackHi]: [0.55, 0.36],
  [C.metal]: [0.85, 0.34],
  [C.steel]: [0.95, 0.24],
  [C.polymer]: [0.0, 0.62],
  [C.tan]: [0.0, 0.72],
  [C.tanDark]: [0.0, 0.75],
  [C.wood]: [0.0, 0.45],
  [C.woodDark]: [0.0, 0.5],
  [C.olive]: [0.0, 0.7],
  [C.glass]: [0.4, 0.04],
  [C.neon]: [-1, 0.5],
  [C.rubber]: [0.0, 0.92],
  [C.brass]: [0.95, 0.28],
};

class GunBuilder {
  constructor() {
    this.parts = { body: [] };
    this.geos = this.parts.body;
  }

  /** Following pieces go into a named moving part ('slide', 'mag', 'handle'), or back to 'body'. */
  to(name) {
    if (!this.parts[name]) this.parts[name] = [];
    this.geos = this.parts[name];
    return this;
  }

  push(g, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
    g.translate(x, y, z);
    const c = new THREE.Color(color);
    const sf = SURF[color] || [0.1, 0.55];
    const n = g.attributes.position.count;
    const cols = new Float32Array(n * 3);
    const mats = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      cols.set([c.r, c.g, c.b], i * 3);
      mats.set(sf, i * 2);
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.setAttribute('aMat', new THREE.BufferAttribute(mats, 2));
    g.deleteAttribute('uv');
    this.geos.push(g.index ? g.toNonIndexed() : g);
    return this;
  }

  /** Box centred at (x, y, z), optional Euler rotation. */
  box(w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0) {
    return this.push(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }

  /** Cylinder along z (front radius r1, back radius r0). */
  cyl(r0, r1, len, x, y, z, color, segs = 10, rx = 0, ry = 0) {
    const g = new THREE.CylinderGeometry(r1, r0, len, segs, 1, false);
    g.rotateX(Math.PI / 2); // +y -> +z: the "top" (r1) faces forward
    return this.push(g, color, x, y, z, rx, ry, 0);
  }

  /** Tube along z (open ring with a wall), e.g. a muzzle or a scope bell. */
  ring(r, wall, len, x, y, z, color, segs = 12) {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, r, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, r - wall, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, curveSegments: segs });
    g.translate(0, 0, -len / 2);
    return this.push(g, color, x, y, z);
  }

  /** Cylinder along y. */
  cylY(r, len, x, y, z, color, segs = 10) {
    return this.push(new THREE.CylinderGeometry(r, r, len, segs, 1, false), color, x, y, z);
  }

  /** Cylinder along x. */
  cylX(r, len, x, y, z, color, segs = 8) {
    const g = new THREE.CylinderGeometry(r, r, len, segs, 1, false);
    g.rotateZ(Math.PI / 2);
    return this.push(g, color, x, y, z);
  }

  /** Sphere (knobs, sight dots). */
  ball(r, x, y, z, color, sx = 1, sy = 1, sz = 1) {
    const g = new THREE.SphereGeometry(r, 8, 6);
    g.scale(sx, sy, sz);
    return this.push(g, color, x, y, z);
  }

  /** Side profile (z, y points) extruded across x: stocks, grips, guards. */
  profile(pts, width, x, color, rx = 0) {
    const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 });
    // Shape x -> gun z, shape y -> gun y, extrusion -> gun -x (a proper rotation keeps the winding).
    g.rotateY(-Math.PI / 2);
    g.translate(x + width / 2, 0, 0);
    return this.push(g, color, 0, 0, 0, rx);
  }

  /** Picatinny-style rail: a strip with cross slots. */
  rail(len, x, y, z, w = 0.022, color = C.black) {
    this.box(w, 0.008, len, x, y, z, color);
    const n = Math.max(2, Math.floor(len / 0.012));
    for (let i = 0; i < n; i++) this.box(w + 0.002, 0.004, 0.004, x, y + 0.006, z - len / 2 + (i + 0.5) * (len / n), C.blackHi);
    return this;
  }

  /** Trigger, trigger guard. */
  trigger(z = 0.03, y = 0.0, color = C.black) {
    this.box(0.022, 0.005, 0.05, 0, y - 0.006, z, color);
    this.box(0.022, 0.024, 0.005, 0, y + 0.005, z + 0.025, color);
    this.box(0.006, 0.02, 0.006, 0, y + 0.008, z - 0.002, C.steel, 0.3);
    return this;
  }

  /** Sling swivel loop at (x, y, z). */
  swivel(x, y, z) {
    const g = new THREE.TorusGeometry(0.009, 0.002, 4, 10);
    g.rotateY(Math.PI / 2);
    return this.push(g, C.steel, x, y, z);
  }

  build() {
    const out = {};
    for (const [name, list] of Object.entries(this.parts)) {
      if (!list.length) continue;
      let count = 0;
      for (const g of list) count += g.attributes.position.count;
      const geo = new THREE.BufferGeometry();
      for (const [attr, k] of [['position', 3], ['normal', 3], ['color', 3], ['aMat', 2]]) {
        const arr = new Float32Array(count * k);
        let o = 0;
        for (const g of list) {
          arr.set(g.attributes[attr].array, o);
          o += g.attributes[attr].array.length;
        }
        geo.setAttribute(attr, new THREE.BufferAttribute(arr, k));
      }
      for (const g of list) g.dispose();
      geo.computeBoundingSphere();
      out[name] = geo;
    }
    return out;
  }
}

const MODELS = {
  bat() {
    const b = new GunBuilder();
    b.cyl(0.016, 0.017, 0.2, 0, 0, 0.02, '#2a1d14', 8); // taped handle
    for (let i = 0; i < 6; i++) b.cyl(0.0175, 0.0175, 0.006, 0, 0, -0.06 + i * 0.03, '#1e140e', 8); // tape wraps
    b.cyl(0.02, 0.02, 0.012, 0, 0, -0.085, '#1a1a1a', 8); // knob
    b.cyl(0.018, 0.026, 0.3, 0, 0, 0.27, '#c98b4b', 10);
    b.cyl(0.026, 0.032, 0.28, 0, 0, 0.56, '#d99a57', 10);
    b.cyl(0.032, 0.03, 0.02, 0, 0, 0.71, '#c98b4b', 10);
    return { parts: b.build(), muzzle: [0, 0, 0.7] };
  },

  pistol() {
    const b = new GunBuilder();
    // Frame: grip with a beavertail and texture panels, dust cover with a rail, squared guard.
    b.profile([[-0.032, 0.012], [0.006, 0.012], [0.024, -0.075], [0.018, -0.092], [-0.026, -0.092], [-0.048, 0.0], [-0.05, 0.012]], 0.029, 0, C.polymer);
    for (let i = 0; i < 4; i++) b.box(0.031, 0.009, 0.03, 0, -0.07 + i * 0.019, -0.012 - i * 0.004, C.black, 0.26);
    b.box(0.024, 0.008, 0.03, 0, 0.012, -0.05, C.polymer, -0.25); // beavertail
    b.box(0.027, 0.028, 0.15, 0, 0.033, 0.048, C.polymer); // dust cover
    b.rail(0.045, 0, 0.016, 0.1, 0.018);
    b.profile([[0.008, 0.02], [0.062, 0.02], [0.066, 0.0], [0.058, -0.012], [0.012, -0.012], [0.008, -0.006]], 0.02, 0, C.polymer); // guard
    b.box(0.006, 0.02, 0.006, 0, 0.004, 0.032, C.black, 0.3); // trigger
    b.box(0.004, 0.006, 0.01, 0.015, 0.025, 0.014, C.black); // mag release (left)
    b.box(0.003, 0.004, 0.03, 0.0155, 0.043, 0.035, C.black); // slide stop
    b.box(0.003, 0.006, 0.008, 0.0155, 0.04, 0.075, C.black); // takedown lever
    b.box(0.012, 0.016, 0.012, 0, 0.07, -0.063, C.metal); // hammer
    b.cyl(0.0085, 0.0085, 0.02, 0, 0.066, 0.136, C.steel, 10); // barrel crown
    b.box(0.018, 0.014, 0.03, 0, 0.074, 0.065, C.steel); // barrel hood (seen in the port)
    // Slide.
    b.to('slide');
    b.box(0.029, 0.033, 0.19, 0, 0.066, 0.04, C.metal);
    b.box(0.022, 0.006, 0.17, 0, 0.085, 0.04, C.blackHi); // top flat
    for (let i = 0; i < 6; i++) b.box(0.031, 0.024, 0.003, 0, 0.066, -0.048 + i * 0.007, C.black); // rear serrations
    for (let i = 0; i < 4; i++) b.box(0.031, 0.018, 0.003, 0, 0.068, 0.1 + i * 0.007, C.black); // front serrations
    b.box(0.003, 0.016, 0.034, -0.0145, 0.073, 0.065, '#0b0c0e'); // ejection port (right)
    b.box(0.003, 0.004, 0.02, -0.0152, 0.078, 0.045, C.steel); // extractor
    b.box(0.006, 0.009, 0.008, 0, 0.087, 0.124, C.black); // front sight
    b.ball(0.0018, 0, 0.09, 0.1285, C.neon);
    b.box(0.022, 0.009, 0.009, 0, 0.087, -0.045, C.black); // rear sight
    for (const sx of [0.006, -0.006]) b.ball(0.0016, sx, 0.089, -0.0402, C.neon);
    // Magazine (only the base plate shows).
    b.to('mag');
    b.box(0.022, 0.09, 0.032, 0, -0.045, -0.012, C.black, 0.26);
    b.box(0.031, 0.009, 0.046, 0, -0.096, -0.025, C.black);
    return { parts: b.build(), muzzle: [0, 0.066, 0.145], support: [0.022, -0.035, 0.006], slideTravel: 0.026, magAt: [0, -0.1, -0.028], charge: [0, 0.07, -0.03], lockBack: true };
  },

  smg() {
    const b = new GunBuilder();
    b.profile([[-0.024, 0.012], [0.012, 0.012], [0.026, -0.08], [0.016, -0.09], [-0.022, -0.09], [-0.03, -0.04]], 0.03, 0, C.polymer); // pistol grip
    for (let i = 0; i < 3; i++) b.box(0.032, 0.004, 0.028, 0, -0.06 + i * 0.02, -0.004 - i * 0.004, C.black, 0.3);
    b.box(0.044, 0.058, 0.27, 0, 0.042, 0.06, C.black); // receiver
    b.box(0.046, 0.02, 0.24, 0, 0.022, 0.06, C.polymer); // lower
    b.box(0.004, 0.022, 0.05, -0.0235, 0.05, 0.08, '#0b0c0e'); // ejection port
    b.box(0.004, 0.012, 0.13, 0.0235, 0.058, 0.19, '#0b0c0e'); // cocking slot (left)
    b.rail(0.17, 0, 0.076, 0.05);
    b.cyl(0.025, 0.025, 0.13, 0, 0.04, 0.255, C.polymer, 12); // handguard
    for (let i = 0; i < 4; i++) b.box(0.052, 0.008, 0.012, 0, 0.04, 0.215 + i * 0.026, C.black); // vents
    b.cyl(0.009, 0.009, 0.07, 0, 0.042, 0.355, C.steel, 10); // barrel
    b.ring(0.012, 0.004, 0.03, 0, 0.042, 0.385, C.black); // muzzle
    b.box(0.034, 0.018, 0.022, 0, 0.012, 0.112, C.black); // mag well
    b.box(0.006, 0.008, 0.012, 0.024, 0.016, 0.09, C.steel); // mag release
    b.box(0.012, 0.006, 0.02, 0.024, 0.03, 0.0, C.steel); // selector
    // Folding stock: two rods and a butt plate.
    for (const sx of [0.016, -0.016]) b.cyl(0.005, 0.005, 0.2, sx, 0.045, -0.15, C.steel, 6);
    b.box(0.045, 0.085, 0.016, 0, 0.032, -0.255, C.rubber);
    b.swivel(0, 0.0, -0.05);
    // Compact red-dot with the neon lens.
    b.box(0.026, 0.012, 0.05, 0, 0.088, 0.03, C.black);
    b.box(0.004, 0.03, 0.04, 0.012, 0.108, 0.03, C.black);
    b.box(0.004, 0.03, 0.04, -0.012, 0.108, 0.03, C.black);
    b.box(0.028, 0.005, 0.042, 0, 0.125, 0.03, C.black);
    b.box(0.018, 0.018, 0.002, 0, 0.108, 0.05, C.glass);
    b.ball(0.0022, 0, 0.108, 0.0505, C.neon);
    b.trigger(0.03, 0.01);
    b.to('slide'); // cocking handle runs with the bolt
    b.box(0.012, 0.012, 0.03, 0.026, 0.058, 0.2, C.steel);
    b.cylX(0.006, 0.03, 0.04, 0.058, 0.205, C.black);
    b.to('mag');
    b.box(0.024, 0.15, 0.038, 0, -0.055, 0.115, C.black, -0.14);
    for (let i = 0; i < 3; i++) b.box(0.025, 0.004, 0.03, 0, -0.04 - i * 0.035, 0.112 + i * 0.005, C.blackHi, -0.14);
    b.box(0.026, 0.01, 0.042, 0, -0.13, 0.126, C.polymer, -0.14);
    return { parts: b.build(), muzzle: [0, 0.042, 0.4], support: [0, 0.008, 0.25], stock: [0, 0.034, -0.262], slideTravel: 0.05, magAt: [0, -0.07, 0.12], charge: [0.03, 0.06, 0.2] };
  },

  shotgun() {
    const b = new GunBuilder();
    // Walnut stock with a pistol-grip wrist, comb and a rubber pad.
    b.profile([[-0.33, 0.06], [-0.18, 0.068], [-0.06, 0.06], [-0.02, 0.05], [0.012, 0.012], [0.02, -0.03], [0.0, -0.075], [-0.04, -0.075], [-0.06, -0.03], [-0.14, -0.05], [-0.33, -0.07]], 0.04, 0, C.wood);
    b.box(0.044, 0.135, 0.02, 0, -0.005, -0.34, C.rubber, -0.05); // recoil pad
    for (let i = 0; i < 4; i++) b.box(0.042, 0.004, 0.024, 0, -0.06 + i * 0.012, -0.018, C.woodDark, 0.42); // checkering
    b.box(0.046, 0.072, 0.2, 0, 0.043, 0.085, C.black); // receiver
    b.box(0.004, 0.026, 0.06, -0.023, 0.05, 0.09, '#0b0c0e'); // ejection port
    b.box(0.03, 0.012, 0.05, 0, 0.0, 0.08, '#0b0c0e'); // loading port
    b.box(0.03, 0.01, 0.2, 0, 0.083, 0.085, C.blackHi); // top
    b.cylX(0.0035, 0.05, 0, 0.02, 0.02, C.steel); // safety
    b.cyl(0.0125, 0.0125, 0.5, 0, 0.062, 0.435, C.metal, 12); // barrel
    b.ring(0.0135, 0.004, 0.015, 0, 0.062, 0.68, C.metal);
    b.cyl(0.0105, 0.0105, 0.43, 0, 0.028, 0.405, C.black, 12); // magazine tube
    b.box(0.03, 0.05, 0.014, 0, 0.045, 0.62, C.black); // barrel clamp
    b.cyl(0.011, 0.011, 0.01, 0, 0.028, 0.62, C.steel, 8); // tube cap
    b.box(0.006, 0.008, 0.006, 0, 0.078, 0.672, C.steel); // bead sight
    b.ball(0.0022, 0, 0.083, 0.672, C.brass);
    b.swivel(0, 0.014, 0.62);
    b.swivel(0, -0.07, -0.26);
    b.trigger(0.035, 0.008);
    b.to('slide'); // pump (fore-end) and its action bars
    b.cyl(0.021, 0.021, 0.17, 0, 0.032, 0.34, C.woodDark, 12);
    for (let i = 0; i < 6; i++) b.cyl(0.0225, 0.0225, 0.006, 0, 0.032, 0.27 + i * 0.026, C.wood, 12);
    for (const sx of [0.012, -0.012]) b.box(0.003, 0.004, 0.16, sx, 0.03, 0.19, C.steel);
    return { parts: b.build(), muzzle: [0, 0.062, 0.69], support: [0, -0.002, 0.34], stock: [0, -0.012, -0.342], slideTravel: 0.085, pump: true, loadAt: [0, -0.012, 0.08] };
  },

  m4() {
    const b = new GunBuilder();
    b.profile([[-0.024, 0.012], [0.012, 0.012], [0.03, -0.085], [0.02, -0.098], [-0.018, -0.098], [-0.03, -0.04]], 0.03, 0, C.black); // pistol grip
    for (let i = 0; i < 4; i++) b.box(0.031, 0.004, 0.026, 0, -0.07 + i * 0.016, -0.008 - i * 0.005, C.blackHi, 0.36);
    b.box(0.04, 0.05, 0.2, 0, 0.03, 0.05, C.black); // lower receiver
    b.box(0.036, 0.04, 0.075, 0, 0.0, 0.105, C.black); // magazine well
    b.box(0.006, 0.009, 0.012, 0.022, 0.02, 0.085, C.steel); // mag release
    b.box(0.014, 0.004, 0.022, 0.021, 0.042, 0.0, C.steel); // selector
    for (const z of [-0.035, 0.125]) b.cylX(0.004, 0.044, 0, 0.032, z, C.steel); // takedown pins
    b.box(0.042, 0.046, 0.22, 0, 0.075, 0.06, C.black); // upper receiver
    b.box(0.004, 0.022, 0.05, -0.022, 0.075, 0.07, '#0b0c0e'); // ejection port
    b.box(0.008, 0.02, 0.016, -0.024, 0.08, 0.042, C.black); // brass deflector
    b.cylX(0.008, 0.012, 0.024, 0.08, 0.02, C.metal); // forward assist
    b.rail(0.22, 0, 0.102, 0.06);
    // Free-float handguard with rails on four sides and a vertical grip ahead of the magwell.
    b.box(0.048, 0.048, 0.25, 0, 0.072, 0.29, C.blackHi);
    for (let i = 0; i < 5; i++) for (const sx of [0.025, -0.025]) b.box(0.003, 0.012, 0.03, sx, 0.072, 0.2 + i * 0.045, '#0b0c0e');
    b.rail(0.25, 0, 0.1, 0.29, 0.02);
    b.box(0.02, 0.008, 0.25, 0, 0.044, 0.29, C.black);
    b.box(0.008, 0.02, 0.25, 0.028, 0.072, 0.29, C.black);
    b.box(0.008, 0.02, 0.25, -0.028, 0.072, 0.29, C.black);
    b.cyl(0.0095, 0.0095, 0.16, 0, 0.074, 0.49, C.metal, 10); // barrel
    b.box(0.01, 0.045, 0.012, 0, 0.1, 0.44, C.black, 0.15); // front sight post
    b.box(0.02, 0.012, 0.03, 0, 0.08, 0.44, C.black);
    b.ring(0.012, 0.0035, 0.045, 0, 0.074, 0.585, C.black); // flash hider
    for (let i = 0; i < 3; i++) b.box(0.026, 0.004, 0.026, 0, 0.074, 0.57 + i * 0.013, C.rubber);
    // Holographic sight with the neon reticle.
    b.box(0.032, 0.014, 0.06, 0, 0.116, 0.04, C.black);
    b.box(0.005, 0.036, 0.05, 0.015, 0.14, 0.04, C.black);
    b.box(0.005, 0.036, 0.05, -0.015, 0.14, 0.04, C.black);
    b.box(0.035, 0.006, 0.055, 0, 0.16, 0.04, C.black);
    b.box(0.024, 0.024, 0.002, 0, 0.138, 0.064, C.glass);
    b.ball(0.0028, 0, 0.138, 0.0645, C.neon);
    // Buffer tube and adjustable stock.
    b.cyl(0.016, 0.016, 0.17, 0, 0.068, -0.125, C.black, 12);
    b.profile([[-0.28, 0.09], [-0.15, 0.09], [-0.14, 0.03], [-0.17, 0.005], [-0.28, -0.005]], 0.042, 0, C.tan);
    b.box(0.036, 0.022, 0.1, 0, 0.1, -0.2, C.tanDark); // cheek riser
    b.box(0.045, 0.1, 0.016, 0, 0.044, -0.285, C.rubber); // butt pad
    b.swivel(0, -0.012, -0.24);
    b.trigger(0.03, 0.008);
    b.to('slide'); // bolt carrier face, seen through the port
    b.box(0.004, 0.016, 0.04, -0.0205, 0.075, 0.07, C.steel);
    b.to('handle'); // T-shaped charging handle
    b.box(0.012, 0.008, 0.06, 0, 0.1, -0.03, C.black);
    b.box(0.034, 0.01, 0.014, 0, 0.1, -0.06, C.black);
    b.to('mag'); // curved 30-round magazine
    b.box(0.026, 0.07, 0.066, 0, -0.06, 0.108, C.tan, -0.06);
    b.box(0.026, 0.06, 0.066, 0, -0.118, 0.119, C.tan, -0.2);
    b.box(0.026, 0.05, 0.066, 0, -0.165, 0.134, C.tan, -0.34);
    for (const y of [-0.06, -0.115]) b.box(0.0275, 0.03, 0.006, 0, y, 0.08 + (y + 0.06) * -0.2, C.tanDark, -0.1);
    b.box(0.028, 0.01, 0.07, 0, -0.192, 0.146, C.tanDark, -0.34);
    return { parts: b.build(), muzzle: [0, 0.074, 0.61], support: [0, 0.03, 0.3], stock: [0, 0.046, -0.293], slideTravel: 0.03, magAt: [0, -0.06, 0.11], charge: [0, 0.1, -0.06], handleTravel: 0.06 };
  },

  sniper() {
    const b = new GunBuilder();
    // Thumbhole stock, cheek rest, forend, butt pad.
    b.profile([[-0.37, 0.05], [-0.06, 0.05], [0.0, 0.02], [0.03, 0.0], [0.04, 0.03], [0.46, 0.04], [0.46, 0.0], [0.04, 0.0], [0.03, -0.09], [-0.02, -0.09], [-0.06, -0.03], [-0.12, -0.03], [-0.15, -0.09], [-0.37, -0.08]], 0.046, 0, C.olive);
    b.box(0.04, 0.028, 0.15, 0, 0.062, -0.2, C.black); // cheek rest
    for (const sx of [0.018, -0.018]) b.cylY(0.004, 0.02, sx, 0.05, -0.2, C.steel, 6);
    b.box(0.05, 0.14, 0.02, 0, -0.018, -0.37, C.rubber); // butt pad
    b.box(0.052, 0.012, 0.3, 0, 0.0, 0.27, '#3e452f');
    b.cyl(0.02, 0.02, 0.24, 0, 0.07, 0.05, C.metal, 14); // action
    b.box(0.004, 0.02, 0.06, -0.02, 0.075, 0.06, '#0b0c0e'); // ejection port
    b.box(0.03, 0.042, 0.07, 0, -0.012, 0.085, C.black); // magazine well
    b.cyl(0.014, 0.0105, 0.62, 0, 0.075, 0.48, C.metal, 12); // fluted barrel
    for (const [fx, fy] of [[0, 0.0135], [0.0135, 0], [-0.0135, 0]]) b.box(0.004, 0.004, 0.42, fx, 0.075 + fy, 0.45, C.black);
    b.box(0.034, 0.03, 0.06, 0, 0.075, 0.815, C.black); // muzzle brake
    for (const sx of [0.0175, -0.0175]) b.box(0.002, 0.014, 0.012, sx, 0.075, 0.81, '#0b0c0e');
    b.box(0.036, 0.012, 0.03, 0, 0.075, 0.815, C.rubber);
    // Scope: tube, bells, turrets, rings and lenses.
    b.cyl(0.016, 0.016, 0.28, 0, 0.138, 0.05, C.black, 14);
    b.cyl(0.016, 0.027, 0.07, 0, 0.138, 0.225, C.black, 14);
    b.ring(0.027, 0.003, 0.04, 0, 0.138, 0.28, C.black, 14);
    b.cyl(0.021, 0.016, 0.05, 0, 0.138, -0.115, C.black, 14);
    b.ring(0.021, 0.003, 0.03, 0, 0.138, -0.15, C.rubber, 14);
    b.cylY(0.012, 0.03, 0, 0.165, 0.05, C.blackHi, 12);
    for (let i = 0; i < 8; i++) b.box(0.002, 0.026, 0.004, Math.cos(i * 0.785) * 0.0125, 0.166, 0.05 + Math.sin(i * 0.785) * 0.0125, C.black);
    b.cylX(0.012, 0.03, 0.026, 0.138, 0.05, C.blackHi, 12);
    for (const z of [-0.02, 0.12]) {
      b.box(0.04, 0.012, 0.02, 0, 0.105, z, C.black);
      b.box(0.038, 0.04, 0.016, 0, 0.122, z, C.blackHi);
      b.cylX(0.003, 0.046, 0, 0.122, z, C.steel, 6);
    }
    b.cyl(0.024, 0.024, 0.003, 0, 0.138, 0.29, C.glass, 14);
    b.ball(0.003, 0.008, 0.146, 0.292, C.neon);
    b.cyl(0.018, 0.018, 0.003, 0, 0.138, -0.16, C.glass, 14);
    // Folded bipod.
    for (const sx of [0.012, -0.012]) b.cyl(0.004, 0.004, 0.2, sx, -0.008, 0.37, C.black, 6);
    b.box(0.04, 0.02, 0.02, 0, 0.002, 0.46, C.black);
    b.swivel(0, -0.075, -0.3);
    b.trigger(0.03, 0.006);
    b.to('slide'); // bolt and handle (cycled between shots)
    b.cyl(0.012, 0.012, 0.06, 0, 0.07, -0.055, C.steel, 10);
    b.cylX(0.0045, 0.05, -0.036, 0.07, -0.045, C.steel);
    b.ball(0.009, -0.062, 0.064, -0.045, C.black);
    b.to('mag');
    b.box(0.028, 0.05, 0.066, 0, -0.03, 0.085, C.black);
    b.box(0.03, 0.008, 0.07, 0, -0.056, 0.085, C.blackHi);
    return { parts: b.build(), muzzle: [0, 0.075, 0.85], support: [0, -0.005, 0.26], stock: [0, -0.008, -0.382], eye: [0, 0.138, -0.2], slideTravel: 0.075, bolt: true, magAt: [0, -0.05, 0.085], charge: [-0.062, 0.064, -0.045] };
  },
};

const cache = new Map();
let material = null;

/**
 * Gun material: PBR per vertex (anodised aluminium, blued steel, polymer, wood, rubber, glass)
 * with glowing sight dots. Metals are toned down where there is no environment map to reflect.
 */
export function weaponMaterial() {
  if (!material) {
    material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.5, envMapIntensity: 1.2 });
    material.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aMat;\nvarying vec2 vMat;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vMat;')
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
metalnessFactor = max(vMat.x, 0.0);
roughnessFactor = vMat.y;
#ifndef USE_ENVMAP
metalnessFactor *= 0.35;
roughnessFactor = max(roughnessFactor, 0.35);
#endif`,
        )
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vMat.x < -0.5) totalEmissiveRadiance += diffuseColor.rgb * 2.5;');
    };
    material.customProgramCacheKey = () => 'nc-gun';
  }
  return material;
}

/** The scene's reflection map for gun metal. */
export function setWeaponEnvMap(tex) {
  const m = weaponMaterial();
  const first = !m.envMap;
  m.envMap = tex;
  if (first) m.needsUpdate = true;
}

/** { parts: { body, slide?, mag?, handle? }, muzzle, support, stock, eye, ... } for a weapon id. */
export function weaponModel(id) {
  if (!MODELS[id]) return null;
  if (!cache.has(id)) cache.set(id, MODELS[id]());
  return cache.get(id);
}

/** Mesh of a weapon in its gun frame (null for fists); moving parts are named children. */
export function createWeaponMesh(id) {
  const info = weaponModel(id);
  if (!info) return null;
  const mat = weaponMaterial();
  const m = new THREE.Mesh(info.parts.body, mat);
  m.castShadow = false;
  m.name = `weapon-${id}`;
  for (const name of ['slide', 'mag', 'handle']) {
    if (!info.parts[name]) continue;
    const part = new THREE.Mesh(info.parts[name], mat);
    part.name = name;
    m.add(part);
  }
  return m;
}

/** A weapon lying in the world, on its side (spins around +y). */
export function createPickupMesh(id) {
  const m = createWeaponMesh(id);
  if (!m) return null;
  const g = new THREE.Group();
  m.rotation.z = Math.PI / 2;
  const s = id === 'sniper' || id === 'm4' || id === 'shotgun' ? 1.05 : 1.4;
  m.scale.setScalar(s);
  m.position.z = -0.12 * s;
  g.add(m);
  return g;
}

// Muzzle flash: crossed additive cards (side views) and a star (front view), shown for a frame
// or two after each shot.
let FLASH = null;
function flashParts() {
  if (FLASH) return FLASH;
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 64;
  const x = cv.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,250,225,1)');
  g.addColorStop(0.25, 'rgba(255,205,110,0.9)');
  g.addColorStop(0.6, 'rgba(255,120,30,0.35)');
  g.addColorStop(1, 'rgba(255,90,20,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(2.4, 2.0, 1.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
  const geos = [];
  for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    const p = new THREE.PlaneGeometry(0.07, 0.24);
    p.rotateX(Math.PI / 2);
    p.rotateZ(a);
    p.translate(0, 0, 0.1);
    geos.push(p);
  }
  const front = new THREE.CircleGeometry(0.06, 7);
  geos.push(front);
  let n = 0;
  for (const p of geos) n += (p.index ? p.toNonIndexed() : p).attributes.position.count;
  const pos = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  let o = 0;
  for (const p0 of geos) {
    const p = p0.index ? p0.toNonIndexed() : p0;
    pos.set(p.attributes.position.array, o * 3);
    uv.set(p.attributes.uv.array, o * 2);
    o += p.attributes.position.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeBoundingSphere();
  FLASH = { geo, mat };
  return FLASH;
}

/**
 * Puts a weapon in a character's hands (or removes it). The model hangs off `ch.weaponMesh`,
 * a pivot the animator moves between the right hand (carrying) and the chest (aiming).
 */
export function holdWeapon(ch, id) {
  if (ch.weaponId === id) return;
  ch.weaponId = id;
  if (ch.weaponMesh) {
    ch.weaponMesh.parent?.remove(ch.weaponMesh);
    ch.weaponMesh = null;
  }
  ch.anim.weapon = null;
  const m = createWeaponMesh(id);
  if (!m) return;
  const pivot = new THREE.Group();
  pivot.name = 'weapon-pivot';
  pivot.add(m);
  const info = weaponModel(id);
  const parts = { slide: m.getObjectByName('slide'), mag: m.getObjectByName('mag'), handle: m.getObjectByName('handle'), flash: null };
  if (info.muzzle && WEAPONS[id].kind === 'gun') {
    const F = flashParts();
    const fl = new THREE.Mesh(F.geo, F.mat);
    fl.position.set(info.muzzle[0], info.muzzle[1], info.muzzle[2]);
    fl.visible = false;
    fl.frustumCulled = false;
    fl.renderOrder = 3;
    m.add(fl);
    parts.flash = fl;
  }
  ch.weaponMesh = pivot;
  ch.anim.setWeapon(pivot, WEAPONS[id], info, parts);
}

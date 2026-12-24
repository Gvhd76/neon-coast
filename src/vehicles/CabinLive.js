import * as THREE from 'three';
import { dialFace, stickOf } from './Cabin.js';

// What moves inside the car the player drives: the needles over dials with real figures, and the
// gear stick, with the driver's right hand on it while a gear is changed. One set for the whole
// game, moved from car to car.

const REACH = 0.62; // s: hand to the stick, the change, hand back to the wheel
const SWEEP = 1.5 * Math.PI;
const FIRST = 1.25 * Math.PI;
const _z = new THREE.Vector3(0, 0, 1);

/** Where each gear is in the gate: across (+ towards the passenger), forward. */
const GATE = { '-1': [1.25, -1], 0: [0, 0], 1: [-1, 1], 2: [-1, -1], 3: [0, 1], 4: [0, -1], 5: [1, 1], 6: [1, -1] };

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class CabinLive {
  constructor() {
    this.car = null;
    this.t = Infinity; // time into a gear change
    this.gear = 0;
    this.tilt = [0, 0];
    this.hand = 0; // how far the right hand has gone over to the stick
    this.knob = new THREE.Vector3(); // where the knob is (car frame)
    this.panel = new THREE.Group();
    this.panel.matrixAutoUpdate = false;
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.1125), new THREE.MeshBasicMaterial());
    this.face.position.z = 0.0095;
    const needle = new THREE.PlaneGeometry(1, 0.0032);
    needle.translate(0.36, 0, 0);
    const red = (this.red = new THREE.MeshBasicMaterial({ color: '#ff6238' }));
    this.needles = [[-0.078, 0, 0.049], [0.078, 0, 0.049], [0, 0.024, 0.021], [0, -0.026, 0.021]].map(([x, y, r]) => {
      const m = new THREE.Mesh(needle, red);
      m.position.set(x, y, 0.011);
      m.scale.set(r * 0.95, r / 0.049, 1);
      this.panel.add(m);
      return m;
    });
    this.values = [0, 0, 0.5, 0.3];
    this.panel.add(this.face);
    this.stick = new THREE.Mesh();
    this.stick.rotation.order = 'ZXY';
  }

  leave() {
    const v = this.car;
    this.car = null;
    this.hand = 0;
    this.panel.removeFromParent();
    this.stick.removeFromParent();
    if (v?.cabinMesh) v.cabinMesh.geometry = v.geo.cabin;
  }

  enter(v) {
    this.car = v;
    const I = v.info.cabin;
    this.face.material.map = dialFace(I, v.spec.maxSpeed * 3.6, v.spec.engine.redline).tex;
    this.face.material.needsUpdate = true;
    this.panel.matrix.fromArray(I.dials);
    this.stick.geometry = stickOf(v.model);
    this.stick.position.set(...I.gear);
    this.gear = v.gear;
    this.t = Infinity;
    v.cabinMesh.add(this.panel, this.stick);
    // (The shared model has a gear stick of its own, at its very end.)
    v.cabinMesh.geometry = withoutStick(v.geo.cabin, I.fixed);
  }

  update(dt, player, night) {
    const v = player.vehicle && player.state === 'drive' && player.vehicle.info.cabin && !player.vehicle.wrecked ? player.vehicle : null;
    if (v !== this.car) {
      this.leave();
      if (v) this.enter(v);
    }
    if (!v) return;
    this.stick.material = v.cabinMesh.material;
    const F = dialFace(v.info.cabin, v.spec.maxSpeed * 3.6, v.spec.engine.redline);
    this.face.material.color.setScalar(0.5 + 0.65 * night);
    this.red.color.set('#ff6238').multiplyScalar(0.75 + 0.7 * night);
    const heat = 0.42 + 0.25 * Math.min(1, v.rpm / v.spec.engine.redline);
    const want = [(v.speed * 3.6) / F.most, v.rpm / F.revs, v.fuel, heat];
    for (let i = 0; i < 4; i++) {
      this.values[i] += (Math.min(1.02, Math.max(0, want[i])) - this.values[i]) * (1 - Math.exp(-(i > 1 ? 1.5 : 14) * dt));
      this.needles[i].quaternion.setFromAxisAngle(_z, FIRST - SWEEP * this.values[i]);
    }
    // Changing gear: over to the stick, through the gate, back to the wheel.
    this.t += dt;
    if (v.gear !== this.gear) {
      if (this.t > REACH) this.t = 0;
      else if (this.t > REACH * 0.6) this.t = REACH * 0.3; // (the next one follows at once)
      this.gear = v.gear;
    }
    const k = this.t / REACH;
    this.hand = k < 1 ? smooth(0, 0.32, k) * (1 - smooth(0.68, 1, k)) : 0;
    if (k > 0.3) {
      const [a, f] = GATE[Math.max(-1, Math.min(6, this.gear))] || GATE[0];
      const q = 1 - Math.exp(-22 * dt);
      this.tilt[0] += (a * 0.13 - this.tilt[0]) * q;
      this.tilt[1] += (f * 0.2 - this.tilt[1]) * q;
    }
    // (Forward is +z; across, the passenger sits towards -x.)
    this.stick.rotation.set(this.tilt[1], 0, this.tilt[0]);
    this.knob.set(0, 0.205, 0).applyEuler(this.stick.rotation).add(this.stick.position);
  }
}

const CUT = new WeakMap();
function withoutStick(geo, n) {
  let g = CUT.get(geo);
  if (!g) {
    g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a);
    g.boundingSphere = geo.boundingSphere;
    g.setDrawRange(0, n);
    CUT.set(geo, g);
  }
  return g;
}

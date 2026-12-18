import * as THREE from 'three';
import { MeshBuilder } from '../world/MeshBuilder.js';
import { damp, dampAngle } from '../core/math.js';

const col = (c) => new THREE.Color(c);

/**
 * Police helicopter: low-poly body with spinning rotors and a searchlight (an additive beam and
 * a pool of light on the ground, so no real light is added to the scene). It circles above
 * its target, lagging behind fast cars.
 */
export class Helicopter {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    const b = new MeshBuilder();
    const dark = col('#151a24');
    const blue = col('#24418f');
    const white = col('#e9edf2');
    b.box(0, 0, 0, 1.9, 1.7, 4.2, blue);
    b.box(0, 0.62, 0.4, 1.92, 0.5, 2.6, white);
    b.box(0, -0.05, 2.45, 1.6, 1.3, 0.9, col('#7fb7d9'));
    b.box(0, 0.25, -3.6, 0.45, 0.5, 3.8, blue);
    b.box(0, 0.9, -5.3, 0.15, 1.4, 0.9, white);
    b.box(0, 1.05, 0, 0.35, 0.4, 0.35, dark);
    for (const x of [-0.85, 0.85]) {
      b.box(x, -1.15, 0.2, 0.12, 0.12, 3.6, dark);
      b.box(x, -0.95, 1.0, 0.1, 0.45, 0.1, dark);
      b.box(x, -0.95, -0.6, 0.1, 0.45, 0.1, dark);
    }
    this.body = new THREE.Mesh(b.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.group.add(this.body);
    // Rotors.
    const rotorMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7, depthWrite: false });
    const rb = new MeshBuilder();
    rb.box(0, 0, 0, 0.25, 0.04, 10.5, dark);
    rb.box(0, 0, 0, 10.5, 0.04, 0.25, dark);
    this.rotor = new THREE.Mesh(rb.build(), rotorMat);
    this.rotor.position.set(0, 1.3, 0);
    this.group.add(this.rotor);
    const tb = new MeshBuilder();
    tb.box(0, 0, 0, 0.04, 1.6, 0.18, dark);
    this.tail = new THREE.Mesh(tb.build(), rotorMat);
    this.tail.position.set(0.12, 0.9, -5.3);
    this.group.add(this.tail);
    // Beacons.
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), new THREE.MeshBasicMaterial({ color: '#ff2a2a' }));
    this.beacon.position.set(0, -0.9, -1);
    this.group.add(this.beacon);
    // Searchlight beam (additive cone, apex at the helicopter) and a light pool on the ground.
    const beamGeo = new THREE.ConeGeometry(4.5, 1, 16, 1, true);
    beamGeo.translate(0, -0.5, 0);
    this.beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({ color: '#fff4d6', transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    );
    this.beam.frustumCulled = false;
    this.spot = new THREE.Mesh(
      new THREE.CircleGeometry(4.6, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#fff1c9', transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    scene.add(this.beam, this.spot);
    scene.add(this.group);
    this.active = false;
    this.x = 0;
    this.y = 60;
    this.z = 0;
    this.vx = 0;
    this.vz = 0;
    this.h = 0;
    this.orbit = Math.random() * 6;
    this.setVisible(false);
  }

  setVisible(v) {
    this.group.visible = v;
    this.beam.visible = v;
    this.spot.visible = v;
  }

  /** Enter from the edge of the map towards (x, z). */
  launch(x, z) {
    const a = Math.random() * Math.PI * 2;
    this.x = x + Math.cos(a) * 150;
    this.z = z + Math.sin(a) * 150;
    this.y = 55;
    this.active = true;
    this.leaving = false;
    this.setVisible(true);
  }

  leave() {
    this.leaving = true;
  }

  /** Returns true while it can see the target (close enough overhead). */
  update(dt, tx, tz, night, time) {
    if (!this.active) return false;
    this.orbit += dt * 0.35;
    let gx = tx + Math.cos(this.orbit) * 16;
    let gz = tz + Math.sin(this.orbit) * 16;
    if (this.leaving) {
      gx = this.x + Math.sign(this.x || 1) * 200;
      gz = this.z;
    }
    const dx = gx - this.x;
    const dz = gz - this.z;
    const d = Math.hypot(dx, dz);
    const maxV = 27;
    const want = Math.min(maxV, d * 0.9);
    this.vx = damp(this.vx, (dx / (d || 1)) * want, 1.2, dt);
    this.vz = damp(this.vz, (dz / (d || 1)) * want, 1.2, dt);
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.y = damp(this.y, 30, 0.8, dt);
    const sp = Math.hypot(this.vx, this.vz);
    if (sp > 1) this.h = dampAngle(this.h, Math.atan2(this.vx, this.vz), 1.5, dt);
    this.group.position.set(this.x, this.y + Math.sin(time * 1.3) * 0.3, this.z);
    // Nose down when flying forward, bank into turns.
    this.group.rotation.set(Math.min(0.3, sp * 0.012), this.h, 0, 'YXZ');
    this.rotor.rotation.y += dt * 38;
    this.tail.rotation.x += dt * 45;
    this.beacon.visible = Math.sin(time * 7) > 0.4;
    // Searchlight on the target.
    const lx = this.leaving ? this.x : tx;
    const lz = this.leaving ? this.z : tz;
    const ly = 0.05;
    const bx = this.x;
    const by = this.y - 1;
    const bz = this.z;
    const len = Math.hypot(lx - bx, ly - by, lz - bz);
    this.beam.position.set(bx, by, bz);
    this.beam.scale.set(1, len, 1);
    this.beam.lookAt(lx, ly, lz);
    this.beam.rotateX(-Math.PI / 2);
    // The searchlight only reads at dusk and night.
    const lit = !this.leaving && night > 0.2;
    this.beam.visible = lit;
    this.spot.visible = lit;
    this.beam.material.opacity = 0.1 * night;
    this.spot.material.opacity = 0.32 * night;
    this.spot.position.set(lx, ly + 0.04, lz);
    if (this.leaving && d > 180) {
      this.active = false;
      this.setVisible(false);
    }
    const hd = Math.hypot(tx - this.x, tz - this.z);
    return !this.leaving && hd < 60;
  }

  dispose() {
    this.scene.remove(this.group, this.beam, this.spot);
  }
}

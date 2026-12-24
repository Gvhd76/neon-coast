import * as THREE from 'three';
import { MeshBuilder } from '../world/MeshBuilder.js';
import { HELI } from '../config/tuning.js';
import { clamp, damp, dampAngle } from '../core/math.js';
import { groundHeightAt } from '../world/CityLayout.js';
import { coverAt } from '../world/Covers.js';

const col = (c) => new THREE.Color(c);
const C = { blue: '#1c3678', navy: '#101a33', white: '#eef1f5', dark: '#14171d', grey: '#6d747f', glass: '#1b2a38', red: '#d8232a' };

/** Tube along z through rings [z, y, half width, half height], softly shaded; colour by (ring angle, z). */
function hull(b, rings, colorAt, seg = 14) {
  const at = (r, k) => {
    const a = (k / seg) * Math.PI * 2;
    // Slightly boxy: a superellipse.
    const c = Math.cos(a);
    const s = Math.sin(a);
    const q = 1 / (Math.abs(c) ** 2.5 + Math.abs(s) ** 2.5) ** (1 / 2.5);
    return [r[2] * c * q, r[1] + r[3] * s * q, r[0]];
  };
  const nrm = (r, r1, k) => {
    const a = (k / seg) * Math.PI * 2;
    const slope = (r[2] + r[3] - r1[2] - r1[3]) / 2 / (r1[0] - r[0] || 1);
    const v = [Math.cos(a) / (r[2] + 0.05), Math.sin(a) / (r[3] + 0.05), 0];
    const l = Math.hypot(v[0], v[1]) || 1;
    const n = [v[0] / l, v[1] / l, slope];
    const m = Math.hypot(...n);
    return n.map((x) => x / m);
  };
  for (let i = 0; i + 1 < rings.length; i++) {
    const r = rings[i];
    const q = rings[i + 1];
    for (let k = 0; k < seg; k++) {
      const [a, c, d, e] = [at(r, k), at(q, k), at(q, k + 1), at(r, k + 1)];
      const [na, nc] = [nrm(r, q, k), nrm(r, q, k + 1)];
      const p = colorAt(((k + 0.5) / seg) * Math.PI * 2, (r[0] + q[0]) / 2, i);
      b.triN(a, d, c, na, nc, na, p, p, p);
      b.triN(a, e, d, na, nc, nc, p, p, p);
    }
  }
}

function buildBody() {
  const b = new MeshBuilder();
  const [blue, navy, white, dark, grey, red] = [C.blue, C.navy, C.white, C.dark, C.grey, C.red].map(col);
  const cabin = [[-2.3, 0.35, 0.35, 0.42], [-1.7, 0.2, 0.78, 0.8], [-0.8, 0.08, 1.02, 1.0], [0.4, 0.02, 1.08, 1.04], [1.4, -0.04, 1.02, 0.98], [2.2, -0.16, 0.82, 0.76], [2.75, -0.3, 0.48, 0.46], [2.95, -0.36, 0.05, 0.05]];
  hull(b, cabin, (a, z, i) => {
    const up = Math.sin(a);
    if (i === 0) return navy;
    return up > 0.45 && z < 0.9 ? white : up < -0.55 ? navy : z < 0.2 && Math.abs(up) < 0.2 ? red : blue;
  });
  // Tail boom, fin and stabiliser.
  hull(b, [[-6.4, 0.72, 0.13, 0.16], [-4, 0.6, 0.2, 0.26], [-2, 0.42, 0.42, 0.46]], (a, z) => (z < -5 ? white : blue), 10);
  b.box(0, 1.35, -6.35, 0.1, 1.5, 0.75, white);
  b.box(0, 0.25, -6.2, 0.08, 0.7, 0.45, blue);
  b.box(0, 0.7, -5.3, 1.9, 0.07, 0.5, white);
  for (const s of [-1, 1]) b.box(s * 0.95, 0.75, -5.3, 0.06, 0.45, 0.6, blue);
  // Engine cowling and mast.
  hull(b, [[-1.9, 1.16, 0.2, 0.16], [-1.3, 1.22, 0.46, 0.3], [0.2, 1.24, 0.46, 0.3], [0.9, 1.1, 0.2, 0.12]], () => white, 10);
  b.box(0, 1.62, -0.35, 0.2, 0.55, 0.2, grey);
  for (const s of [-1, 1]) b.cylinder(s * 0.36, 1.18, -1.75, 0.1, 0.1, 0.3, 8, dark);
  // Skids.
  for (const s of [-1, 1]) {
    b.box(s * 0.98, -1.5, 0.35, 0.09, 0.09, 3.7, dark);
    b.box(s * 0.98, -1.43, 2.28, 0.09, 0.09, 0.42, dark);
    for (const z of [1.15, -0.75]) b.box(s * 0.86, -1.18, z, 0.08, 0.72, 0.08, dark);
  }
  // Searchlight under the nose.
  b.cylinder(0, -1.32, 1.7, 0.2, 0.26, 0.3, 10, dark);
  return b.build();
}

function buildGlass() {
  const b = new MeshBuilder();
  const g = col(C.glass);
  // The windscreen: the front of the cabin, a finger's breadth further out; then the side windows.
  hull(b, [[0.95, 0.08, 1.06, 0.93], [1.45, 0.04, 1.03, 0.94], [2.2, -0.08, 0.84, 0.74], [2.72, -0.22, 0.5, 0.44]], () => g, 14);
  for (const s of [-1, 1]) {
    b.box(s * 1.05, 0.34, 0.28, 0.08, 0.62, 0.85, g);
    b.box(s * 1.0, 0.36, -0.72, 0.08, 0.56, 0.8, g);
  }
  return b.build();
}

/**
 * The police helicopter. It keeps circling its target as long as the crew can see it: not through
 * houses, not under a roof or a tree, and only so far. When they lose it they comb the area with the
 * searchlight. It can be shot down: it trails smoke, spins out of control and crashes.
 */
export class Helicopter {
  constructor(game) {
    const scene = game.scene;
    this.game = game;
    this.scene = scene;
    this.kind = 'heli'; // (for the aiming code: something that can be hit)
    this.ref = this;
    this.ch = this;
    this.group = new THREE.Group();
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.glassMat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: '#9fb8cc' });
    this.body = new THREE.Mesh(buildBody(), this.mat);
    this.glass = new THREE.Mesh(buildGlass(), this.glassMat);
    this.group.add(this.body, this.glass);
    // Rotors: blades that flicker over a faint disc.
    const rotorMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false });
    const disc = new THREE.MeshBasicMaterial({ color: '#20242c', transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide });
    const dark = col(C.dark);
    const rb = new MeshBuilder();
    rb.box(0, 0, 0, 0.24, 0.04, 10.8, dark);
    rb.box(0, 0, 0, 10.8, 0.04, 0.24, dark);
    this.rotor = new THREE.Mesh(rb.build(), rotorMat);
    this.rotor.position.set(0, 1.92, -0.35);
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(5.4, 24).rotateX(-Math.PI / 2), disc);
    this.disc.position.y = 0.01;
    this.rotor.add(this.disc);
    const tb = new MeshBuilder();
    tb.box(0, 0, 0, 0.04, 1.7, 0.16, dark);
    tb.box(0, 0, 0, 0.04, 0.16, 1.7, dark);
    this.tail = new THREE.Mesh(tb.build(), rotorMat);
    this.tail.position.set(0.18, 1.2, -6.4);
    this.group.add(this.rotor, this.tail);
    // Beacons.
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 4), new THREE.MeshBasicMaterial({ color: '#ff2a2a' }));
    this.beacon.position.set(0, -1.05, -1);
    this.beacon2 = new THREE.Mesh(this.beacon.geometry, new THREE.MeshBasicMaterial({ color: '#3d7bff' }));
    this.beacon2.position.set(0, 2.15, -6.35);
    this.group.add(this.beacon, this.beacon2);
    // Searchlight beam (additive cone, apex at the helicopter) and a light pool on the ground.
    const beamGeo = new THREE.ConeGeometry(HELI.light, 1, 20, 1, true);
    beamGeo.translate(0, -0.5, 0);
    this.beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({ color: '#fff4d6', transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    );
    this.beam.frustumCulled = false;
    this.spot = new THREE.Mesh(
      new THREE.CircleGeometry(HELI.light, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#fff1c9', transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    scene.add(this.beam, this.spot, this.group);
    this.y = 60;
    this.x = this.z = this.vx = this.vz = this.vy = this.h = 0;
    this.orbit = Math.random() * 6;
    this.off();
  }

  get healthPct() {
    return clamp(this.health / HELI.health, 0, 1);
  }

  /** In the air and something to shoot at. */
  get flying() {
    return this.active && this.state !== 'fall' && this.state !== 'wreck';
  }

  get leaving() {
    return this.state === 'leave';
  }

  off() {
    this.active = false;
    this.state = 'off';
    this.health = HELI.health;
    this.sees = false;
    this.spin = 0;
    this.smokeT = 0;
    this.setVisible(false);
  }

  setVisible(v) {
    this.group.visible = v;
    this.beam.visible = v;
    this.spot.visible = v;
  }

  /** Enter from beyond the houses towards (x, z). */
  launch(x, z) {
    const a = Math.random() * Math.PI * 2;
    this.off();
    this.x = x + Math.cos(a) * 150;
    this.z = z + Math.sin(a) * 150;
    this.y = 55;
    this.vx = this.vy = this.vz = 0;
    this.h = Math.atan2(x - this.x, z - this.z);
    this.lx = x;
    this.lz = z;
    this.active = true;
    this.state = 'chase';
    this.seeT = 0;
    this.gunT = 3;
    this.burst = 0;
    this.sweep = 0;
    this.mat.color.set('#ffffff');
    this.glassMat.color.set('#ffffff');
    this.rotor.visible = this.tail.visible = this.glass.visible = true;
    this.setVisible(true);
  }

  leave() {
    if (this.flying) this.state = 'leave';
  }

  /** Can the crew see the player? In the open, near enough, nothing in between or above. */
  spots(p, searching, night) {
    const dx = p.x - this.x;
    const dz = p.z - this.z;
    if (searching && night > 0.35) {
      // By night they only find what the searchlight falls on.
      if (Math.hypot(p.x - this.lx, p.z - this.lz) > HELI.light + 0.5) return false;
    } else if (Math.hypot(dx, dz) > (searching ? HELI.viewSearch : night > 0.35 ? HELI.viewNight : HELI.view)) return false;
    const y = p.driving ? p.driving.y : p.ch.y;
    if (coverAt(p.x, p.z, y)) return false;
    return this.game.physics.lineOfSight(this.x, this.y, this.z, p.x, y + 1.3, p.z);
  }

  /** A hit by the player. */
  hit(amount, x, y, z) {
    if (!this.flying) return;
    const g = this.game;
    this.health -= amount;
    g.fx?.burst('sparks', x, y, z, 5);
    g.audio?.play('hull', this.x, this.z);
    if (this.health > 0) return;
    this.state = 'fall';
    this.sees = false;
    this.fallT = 0;
    this.vy = 1.5;
    this.spin = Math.random() < 0.5 ? 1 : -1;
    this.beam.visible = this.spot.visible = false;
    g.fx?.burst('explosion', this.x, this.y + 1, this.z, 8);
    g.audio?.play('explosion', this.x, this.z, 0.7);
    g.bus.emit('heli-hit', { x: this.x, z: this.z });
  }

  /** What it would come down on: the roof of a house, or the ground. */
  floorAt(x, z) {
    let y = groundHeightAt(x, z);
    for (const c of this.game.physics.queryStatic(x - 1, z - 1, x + 1, z + 1, [])) if (!c.noRay && c.yMax > y && c.yMin < y + 6 && c.yMax < this.y + 2) y = c.yMax;
    return y;
  }

  /** target: where the police think the player is; p: the player. Returns true while they are seen. */
  update(dt, target, p, { searching, night, time, gunner }) {
    if (!this.active) return false;
    if (this.state === 'fall') return this.fall(dt, time);
    if (this.state === 'wreck') return this.burn(dt);
    this.orbit += dt * HELI.turn;
    let gx;
    let gz;
    let top = HELI.speed;
    if (this.leaving) {
      gx = this.x + Math.sign(this.x || 1) * 200;
      gz = this.z;
    } else if (searching) {
      // Wider and wider circles round the last place they saw.
      this.sweep += dt;
      const r = Math.min(HELI.sweep, 14 + this.sweep * 2.2);
      const a = this.sweep * 0.42 + this.orbit * 0.2;
      gx = target.x + Math.cos(a) * r;
      gz = target.z + Math.sin(a) * r;
      top = HELI.searchSpeed;
    } else {
      this.sweep = 0;
      gx = target.x + Math.cos(this.orbit) * HELI.orbit;
      gz = target.z + Math.sin(this.orbit) * HELI.orbit;
    }
    const dx = gx - this.x;
    const dz = gz - this.z;
    const d = Math.hypot(dx, dz);
    const want = Math.min(top, d * 0.9);
    const hurt = 1 - this.healthPct;
    this.vx = damp(this.vx, (dx / (d || 1)) * want, 1.2, dt);
    this.vz = damp(this.vz, (dz / (d || 1)) * want, 1.2, dt);
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    // Clear of the houses below (looked up now and then).
    this.seeT -= dt;
    if (this.seeT <= 0) {
      this.seeT = 0.2;
      this.sees = !this.leaving && p.alive && this.spots(p, searching, night);
      this.floor = this.floorAt(this.x + this.vx * 0.6, this.z + this.vz * 0.6);
    }
    this.y = damp(this.y, Math.max(HELI.height + groundHeightAt(this.x, this.z), (this.floor || 0) + 9), 0.9, dt);
    const sp = Math.hypot(this.vx, this.vz);
    // Nose along the flight, or towards the target while circling it slowly.
    const face = sp > 9 || this.leaving || searching ? Math.atan2(this.vx, this.vz) : Math.atan2(target.x - this.x, target.z - this.z);
    this.h = dampAngle(this.h, face, 1.5, dt);
    const shake = hurt > 0.65 ? (hurt - 0.65) * 0.22 : 0;
    this.group.position.set(this.x, this.y + Math.sin(time * 1.3) * 0.3, this.z);
    // Nose down when flying forward, bank into turns, and stagger when badly hit.
    const fwd = this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h);
    const side = this.vx * Math.cos(this.h) - this.vz * Math.sin(this.h);
    this.group.rotation.set(clamp(fwd * 0.012, -0.2, 0.32) + Math.sin(time * 9) * shake, this.h, clamp(-side * 0.014, -0.3, 0.3) + Math.sin(time * 7.3) * shake, 'YXZ');
    this.turnRotors(dt, 1);
    this.beacon.visible = Math.sin(time * 7) > 0.4;
    this.beacon2.visible = Math.sin(time * 7 + 2) > 0.4;
    if (hurt > 0.4) this.trail(dt, hurt);
    this.searchlight(dt, target, p, searching, night, time);
    if (gunner && this.sees && !searching) this.shoot(dt, p);
    if (this.leaving && d > 180 && Math.hypot(p.x - this.x, p.z - this.z) > 150) this.off();
    return this.sees;
  }

  turnRotors(dt, k) {
    this.rotor.rotation.y += dt * 38 * k;
    this.tail.rotation.x += dt * 45 * k;
  }

  /** Smoke from the engine, thicker the worse it is; flames near the end. */
  trail(dt, hurt) {
    const fx = this.game.fx;
    this.smokeT += dt * (hurt > 0.7 ? 26 : 9);
    while (this.smokeT >= 1) {
      this.smokeT--;
      fx?.emit('smoke', this.x, this.y + 1.2, this.z, -this.vx * 0.1, 1, -this.vz * 0.1);
      if (hurt > 0.7 && Math.random() < 0.6) fx?.emit('fire', this.x + (Math.random() - 0.5), this.y + 1.2, this.z + (Math.random() - 0.5), 0, 1.2, 0);
    }
  }

  searchlight(dt, target, p, searching, night, time) {
    // On the player while they are seen; else it wanders over the ground.
    let tx = target.x;
    let tz = target.z;
    if (this.sees) (tx = p.x), (tz = p.z);
    else if (searching) {
      tx = this.x + Math.cos(time * 0.9) * 13;
      tz = this.z + Math.sin(time * 1.3) * 13;
    }
    this.lx = damp(this.lx, tx, this.sees ? 7 : 2.5, dt);
    this.lz = damp(this.lz, tz, this.sees ? 7 : 2.5, dt);
    // (It only reads at dusk and night.)
    const lit = !this.leaving && night > 0.2;
    this.beam.visible = this.spot.visible = lit;
    if (!lit) return;
    const ly = groundHeightAt(this.lx, this.lz) + 0.05;
    const by = this.y - 1.3;
    this.beam.position.set(this.x, by, this.z);
    this.beam.scale.set(1, Math.hypot(this.lx - this.x, ly - by, this.lz - this.z), 1);
    this.beam.lookAt(this.lx, ly, this.lz);
    this.beam.rotateX(-Math.PI / 2);
    // (Seen from within it would only lie over the whole picture like fog.)
    const c = this.game.camera.position;
    const k = clamp((this.y - c.y) / Math.max(1, this.y - ly), 0, 1);
    const off = Math.hypot(c.x - this.x - (this.lx - this.x) * k, c.z - this.z - (this.lz - this.z) * k) / (HELI.light * Math.max(k, 0.05));
    this.beam.material.opacity = 0.09 * night * (0.12 + 0.88 * clamp((off - 0.9) / 0.9, 0, 1));
    this.spot.material.opacity = 0.2 * night;
    this.spot.position.set(this.lx, ly + 0.05, this.lz);
  }

  /** The marksman: short bursts, the first rounds wide. */
  shoot(dt, p) {
    this.gunT -= dt;
    if (this.gunT > 0) return;
    if (this.burst <= 0) this.burst = HELI.gun.burst;
    this.burst--;
    this.gunT = this.burst > 0 ? HELI.gun.rate : HELI.gun.pause * (0.8 + Math.random() * 0.5);
    this.game.combat.skyShot(this, p, HELI.gun);
  }

  /** Out of control: it whirls round its mast and comes down where it was heading. */
  fall(dt, time) {
    const g = this.game;
    this.fallT += dt;
    this.vy -= 6.5 * dt;
    this.vx *= 1 - 0.25 * dt;
    this.vz *= 1 - 0.25 * dt;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.y += this.vy * dt;
    this.h += this.spin * dt * Math.min(7, 1.5 + this.fallT * 3);
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.set(0.25 + Math.sin(time * 4) * 0.15, this.h, this.spin * Math.min(0.7, this.fallT * 0.35), 'YXZ');
    this.turnRotors(dt, 0.7);
    this.trail(dt, 1);
    const y = this.floorAt(this.x, this.z);
    if (this.y - 1.2 > y && this.fallT < 9) return false;
    this.y = y + 1;
    this.state = 'wreck';
    this.wreckT = HELI.wreck;
    this.group.position.y = this.y;
    this.group.rotation.set(0.12, this.h, this.spin * 0.45, 'YXZ');
    this.mat.color.set('#2a2522');
    this.glassMat.color.set('#141414');
    this.rotor.visible = this.tail.visible = this.beacon.visible = this.beacon2.visible = false;
    g.effects.blast(this.x, y, this.z, null, 1.35);
    g.fx?.addEmitter('fire', this.x, y + 1, this.z, 12, 16);
    g.fx?.addEmitter('smoke', this.x, y + 2, this.z, HELI.wreck - 4, 7);
    g.bus.emit('heli-down', { x: this.x, z: this.z });
    return false;
  }

  burn(dt) {
    this.wreckT -= dt;
    const p = this.game.player;
    const away = Math.hypot(p.x - this.x, p.z - this.z) > 45 && !this.game.isVisible(this.x, this.y, this.z, 6);
    if (this.wreckT <= 0 || (away && this.wreckT < HELI.wreck - 12)) this.off();
    return false;
  }

  dispose() {
    this.scene.remove(this.group, this.beam, this.spot);
  }
}

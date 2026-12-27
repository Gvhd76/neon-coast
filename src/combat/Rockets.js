import * as THREE from 'three';
import { ROCKET } from '../config/weapons.js';
import { gunModel } from './guns/models.js';
import { gunMaterial } from './guns/GunKit.js';

// Rockets in the air: they leave the tube at a throw's speed, their motor lights and they fly
// straight on until they meet something; then everything around it feels the blast. A few at most.

const Z = new THREE.Vector3(0, 0, 1);
const _d = new THREE.Vector3();

export class Rockets {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.free = [];
  }

  mesh() {
    const m = this.free.pop();
    if (m) return m;
    const model = gunModel('rpg');
    const body = new THREE.Mesh(model.parts.mag.geo, gunMaterial());
    const fire = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.75, 7, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.55), (this.fire ||= new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.7, 0.6), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })));
    body.add(fire);
    body.userData.fire = fire;
    this.game.scene.add(body);
    return body;
  }

  /** opts: byPlayer, own (the shooter's car), over (the car they are behind). */
  launch(w, ch, x, y, z, dx, dy, dz, opts) {
    const mesh = this.mesh();
    mesh.visible = true;
    mesh.position.set(x, y, z);
    mesh.quaternion.setFromUnitVectors(Z, _d.set(dx, dy, dz));
    this.list.push({ w, ch, mesh, x, y, z, dx, dy, dz, v: ROCKET.start, far: 0, puff: 0, ...opts });
  }

  update(dt) {
    const g = this.game;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const r = this.list[i];
      r.v = Math.min(ROCKET.speed, r.v + ROCKET.push * dt);
      const step = Math.min(r.v * dt, r.w.range - r.far + 0.01);
      const hit = g.combat.trace(r.x, r.y, r.z, r.dx, r.dy, r.dz, step, r.ch, r.own, r.over);
      if (g.combat.glass.length) g.combat.shatter(hit.t, r.dx, r.dz);
      const go = hit.clear ? step : hit.t;
      r.x += r.dx * go;
      r.y += r.dy * go;
      r.z += r.dz * go;
      r.far += go;
      r.mesh.position.set(r.x, r.y, r.z);
      const fire = r.mesh.userData.fire;
      fire.scale.set(1, 1, 0.75 + Math.random() * 0.5);
      // (Smoke along the way, however long the step was.)
      for (r.puff += go; r.puff > ROCKET.puffs; r.puff -= ROCKET.puffs) {
        const b = r.puff - ROCKET.puffs + 0.4;
        g.fx?.burst('gunsmoke', r.x - r.dx * b, r.y - r.dy * b, r.z - r.dz * b, 1, { least: 1 });
      }
      if (hit.clear && r.far < r.w.range) continue;
      this.list.splice(i, 1);
      this.stow(r.mesh);
      this.burst(r, hit);
    }
  }

  /** It goes off: a car hit by it is wrecked, the rest feel it by how near they are. */
  burst(r, hit) {
    const g = this.game;
    const c = g.combat;
    const x = r.x - r.dx * 0.25;
    const y = r.y - r.dy * 0.25;
    const z = r.z - r.dz * 0.25;
    if (hit.actor?.kind === 'heli') hit.actor.hit(r.w.dmg * 3, r.x, r.y, r.z);
    // (People of the street look after themselves: PedSystem.onExplosion.)
    for (const a of [...c.actors()]) {
      if (a.kind === 'player') continue;
      const ax = a.ch.x - x;
      const az = a.ch.z - z;
      const d = Math.hypot(ax, a.ch.y + 0.9 - y, az);
      const near = hit.actor === a ? 1 : 1 - d / ROCKET.radius;
      if (near <= 0) continue;
      const l = Math.hypot(ax, az) || 1;
      const alive = !(a.ref.health <= 0);
      c.damage(a, r.w.dmg * Math.min(1, near * 1.5), ax / l, az / l, r.byPlayer, 'blast', true);
      if (r.byPlayer && alive) c.setMark(a.ref.health <= 0 ? 'kill' : 'hit');
    }
    if (hit.vehicle && !hit.vehicle.wrecked) g.effects.explode(hit.vehicle);
    else g.effects.blast(x, y - 1, z, null, 1);
  }

  stow(mesh) {
    mesh.visible = false;
    this.free.push(mesh);
  }

  clear() {
    for (const r of this.list) this.stow(r.mesh);
    this.list.length = 0;
  }
}

import { Particles } from '../fx/Particles.js';
import { SkidMarks } from '../fx/SkidMarks.js';
import * as THREE from 'three';

const _sp = new THREE.Vector3();

/**
 * Visual consequences of driving: tyre marks and smoke, dust on sand and grass, sparks on
 * impacts, engine smoke when damaged, fire, explosions (with area damage) and wreck clean-up.
 */
export class VehicleEffects {
  constructor(game) {
    this.game = game;
    const w = game.world;
    this.fx = new Particles(game.scene, w.mats.tex, game.settings.preset);
    this.skids = new SkidMarks(game.scene);
    w.props.fx = this.fx;
    game.fx = this.fx;
    game.bus.on('impact', (e) => this.onImpact(e));
    game.bus.on('quality', (q) => this.fx.setQuality(q));
    w.props.onBreak = (rec, v) => {
      game.audio?.play(rec.type === 'lamp' || rec.type === 'busstop' ? 'metal' : 'thud', rec.x, rec.z);
      if (v?.driver === 'player') game.camRig.shake(0.15);
      game.bus.emit('prop-break', { rec, v });
    };
  }

  onImpact({ v, speed, x, z, kind }) {
    if (speed > 4) {
      this.fx.burst('sparks', x, v.y + 0.6, z, Math.min(14, speed * 0.8), { vx: v.vx * 0.3, vz: v.vz * 0.3 });
      if (speed > 9) this.fx.burst('glass', x, v.y + 1, z, 6);
      if (v.driver === 'player' || kind === 'vehicle') this.game.audio?.crash(speed, x, z);
    }
  }

  explode(v) {
    const g = this.game;
    if (v.wrecked) return;
    v.setWrecked();
    v.vx *= 0.3;
    v.vz *= 0.3;
    this.fx.addEmitter('smoke', v.x, v.y + 1.3, v.z, 14, 6);
    this.blast(v.x, v.y, v.z, v);
  }

  /** An explosion at a place (of the vehicle `v`, if any): fire, noise, and harm to all around. */
  blast(x, y, z, v = null, size = 1) {
    const g = this.game;
    this.fx.burst('explosion', x, y + 1, z, Math.round(18 * size));
    this.fx.burst('fire', x, y + 0.8, z, Math.round(10 * size), { spread: 3 });
    this.fx.burst('ember', x, y + 1, z, Math.round(26 * size), { spread: 6 });
    this.fx.burst('smoke', x, y + 1.5, z, Math.round(14 * size), { spread: 1.5 * size });
    this.fx.burst('debris', x, y + 1, z, Math.round(16 * size), { spread: 1.6 * size });
    g.audio?.play('explosion', x, z);
    g.engine.flashes.flash(x, y + 2, z, 26, 45 * size, [1, 0.6, 0.28], 0.4);
    const p = g.player;
    const d = Math.hypot(p.x - x, p.z - z);
    g.camRig.shake(Math.max(0, 1.2 - d * 0.03));
    if (v && p.vehicle === v) p.die();
    else if (d < 8 && !p.inVehicle) {
      p.knock(((p.x - x) / (d || 1)) * 8, ((p.z - z) / (d || 1)) * 8, 5);
      p.hurt(70 * (1 - d / 8), 'explosion');
    } else if (d < 8 && p.vehicle) p.vehicle.damage(250 * (1 - d / 8));
    // Push and damage nearby vehicles (can chain).
    for (const o of g.vehicles.near(x, z, 9, [])) {
      if (o === v) continue;
      const dd = Math.hypot(o.x - x, o.z - z) || 1;
      const k = 1 - dd / 9;
      o.vx += ((o.x - x) / dd) * 7 * k;
      o.vz += ((o.z - z) / dd) * 7 * k;
      o.w += (Math.random() - 0.5) * 3 * k;
      o.wake = 1;
      o.damage(500 * k);
    }
    g.bus.emit('explosion', { x, z, v });
  }

  update(dt) {
    const g = this.game;
    const cam = g.camera.position;
    const p = g.player;
    for (const v of g.vehicles.list) {
      if (!v.active) continue;
      const near = (v.x - cam.x) ** 2 + (v.z - cam.z) ** 2 < 70 * 70;
      // Fire and smoke from damaged engines.
      if (!v.wrecked) {
        if (v.burning > 0) {
          v.burning += dt;
          if (near && Math.random() < dt * 30) {
            const f = v.localToWorld(0, v.height * 0.7, v.info.front - 0.7);
            this.fx.emit('fire', f.x, f.y, f.z, (Math.random() - 0.5) * 0.6, 1.5 + Math.random(), (Math.random() - 0.5) * 0.6);
            if (Math.random() < 0.5) this.fx.emit('smoke', f.x, f.y + 0.3, f.z, 0, 1.4, 0);
            if (Math.random() < 0.35) this.fx.burst('ember', f.x, f.y, f.z, 1);
          }
          if (v.burning > 5.5) this.explode(v);
        } else if (v.health < 380 && near && Math.random() < dt * (v.health < 200 ? 14 : 6)) {
          const f = v.localToWorld(0, v.height * 0.75, v.info.front - 0.6);
          this.fx.emit('smoke', f.x, f.y, f.z, v.vx * 0.2, 1.2, v.vz * 0.2);
        }
      }
      if (!near || v.sleeping) {
        if (!near) this.skids.forget(v);
        continue;
      }
      const burn = this.skids.track(v);
      const surf = v.surface;
      const wet = g.weather?.wet || 0;
      // Smoke from each rear tyre that slides, locks or spins (little on wet roads).
      if (burn > 0.15 && (v.speed > 4 || v.spin > 0.2)) {
        const rate = (v === p.vehicle ? 60 : 20) * burn * (1 - 0.8 * wet) * this.fx.scale;
        const wd = v.info.wheels;
        for (let i = 0; i < wd.length; i++) {
          if (wd[i].front) continue;
          for (let n = dt * rate; n > 0 && (n >= 1 || Math.random() < n); n--) {
            v.localToWorld(wd[i].x, 0.18, wd[i].z - v.info.wheelR * 0.5, _sp);
            this.fx.emit('tire', _sp.x, _sp.y, _sp.z, v.vx * 0.32 + (Math.random() - 0.5) * 1.1, 0.35 + Math.random() * 0.4, v.vz * 0.32 + (Math.random() - 0.5) * 1.1);
          }
        }
      }
      if ((surf === 'sand' || surf === 'grass') && v.speed > 4 && Math.random() < dt * (surf === 'sand' ? 26 : 10)) {
        const c = Math.cos(v.h);
        const s = Math.sin(v.h);
        const r = v.info.rear;
        this.fx.emit('dust', v.x + s * r, v.y + 0.25, v.z + c * r, -v.vx * 0.2, 0.6, -v.vz * 0.2);
      }
      if (surf === 'water' && v.speed > 2 && Math.random() < dt * 30) this.fx.burst('splash', v.x, v.y + 0.2, v.z, 2);
      // Wet roads: the rear tyres throw up a fine spray behind fast cars.
      if (wet > 0.25 && v.speed > 7 && surf !== 'sand' && surf !== 'grass' && surf !== 'water') {
        const rate = Math.min(70, v.speed * 2.4) * (wet - 0.15);
        const wd = v.info.wheels;
        for (let i = 0; i < wd.length; i++) {
          if (wd[i].front) continue;
          // Frame-rate independent: a slow frame emits several puffs, not just one.
          for (let n = dt * rate; n > 0 && (n >= 1 || Math.random() < n); n--) {
            v.localToWorld(wd[i].x * 1.05, 0.28, wd[i].z - v.info.wheelR * 0.9, _sp);
            // (The air behind the car carries it along.)
            this.fx.emit('spray', _sp.x + (Math.random() - 0.5) * 0.4, _sp.y - Math.random() * 0.12, _sp.z + (Math.random() - 0.5) * 0.4, v.vx * 0.42 + (Math.random() - 0.5) * 1.6, 0.4 + Math.random() * 0.9, v.vz * 0.42 + (Math.random() - 0.5) * 1.6);
            if (Math.random() < 0.6) this.fx.emit('drops', _sp.x, _sp.y, _sp.z, v.vx * 0.3 + (Math.random() - 0.5) * 2.4, 0.8 + Math.random() * 1.6, v.vz * 0.3 + (Math.random() - 0.5) * 2.4);
          }
        }
      }
      if (v === p.vehicle) v.screech = Math.min(1, Math.max(burn, v.brk > 0.9 && v.forward > 9 && surf === 'asphalt' ? 0.35 : 0)) * (1 - 0.6 * wet);
    }
    this.skids.update(dt);
    this.fx.update(dt, g.camera, g.engine.renderer, g.world.sky);
    // Remove old wrecks that are out of sight.
    this.wreckTimer = (this.wreckTimer || 0) - dt;
    if (this.wreckTimer <= 0) {
      this.wreckTimer = 5;
      const now = g.world.time;
      for (const v of [...g.vehicles.list]) {
        if (!v.wrecked) continue;
        v.wreckedAt ??= now;
        const far = (v.x - cam.x) ** 2 + (v.z - cam.z) ** 2 > 80 * 80;
        if (far && now - v.wreckedAt > 30 && v !== p.vehicle && v !== g.lastCar) g.vehicles.remove(v);
      }
    }
  }

  reset() {
    this.fx.clear();
    this.skids.clear();
  }
}

import * as THREE from 'three';
import { MeshBuilder, col } from './MeshBuilder.js';
import { CURB } from './CityLayout.js';
import { makeCircle } from '../physics/Collision.js';
import { rightVec } from './RoadNetwork.js';

const DIRV = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const ON = { red: new THREE.Color(3.2, 0.25, 0.18), yellow: new THREE.Color(3.0, 1.9, 0.2), green: new THREE.Color(0.3, 3.0, 0.9) };
const OFF = { red: new THREE.Color(0.18, 0.03, 0.03), yellow: new THREE.Color(0.16, 0.12, 0.02), green: new THREE.Color(0.02, 0.14, 0.06) };
const ORDER = ['red', 'yellow', 'green'];

/**
 * Mast-arm traffic signals at every signalised intersection, one head per approach.
 * Poles and heads are one merged mesh; the 3 lamps per head are one instanced mesh whose
 * colours follow RoadNetwork.signalFor (the same clock the AI drivers obey).
 */
export class TrafficLights {
  constructor(scene, roads, materials, physics) {
    this.roads = roads;
    this.heads = [];
    const B = new MeshBuilder();
    const pole = col('#3b4048');
    const dark = col('#22262c');
    const yellow = col('#e8b400');
    const _m = new THREE.Matrix4();
    const lampSlots = [];
    for (const node of roads.nodes) {
      if (!node.signal) continue;
      for (const dir in node.inc) {
        const [dx, dz] = DIRV[dir];
        const [rx, rz] = rightVec(dx, dz);
        const along = (dx !== 0 ? node.hx : node.hz) + 0.9;
        const lat = (dx !== 0 ? node.hz : node.hx) + 0.9;
        const px = node.x - dx * along + rx * lat;
        const pz = node.z - dz * along + rz * lat;
        const H = 5.6;
        B.cylinder(px, CURB, pz, 0.12, 0.15, H, 8, pole);
        B.box(px, CURB + 0.25, pz, 0.45, 0.5, 0.45, dark);
        // Arm over the lanes.
        const armLen = lat - 1.2;
        const ax = px - rx * (armLen / 2);
        const az = pz - rz * (armLen / 2);
        B.box(ax, CURB + H - 0.2, az, Math.abs(rx) * armLen + Math.abs(dx) * 0.14 + 0.02, 0.14, Math.abs(rz) * armLen + Math.abs(dz) * 0.14 + 0.02, pole);
        // Head facing the approaching traffic (towards -d).
        const hx = px - rx * (lat * 0.62);
        const hz = pz - rz * (lat * 0.62);
        const hy = CURB + H - 1.0;
        B.box(hx, hy, hz, 0.5, 1.45, 0.5, dark, { rotY: Math.atan2(dx, dz) });
        B.box(hx - dx * 0.27, hy, hz - dz * 0.27, Math.abs(dz) * 0.7 + 0.05, 1.65, Math.abs(dx) * 0.7 + 0.05, yellow);
        // A second, smaller head on the pole itself.
        const sx = px - dx * 0.2;
        const sz = pz - dz * 0.2;
        B.box(sx, CURB + 3.0, sz, 0.36, 1.05, 0.36, dark);
        const head = { node, dir, lamps: [], state: '' };
        for (let i = 0; i < 3; i++) {
          head.lamps.push(lampSlots.length);
          lampSlots.push({ x: hx - dx * 0.26, y: hy + 0.42 - i * 0.42, z: hz - dz * 0.26, s: 1, rot: Math.atan2(dx, dz) });
          head.lamps.push(lampSlots.length);
          lampSlots.push({ x: sx - dx * 0.19, y: CURB + 3.32 - i * 0.31, z: sz - dz * 0.19, s: 0.72, rot: Math.atan2(dx, dz) });
        }
        this.heads.push(head);
        const c = makeCircle(px, pz, 0.18, CURB, CURB + H, 'prop');
        c.noRay = true;
        physics.addStatic(c);
      }
    }
    this.poles = new THREE.Mesh(B.build(), materials.props);
    this.poles.castShadow = true;
    this.poles.matrixAutoUpdate = false;
    scene.add(this.poles);
    const lampGeo = new THREE.CircleGeometry(0.15, 10).rotateY(Math.PI).translate(0, 0, -0.025);
    this.lamps = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), lampSlots.length);
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    lampSlots.forEach((L, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), L.rot);
      s.setScalar(L.s);
      p.set(L.x, L.y, L.z);
      this.lamps.setMatrixAt(i, _m.compose(p, q, s));
      this.lamps.setColorAt(i, OFF.red);
    });
    this.lamps.instanceMatrix.needsUpdate = true;
    scene.add(this.lamps);
    this.timer = 0;
  }

  /** t is the traffic clock (game time in seconds). */
  update(dt, t) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.2;
    let changed = false;
    for (const h of this.heads) {
      const st = this.roads.signalFor(h.node, h.dir, t);
      if (st === h.state) continue;
      h.state = st;
      changed = true;
      for (let i = 0; i < 3; i++) {
        const c = ORDER[i] === st ? ON[st] : OFF[ORDER[i]];
        this.lamps.setColorAt(h.lamps[i * 2], c);
        this.lamps.setColorAt(h.lamps[i * 2 + 1], c);
      }
    }
    if (changed) this.lamps.instanceColor.needsUpdate = true;
  }
}

import * as THREE from 'three';
import { MeshBuilder, col } from './MeshBuilder.js';
import { CURB } from './CityLayout.js';
import { makeCircle } from '../physics/Collision.js';
import { rightVec } from './RoadNetwork.js';

const ON = { red: new THREE.Color(3.2, 0.25, 0.18), yellow: new THREE.Color(3.0, 1.9, 0.2), green: new THREE.Color(0.3, 3.0, 0.9) };
const OFF = { red: new THREE.Color(0.18, 0.03, 0.03), yellow: new THREE.Color(0.16, 0.12, 0.02), green: new THREE.Color(0.02, 0.14, 0.06) };
const ORDER = ['red', 'yellow', 'green'];

/**
 * Where the traffic of arm `dir` comes to its stop line: a point on the middle of the street with the
 * way it is going, and how far to the right of that the signal's pole stands (on the pavement).
 */
export function approach(node, dir) {
  const a = node.arms.find((k) => k.key === Number(dir));
  const L = a.piece.line;
  const s = Math.max(3, a.set + 2.2);
  const from = a.piece.from === node.id;
  const [x, z, dx, dz] = L.at(from ? s : L.len - s);
  return { x, z, dx: from ? -dx : dx, dz: from ? -dz : dz, lat: a.half + 0.9 };
}

/**
 * Mast-arm traffic signals at every signalised intersection, one head per approach.
 * Poles and heads are one merged mesh; the 3 lamps per head are one instanced mesh whose
 * colours follow RoadNetwork.signalFor (the same clock the AI drivers obey).
 */
export class TrafficLights {
  constructor(scene, roads, materials, physics) {
    this.roads = roads;
    this.heads = [];
    // Poles and lamps are kept in squares of the map, so that far ones are not drawn.
    const cells = new Map();
    const cell = (x, z) => {
      const k = `${Math.floor(x / 150)}|${Math.floor(z / 150)}`;
      if (!cells.has(k)) cells.set(k, { B: new MeshBuilder(), slots: [], heads: [] });
      return cells.get(k);
    };
    const pole = col('#3b4048');
    const dark = col('#22262c');
    const yellow = col('#e8b400');
    const _m = new THREE.Matrix4();
    for (const node of roads.nodes) {
      if (!node.signal) continue;
      const C = cell(node.x, node.z);
      const { B, slots: lampSlots } = C;
      for (const dir in node.inc) {
        const { dx, dz, x: ox, z: oz, lat } = approach(node, dir);
        const [rx, rz] = rightVec(dx, dz);
        const px = ox + rx * lat;
        const pz = oz + rz * lat;
        const H = 5.6;
        B.cylinder(px, CURB, pz, 0.12, 0.15, H, 8, pole);
        B.box(px, CURB + 0.25, pz, 0.45, 0.5, 0.45, dark, { rotY: Math.atan2(dx, dz) });
        // Arm over the lanes.
        const armLen = lat - 1.2;
        const ax = px - rx * (armLen / 2);
        const az = pz - rz * (armLen / 2);
        B.box(ax, CURB + H - 0.2, az, armLen, 0.14, 0.14, pole, { rotY: Math.atan2(dx, dz) });
        // Head facing the approaching traffic (towards -d).
        const hx = px - rx * (lat * 0.62);
        const hz = pz - rz * (lat * 0.62);
        const hy = CURB + H - 1.0;
        B.box(hx, hy, hz, 0.5, 1.45, 0.5, dark, { rotY: Math.atan2(dx, dz) });
        B.box(hx - dx * 0.27, hy, hz - dz * 0.27, 0.75, 1.65, 0.05, yellow, { rotY: Math.atan2(dx, dz) });
        // A second, smaller head on the pole itself.
        const sx = px - dx * 0.2;
        const sz = pz - dz * 0.2;
        B.box(sx, CURB + 3.0, sz, 0.36, 1.05, 0.36, dark, { rotY: Math.atan2(dx, dz) });
        const head = { node, dir, cell: C, lamps: [], state: '' };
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
    const lampGeo = new THREE.CircleGeometry(0.15, 10).rotateY(Math.PI).translate(0, 0, -0.025);
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    this.cells = [...cells.values()];
    for (const C of this.cells) {
      C.poles = new THREE.Mesh(C.B.build(), materials.props);
      C.B = null;
      C.poles.castShadow = true;
      C.poles.matrixAutoUpdate = false;
      scene.add(C.poles);
      C.lamps = new THREE.InstancedMesh(lampGeo, lampMat, C.slots.length);
      C.slots.forEach((L, i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), L.rot);
        s.setScalar(L.s);
        p.set(L.x, L.y, L.z);
        C.lamps.setMatrixAt(i, _m.compose(p, q, s));
        C.lamps.setColorAt(i, OFF.red);
      });
      C.lamps.instanceMatrix.needsUpdate = true;
      C.lamps.computeBoundingSphere();
      scene.add(C.lamps);
    }
    this.timer = 0;
  }

  /** t is the traffic clock (game time in seconds); (x, z) the camera, `far` how far it sees. */
  update(dt, t, x = 0, z = 0, far = 1e9) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.2;
    for (const C of this.cells) {
      const b = C.poles.geometry.boundingSphere;
      C.poles.visible = C.lamps.visible = Math.hypot(b.center.x - x, b.center.z - z) < far + b.radius;
    }
    for (const h of this.heads) {
      const st = this.roads.signalFor(h.node, h.dir, t);
      if (st === h.state) continue;
      h.state = st;
      const { lamps } = h.cell;
      for (let i = 0; i < 3; i++) {
        const c = ORDER[i] === st ? ON[st] : OFF[ORDER[i]];
        lamps.setColorAt(h.lamps[i * 2], c);
        lamps.setColorAt(h.lamps[i * 2 + 1], c);
      }
      lamps.instanceColor.needsUpdate = true;
    }
  }
}

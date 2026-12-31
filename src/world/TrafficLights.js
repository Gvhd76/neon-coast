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
    const black = col('#121417');
    const yellow = col('#d9a80a');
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
        const rot = Math.atan2(dx, dz);
        // p(right, up, back): a point beside the pole, seen from the approaching traffic.
        const at = (cx, cz, r, u, d) => [cx + rx * r - dx * d, u, cz + rz * r - dz * d];
        B.box(px, CURB + 0.03, pz, 0.5, 0.06, 0.5, dark, { rotY: rot });
        B.tube([[px, CURB + 0.05, pz, 0.19], [px, CURB + 0.7, pz, 0.165], [px, CURB + 0.78, pz, 0.135], [px, CURB + 3, pz, 0.115], [px, CURB + H, pz, 0.09]], 10, pole, { cap: true });
        // Arm over the lanes: rises a little, thinner towards its end, held by a brace.
        const armLen = lat - 1.2;
        const y = CURB + H - 0.28;
        B.tube([[...at(px, pz, 0, y - 0.1, 0), 0.075], [...at(px, pz, -armLen * 0.4, y + 0.06, 0), 0.062], [...at(px, pz, -armLen, y + 0.1, 0), 0.042]], 8, pole, { cap: true });
        B.tube([[...at(px, pz, 0, y - 0.85, 0), 0.03], [...at(px, pz, -0.95, y - 0.02, 0), 0.03]], 6, pole);
        // Head facing the approaching traffic (towards -d), and a second, smaller one on the pole.
        const hx = px - rx * (lat * 0.62);
        const hz = pz - rz * (lat * 0.62);
        const hy = CURB + H - 1.0;
        const sx = px - dx * 0.2;
        const sz = pz - dz * 0.2;
        const signal = (cx, cy, cz, k) => {
          B.box(cx, cy, cz, 0.44 * k, 1.36 * k, 0.24, dark, { rotY: rot, bottom: true });
          const front = 0.25;
          // A board with a yellow rim behind the lamps.
          const board = (w, h, d, c) => {
            const q = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([r, u]) => at(cx, cz, -r * k, cy + u * k, d));
            B.quad(q[0], q[1], q[2], q[3], c);
            B.quad(q[1], q[0], q[3], q[2], c);
          };
          board(0.42, 0.86, 0.118, yellow);
          board(0.375, 0.815, 0.123, black);
          for (let i = 0; i < 3; i++) {
            const u = cy + (0.42 - i * 0.42) * k;
            // Each lamp sits under a hood.
            const n = 7;
            for (let j = 0; j < n; j++) {
              const [a0, a1] = [j, j + 1].map((m) => -0.35 + ((Math.PI + 0.7) * m) / n);
              const P = (a, d, r) => at(cx, cz, Math.cos(a) * r * k, u + Math.sin(a) * r * k, d);
              const q = [P(a0, front, 0.175), P(a1, front, 0.175), P(a1, front + 0.21, 0.18), P(a0, front + 0.21, 0.18)];
              B.quad(q[0], q[1], q[2], q[3], black);
              B.quad(q[1], q[0], q[3], q[2], dark);
            }
          }
        };
        signal(hx, hy, hz, 1);
        signal(sx, CURB + 3.0, sz, 0.72);
        B.tube([[...at(hx, hz, 0, hy + 0.6, 0), 0.035], [...at(hx, hz, 0, y + 0.09, 0), 0.035]], 6, pole);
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

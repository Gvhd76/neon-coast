import * as THREE from 'three';
import { LOOK } from '../config/tuning.js';

// The shade under cars and feet, where hardly any light of the sky gets to: one soft dark patch on
// the ground for each, all in a single draw call. It is there on every preset; the finer shade in
// corners (AO in game/PostFX.js) comes on top of it.

const MOST = 72;
const FAR = 70; // m

export class Under {
  constructor(scene) {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.shade = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4); // half size x, z (m), darkness, soft edge (m)
    this.shade.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aShade', this.shade);
    const m = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
attribute vec4 aShade;
varying vec2 vAt;
varying vec4 vShade;
void main() {
  vShade = aShade;
  vAt = position.xz * (aShade.xy + aShade.w);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(vAt.x, 0.0, vAt.y, 1.0);
}`,
      fragmentShader: /* glsl */ `
varying vec2 vAt;
varying vec4 vShade;
void main() {
  // Distance from a box with round corners, soft on both sides of its edge.
  float r = min(vShade.x, vShade.y) * 0.45;
  vec2 q = abs(vAt) - vShade.xy + r;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  float a = smoothstep(vShade.w, -vShade.w * 1.3, d);
  gl_FragColor = vec4(0.0, 0.0, 0.0, a * vShade.z);
}`,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
    });
    this.mesh = new THREE.InstancedMesh(g, m, MOST);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = -1;
    this.scene = scene;
    scene.add(this.mesh);
  }

  /** matrix: the thing's place, its floor at y = `floor`. */
  put(matrix, floor, hx, hz, dark, soft) {
    const n = this.mesh.count;
    if (n >= MOST || dark < 0.02) return;
    _m.makeTranslation(0, floor, 0).premultiply(matrix);
    this.mesh.setMatrixAt(n, _m);
    this.shade.setXYZW(n, hx, hz, dark, soft);
    this.mesh.count = n + 1;
  }

  update(cars, cam) {
    this.mesh.count = 0;
    const near = (x, z) => {
      const d = Math.hypot(x - cam.x, z - cam.z);
      return d > FAR ? 0 : Math.min(1, (FAR - d) / 20);
    };
    for (const v of cars) {
      if (!v.root.visible) continue;
      const bike = !!v.bike;
      this.put(v.root.matrixWorld, 0.022, v.halfWidth * (bike ? 0.5 : 0.93), v.halfLength * 0.95, near(v.x, v.z) * LOOK.under * (bike ? 0.6 : 1), bike ? 0.16 : 0.24);
    }
    for (const o of this.scene.children) {
      const ch = o.userData.person;
      if (!ch || ch.attached || !ch.group.visible || !ch.grounded) continue;
      this.put(ch.group.matrixWorld, 0.018, 0.13, 0.13, near(ch.x, ch.z) * LOOK.under * 0.6, 0.2);
    }
    this.mesh.visible = this.mesh.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.shade.needsUpdate = true;
  }
}

const _m = new THREE.Matrix4();

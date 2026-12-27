import * as THREE from 'three';
import { LOOK } from '../config/tuning.js';

// What stands on a wet street, mirrored in it. The street is a plane at height 0, so the mirror
// image is the same scene seen by a camera under the street: it is drawn into a small picture just
// before the scene itself, and smooth, wet places of the ground look into it (world/ground.glsl.js).
// Only what is switched on for it (MIRRORED and HOUSES, see show()) takes part: cars and people, on the high
// preset also houses and lamps. Everything else is left to the reflection of the sky.

export const MIRRORED = 1; // the layer of what is always mirrored: cars, people, lights
export const HOUSES = 2; // ...and of what only the high preset mirrors: houses, signs, lamps

/** Lets `object` (and all in it) be seen in the wet street. */
export function show(object, layer = MIRRORED) {
  object.traverse((o) => o.layers.enable(layer));
  return object;
}

export class Mirror {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera();
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
    this.camera.layers.set(MIRRORED);
    this.target = null;
    this.scale = 0;
    this.lightsAt = 0;
    this.at = null; // the ground's uniforms (Materials.js: wet)
    this.on = false;
  }

  /** scale: size of the picture as a share of the screen's (0 = none). */
  setQuality(q) {
    const f = this.renderer.extensions;
    this.scale = q.wet && (f.has('EXT_color_buffer_float') || f.has('EXT_color_buffer_half_float')) ? q.mirror || 0 : 0;
    this.camera.layers.set(MIRRORED);
    if (q.mirrorHouses) this.camera.layers.enable(HOUSES);
    this.drop();
  }

  drop() {
    this.target?.dispose();
    this.target = null;
    if (this.at) {
      this.at.uMirror.value = null;
      this.at.uMirrorAt.value.z = 0;
    }
  }

  /** Draws the picture. wet: 0..1; ground: height of the street under the player (0 in town). */
  render(camera, wet, ground = 0) {
    const U = this.at;
    if (!U) return;
    const k = this.scale && Math.abs(ground) < 0.4 && camera.position.y > 0.3 ? wet : 0;
    this.on = k > 0.02;
    U.uMirrorAt.value.z = this.on ? Math.min(1, k * 1.4) : 0;
    if (!this.on) return;
    const r = this.renderer;
    const size = r.getDrawingBufferSize(_v);
    const w = Math.max(16, Math.round(size.x * this.scale));
    const h = Math.max(16, Math.round(size.y * this.scale));
    if (!this.target || this.target.width !== w || this.target.height !== h) {
      this.target?.dispose();
      this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    }
    // Lights have to take part too, or everything would be black (and all shaders made anew).
    if (--this.lightsAt < 0) {
      this.lightsAt = 90;
      this.scene.traverse((o) => o.isLight && o.layers.enable(MIRRORED));
    }
    // Up side down twice: once in the world, once in the picture, so that nothing is inside out.
    const c = this.camera;
    c.projectionMatrix.copy(camera.projectionMatrix);
    c.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    c.near = camera.near;
    c.far = camera.far;
    c.matrixWorld.multiplyMatrices(FLIP, camera.matrixWorld).multiply(FLIP);
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    const clear = r.getClearColor(_c).clone();
    const alpha = r.getClearAlpha();
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false; // (those of the last picture will do)
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.target);
    U.uMirror.value = null;
    r.render(this.scene, c);
    r.setClearColor(clear, alpha);
    r.shadowMap.autoUpdate = auto;
    r.setRenderTarget(null);
    U.uMirror.value = this.target.texture;
    U.uMirrorAt.value.x = 1 / size.x;
    U.uMirrorAt.value.y = 1 / size.y;
    U.uMirrorAt.value.w = LOOK.mirrorBlur * (Math.log2(h) / 8);
  }
}

const FLIP = new THREE.Matrix4().makeScale(1, -1, 1);
const _v = new THREE.Vector2();
const _c = new THREE.Color();

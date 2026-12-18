import * as THREE from 'three';
import { viewport } from '../ui/Viewport.js';
import { PostFX } from './PostFX.js';

/**
 * Renderer, scene and camera. Applies the graphics preset (pixel ratio, render scale,
 * shadows) and keeps the canvas sized to the viewport.
 */
const DYN_MIN = 0.6;

export class Engine {
  constructor(container, settings) {
    this.settings = settings;
    const q = settings.get('quality');
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: q !== 'low',
        powerPreference: 'high-performance',
        alpha: false,
        stencil: false,
        preserveDrawingBuffer: false,
      });
    } catch (e) {
      throw new Error('WebGL is not available on this device.');
    }
    this.renderer = renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = true;
    renderer.domElement.className = 'gl';
    container.appendChild(renderer.domElement);
    this.canvas = renderer.domElement;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 1100);
    this.scene.add(this.camera);
    this.lost = false;
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    this.canvas.addEventListener('webglcontextrestored', () => (this.lost = false));

    // Adaptive resolution: scales the pixel ratio between DYN_MIN and 1 to hold the frame rate.
    this.dynScale = 1;
    this.frameAvg = 1 / 60;
    this.dynTimer = 0;
    this.post = new PostFX(renderer);
    // Stats cover the whole frame (scene and post passes), reset once per frame in render().
    renderer.info.autoReset = false;
    this.resize = this.resize.bind(this);
    viewport.onChange(this.resize);
    this.applyQuality();
  }

  get preset() {
    return this.settings.preset;
  }

  applyQuality() {
    const p = this.preset;
    this.dynScale = 1;
    this.dynTimer = 0;
    this.applyPixelRatio();
    this.renderer.shadowMap.type = this.settings.get('quality') === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.camera.far = Math.max(600, p.drawDistance * 3.2);
    this.post.setQuality(p);
    this.resize();
  }

  applyPixelRatio() {
    const p = this.preset;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, p.maxPixelRatio) * p.renderScale * this.dynScale);
  }

  /**
   * Called every frame with the real (unclamped) frame time. Drops the resolution in 10% steps
   * when the average frame rate stays under 40 FPS, and raises it again after a calm period
   * near 55+ FPS. Raising waits longer than dropping, so it does not oscillate. At the lowest
   * resolution a frame rate still under 40 FPS sheds shadows, then post effects (onShed).
   */
  adapt(dt) {
    if (!this.settings.get('dynamicRes')) {
      if (this.dynScale !== 1) {
        this.dynScale = 1;
        this.applyPixelRatio();
      }
      return;
    }
    if (!(dt > 0) || dt > 0.25) return; // tab switches and hitches are not frame rate
    this.frameAvg += (dt - this.frameAvg) * 0.04;
    this.dynTimer += dt;
    let next = this.dynScale;
    const slow = this.frameAvg > 1 / 40;
    if (slow && this.dynScale <= DYN_MIN + 1e-6 && this.dynTimer > 3 && this.settings.canShed) {
      this.settings.shed++;
      this.dynTimer = 0;
      this.frameAvg = 1 / 45;
      this.onShed?.(this.settings.shed);
      return;
    }
    if (slow && this.dynTimer > 1.5) next = Math.max(DYN_MIN, this.dynScale - 0.1);
    else if (this.frameAvg < 1 / 55 && this.dynTimer > 6) next = Math.min(1, this.dynScale + 0.1);
    if (next !== this.dynScale) {
      this.dynScale = Math.round(next * 10) / 10;
      this.dynTimer = 0;
      this.applyPixelRatio();
    }
  }

  resize() {
    viewport.update(); // no-op unless the window changed since the last resize event
    const w = viewport.w;
    const h = viewport.h;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render() {
    if (this.lost) return;
    this.renderer.info.reset();
    this.post.render(this.scene, this.camera);
  }

  /** Compiles every shader for the target the scene is drawn into (the screen or the HDR target). */
  compile() {
    const r = this.renderer;
    r.setRenderTarget(this.post.sceneTarget);
    r.compile(this.scene, this.camera);
    r.setRenderTarget(null);
  }

  get info() {
    return this.renderer.info.render;
  }
}

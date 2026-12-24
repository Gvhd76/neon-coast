import * as THREE from 'three';
import { viewport } from '../ui/Viewport.js';
import { PostFX } from './PostFX.js';
import { FlashLight } from '../fx/FlashLight.js';
import { LightField } from '../fx/LightField.js';

/**
 * Renderer, scene and camera. Applies the graphics preset (pixel ratio, render scale,
 * shadows) and keeps the canvas sized to the viewport.
 */
const DYN_MIN = 0.6;
const SHED_AT = 0.8; // below this resolution, giving up an effect looks better than more blur
const TARGET_FPS = 50;
const EASY = 240; // seconds of play before 'auto' dares a level more
const HARD = 30; // ...and before it settles for one less

export class Engine {
  constructor(container, settings) {
    this.settings = settings;
    const q = settings.level;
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
    renderer.shadowMap.type = THREE.PCFShadowMap;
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
    this.upWait = 6; // seconds of spare time before a step back up
    this.sinceUp = 1e9;
    this.easyT = 0; // seconds at full quality with time to spare...
    this.hardT = 0; // ...and with the effects taken away
    this.flashes = new FlashLight(); // the light of shots and explosions
    this.field = new LightField(renderer); // the lamps, signs and headlights of the night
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
    this.camera.far = 1700;
    this.post.setQuality(p);
    this.field.setQuality(p);
    this.resize();
  }

  applyPixelRatio() {
    const p = this.preset;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, p.maxPixelRatio) * p.renderScale * this.dynScale);
  }

  /**
   * Called every frame with the real (unclamped) frame time; holds 50 FPS. Too slow: the
   * resolution goes down in 10 % steps to SHED_AT, then quality steps are taken one by one
   * (onShed), and only at the end the resolution goes down to DYN_MIN. Time to spare: the same way
   * back, more slowly. A step back up that did not hold is waited on longer each time, so the
   * picture does not keep changing.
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
    this.sinceUp += dt;
    const S = this.settings;
    // What the automatic choice of the level goes by at the next start.
    if (S.shed >= 3) this.hardT += dt;
    else if (S.shed === 0 && this.dynScale === 1 && this.frameAvg < 1 / 57) this.easyT += dt;
    if (this.hardT > HARD) {
      this.hardT = -1e9;
      this.easyT = -1e9;
      S.learn(-1);
    } else if (this.easyT > EASY) {
      this.easyT = -1e9;
      S.learn(1);
    }
    if (this.frameAvg > 1 / TARGET_FPS) {
      if (this.dynTimer < 1.5) return;
      if (this.sinceUp < 8) this.upWait = Math.min(240, this.upWait * 2.5);
      this.sinceUp = 1e9;
      if (this.dynScale > SHED_AT + 1e-6 || (!S.canShed && this.dynScale > DYN_MIN + 1e-6)) this.setScale(this.dynScale - 0.1);
      else if (S.canShed) this.setShed(S.shed + 1);
    } else if (this.frameAvg < 1 / 57 && this.dynTimer > this.upWait) {
      if (this.dynScale < 1) this.setScale(this.dynScale + 0.1);
      else if (S.shed > 0) this.setShed(S.shed - 1);
      else return;
      this.sinceUp = 0;
    }
  }

  setScale(k) {
    this.dynScale = Math.round(Math.min(1, Math.max(DYN_MIN, k)) * 10) / 10;
    this.dynTimer = 0;
    this.applyPixelRatio();
  }

  setShed(n) {
    this.settings.shed = n;
    const k = this.dynScale;
    this.onShed?.(n);
    // The preset's own resolution step is kept; rebuilding for it must not count as slow frames.
    this.setScale(k);
    this.frameAvg = 1 / 54;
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
    // (`view`: another scene and camera to show for now, such as one gun close up.)
    const at = this.view || this;
    this.flashes.apply(at.camera);
    if (this.view) this.field.mute(true);
    else this.onLights?.(this.field);
    this.post.render(at.scene, at.camera);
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

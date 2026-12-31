import * as THREE from 'three';
import '../core/facing.js';
import { viewport } from '../ui/Viewport.js';
import { PostFX } from './PostFX.js';
import { FlashLight } from '../fx/FlashLight.js';
import { LightField, setShadowTaps } from '../fx/LightField.js';
import { Pace } from '../core/Pace.js';
import { SHED_STEPS } from '../core/Settings.js';
import { Mirror } from '../fx/Mirror.js';

/**
 * Renderer, scene and camera. Applies the graphics preset (pixel ratio, render scale,
 * shadows) and keeps the canvas sized to the viewport.
 */
const EASY = 240; // seconds of play before 'auto' dares a level more
const HARD = 60; // ...and before it settles for one less

export class Engine {
  constructor(container, settings) {
    this.settings = settings;
    setShadowTaps(settings.preset.shadowTaps || 8);
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true, // (nearly free on the chips of phones; the jagged edges without it are not)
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

    // The share of the resolution in force, held by the frame-rate guard (core/Pace.js).
    this.dynScale = 1;
    this.pace = new Pace(settings.level === 'low' ? 0 : SHED_STEPS);
    this.easyT = 0; // seconds at full quality with time to spare...
    this.hardT = 0; // ...and with the effects taken away
    this.flashes = new FlashLight(); // the light of shots and explosions
    this.field = new LightField(renderer); // the lamps, signs and headlights of the night
    this.post = new PostFX(renderer);
    this.mirror = new Mirror(renderer, this.scene); // cars and houses in the wet street
    this.wetness = 0; // ...how wet it is (0..1), and how high it lies here (Game.js)
    this.street = 0;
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
    this.applyPixelRatio();
    this.camera.far = 3600;
    this.post.setQuality(p);
    this.mirror.setQuality(p);
    this.field.setQuality(p);
    this.resize();
  }

  applyPixelRatio() {
    const p = this.preset;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, p.maxPixelRatio) * p.renderScale * this.dynScale);
  }

  /** Starts the frame-rate guard again (a level was chosen, play begins). */
  resetPace() {
    this.pace.reset(this.settings.level === 'low' ? 0 : SHED_STEPS);
  }

  /** Called every frame with the real (unclamped) frame time; holds 50 FPS (see core/Pace.js). */
  adapt(dt) {
    const S = this.settings;
    const P = this.pace;
    if (!S.get('dynamicRes')) {
      if (this.dynScale !== 1) {
        this.resetPace();
        this.setScale(1);
      }
      return;
    }
    if (P.feed(dt)) {
      if (P.shed !== S.shed) {
        S.shed = P.shed;
        this.onShed?.(P.shed);
      }
      this.setScale(P.scale);
    }
    // What the automatic choice of the level goes by at the next start.
    if (!(dt > 0) || dt > (P.long > 2 ? 2 : 0.25)) return;
    if (P.shed >= 4) this.hardT += dt;
    else if (P.rung === 0 && P.last && P.last < 1 / 57) this.easyT += dt;
    if (this.hardT > HARD) {
      this.hardT = -1e9;
      this.easyT = -1e9;
      S.learn(-1);
    } else if (this.easyT > EASY) {
      this.easyT = -1e9;
      S.learn(1);
    }
  }

  setScale(k) {
    this.dynScale = k;
    this.applyPixelRatio();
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
    if (!this.view) this.mirror.render(this.camera, this.wetness, this.street);
    this.post.render(at.scene, at.camera, !!this.view);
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

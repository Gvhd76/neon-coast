import * as THREE from 'three';
import { groundHeightAt } from '../world/CityLayout.js';
import { symbolCanvas } from '../ui/Symbols.js';

const additive = (color, opacity) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false });

/** Soft vertical gradient for light columns (alpha fades out towards the top). */
function columnGeometry(r, h, segs = 24) {
  const g = new THREE.CylinderGeometry(r, r, h, segs, 4, true);
  g.translate(0, h / 2, 0);
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = 1 - pos.getY(i) / h;
    colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = k * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/**
 * Race / delivery checkpoint: a glowing light column, a ground ring and a chevron pointing to
 * the following checkpoint (or a flag at the finish).
 */
export class Checkpoint {
  constructor(scene, color = '#ffd23f') {
    this.group = new THREE.Group();
    this.color = new THREE.Color(color);
    this.colMat = additive(color, 0.55);
    this.colMat.vertexColors = true;
    this.column = new THREE.Mesh(columnGeometry(1, 7), this.colMat);
    this.ringMat = additive(color, 0.75);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2), this.ringMat);
    this.ring.position.y = 0.06;
    // Chevron.
    const s = new THREE.Shape();
    s.moveTo(-1.4, -0.6);
    s.lineTo(0, 0.7);
    s.lineTo(1.4, -0.6);
    s.lineTo(1.4, -1.3);
    s.lineTo(0, 0);
    s.lineTo(-1.4, -1.3);
    s.closePath();
    const cg = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
    this.arrowMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
    this.arrow = new THREE.Mesh(cg, this.arrowMat);
    this.arrow.position.y = 3.2;
    // Finish flag (checker board).
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const c = cv.getContext('2d');
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      c.fillStyle = (x + y) % 2 ? '#111' : '#fff';
      c.fillRect(x * 16, y * 16, 16, 16);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, forceSinglePass: true, fog: false }));
    this.flag.position.y = 3.6;
    this.group.add(this.column, this.ring, this.arrow, this.flag);
    this.group.visible = false;
    scene.add(this.group);
    this.r = 6;
    this.x = 0;
    this.z = 0;
  }

  place(x, z, r, next = null, kind = 'checkpoint', dim = false) {
    this.x = x;
    this.z = z;
    this.r = r;
    this.group.visible = true;
    this.group.position.set(x, groundHeightAt(x, z), z);
    this.column.scale.set(r, dim ? 0.6 : 1, r);
    this.ring.scale.set(r, 1, r);
    this.arrow.visible = !!next && kind !== 'finish';
    this.flag.visible = kind === 'finish';
    if (next) {
      const a = Math.atan2(next.x - x, next.z - z);
      this.arrow.rotation.y = a;
      this.flag.rotation.y = a + Math.PI / 2;
    }
    this.dim = dim;
  }

  setColor(color) {
    this.color.set(color);
    this.colMat.color.set(color);
    this.ringMat.color.set(color);
    this.arrowMat.color.set(color);
  }

  hide() {
    this.group.visible = false;
  }

  update(time) {
    if (!this.group.visible) return;
    const k = this.dim ? 0.35 : 1;
    this.colMat.opacity = (0.35 + Math.sin(time * 4) * 0.1) * k;
    this.ringMat.opacity = 0.7 * k;
    this.arrowMat.opacity = 0.95 * k;
    this.arrow.position.y = 3.2 + Math.sin(time * 3) * 0.25;
  }
}

/** Mission start marker: a tall coloured beam with a spinning icon disc and a ground ring. */
export class StartMarker {
  constructor(scene, x, z, color, symbol) {
    this.x = x;
    this.z = z;
    this.shown = true;
    this.group = new THREE.Group();
    const y = groundHeightAt(x, z);
    this.group.position.set(x, y, z);
    this.beamMat = additive(color, 0.4);
    this.beamMat.vertexColors = true;
    const beam = new THREE.Mesh(columnGeometry(1.4, 16, 20), this.beamMat);
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3, 36).rotateX(-Math.PI / 2), additive(color, 0.8));
    ring.position.y = 0.05;
    this.symbol = symbol;
    this.beam = beam;
    this.icon = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, forceSinglePass: true, fog: false }));
    this.setState('ready');
    this.icon.position.y = 2.4;
    this.group.add(beam, ring, this.icon);
    scene.add(this.group);
  }

  /** The disc shows the same symbol as the map: grey with a lock, in colour, or with a tick. */
  setState(state) {
    if (state === this.state) return;
    this.state = state;
    const m = this.icon.material;
    m.map?.dispose();
    m.map = new THREE.CanvasTexture(symbolCanvas(this.symbol, state, 128));
    m.map.colorSpace = THREE.SRGBColorSpace;
    m.needsUpdate = true;
    this.beam.visible = state !== 'locked';
  }

  setVisible(v) {
    this.shown = v;
    this.group.visible = v;
  }

  /** cam: the camera's position; far away (the map shows the way) nothing is drawn. */
  update(time, camYaw, cam) {
    this.group.visible = this.shown && Math.hypot(this.x - cam.x, this.z - cam.z) < 240;
    if (!this.group.visible) return;
    this.icon.rotation.y = camYaw + Math.PI;
    this.icon.position.y = 2.4 + Math.sin(time * 2.2 + this.x) * 0.15;
    this.beamMat.opacity = 0.32 + Math.sin(time * 3 + this.z) * 0.08;
  }
}

import * as THREE from 'three';
import { createWeaponMesh } from '../combat/Weapons.js';
import { ICONS } from './icons.js';

// Pictures of the weapons as they really are, for the shop and the backpack: each model is drawn
// once from its right side by the game's own renderer, and kept.

const W = 384;
const H = 144;
const SS = 1.12; // room round the gun
const pics = {};
let kit = null;

function studio() {
  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight('#fff4e6', 4.2);
  key.position.set(-2.4, 3, 1.6);
  const rim = new THREE.DirectionalLight('#cfe2ff', 2.6);
  rim.position.set(-1.2, 0.4, -2.5);
  const low = new THREE.DirectionalLight('#ffffff', 1.1);
  low.position.set(-2, -2, 0.5);
  scene.add(key, rim, low, new THREE.AmbientLight('#ffffff', 1.5));
  return { scene, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10), box: new THREE.Box3() };
}

function draw(renderer, id) {
  const { scene, cam, box } = (kit ||= studio());
  const mesh = createWeaponMesh(id);
  if (!mesh) return null;
  scene.add(mesh);
  // (Tipped a little towards the viewer, so that its thickness shows.)
  mesh.rotation.set(0, 0, 0.16);
  mesh.updateMatrixWorld(true);
  box.makeEmpty();
  const b = new THREE.Box3();
  mesh.traverseVisible((m) => m.isMesh && box.union(b.setFromBufferAttribute(m.geometry.attributes.position).applyMatrix4(m.matrixWorld)));
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const half = (Math.max(s.z / (W / H), s.y) * SS) / 2;
  Object.assign(cam, { left: (-half * W) / H, right: (half * W) / H, top: half, bottom: -half });
  cam.updateProjectionMatrix();
  // From his right: the muzzle points to the right of the picture.
  cam.position.set(c.x - 3, c.y, c.z);
  cam.lookAt(c);
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 });
  const old = { rt: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), auto: renderer.autoClear, shadow: renderer.shadowMap.enabled };
  const px = new Uint8Array(W * H * 4);
  try {
    renderer.autoClear = true;
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, W, H, px);
  } finally {
    renderer.setRenderTarget(old.rt);
    renderer.setClearColor(old.color, old.alpha);
    renderer.autoClear = old.auto;
    rt.dispose();
    scene.remove(mesh);
  }
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  const img = g.createImageData(W, H);
  const D = img.data;
  let seen = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = ((H - 1 - y) * W + x) * 4;
      const o = (y * W + x) * 4;
      const a = px[i + 3];
      if (!a) continue;
      seen++;
      // (The target holds plain light: to what a screen shows, black steel a little lifted.)
      for (let k = 0; k < 3; k++) D[o + k] = 255 * Math.pow(Math.min(1, (px[i + k] / a) * 1.3 + 0.006), 1 / 1.9);
      D[o + 3] = a;
    }
  if (seen < 200) return null;
  g.putImageData(img, 0, 0);
  return cv.toDataURL('image/png');
}

/** The picture of a weapon (as HTML); the line drawing where none can be made. */
export function gunPicture(game, id) {
  if (pics[id] === undefined) {
    try {
      pics[id] = draw(game.engine.renderer, id);
    } catch {
      pics[id] = null;
    }
  }
  return pics[id] ? `<img class="gunpic" src="${pics[id]}" alt="" draggable="false">` : ICONS[id];
}

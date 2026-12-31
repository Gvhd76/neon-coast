// The inspection room: one car of the game, with the game's own materials, on a grey floor.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as VM from '../../../src/vehicles/VehicleModels.js';
import * as BM from '../../../src/vehicles/BikeModels.js';
import { loadCarPack, loadFineBike, loadFineCar, packed } from '../../../src/vehicles/CarAssets.js';

let R, scene, cam, group, floor;
window.init = async (W, H) => {
  await loadCarPack();
  R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  R.setSize(W, H);
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.toneMappingExposure = 1.05;
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#8d9399');
  scene.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.75;
  const sun = new THREE.DirectionalLight('#fff', 1.6);
  sun.position.set(5, 9, 4);
  floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: '#6b6e72', roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(sun, floor);
  cam = new THREE.PerspectiveCamera(30, W / H, 0.05, 100);
};

/** lod: 0 close by, 1 near, 2 far. Returns triangle counts. */
window.show = async (model, color, lod) => {
  if (group) scene.remove(group);
  group = new THREE.Group();
  scene.add(group);
  const paint = new THREE.Color(color);
  if (BM.BIKE_DEFS[model]) return showBike(model, color, paint, lod);
  const G = VM.getVehicleGeometry(model, color);
  const S = lod === 0 ? VM.paintSkin(packed(model) ? await loadFineCar(model, VM.roomIn(model)) : VM.buildFine(model), paint) : G;
  const I = G.info;
  const mat = VM.addCarSurfaces(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.06 }), false);
  const lamp = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 });
  const put = (g, m, p) => {
    const x = new THREE.Mesh(g, m);
    if (p) x.position.set(...p);
    group.add(x);
    return x;
  };
  if (lod === 2) put(G.far, mat);
  else {
    put(S.body, mat);
    put(S.glass, VM.carGlassMaterial(true));
    put(S.lights, lamp);
    put(S.door, mat, [S.hingeX ?? I.hinge[0], 0, I.hinge[1]]);
    if (G.cabin) put(G.cabin, mat);
    for (const k of ['lightbarRed', 'lightbarBlue']) if (G[k]) put(G[k], lamp);
    if (G.steer) put(G.steer, mat, G.wheelAt).rotation.x = VM.STEER_TILT;
  }
  const kinds = VM.wheelKinds();
  const [near, far] = kinds[lod === 0 && I.oneFaced ? `${I.wheelKind}!` : I.wheelKind];
  for (const w of I.wheels) {
    const m = put(lod === 2 ? far : near, mat, [w.x, I.wheelR, w.z]);
    m.scale.set(I.wheelW, I.wheelR, I.wheelR);
    if (I.oneFaced && w.x < 0) m.rotation.y = Math.PI;
  }
  const n = (g) => (g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0);
  return lod === 2 ? { far: n(G.far) } : { body: n(S.body), door: n(S.door), glass: n(S.glass), cabin: n(G.cabin) };
};

/** The same for a motorcycle: bars turned by window.TURN radians. */
async function showBike(model, color, paint, lod) {
  const G = BM.getBikeGeometry(model, color);
  const I = G.info;
  const S = lod === 0 && I.modelled ? BM.paintBike(await loadFineBike(model), paint) : G;
  const mat = VM.addCarSurfaces(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.06 }), false);
  const lamp = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 });
  const glass = VM.carGlassMaterial(true);
  const fork = new THREE.Group();
  fork.position.set(0, ...I.head);
  fork.quaternion.setFromAxisAngle(new THREE.Vector3(...I.axis), window.TURN || 0);
  group.add(fork);
  const n = (g) => (g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0);
  const count = {};
  const put = (k, m, to = group) => {
    if (!S[k]) return;
    count[k] = n(S[k]);
    to.add(new THREE.Mesh(S[k], m));
  };
  if (lod === 2) group.add(new THREE.Mesh(G.far, mat));
  else {
    for (const k of ['body', 'stand']) put(k, mat);
    for (const k of ['brake', 'barred', 'barblue']) put(k, lamp);
    put('fork', mat, fork);
    put('lens', lamp, I.fixedLamp ? group : fork);
    put('forkglass', glass, fork);
    put('glass', glass);
  }
  const kinds = VM.wheelKinds();
  I.wheels.forEach((w, i) => {
    const kind = w.kind || I.wheelKind;
    const [near, far] = kinds[lod === 0 && w.kind ? `${kind}!` : kind];
    const m = new THREE.Mesh(lod === 2 ? far : near, mat);
    count[`wheel${i}`] = n(m.geometry);
    m.scale.set(w.w, w.r, w.r);
    m.position.set(0, w.r, w.z);
    if (w.front) {
      m.position.y -= I.head[0];
      m.position.z -= I.head[1];
    }
    (w.front ? fork : group).add(m);
  });
  return lod === 2 ? { far: n(G.far) } : count;
}

window.shot = (az, el, d, fov, ty = 0.7, tz = 0, tx = 0) => {
  const a = (az * Math.PI) / 180;
  const e = (el * Math.PI) / 180;
  cam.up.set(0, 1, 0);
  cam.fov = fov;
  cam.updateProjectionMatrix();
  cam.position.set(tx + Math.sin(a) * Math.cos(e) * d, ty + Math.sin(e) * d, tz + Math.cos(a) * Math.cos(e) * d);
  cam.lookAt(tx, ty, tz);
  R.render(scene, cam);
  return R.domElement.toDataURL('image/jpeg', 0.92);
};

/** From where a photograph was taken (a camera found by camfit.py): { eye, x, y, z axes, f, cx, cy, w, h }. */
window.photo = (c, white) => {
  R.setSize(c.w, c.h);
  const near = 0.1;
  const k = near / c.f;
  cam.projectionMatrix.makePerspective(-c.cx * k, (c.w - c.cx) * k, c.cy * k, -(c.h - c.cy) * k, near, 100);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...c.right), new THREE.Vector3(...c.up), new THREE.Vector3(...c.back));
  m.setPosition(...c.eye);
  cam.matrixAutoUpdate = false;
  cam.matrix.copy(m);
  cam.matrixWorldNeedsUpdate = true;
  floor.visible = !white;
  const old = [scene.background, scene.overrideMaterial];
  if (white) {
    scene.background = new THREE.Color(0);
    scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: '#fff', side: THREE.DoubleSide });
  }
  R.render(scene, cam);
  [scene.background, scene.overrideMaterial] = old;
  floor.visible = true;
  return R.domElement.toDataURL('image/png');
};

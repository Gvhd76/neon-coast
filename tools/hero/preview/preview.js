// Fast preview of the hero exactly as the game builds him (HeroModel + HeroClothes + animator),
// under game-like daylight. Query: look=<json overrides>, view=front|back|side|t34|face|faceside|feet|hands,
// pose=idle|walk|run|aim, t=<seconds of animation>, w, h.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadHeroAsset, createHeroMesh, heroMaterials } from '../../../src/entities/HeroModel.js';
import { PLAYER_LOOK } from '../../../src/entities/CharacterModel.js';
import { HERO_FACE, MOVES } from '../../../src/entities/HeroFace.js';
import { CharacterAnimator } from '../../../src/entities/CharacterAnimator.js';

const q = new URLSearchParams(location.search);
const W = +(q.get('w') || 640);
const H = +(q.get('h') || 800);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.style.margin = 0;
document.body.style.background = q.get('page') || '#2a1e16';
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(q.get('bg') || '#8a96a3');
const pm = new THREE.PMREMGenerator(renderer);
const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x6b5a48, 0.9));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
sun.position.set(...(q.get("sun") || "2.5,4,3").split(",").map(Number)); // sun=x,y,z
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = sun.shadow.camera.bottom = -1.5;
sun.shadow.camera.right = sun.shadow.camera.top = 1.5;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({ color: 0x4a4a4c, roughness: 0.9 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

await loadHeroAsset('/assets/hero.glb');
for (const m of heroMaterials()) {
  m.envMap = env;
  m.needsUpdate = true;
}
const look = { ...PLAYER_LOOK, top: 'bare', bottomColor: '#1e2b45', shoes: 'boots', shoeColor: '#3a2618', ...JSON.parse(q.get('look') || '{}') };
const t0 = performance.now();
const mesh = createHeroMesh(look, +(q.get('lod') || 0));
window.__buildMs = performance.now() - t0;
mesh.castShadow = true;
mesh.receiveShadow = true;
const group = new THREE.Group();
group.add(mesh);
scene.add(group);
const anim = new CharacterAnimator(mesh);
anim.bulk = look.build || 1;
const pose = q.get('pose') || 'idle';
const st = { mode: 'locomotion', speed: { idle: 0, walk: 1.6, run: 4.5, sprint: 7 }[pose] ?? 0, vy: 0, t: 0, steer: 0, spin: 0, turn: 0 };
const T = +(q.get('t') || 1.2);
for (let k = 0; k < Math.round(T / 0.05); k++) anim.update(0.05, st);
group.updateMatrixWorld(true);
// strip=<n>: n moments of a movement side by side (step=<s> between them), the character really walking
// (its feet are pinned to the ground); state=<json> is merged into the animation state.
// moves=<json {blink: 1, ...}>, gaze=<x,y>: the face held like that.
for (const [n, v] of Object.entries(JSON.parse(q.get('moves') || '{}'))) HERO_FACE.moves.value[MOVES.indexOf(n)] = v;
if (q.get('gaze')) HERO_FACE.gaze.value.fromArray(q.get('gaze').split(',').map(Number));
const strip = +(q.get('strip') || 0);
const owner = { x: 0, z: 0, heading: 0 };
const views = {
  wide: [[1.6, 1.3, 5.2], [0, 0.95, 0], 28],
  front: [[0, 1.0, 3.6], [0, 0.93, 0], 32],
  back: [[0, 1.05, -3.6], [0, 0.93, 0], 32],
  side: [[3.6, 1.0, 0], [0, 0.93, 0], 32],
  t34: [[2.4, 1.2, 2.6], [0, 0.98, 0], 32],
  torso: [[0, 1.35, 1.7], [0, 1.22, 0], 34],
  waist: [[0.9, 1.15, -1.1], [0, 0.98, 0], 30],
  face: [[0, 1.7, 0.86], [0, 1.69, 0], 26],
  face34: [[0.36, 1.68, 0.52], [0, 1.64, 0.03], 30],
  profile: [[0.63, 1.66, 0.05], [0, 1.64, 0.03], 30],
  under: [[0.18, 1.45, 0.6], [0, 1.61, 0.03], 30],
  nape: [[-0.3, 1.68, -0.6], [0, 1.64, 0.0], 30],
  bust: [[0.35, 1.62, 1.35], [0, 1.52, 0.0], 30],
  faceside: [[0.5, 1.7, 0.42], [0, 1.67, 0.03], 30],
  feet: [[0.4, 0.35, 1.1], [0, 0.1, 0.05], 34],
  shoe: [[0.25, 0.3, 0.55], [0.1, 0.07, 0.08], 26],
  shoeside: [[0.7, 0.12, 0.1], [0.1, 0.08, 0.06], 26],
  chest: [[0.25, 1.42, 1.0], [0, 1.33, 0], 26],
  trap: [[-0.3, 1.62, 0.6], [-0.1, 1.47, 0], 22],
  hands: [[0.9, 1.0, 0.7], [0.2, 0.9, 0], 30],
};
const [p, t, fov] = views[q.get('view') || 'front'];
const cam = new THREE.PerspectiveCamera(fov, W / H, 0.02, 50);
const k = look.height || 1;
cam.position.set(p[0], p[1] * k, p[2]);
cam.lookAt(t[0], t[1] * k, t[2]);
Object.assign(st, JSON.parse(q.get('state') || '{}'));
if (q.get('state') && !strip) for (let k = 0; k < 90; k++) anim.update(1 / 60, st);
group.updateMatrixWorld(true);
if (strip) {
  anim.owner = owner;
  const step = +(q.get('step') || 0.1);
  const turn = +(q.get('turn') || 0);
  const w = Math.floor(W / strip);
  cam.aspect = w / H;
  cam.updateProjectionMatrix();
  renderer.autoClear = false;
  renderer.setScissorTest(true);
  const run = (sec) => {
    for (let k = 0; k < Math.round(sec * 60); k++) {
      owner.heading += turn / 60;
      owner.x += (Math.sin(owner.heading) * st.speed) / 60;
      owner.z += (Math.cos(owner.heading) * st.speed) / 60;
      group.position.set(owner.x, 0, owner.z);
      group.rotation.y = owner.heading;
      if (st.atk) st.atkT = (st.atkT || 0) + 1 / 60;
      anim.update(1 / 60, st);
    }
    group.updateMatrixWorld(true);
  };
  run(+(q.get('lead') || 1.5));
  if (q.get('fidget')) Object.assign(anim, { fidgetN: +q.get('fidget'), fidgetT: 0, fidgetOut: 1 }); // (one of FIDGETS)
  for (let i = 0; i < strip; i++) {
    if (i) run(step);
    renderer.setViewport(i * w, 0, w, H);
    renderer.setScissor(i * w, 0, w, H);
    const o = new THREE.Vector3(p[0], p[1] * k, p[2]).applyAxisAngle(new THREE.Vector3(0, 1, 0), owner.heading);
    cam.position.set(owner.x + o.x, o.y, owner.z + o.z);
    cam.lookAt(owner.x, t[1] * k, owner.z);
    sun.position.set(owner.x + 2.5, 4, owner.z + 3);
    sun.target.position.set(owner.x, 0, owner.z);
    sun.target.updateMatrixWorld();
    ground.position.set(owner.x, 0, owner.z);
    renderer.clear();
    renderer.render(scene, cam);
  }
} else renderer.render(scene, cam);
window.__info = { build: window.__buildMs, tris: mesh.geometry.index.count / 3, verts: mesh.geometry.attributes.position.count, groups: mesh.geometry.groups.map((g) => [g.materialIndex, g.count / 3]) };
window.__ready = true;

// measure=seat: extent of the seated hero (top of the hair and its z, lowest point and its z)
// relative to the seat origin, at seat lowness 0, 0.5 and 1 (for SeatPose PTS).
if (q.get('measure') === 'seat') {
  const out = [];
  const v = new THREE.Vector3();
  for (const low of [0, 0.5, 1]) {
    const s = { mode: 'sit', low, steer: 0, speed: 0, vy: 0, t: 0 };
    for (let k = 0; k < 80; k++) anim.update(0.05, s);
    group.updateMatrixWorld(true);
    mesh.skeleton.update();
    let top = -1e9, topZ = 0, lo = 1e9, loZ = 0;
    const n = mesh.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) {
      mesh.getVertexPosition(i, v);
      v.applyMatrix4(mesh.matrixWorld);
      if (v.y > top) { top = v.y; topZ = v.z; }
      if (v.y < lo) { lo = v.y; loZ = v.z; }
    }
    out.push([low, +top.toFixed(3), +topZ.toFixed(3), +lo.toFixed(3), +loZ.toFixed(3)]);
  }
  window.__seat = out;
}

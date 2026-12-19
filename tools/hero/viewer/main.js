import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const q = new URLSearchParams(location.search);
const W = +(q.get('w') || 900), H = +(q.get('h') || 1200);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H);
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(q.get('bg') || '#5a6470');
const cam = new THREE.PerspectiveCamera(+(q.get('fov') || 30), W / H, 0.05, 50);
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x403530, 1.1));
const sun = new THREE.DirectionalLight(0xfff1e0, 2.2);
sun.position.set(1.5, 3, 2.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -1.5; sun.shadow.camera.right = 1.5; sun.shadow.camera.top = 2.2; sun.shadow.camera.bottom = -0.2;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun);
const rim = new THREE.DirectionalLight(0x9fc4ff, 1.0);
rim.position.set(-2, 2, -2.5);
scene.add(rim);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.9 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const views = {
  front: [[0, 1.0, 4.2], [0, 0.92, 0]],
  back: [[0, 1.0, -4.2], [0, 0.92, 0]],
  side: [[4.2, 1.0, 0], [0, 0.92, 0]],
  t34: [[2.9, 1.25, 3.0], [0, 0.95, 0]],
  torso: [[0.6, 1.35, 1.9], [0, 1.3, 0]],
  face: [[0.18, 1.7, 0.75], [0, 1.66, 0.02]],
  faceside: [[0.75, 1.68, 0.2], [0, 1.66, 0.02]],
  hand: [[0.7, 0.95, 0.7], [0.24, 0.85, 0]],
};
const v = views[q.get('view') || 'front'];
cam.position.set(...v[0]);
cam.lookAt(new THREE.Vector3(...v[1]));

new GLTFLoader().load(q.get('src') || 'hero.glb', (gltf) => {
  const root = gltf.scene;
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      if (o.material && o.material.name === 'shell') {
        o.material.alphaTest = 0;
        o.material.onBeforeCompile = (sh) => {
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float _shell;\nvarying float vShell;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvShell = _shell;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShell;').replace('#include <map_fragment>', '#include <map_fragment>\nif (diffuseColor.a < vShell * 0.9 + 0.05) discard;\ndiffuseColor.a = 1.0;\ndiffuseColor.rgb *= 0.55 + 0.45 * vShell;');
        };
      }
      if (o.material && o.material.name === 'hair') {
        o.material.onBeforeCompile = (sh) => {
          sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;');
        };
      }
      if (q.get('flat')) o.material = new THREE.MeshStandardMaterial({ color: 0xc8a088, roughness: 0.55, skinning: true });
    }
  });
  scene.add(root);
  const bones = {};
  root.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const pose = q.get('pose');
  if (pose) {
    for (const part of pose.split(';')) {
      const [n, x, y, z] = part.split(',');
      if (bones[n]) bones[n].rotation.set(+x || 0, +y || 0, +z || 0);
    }
  }
  renderer.render(scene, cam);
  window.__ready = true;
}, undefined, (e) => { window.__err = String(e); window.__ready = true; });

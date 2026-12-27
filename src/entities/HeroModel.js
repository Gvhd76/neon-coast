import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BONES, PARENT, B } from './HeroRig.js';
import { MAT, makeChunk, prepareBody, firmSkin } from './HeroMesh.js';
import { faceTable, faceUniforms, FACE_PARS, HERO_FACE } from './HeroFace.js';
import { buildOutfit, buildVest, vestSize } from './HeroClothes.js';
import { buildPack } from './HeroPack.js';
import { OUTSIDE } from '../core/facing.js';

// The playable hero as a realistic skinned model (assets/hero.glb, made by tools/hero from the
// CC0 MakeHuman base): one continuous body mesh with hands, fingers and toes, a painted PBR skin
// (albedo, normal, roughness and occlusion), real eyeballs with corneas, a beard and short
// scalp hair grown as fur shells, layered hair cards, brows and lashes. It is rigged to the
// game's own 36-bone skeleton, so the procedural animator drives it like every other character.
// Clothes are fitted at run time (HeroClothes.js). Three levels of detail share the same rig.
//
// The asset loads once at start; until it has loaded (or where it cannot, such as unit tests),
// the hero falls back to the procedural model.

let ASSET = null;
let LOADING = null;

/** Uniforms shared by the hero's materials: rim light (night backlight) and wetness (rain). */
export const HERO_RIM = { color: { value: new THREE.Color(1, 0.78, 0.55) }, strength: { value: 0.35 } };
export const HERO_WET = { value: 0 };

export const heroAssetReady = () => !!ASSET;

function decodeBase64(s) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** Loads the hero asset (the standalone file carries it inline as base64). Resolves to null on failure. */
export function loadHeroAsset(url = 'assets/hero.glb') {
  if (ASSET) return Promise.resolve(ASSET);
  if (!LOADING) {
    LOADING = (async () => {
      const g = typeof window !== 'undefined' ? window : globalThis;
      let buf;
      if (g.__NC_HERO) {
        buf = decodeBase64(g.__NC_HERO);
        g.__NC_HERO = null;
      } else {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`hero.glb ${res.status}`);
        buf = await res.arrayBuffer();
      }
      const gltf = await new GLTFLoader().parseAsync(buf, '');
      ASSET = readAsset(gltf);
      const mv = ASSET.meta.moves;
      if (mv) faceTable((await gltf.parser.getDependency('accessor', mv.accessor)).array, mv.count);
      return ASSET;
    })().catch((e) => {
      console.warn('[hero] high-detail model unavailable, using the procedural one:', e);
      LOADING = null;
      return null;
    });
  }
  return LOADING;
}

function readAsset(gltf) {
  const meta = gltf.parser.json.meshes[0].extras;
  const prims = [];
  gltf.scene.traverse((o) => {
    if (o.isMesh) prims.push(o);
  });
  if (!meta || prims.length !== meta.parts.length) throw new Error('hero.glb: unexpected layout');
  const part = {};
  meta.parts.forEach((n, i) => (part[n] = prims[i]));
  const lm = meta.landmarks;
  return {
    meta,
    lm,
    part,
    joints: meta.joints,
    materials: makeMaterials(part, lm, meta.joints),
    bodies: {},
    cache: new Map(),
  };
}

// ------------------------------------------------------------------ materials
function rimChunk(k) {
  return `#include <emissivemap_fragment>
\tfloat rimF = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
\ttotalEmissiveRadiance += uRimColor * rimF * uRim * ${k};`;
}
function addRim(sh) {
  sh.uniforms.uRimColor = HERO_RIM.color;
  sh.uniforms.uRim = HERO_RIM.strength;
  sh.uniforms.uWet = HERO_WET;
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRimColor;\nuniform float uRim;\nuniform float uWet;');
}

// Seen edge-on a strand would mirror the whole sky (Fresnel) and the hair would sparkle white.
const HAIR_EDGE = '#include <lights_physical_fragment>\n\tmaterial.specularF90 = 0.1;';

/** How far each hand is clenched (0..1): x left, y right. Set by the hero's animator. */
export const HERO_FIST = { value: new THREE.Vector2() };
/** Fingers round a grip: closed up side by side (x left, y right), bend of their last joint (z left, w right). */
export const HERO_GRIP = { value: new THREE.Vector4() };
/** How far his joints are bent (0..1): elbow, knee, hip, on the left and right side. */
/** The air in his chest and belly (0..1, more after a run). */
export const HERO_BREATH = { value: new THREE.Vector2() };
export const HERO_BEND = { left: { value: new THREE.Vector3() }, right: { value: new THREE.Vector3() } };

// The skeleton turns all fingers as one group at the knuckles. A fist also needs the two joints
// further along, so those bend here, in the rest pose, before the skinning (metres, rest pose).
const FINGER_SHIFT = `
float fingerShift(float y, float z) {
	float d = y - 0.725;
	float a = smoothstep(-0.003, 0.003, z + 0.0195 - 0.36 * d);
	float b = smoothstep(-0.004, 0.004, z - 0.0105 - 0.2 * d);
	float c = smoothstep(-0.004, 0.004, z - 0.04);
	float s = mix(mix(mix(0.0075, 0.0045, a), -0.0055, b), -0.0165, c);
	return s * (1.0 - smoothstep(0.73, 0.79, y)) * (1.0 - smoothstep(0.066, 0.08, z));
}`;
const FIST_PARS = `
uniform vec2 uFist;
uniform vec4 uGrip;
void fistBend(inout vec2 p, inout vec2 n, vec2 c, float a) {
	float k = a * (1.0 - smoothstep(c.y - 0.007, c.y + 0.007, p.y));
	float s = sin(k), q = cos(k);
	p -= c;
	p = vec2(p.x * q - p.y * s, p.x * s + p.y * q) + c;
	n = vec2(n.x * q - n.y * s, n.x * s + n.y * q);
}
${FINGER_SHIFT}
float onBone(float bone) {
	return dot(skinWeight, vec4(lessThan(abs(skinIndex - bone), vec4(0.5))));
}
void fist(inout vec3 p, inout vec3 n) {
	if (p.y > 0.79) return;
	float side = p.x > 0.0 ? 1.0 : -1.0;
	float amount = side > 0.0 ? uFist.x : uFist.y;
	// Round a grip the bones do the bending: only the last joint of the fingers is left to do here.
	vec2 grip = side > 0.0 ? uGrip.xz : uGrip.yw;
	float close = max(amount, grip.x);
	if (close < 0.01) return;
	float r = side > 0.0 ? 0.0 : 1.0;
	float three = onBone(${B.fingersL.toFixed(1)} + r) + onBone(${B.fingers2L.toFixed(1)} + r);
	float four = three + onBone(${B.indexL.toFixed(1)} + r) + onBone(${B.index2L.toFixed(1)} + r);
	if (four + onBone(${B.handL.toFixed(1)} + r) < 0.5) return;
	float z = max(p.z, 0.0);
	// The spread fingers close up side by side, each as a whole (so none gets thinner).
	p.z += close * fingerShift(p.y, p.z);
	if (four < 0.5 || p.y > 0.74) return;
	vec2 q = vec2(p.x * side, p.y);
	vec2 m = vec2(n.x * side, n.y);
	fistBend(q, m, vec2(0.209 - 0.42 * z, 0.697), -amount - (three > 0.5 ? grip.y : 0.0));
	fistBend(q, m, vec2(0.215 - 0.25 * z, 0.727), -1.8 * amount);
	p.xy = vec2(q.x * side, q.y);
	n.xy = vec2(m.x * side, m.y);
}
`;

// Muscles tighten: with the elbow bent the biceps comes up and gets shorter, the front of the forearm
// swells below it (rest pose, along the normal, a few millimetres so that sleeves still cover it).
const FLEX_PARS = `
uniform vec3 uBendL;
uniform vec3 uBendR;
uniform vec3 uArm[3];
vec3 flex(vec3 p, vec3 n) {
	float bend = p.x > 0.0 ? uBendL.x : uBendR.x;
	vec3 q = vec3(abs(p.x), p.yz);
	vec3 d = uArm[1] - uArm[0];
	float t = dot(q - uArm[0], d) / dot(d, d);
	vec3 off = q - uArm[0] - d * t;
	if (t < 0.2 || dot(off, off) > 0.012 || q.y < uArm[2].y) return p;
	float front = smoothstep(-0.1, 0.8, n.z);
	float b = (t - 0.62 + 0.06 * bend) / 0.17;
	float up = 0.0065 * exp(-b * b) * front;
	b = (t - 1.28) / 0.14;
	up += 0.0032 * exp(-b * b) * smoothstep(-0.4, 0.8, n.z + 0.6 * n.x * sign(p.x));
	return p + n * up * smoothstep(0.12, 0.95, bend);
}
`;

// Breathing: the ribs widen and the belly rises, in the skin and in whatever lies on it (rest pose).
const BREATH_PARS = `
uniform vec2 uBreath;
// (By place alone, not by the normal: skin, both sides of the cloth and its edges move as one.)
vec3 breathe(vec3 p) {
	float trunk = 1.0 - smoothstep(0.1, 0.2, abs(p.x));
	float c = (p.y - 1.27) / 0.105;
	float b = (p.y - 1.04) / 0.085;
	float front = smoothstep(-0.06, 0.09, p.z);
	vec3 d = normalize(vec3(0.6 * p.x, 0.0, p.z + 0.015) + vec3(0.0, 0.0, 1e-4));
	return d * trunk * (0.0055 * uBreath.x * exp(-c * c) * (0.25 + 0.75 * front) + 0.0065 * uBreath.y * exp(-b * b) * front);
}
`;

// Light goes a little way through skin and comes out again red: past the edge of the shadow it fades
// out warm instead of stopping (each colour wraps round by its own share).
const SKIN_LIGHT = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  'vec3 irradiance = dotNL * directLight.color;',
  'const vec3 through = vec3( 0.085, 0.045, 0.034 );\n\tvec3 irradiance = saturate( ( dot( geometryNormal, directLight.direction ) + through ) / ( 1.0 + through ) ) * directLight.color;',
).replace(
  // (The shine stays on the lit side: right at the edge its formula divides by next to nothing.)
  'reflectedLight.directSpecular += irradiance *',
  'reflectedLight.directSpecular += dotNL * directLight.color *',
);

// Close up, skin is a net of fine furrows and pores (tools/hero/micro.py: slopes in red and green, depth in
// blue). They scatter a highlight that would otherwise lie on it as on wax; far away the mipmaps are flat.
const MICRO_NORMAL = THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy = ( mapN.xy + 2.0 * skinMicro.xy - 1.0 ) * normalScale;');
// Skin mirrors less than plastic does (2.8 % straight on, not 4 %); and nothing shines behind the lips.
const SKIN_SHINE = '#include <lights_physical_fragment>\n\tmaterial.specularColor *= 0.7 * ( 1.0 - vInside );\n\tmaterial.specularColorBlended *= 0.7 * ( 1.0 - vInside );\n\tmaterial.specularF90 *= 1.0 - vInside;';

// The face has a texture of its own, laid out by direction from the middle of the head (tools/hero/face.py):
// longitude 125 degrees either side of the nose, latitude 80 below to 60 above the horizon.
const FACE_GLSL = `
uniform sampler2D uFace;
uniform sampler2D uMicro;
vec3 skinMicro;
varying float vInside;
varying float vTooth;
varying vec3 vRest;
vec3 faceColor(vec3 c) {
	// (Teeth: ivory, in the shade of the lips, darker towards the back.)
	if (vTooth > 0.5) return vec3(0.16, 0.135, 0.1) * smoothstep(0.09, 0.14, vRest.z);
	vec3 q = vRest - vec3(0.0, 1.60, 0.045);
	float th = degrees(atan(q.x, q.z)), ph = degrees(atan(q.y, length(q.xz)));
	vec3 f = texture2D(uFace, vec2(0.5 + th / 250.0, (60.0 - ph) / 140.0)).rgb;
	// (Only on the head's own piece of the body's layout.)
	float own = step(0.63, vMapUv.x) * max(step(0.765, vMapUv.x), step(0.25, vMapUv.y));
	float k = own * step(1.44, vRest.y) * (1.0 - smoothstep(100.0, 112.0, abs(th))) * smoothstep(-62.0, -56.0, ph) * (1.0 - smoothstep(48.0, 56.0, ph));
	c = mix(c, f, k);
	// (Behind the lips it is dark.)
	return mix(c, vec3(0.035, 0.009, 0.008), smoothstep(0.1, 0.8, vInside));
}
`;

function makeMaterials(part, lm, joints) {
  const arm = [B.upperArmL, B.lowerArmL, B.handL].map((b) => new THREE.Vector3(...joints[b]));
  const src = (n) => part[n].material;
  const skinSrc = src('body');
  const face = src('beard').emissiveMap;
  face.wrapS = face.wrapT = THREE.ClampToEdgeWrapping;
  face.anisotropy = 4;
  const micro = skinSrc.aoMap;
  micro.anisotropy = 4;
  // Skin: albedo, tangent-space normal (glTF convention, green up), roughness from the ORM map.
  const skin = new THREE.MeshStandardMaterial({
    name: 'hero-skin',
    map: skinSrc.map,
    normalMap: skinSrc.normalMap,
    roughnessMap: skinSrc.roughnessMap,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.6,
  });
  skin.normalScale.set(1, -1);
  skin.onBeforeCompile = (sh) => {
    addRim(sh);
    sh.uniforms.uFist = HERO_FIST;
    sh.uniforms.uGrip = HERO_GRIP;
    sh.uniforms.uFace = { value: face };
    sh.uniforms.uMicro = { value: micro };
    faceUniforms(sh);
    sh.uniforms.uBendL = HERO_BEND.left;
    sh.uniforms.uBendR = HERO_BEND.right;
    sh.uniforms.uArm = { value: arm };
    sh.uniforms.uBreath = HERO_BREATH;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRest;\nvarying float vInside;\nvarying float vTooth;\n${FACE_PARS}`)
      .replace('#include <skinning_pars_vertex>', `#include <skinning_pars_vertex>\n${FIST_PARS}\n${FLEX_PARS}\n${BREATH_PARS}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n\tvec3 fistPos = position;\n\tfist(fistPos, objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvRest = position;\n\tvInside = step(fid, -0.1);\n\tvTooth = fid > 0.0 && fract(fid) > 0.2 ? 1.0 : 0.0;\n\ttransformed = flex(fistPos, objectNormal) + faceMove() + breathe(position);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', SKIN_LIGHT)
      .replace('#include <uv_pars_fragment>', `#include <uv_pars_fragment>\n${FACE_GLSL}`)
      .replace('#include <map_fragment>', '#include <map_fragment>\n\tskinMicro = texture2D(uMicro, vMapUv * 48.0).xyz;\n\tdiffuseColor.rgb = faceColor(diffuseColor.rgb) * (0.88 + 0.15 * skinMicro.z);')
      .replace('#include <normal_fragment_maps>', MICRO_NORMAL)
      .replace('#include <lights_physical_fragment>', SKIN_SHINE)
      // Rain makes skin glossier; a faint warm glow stands in for light scattered under the skin.
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = (roughnessFactor + 0.22 * (0.8 - skinMicro.z)) * (1.0 - 0.42 * uWet);')
      .replace('#include <emissivemap_fragment>', `${rimChunk('(0.25 + 0.75 * diffuseColor.r) * (1.0 - vInside) * (1.0 - vTooth) * (1.0 - smoothstep(1.5, 1.56, vRest.y) * mix(0.55, 0.93, smoothstep(0.045, 0.085, vRest.z)))')}\n\ttotalEmissiveRadiance += diffuseColor.rgb * vec3(0.045, 0.016, 0.008);`);
  };
  skin.customProgramCacheKey = () => 'nc-hero-skin';

  const eye = new THREE.MeshStandardMaterial({ name: 'hero-eye', map: src('eyes').map, roughness: 0.07, metalness: 0, envMapIntensity: 0.4 });
  // The eyeballs turn in their sockets; the lids and lashes shade the top of them, and the corners.
  eye.onBeforeCompile = (sh) => {
    sh.uniforms.uGaze = HERO_FACE.gaze;
    sh.uniforms.uEyeL = { value: new THREE.Vector3(...lm.eyeL) };
    sh.uniforms.uEyeR = { value: new THREE.Vector3(...lm.eyeR) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vEye;
uniform vec2 uGaze;
uniform vec3 uEyeL;
uniform vec3 uEyeR;
vec3 gazeTurn(vec3 v) {
	float a = cos(uGaze.x), b = sin(uGaze.x), c = cos(uGaze.y), d = sin(uGaze.y);
	v = vec3(v.x, v.y * c + v.z * d, v.z * c - v.y * d);
	return vec3(v.x * a + v.z * b, v.y, v.z * a - v.x * b);
}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n\tobjectNormal = gazeTurn(objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvec3 eyeAt = position.x > 0.0 ? uEyeL : uEyeR;\n\ttransformed = eyeAt + gazeTurn(position - eyeAt);\n\tvEye = transformed - eyeAt;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEye;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n\tfloat lidShade = smoothstep(0.0075, -0.002, vEye.y) * (1.0 - 0.5 * smoothstep(0.006, 0.013, abs(vEye.x)));\n\tdiffuseColor.rgb *= mix(vec3(0.3, 0.24, 0.22), vec3(0.92, 0.9, 0.88), lidShade);');
  };
  eye.customProgramCacheKey = () => 'nc-hero-eye';

  // Fur shells (beard, stubble, short hair): each layer keeps the strands taller than it.
  const shellSrc = src('beard');
  const shell = new THREE.MeshStandardMaterial({ name: 'hero-shell', map: shellSrc.map, roughness: 0.8, metalness: 0, envMapIntensity: 0.6 });
  shell.onBeforeCompile = (sh) => {
    addRim(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float shell;\nvarying float vShell;\n${FACE_PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvShell = shell;\n\ttransformed += faceMove();');
    faceUniforms(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vShell;')
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\n\tif (diffuseColor.a < vShell * 0.9 + 0.05) discard;\n\tdiffuseColor.a = 1.0;\n\tdiffuseColor.rgb *= 0.6 + 0.4 * vShell;',
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor *= 1.0 - 0.3 * uWet;')
      .replace('#include <emissivemap_fragment>', rimChunk('0.07'))
      .replace('#include <lights_physical_fragment>', HAIR_EDGE)
      // Hair is lighter than its albedo under diffuse shading alone: light scatters through and
      // between the strands. A cheap multiple-scattering lift that follows the scene's own light.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n\treflectedLight.directDiffuse *= 1.45;\n\treflectedLight.indirectDiffuse *= 2.1;');
  };
  shell.customProgramCacheKey = () => 'nc-hero-shell';

  // Hair cards: alpha-tested strands, lit from both sides without darkening the back faces.
  const hair = new THREE.MeshStandardMaterial({
    name: 'hero-hair',
    map: src('hair').map,
    alphaTest: 0.4,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    roughness: 0.7,
    metalness: 0,
    envMapIntensity: 0.6,
  });
  hair.onBeforeCompile = (sh) => {
    addRim(sh);
    faceUniforms(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${FACE_PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\ttransformed += faceMove();');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor *= 1.0 - 0.35 * uWet;')
      .replace('#include <emissivemap_fragment>', rimChunk('0.07'))
      .replace('#include <lights_physical_fragment>', HAIR_EDGE)
      // Hair is lighter than its albedo under diffuse shading alone: light scatters through and
      // between the strands. A cheap multiple-scattering lift that follows the scene's own light.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n\treflectedLight.directDiffuse *= 1.45;\n\treflectedLight.indirectDiffuse *= 2.1;');
  };
  hair.customProgramCacheKey = () => 'nc-hero-hair';

  const cloth = clothMaterial(src('cloth'));
  const glass = new THREE.MeshStandardMaterial({
    name: 'hero-glass',
    vertexColors: true,
    roughness: 0.05,
    metalness: 0,
    transparent: true,
    opacity: 0.8,
    envMapIntensity: 1.2,
    depthWrite: false,
  });
  const list = [];
  list[MAT.skin] = skin;
  list[MAT.eye] = eye;
  list[MAT.shell] = shell;
  list[MAT.hair] = hair;
  list[MAT.cloth] = cloth;
  list[MAT.glass] = glass;
  return list;
}

/**
 * Cloth: vertex colour and per-vertex fabric (roughness, metalness, fold depth, wear shading),
 * the baked fold normals and detail map (wear, seams), and woven patterns drawn in the shader:
 * plaid, a floral print, knit ribs, denim twill, laces, button plackets, zips and hem stitching.
 */
function clothMaterial(src) {
  const detail = src.map;
  detail.colorSpace = THREE.NoColorSpace;
  detail.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({
    name: 'hero-cloth',
    vertexColors: true,
    normalMap: src.normalMap,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.55,
  });
  m.normalScale.set(1, -1);
  m.onBeforeCompile = (sh) => {
    addRim(sh);
    sh.uniforms.uDetail = { value: detail };
    sh.uniforms.uWrinkle = { value: wrinkleTexture() };
    sh.uniforms.uBendL = HERO_BEND.left;
    sh.uniforms.uBendR = HERO_BEND.right;
    sh.uniforms.uBreath = HERO_BREATH;
    sh.vertexShader = sh.vertexShader
      .replace('#include <skinning_pars_vertex>', `#include <skinning_pars_vertex>\n${BREATH_PARS}`)
      .replace('#include <common>', '#include <common>\nattribute vec4 gar;\nattribute vec4 pat;\nattribute float edge;\nattribute vec4 crs;\nuniform vec3 uBendL;\nuniform vec3 uBendR;\nvarying float vCrs;\nvarying vec4 vGar;\nvarying vec4 vPat;\nvarying float vEdge;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvGar = gar;\n\tvPat = pat;\n\tvEdge = edge;\n\tvCrs = dot(crs.xyz, position.x > 0.0 ? uBendL : uBendR) + crs.w * 0.14;\n\ttransformed += breathe(position);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uDetail;\nuniform sampler2D uWrinkle;\nvarying float vCrs;\nvarying vec4 vGar;\nvarying vec4 vPat;\nvarying float vEdge;')
      .replace('#include <uv_pars_fragment>', `#include <uv_pars_fragment>\n${CLOTH_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n\toutside = ${OUTSIDE};\n\tdiffuseColor.rgb = clothColor(diffuseColor.rgb);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = vGar.x * (1.0 - 0.3 * uWet);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor = vGar.y;')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * vGar.z * step(vPat.z, 9.5);') + '\n\tnormal = clothBump(normal, faceDirection);')
      .replace('#include <emissivemap_fragment>', rimChunk('0.35 * (0.3 + diffuseColor.g)'));
  };
  m.customProgramCacheKey = () => 'nc-hero-cloth';
  return m;
}

let WRINKLES = null;
/** Tiling heights for cloth: R sharp creases (across the cloth), G soft crumple, B grain. */
function wrinkleTexture() {
  if (WRINKLES) return WRINKLES;
  const N = 256;
  const rnd = (i, j, s) => {
    const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const noise = (x, y, px, py, s) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    let u = x - i;
    let v = y - j;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const at = (a, b) => rnd(((a % px) + px) % px, ((b % py) + py) % py, s);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const d = new Uint8Array(4 * N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const v = y / N;
      const w = noise(u * 4, v * 4, 4, 4, 9);
      const a = 1 - Math.abs(noise(u * 5, v * 22 + w * 2.2, 5, 22, 1) * 2 - 1);
      const b = 1 - Math.abs(noise(u * 9, v * 40 + w * 3, 9, 40, 2) * 2 - 1);
      const c = noise(u * 7, v * 7, 7, 7, 3) * 0.6 + noise(u * 17, v * 17, 17, 17, 4) * 0.28 + noise(u * 37, v * 37, 37, 37, 5) * 0.12;
      const k = 4 * (y * N + x);
      d[k] = 255 * (0.68 * a ** 1.5 + 0.32 * b ** 1.5);
      d[k + 1] = 255 * c;
      d[k + 2] = 255 * (0.6 * noise(u * 128, v * 128, 128, 128, 6) + 0.4 * noise(u * 64, v * 64, 64, 64, 7));
      d[k + 3] = 255;
    }
  WRINKLES = new THREE.DataTexture(d, N, N);
  WRINKLES.wrapS = WRINKLES.wrapT = THREE.RepeatWrapping;
  WRINKLES.minFilter = THREE.LinearMipmapLinearFilter;
  WRINKLES.magFilter = THREE.LinearFilter;
  WRINKLES.generateMipmaps = true;
  WRINKLES.anisotropy = 4;
  WRINKLES.needsUpdate = true;
  return WRINKLES;
}

const CLOTH_GLSL = /* glsl */ `
bool outside = true; // of the garment (core/facing.js)
float ncHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// Fades a fine pattern out where it would alias (far away).
float ncFine(float x) { return 1.0 - smoothstep(0.35, 1.2, fwidth(x)); }
float ncBand(float t, float c, float w) { float a = abs(t - c); return 1.0 - smoothstep(w * 0.5 - 0.006, w * 0.5 + 0.006, a); }
vec3 ncPlaid(vec2 p, vec3 c) {
  vec2 q = fract(p * 7.5);
  float dx = ncBand(q.x, 0.5, 0.32), dy = ncBand(q.y, 0.5, 0.32);
  float lx = ncBand(q.x, 0.12, 0.03), ly = ncBand(q.y, 0.12, 0.03);
  vec3 dark = vec3(0.012, 0.012, 0.018);
  vec3 col = mix(c, mix(c, dark, 0.7), max(dx, dy) * 0.62);
  col = mix(col, dark, dx * dy * 0.8);
  col = mix(col, vec3(0.62, 0.55, 0.42), max(lx, ly) * 0.45);
  float tw = (p.x + p.y) * 2200.0;
  return col * (0.94 + 0.06 * sin(tw) * ncFine(tw));
}
vec3 ncFloral(vec2 p, vec3 c) {
  vec2 g = p * 10.0;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = ncHash(id);
  vec2 o = (vec2(ncHash(id + 3.1), ncHash(id + 7.7)) - 0.5) * 0.35;
  vec2 d = f - o;
  float r = length(d);
  float a = atan(d.y, d.x);
  float petal = 0.25 + 0.09 * cos(5.0 * a + h * 6.283);
  float fl = 1.0 - smoothstep(petal - 0.025, petal + 0.025, r);
  float centre = 1.0 - smoothstep(0.05, 0.08, r);
  // Leaves on a second, offset grid.
  vec2 g2 = p * 10.0 + vec2(0.5, 0.5);
  vec2 id2 = floor(g2);
  vec2 f2 = fract(g2) - 0.5;
  float ang = ncHash(id2) * 6.283;
  vec2 lq = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * f2;
  float leaf = 1.0 - smoothstep(0.9, 1.05, length(lq / vec2(0.36, 0.13)));
  vec3 col = mix(c, vec3(0.03, 0.2, 0.12), leaf * 0.85);
  vec3 flower = mix(vec3(0.95, 0.88, 0.72), vec3(0.04, 0.32, 0.4), step(0.55, h));
  col = mix(col, flower, fl);
  col = mix(col, vec3(0.9, 0.62, 0.08), centre * fl);
  return col;
}
float ncLine(float d, float w) { return 1.0 - smoothstep(w * 0.5, w, abs(d)); }
// Fine creases as a bump: they deepen where a joint bends under the cloth.
vec3 clothBump(vec3 n, float face) {
  if (vPat.z < 9.5 || vGar.z <= 0.0) return n;
  float id = floor(vPat.z - 9.5);
  vec2 q = vPat.xy * 4.0;
  float h = (texture2D(uWrinkle, q).g - 0.5) * 0.0042 * vGar.z;
  h += texture2D(uWrinkle, q * vec2(0.3, 0.42)).r * 0.0085 * min(vCrs, 1.1);
  if (id == 7.0) h += texture2D(uWrinkle, q * 2.3).g * 0.0012;
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
  vec3 r1 = cross(py, n), r2 = cross(n, px);
  float det = dot(px, r1) * face;
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}
// Shoe leather: p.x across from the middle line, p.y along (0.17 at the toe, falling up the instep).
vec3 shoeColor(vec3 c, vec2 p, float laces) {
  float ax = abs(p.x);
  float grain = texture2D(uWrinkle, p * 7.0).g;
  c *= 0.8 + 0.34 * grain;
  // Polished over the toe, dull and dark in the creases behind it.
  c *= 1.0 + 0.22 * smoothstep(0.1, 0.15, p.y) - 0.12 * smoothstep(0.025, 0.0, abs(p.y - 0.075));
  float cap = p.y - 0.112 + ax * ax * 9.0;
  float side = p.y - 0.032 - (ax - 0.02) * 0.35;
  float dark = max(ncLine(cap, 0.0014), ncLine(side, 0.0016) * step(0.018, ax));
  float st = max(ncLine(cap + 0.0032, 0.0008), ncLine(cap + 0.006, 0.0008));
  st = max(st, max(ncLine(side + 0.0034, 0.0008), ncLine(side + 0.0062, 0.0008)) * step(0.022, ax));
  c *= 1.0 - 0.6 * clamp(dark, 0.0, 1.0);
  c = mix(c, c * 1.9 + 0.02, clamp(st, 0.0, 1.0) * step(0.3, fract((p.x - p.y) * 260.0)) * 0.6);
  if (laces > 0.5 && p.y < 0.05) {
    vec3 base = c;
    float on = smoothstep(0.05, 0.046, p.y);
    c *= 1.0 - 0.55 * on * smoothstep(0.011, 0.009, ax); // the tongue, in shadow between the flaps
    c *= 1.0 - 0.5 * on * ncLine(ax - 0.0105, 0.0016);
    float k = p.y / 0.0145;
    float a = abs(fract(k + p.x * 32.0) - 0.5), b = abs(fract(k - p.x * 32.0) - 0.5);
    float lw = smoothstep(0.0185, 0.0165, ax) * on;
    float lc = max(smoothstep(0.13, 0.08, a), smoothstep(0.13, 0.08, b)) * lw;
    vec3 lace = dot(base, vec3(0.33)) > 0.3 ? base * 0.86 : base * 1.5 + 0.03;
    c = mix(c, lace * (0.65 + 0.5 * smoothstep(0.12, 0.0, min(a, b))), lc);
    float eye = length(vec2(ax - 0.0175, (fract(k + 0.06) - 0.5) * 0.0145));
    c = mix(c, vec3(0.33, 0.27, 0.17), smoothstep(0.0028, 0.0021, eye) * on);
    c = mix(c, vec3(0.02), smoothstep(0.0013, 0.0008, eye) * on);
  }
  return c;
}
// Tailored cloth: pattern coordinates in metres (trunk 0 at the front, sleeves around 10, legs around 20).
vec3 tailorColor(vec3 c) {
  float m = floor(vPat.w + 0.5);
  float rib = floor(m / 16.0); m -= rib * 16.0;
  float plk = floor(m / 4.0);
  float seam = m - plk * 4.0;
  float id = floor(vPat.z - 9.5);
  vec2 p = vPat.xy;
  if (id > 8.5) return outside ? shoeColor(c, p, 10.0 - id) : c * 0.3;
  float grain = texture2D(uWrinkle, p * 5.0).b;
  float ew = fwidth(vEdge);
  float close = 1.0 - smoothstep(0.0008, 0.003, max(ew, fwidth(p.y)));
  if (id == 1.0) c = ncPlaid(p, c);
  else if (id == 2.0) c = ncFloral(p, c);
  else if (id == 3.0) { float k = p.x * 1300.0; c *= (0.94 + 0.06 * sin(k) * ncFine(k)) * (0.94 + 0.12 * grain); }
  else if (id == 4.0) {
    // Denim: white weft showing through the twill.
    float k = (p.x + p.y) * 2600.0;
    float slub = texture2D(uWrinkle, p * vec2(23.0, 7.0)).b;
    c = mix(c, vec3(0.3, 0.34, 0.4), 0.035 + 0.07 * slub * slub + 0.035 * grain * grain);
    c *= 0.93 + 0.07 * sin(k) * ncFine(k);
  }
  else if (id == 6.0) c *= 0.88 + 0.24 * grain;
  else if (id == 7.0) c *= 0.85 + 0.3 * texture2D(uWrinkle, p * 9.0).g;
  else if (id == 8.0) { float k = p.y * 1250.0; c *= mix(0.6, 0.45 + 0.55 * step(0.0, sin(k)), ncFine(k)); }
  else c *= 0.95 + 0.1 * grain;
  vec3 thread = id == 4.0 ? vec3(0.42, 0.24, 0.07) : c * 1.35 + 0.012;
  float dash = step(0.35, fract((p.x + p.y) * 170.0));
  float st = 0.0, dark = 0.0;
  if (seam == 1.0) {
    float ax = abs(p.x);
    if (ax > 15.0) {
      ax -= 20.0;
      dark = max(ncLine(ax - 0.11, 0.0011), ncLine(ax - 0.33, 0.0011));
      st = max(ncLine(ax - 0.3245, 0.0007), ncLine(ax - 0.3355, 0.0007));
    } else {
      dark = max(ncLine(ax - 0.2356, 0.0011), max(ncLine(ax - 0.4712, 0.0012), ncLine(p.x, 0.0011) * step(p.y, 1.0)));
      // Front pockets.
      vec2 e = vec2((ax - 0.2356) / 0.112, (p.y - 1.012) / 0.088);
      float r = length(e);
      if (ax < 0.2356 && p.y < 1.0) {
        dark = max(dark, 1.4 * ncLine((r - 1.0) * 0.095, 0.0018));
        st = max(ncLine((r - 1.045) * 0.095, 0.0007), ncLine((r - 1.1) * 0.095, 0.0007));
      }
      // The yoke across the back.
      float yk = p.y - (0.994 - 0.1 * (ax - 0.2356));
      if (ax > 0.2356 && ax < 0.4712) { dark = max(dark, ncLine(yk, 0.0011)); st = max(st, max(ncLine(yk + 0.004, 0.0007), ncLine(yk + 0.0085, 0.0007))); }
      // The fly.
      float jy = 0.905;
      float fx = p.y > jy + 0.03 ? 0.03 : 0.03 * sqrt(clamp((p.y - jy) / 0.03, 0.0, 1.0));
      if (p.x > 0.004 && p.y > jy) st = max(st, max(ncLine(p.x - fx, 0.0007), ncLine(p.x - fx + 0.0045, 0.0007)));
    }
  }
  if (seam >= 1.0 && seam <= 2.0) st = max(st, max(ncLine(vEdge - 0.016, 0.0007), ncLine(vEdge - 0.0205, 0.0007)));
  if (seam == 3.0) st = max(st, ncLine(vEdge - 0.0035, 0.0006));
  c *= 1.0 - 0.55 * clamp(dark, 0.0, 1.0);
  c = mix(c, thread, clamp(st, 0.0, 1.0) * dash * close * 0.75);
  if (rib > 0.5) { float k = p.x * 1100.0; c *= 0.86 + 0.14 * sin(k) * ncFine(k); }
  if (plk > 0.5) {
    float top = plk == 1.0 ? 1.372 : 1.36;
    float sp = plk == 1.0 ? 0.04 : 0.078;
    float k = clamp(floor((top - p.y) / sp + 0.5), 0.0, plk == 1.0 ? 1.0 : 6.0);
    float bd = length(vec2(p.x, p.y - (top - k * sp)));
    vec3 bc = dot(c, vec3(0.33)) > 0.45 ? vec3(0.8, 0.79, 0.74) : vec3(0.05);
    c = mix(c, bc * (0.85 + 0.3 * smoothstep(0.004, 0.001, bd)), 1.0 - smoothstep(0.0045, 0.0055, bd));
  }
  return outside ? c : c * 0.3;
}
vec3 clothColor(vec3 c) {
  if (vPat.z > 9.5) return tailorColor(c);
  vec4 det = texture2D(uDetail, vNormalMapUv);
  float m = floor(vPat.w + 0.5);
  float lapel = floor(m / 32.0); m -= lapel * 32.0;
  float rib = floor(m / 16.0); m -= rib * 16.0;
  float plk = floor(m / 4.0);
  float seam = m - plk * 4.0;
  float id = floor(vPat.z + 0.5);
  vec2 p = vPat.xy;
  if (id == 1.0) c = ncPlaid(p, c);
  else if (id == 2.0) c = ncFloral(p, c);
  else if (id == 3.0) { float k = p.x * 1300.0; c *= 0.94 + 0.06 * sin(k) * ncFine(k); }
  else if (id == 4.0) { float k = (p.x + p.y) * 2600.0; c *= 0.95 + 0.05 * sin(k) * ncFine(k); }
  // Folds and wear from the baked detail (R: 0.5 neutral).
  c *= mix(1.0, det.r * 2.0, vGar.w);
  // Seams: trouser seams (G) or top seams (B); jeans get gold thread.
  float st = seam == 1.0 ? det.g : seam == 2.0 ? det.b * 0.7 : 0.0;
  // Hem stitching a little in from the hem (double on tops and trousers, single on leather).
  float ew = fwidth(vEdge);
  float hs = 0.0;
  if (seam >= 1.0 && seam <= 2.0) hs = max(1.0 - smoothstep(0.0, 0.0011, abs(vEdge - 0.012)), 1.0 - smoothstep(0.0, 0.0011, abs(vEdge - 0.017)));
  if (seam == 3.0) hs = 1.0 - smoothstep(0.0, 0.0009, abs(vEdge - 0.0035));
  hs *= step(0.35, fract((p.x + p.y) * 170.0)) * (1.0 - smoothstep(0.0008, 0.003, ew));
  vec3 thread = id == 4.0 ? vec3(0.5, 0.3, 0.09) : c * 1.4 + 0.02;
  c = mix(c, thread, clamp(st + hs, 0.0, 1.0) * 0.6);
  // Ribbed hems and cuffs.
  if (rib > 0.5 && vEdge < 0.035) { float k = p.x * 1100.0; c *= 0.9 + 0.1 * sin(k) * ncFine(k); }
  // Plackets on the torso front: polo (short, two buttons), shirt (full), zip (jackets).
  if (plk > 0.5 && abs(p.x) < 0.06 && p.y > 0.9) {
    float edgeL = 1.0 - smoothstep(0.0, 0.0012, abs(abs(p.x) - 0.013));
    float top = plk == 1.0 ? 1.395 : 1.43;
    float bottom = plk == 1.0 ? 1.3 : 0.9;
    float inP = step(bottom, p.y) * step(p.y, top);
    if (plk < 2.5) c = mix(c, c * 0.8, edgeL * inP * 0.8);
    float sp = plk == 1.0 ? 0.045 : 0.078;
    float k = clamp(floor((top - 0.02 - p.y) / sp + 0.5), 0.0, plk == 1.0 ? 1.0 : 6.0);
    float bd = length(vec2(p.x, p.y - (top - 0.02 - k * sp)));
    float btn = (1.0 - smoothstep(0.0045, 0.0055, bd)) * inP * step(plk, 2.5);
    vec3 bc = dot(c, vec3(0.33)) > 0.45 ? vec3(0.8, 0.79, 0.74) : vec3(0.06);
    c = mix(c, bc * (0.85 + 0.3 * smoothstep(0.004, 0.001, bd)), btn);
    if (plk == 3.0 && vEdge < 0.006) c = mix(c, vec3(0.03), 0.85);
  }
  // Suit lapels: a fold line and a faint sheen.
  if (lapel > 0.5 && p.y > 1.15 && abs(p.x) < 0.2 && vEdge < 0.05) {
    c *= 1.05;
    c = mix(c, c * 0.55, 1.0 - smoothstep(0.0, 0.0025, abs(vEdge - 0.045)));
  }
  // The inside of a garment is in its own shadow.
  return outside ? c : c * 0.35;
}
`;

// ------------------------------------------------------------------ geometry
function bodyFor(lod) {
  const name = lod >= 2 ? 'body2' : lod === 1 ? 'body1' : 'body';
  if (!ASSET.bodies[name]) {
    const g = ASSET.part[name].geometry;
    ASSET.bodies[name] = prepareBody(g, ASSET.joints);
    ASSET.bodies[name].fid = g.attributes._fid?.array;
  }
  return ASSET.bodies[name];
}

/** Strand-card id of each triangle (connected components of the card mesh), cached per part. */
function cardIds(name, g) {
  ASSET.cards ??= {};
  if (ASSET.cards[name]) return ASSET.cards[name];
  const idx = g.index.array;
  const par = new Int32Array(g.attributes.position.count).map((_, i) => i);
  const find = (a) => {
    while (par[a] !== a) a = par[a] = par[par[a]];
    return a;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = find(idx[t]);
    par[find(idx[t + 1])] = a;
    par[find(idx[t + 2])] = a;
  }
  const ids = new Uint32Array(idx.length / 3);
  for (let t = 0; t < ids.length; t++) ids[t] = find(idx[3 * t]);
  return (ASSET.cards[name] = ids);
}

/**
 * One part of the asset as a chunk. keepShell(layer s) thins fur shells; cardFrac keeps that
 * share of whole strand cards (lower levels of detail).
 */
function partChunk(name, mat, keepShell = null, cardFrac = 1) {
  const g = ASSET.part[name].geometry;
  const pos = g.attributes.position;
  const n = pos.count;
  const sh = g.attributes.shell || g.attributes._shell;
  let idx = g.index.array;
  if (keepShell && sh) {
    const out = [];
    for (let t = 0; t < idx.length; t += 3) if (keepShell(sh.getX(idx[t]))) out.push(idx[t], idx[t + 1], idx[t + 2]);
    idx = out;
  } else if (cardFrac < 1) {
    const ids = cardIds(name, g);
    const out = [];
    for (let t = 0; t < ids.length; t++) if (((Math.imul(ids[t], 2654435761) >>> 0) % 1000) / 1000 < cardFrac) out.push(idx[3 * t], idx[3 * t + 1], idx[3 * t + 2]);
    idx = out;
  }
  const ch = makeChunk(n, idx.length, mat);
  ch.pos.set(pos.array.subarray ? pos.array.subarray(0, 3 * n) : pos.array);
  ch.nrm.set(g.attributes.normal.array.subarray(0, 3 * n));
  ch.uv.set(g.attributes.uv.array.subarray(0, 2 * n));
  ch.si.set(g.attributes.skinIndex.array.subarray(0, 4 * n));
  ch.sw.set(g.attributes.skinWeight.array.subarray(0, 4 * n));
  if (sh) ch.shell = sh.array.subarray(0, n);
  if (g.attributes._fid) ch.fid = g.attributes._fid.array.subarray(0, n);
  ch.idx.set(idx);
  ch.ni = idx.length;
  return ch;
}

/** Per-welded-vertex cover of body `from` carried over to body `to` (nearest vertex, grid search). */
function mapCover(from, to, cover) {
  const cell = 0.03;
  const grid = new Map();
  const key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (let v = 0; v < from.nw; v++) {
    const k = key(from.wp[3 * v], from.wp[3 * v + 1], from.wp[3 * v + 2]);
    let l = grid.get(k);
    if (!l) grid.set(k, (l = []));
    l.push(v);
  }
  const out = new Uint8Array(to.nw);
  for (let v = 0; v < to.nw; v++) {
    const x = to.wp[3 * v];
    const y = to.wp[3 * v + 1];
    const z = to.wp[3 * v + 2];
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    const cz = Math.floor(z / cell);
    let best = -1;
    let bd = Infinity;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const l = grid.get(`${cx + i},${cy + j},${cz + k}`);
          if (!l) continue;
          for (const u of l) {
            const d = (from.wp[3 * u] - x) ** 2 + (from.wp[3 * u + 1] - y) ** 2 + (from.wp[3 * u + 2] - z) ** 2;
            if (d < bd) {
              bd = d;
              best = u;
            }
          }
        }
    if (best >= 0) out[v] = cover[best];
  }
  return out;
}

/** The body, without the triangles hidden under opaque clothes. */
function bodyChunk(body, cover, firm, tuck = 0) {
  const { idx, wid } = body;
  const keep = [];
  for (let t = 0; t < idx.length; t += 3) {
    if (cover[wid[idx[t]]] && cover[wid[idx[t + 1]]] && cover[wid[idx[t + 2]]]) continue;
    keep.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  const n = body.n;
  const ch = makeChunk(n, keep.length, MAT.skin);
  ch.pos.set(body.P);
  ch.nrm.set(body.N);
  ch.uv.set(body.U);
  ch.si.set(body.SI);
  ch.sw.set(body.SW);
  if (body.fid) ch.fid = body.fid;
  ch.idx.set(keep);
  ch.ni = keep.length;
  // (The coarsest body stands out here and there from clothes cut on a finer one: its skin draws back under them.)
  if (tuck) for (let v = 0; v < n; v++) if (cover[wid[v]]) for (let a = 3 * v; a < 3 * v + 3; a++) ch.pos[a] -= body.N[a] * tuck;
  if (firm) for (let v = 0; v < n; v++) if (firm[body.wid[v]] > 0) firmSkin(ch, v, firm[body.wid[v]]);
  return ch;
}

/** Merges chunks into one indexed geometry with one group per material. */
function merge(chunks) {
  chunks = chunks.filter((c) => c && c.ni).sort((a, b) => a.mat - b.mat);
  let nv = 0;
  let ni = 0;
  for (const c of chunks) {
    nv += c.n;
    ni += c.ni;
  }
  const pos = new Float32Array(3 * nv);
  const nrm = new Float32Array(3 * nv);
  const uv = new Float32Array(2 * nv);
  const si = new Uint8Array(4 * nv);
  const sw = new Float32Array(4 * nv);
  const col = new Float32Array(3 * nv);
  const shell = new Float32Array(nv);
  const gar = new Float32Array(4 * nv);
  const pat = new Float32Array(4 * nv);
  const edge = new Float32Array(nv);
  const fid = new Float32Array(nv);
  const crs = new Float32Array(4 * nv);
  const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const geo = new THREE.BufferGeometry();
  let v0 = 0;
  let i0 = 0;
  let gStart = 0;
  let gMat = -1;
  for (const c of chunks) {
    pos.set(c.pos, 3 * v0);
    nrm.set(c.nrm, 3 * v0);
    uv.set(c.uv, 2 * v0);
    si.set(c.si, 4 * v0);
    sw.set(c.sw, 4 * v0);
    col.set(c.col, 3 * v0);
    if (c.shell) shell.set(c.shell, v0);
    if (c.fid) fid.set(c.fid, v0);
    gar.set(c.gar, 4 * v0);
    pat.set(c.pat, 4 * v0);
    edge.set(c.edge, v0);
    if (c.crs) crs.set(c.crs, 4 * v0);
    for (let k = 0; k < c.ni; k++) index[i0 + k] = c.idx[k] + v0;
    if (c.mat !== gMat) {
      if (gMat >= 0) geo.addGroup(gStart, i0 - gStart, gMat);
      gMat = c.mat;
      gStart = i0;
    }
    v0 += c.n;
    i0 += c.ni;
  }
  if (gMat >= 0) geo.addGroup(gStart, i0 - gStart, gMat);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('shell', new THREE.BufferAttribute(shell, 1));
  geo.setAttribute('fid', new THREE.BufferAttribute(fid, 1));
  geo.setAttribute('gar', new THREE.BufferAttribute(gar, 4));
  geo.setAttribute('pat', new THREE.BufferAttribute(pat, 4));
  geo.setAttribute('edge', new THREE.BufferAttribute(edge, 1));
  geo.setAttribute('crs', new THREE.BufferAttribute(crs, 4));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

const LOOK_KEYS = ['top', 'topColor', 'sleeves', 'jacket', 'bottom', 'bottomColor', 'belt', 'buckle', 'shoes', 'shoeColor', 'hat', 'hatColor', 'glasses'];
const lookKey = (look, lod) => LOOK_KEYS.map((k) => look[k] ?? '').join('|') + '|' + (look.acc || []).join(',') + '|' + lod;

/** Garments, each a skinned mesh of its own on the hero's skeleton. */
const GARMENTS = ['trousers', 'belt', 'undershirt', 'top', 'jacket', 'shoes', 'hat'];

/** The parts of a geometry the shadow pass needs, as one group. */
function solidOf(g) {
  for (const k of ['color', 'shell', 'fid', 'gar', 'pat', 'edge', 'crs', 'uv']) g.deleteAttribute(k);
  g.clearGroups();
  return g;
}

/** The hero's body, face and hair (merged) for a look; its clothes are in userData.garments. The geometry for a look and level of detail (cached for the last few looks). */
export function heroGeometry(look, lod = 0) {
  const key = lookKey(look, lod);
  const cache = ASSET.cache;
  if (cache.has(key)) {
    const g = cache.get(key);
    cache.delete(key);
    cache.set(key, g);
    return g;
  }
  const body = bodyFor(lod);
  // The coarsest body is too rough to tailor (its legs and toes merge): its clothes are cut on
  // the middle level of detail and hide the skin under them by nearest vertex.
  const tailor = lod >= 2 ? bodyFor(1) : body;
  const outfit = buildOutfit(tailor, look, ASSET.lm, lod, bodyFor(1));
  if (tailor !== body) {
    outfit.cover = mapCover(tailor, body, outfit.cover);
    outfit.firm = null;
  }
  const hat = !!look.hat;
  // Lower levels of detail: fewer fur layers (the lower, denser ones) and fewer strand cards.
  // Layers per part: beard 4, scalp 6, scalp under a hat 4.
  const layers = (L, set) => (lod === 0 ? null : (s) => set.includes(Math.round(s * L)));
  const L1 = lod === 1;
  const chunks = [
    bodyChunk(body, outfit.cover, outfit.firm, tailor !== body ? 0.01 : 0),
    partChunk('eyes', MAT.eye),
    partChunk('beard', MAT.shell, layers(4, L1 ? [2, 4] : [2])),
    hat ? partChunk('scalpHat', MAT.shell, layers(4, L1 ? [1, 3] : [2])) : partChunk('scalp', MAT.shell, layers(6, L1 ? [2, 5] : [3])),
    partChunk(hat ? 'hairHat' : 'hair', MAT.hair, null, [1, 0.32, 0.12][lod]),
    partChunk('face', MAT.hair, null, [1, 0.32, 0][lod]),
    ...(outfit.garments.extras || []),
  ];
  const geo = merge(chunks);
  geo.userData.heroKey = key;
  geo.userData.garments = {};
  for (const name of GARMENTS) if (outfit.garments[name]) geo.userData.garments[name] = merge(outfit.garments[name]);
  // The shadow is cast by everything in one piece.
  if (lod >= 2) geo.userData.solid = solidOf(merge([...chunks, ...GARMENTS.flatMap((n) => outfit.garments[n] || [])]));
  cache.set(key, geo);
  while (cache.size > 8) {
    const [k, g] = cache.entries().next().value;
    cache.delete(k);
    for (const c of [g, g.userData.solid, ...Object.values(g.userData.garments)]) c?.dispose();
  }
  return geo;
}

/** The hero's materials (for the environment map and the weather hooks). */
export const heroMaterials = () => (ASSET ? ASSET.materials : []);

/** Creates the hero's SkinnedMesh with its own skeleton in the rest pose (same contract as createCharacterMesh). */
export function createHeroMesh(look, lod = 0) {
  const geo = heroGeometry(look, lod);
  const J = ASSET.joints;
  const bones = BONES.map((name) => {
    const b = new THREE.Bone();
    b.name = name;
    return b;
  });
  bones.forEach((b, i) => {
    const p = PARENT[i];
    const j = J[i];
    if (p >= 0) {
      const pj = J[p];
      b.position.set(j[0] - pj[0], j[1] - pj[1], j[2] - pj[2]);
      bones[p].add(b);
    } else b.position.set(j[0], j[1], j[2]);
  });
  const mesh = new THREE.SkinnedMesh(geo, ASSET.materials);
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  // Always near the camera; skinned bounds would also need refreshing as he moves.
  mesh.frustumCulled = false;
  mesh.scale.setScalar(look.height || 1);
  mesh.userData.rest = bones.map((b) => b.position.clone());
  mesh.userData.lod = lod;
  mesh.userData.shown = lod;
  mesh.userData.hero = true;
  mesh.userData.handY = ASSET.lm.handY ?? -0.34;
  mesh.userData.keepGeometry = true;
  mesh.userData.garments = {};
  wearGarments(mesh, geo);
  addShadowBody(mesh, look);
  return mesh;
}

let SHADOW_MAT = null;
const shadowGeometry = (look) => heroGeometry(look, 2).userData.solid;

/** Dresses the mesh: one skinned mesh per garment, on the same bones. */
function wearGarments(mesh, geo) {
  const have = mesh.userData.garments;
  for (const name of GARMENTS) {
    const g = geo.userData.garments[name];
    let m = have[name];
    if (g && !m) {
      m = have[name] = new THREE.SkinnedMesh(g, ASSET.materials);
      m.name = name;
      m.bind(mesh.skeleton, mesh.bindMatrix);
      m.frustumCulled = false;
      m.receiveShadow = mesh.receiveShadow;
      mesh.add(m);
    }
    if (m) {
      m.visible = !!g;
      if (g) m.geometry = g;
    }
  }
}

/**
 * His shadow is cast by the coarse model (a sixth of the triangles, one draw call): a mesh on the
 * same skeleton that draws nothing in the picture itself.
 */
function addShadowBody(mesh, look) {
  SHADOW_MAT ??= new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const s = new THREE.SkinnedMesh(shadowGeometry(look), SHADOW_MAT);
  s.bind(mesh.skeleton, mesh.bindMatrix);
  s.frustumCulled = false;
  // Outside the shadow pass an impossible draw range skips the draw call.
  s.onBeforeRender = (r, sc, cam, geo) => geo.setDrawRange(3, -3);
  s.onAfterRender = (r, sc, cam, geo) => geo.setDrawRange(0, Infinity);
  mesh.add(s);
  mesh.userData.shadowBody = s;
}

/** The bulletproof vest, cut once for each thickness of clothes under it and level of detail. */
const VESTS = new Map();
function vestGeometry(look, lod) {
  const l = Math.max(1, lod); // (it is plain enough for the middle level of detail)
  const key = vestSize(look) + '|' + l;
  if (!VESTS.has(key)) VESTS.set(key, merge(buildVest(bodyFor(1), look, l, bodyFor(1))));
  return VESTS.get(key);
}

/** Puts the vest on over whatever he wears, or takes it off. */
export function showVest(mesh, look, on) {
  if (!mesh.userData.hero) return;
  let m = mesh.userData.vest;
  if (on) {
    const g = vestGeometry(look, mesh.userData.shown);
    if (!m) {
      m = mesh.userData.vest = new THREE.SkinnedMesh(g, ASSET.materials);
      m.name = 'vest';
      m.bind(mesh.skeleton, mesh.bindMatrix);
      m.frustumCulled = false;
      m.receiveShadow = mesh.receiveShadow;
      mesh.add(m);
    }
    m.geometry = g;
  }
  if (m) m.visible = on;
}

/** The backpack, made once for each thickness of what is under it and level of detail. */
const PACKS = new Map();
const PACK_EASE = [0.002, 0.016, 0.034]; // over bare skin, a shirt, a jacket (m)
function packGeometry(look, lod, vest) {
  const l = Math.max(1, lod);
  const key = `${vestSize(look)}|${vest}|${l}`;
  if (!PACKS.has(key)) PACKS.set(key, merge(buildPack(bodyFor(1), PACK_EASE[vestSize(look)] + (vest ? 0.03 : 0), l - 1)));
  return PACKS.get(key);
}

/** Puts the backpack on, over whatever he wears, or takes it off. */
export function showPack(mesh, look, on, vest = false) {
  if (!mesh.userData.hero) return;
  let m = mesh.userData.pack;
  if (on) {
    const g = packGeometry(look, mesh.userData.shown, vest);
    if (!m) {
      m = mesh.userData.pack = new THREE.SkinnedMesh(g, ASSET.materials);
      m.name = 'pack';
      m.bind(mesh.skeleton, mesh.bindMatrix);
      m.frustumCulled = false;
      m.receiveShadow = mesh.receiveShadow;
      m.castShadow = true;
      mesh.add(m);
    }
    m.geometry = g;
  }
  if (m) m.visible = on;
}

/** Builds the levels of detail of a look that play switches between. */
export function prepareHero(look) {
  heroGeometry(look, 1);
  shadowGeometry(look);
  vestGeometry(look, 1); // (so that picking one up does not stop the picture)
}

/** Changes the level of detail in place: same bones, same materials. */
export function setHeroDetail(mesh, look, lod) {
  if (mesh.userData.shown === lod) return;
  mesh.userData.shown = lod;
  mesh.geometry = heroGeometry(look, lod);
  wearGarments(mesh, mesh.geometry);
  if (mesh.userData.vest?.visible) showVest(mesh, look, true);
  if (mesh.userData.pack?.visible) showPack(mesh, look, true, !!mesh.userData.vest?.visible);
}

export { B as HERO_BONES };

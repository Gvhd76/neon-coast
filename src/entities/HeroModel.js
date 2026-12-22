import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BONES, PARENT, B } from './HeroRig.js';
import { MAT, makeChunk, prepareBody, buildOutfit, firmSkin } from './HeroClothes.js';

// The playable hero as a realistic skinned model (assets/hero.glb, made by tools/hero from the
// CC0 MakeHuman base): one continuous body mesh with hands, fingers and toes, a painted PBR skin
// (albedo, normal, roughness and occlusion), real eyeballs with corneas, a beard and short
// scalp hair grown as fur shells, layered hair cards, brows and lashes. It is rigged to the
// game's own 28-bone skeleton, so the procedural animator drives it like every other character.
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
    materials: makeMaterials(part),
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

/** How far each hand is clenched (0..1): x left, y right. Set by the hero's animator. */
export const HERO_FIST = { value: new THREE.Vector2() };

// The skeleton turns all fingers as one group at the knuckles. A fist also needs the two joints
// further along, so those bend here, in the rest pose, before the skinning (metres, rest pose).
const FIST_PARS = `
uniform vec2 uFist;
void fistBend(inout vec2 p, inout vec2 n, vec2 c, float a) {
	float k = a * (1.0 - smoothstep(c.y - 0.007, c.y + 0.007, p.y));
	float s = sin(k), q = cos(k);
	p -= c;
	p = vec2(p.x * q - p.y * s, p.x * s + p.y * q) + c;
	n = vec2(n.x * q - n.y * s, n.x * s + n.y * q);
}
void fist(inout vec3 p, inout vec3 n) {
	float side = p.x > 0.0 ? 1.0 : -1.0;
	float amount = side > 0.0 ? uFist.x : uFist.y;
	if (amount < 0.01 || p.y > 0.74) return;
	float bone = side > 0.0 ? ${B.fingersL.toFixed(1)} : ${B.fingersR.toFixed(1)};
	if (dot(skinWeight, vec4(lessThan(abs(skinIndex - bone), vec4(0.5)))) < 0.5) return;
	float z = max(p.z, 0.0);
	vec2 q = vec2(p.x * side, p.y);
	vec2 m = vec2(n.x * side, n.y);
	fistBend(q, m, vec2(0.209 - 0.42 * z, 0.697), -1.0 * amount);
	fistBend(q, m, vec2(0.215 - 0.25 * z, 0.727), -1.8 * amount);
	p.xy = vec2(q.x * side, q.y);
	n.xy = vec2(m.x * side, m.y);
}
`;

function makeMaterials(part) {
  const src = (n) => part[n].material;
  const skinSrc = src('body');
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
    sh.vertexShader = sh.vertexShader
      .replace('#include <skinning_pars_vertex>', `#include <skinning_pars_vertex>\n${FIST_PARS}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n\tvec3 fistPos = position;\n\tfist(fistPos, objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\ttransformed = fistPos;');
    sh.fragmentShader = sh.fragmentShader
      // Rain makes skin glossier; a faint warm glow stands in for light scattered under the skin.
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor *= 1.0 - 0.42 * uWet;')
      .replace('#include <emissivemap_fragment>', `${rimChunk('(0.25 + 0.75 * diffuseColor.r)')}\n\ttotalEmissiveRadiance += diffuseColor.rgb * vec3(0.045, 0.016, 0.008);`);
  };
  skin.customProgramCacheKey = () => 'nc-hero-skin';

  const eye = new THREE.MeshStandardMaterial({ name: 'hero-eye', map: src('eyes').map, roughness: 0.06, metalness: 0, envMapIntensity: 1.1 });

  // Fur shells (beard, stubble, short hair): each layer keeps the strands taller than it.
  const shellSrc = src('beard');
  const shell = new THREE.MeshStandardMaterial({ name: 'hero-shell', map: shellSrc.map, roughness: 0.8, metalness: 0, envMapIntensity: 0.85 });
  shell.onBeforeCompile = (sh) => {
    addRim(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float shell;\nvarying float vShell;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvShell = shell;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vShell;')
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\n\tif (diffuseColor.a < vShell * 0.9 + 0.05) discard;\n\tdiffuseColor.a = 1.0;\n\tdiffuseColor.rgb *= 0.78 + 0.22 * vShell;',
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor *= 1.0 - 0.3 * uWet;')
      .replace('#include <emissivemap_fragment>', rimChunk('0.07'))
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
    envMapIntensity: 0.85,
  });
  hair.onBeforeCompile = (sh) => {
    addRim(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor *= 1.0 - 0.35 * uWet;')
      .replace('#include <emissivemap_fragment>', rimChunk('0.07'))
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
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 gar;\nattribute vec4 pat;\nattribute float edge;\nvarying vec4 vGar;\nvarying vec4 vPat;\nvarying float vEdge;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvGar = gar;\n\tvPat = pat;\n\tvEdge = edge;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uDetail;\nvarying vec4 vGar;\nvarying vec4 vPat;\nvarying float vEdge;')
      .replace('#include <uv_pars_fragment>', `#include <uv_pars_fragment>\n${CLOTH_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.rgb = clothColor(diffuseColor.rgb);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = vGar.x * (1.0 - 0.3 * uWet);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor = vGar.y;')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * vGar.z;'))
      .replace('#include <emissivemap_fragment>', rimChunk('0.35 * (0.3 + diffuseColor.g)'));
  };
  m.customProgramCacheKey = () => 'nc-hero-cloth';
  return m;
}

const CLOTH_GLSL = /* glsl */ `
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
vec3 clothColor(vec3 c) {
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
  else if (id == 5.0) {
    // Laces across the instep, with eyelets either side.
    float bar = 1.0 - smoothstep(0.22, 0.3, abs(fract(p.y * 70.0) - 0.5));
    float lw = 1.0 - smoothstep(0.013, 0.016, abs(p.x));
    float eyelet = (1.0 - smoothstep(0.002, 0.003, length(vec2(abs(p.x) - 0.016, (fract(p.y * 70.0) - 0.5) / 70.0))));
    vec3 lace = dot(c, vec3(0.33)) > 0.4 ? c * 0.9 : c * 0.35;
    c = mix(c * 0.88, lace, bar * lw);
    c = mix(c, vec3(0.16, 0.15, 0.14), eyelet * 0.8);
  }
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
  return gl_FrontFacing ? c : c * 0.35;
}
`;

// ------------------------------------------------------------------ geometry
function bodyFor(lod) {
  const name = lod >= 2 ? 'body2' : lod === 1 ? 'body1' : 'body';
  if (!ASSET.bodies[name]) ASSET.bodies[name] = prepareBody(ASSET.part[name].geometry, ASSET.joints);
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
function bodyChunk(body, cover, firm) {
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
  ch.idx.set(keep);
  ch.ni = keep.length;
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
    gar.set(c.gar, 4 * v0);
    pat.set(c.pat, 4 * v0);
    edge.set(c.edge, v0);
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
  geo.setAttribute('gar', new THREE.BufferAttribute(gar, 4));
  geo.setAttribute('pat', new THREE.BufferAttribute(pat, 4));
  geo.setAttribute('edge', new THREE.BufferAttribute(edge, 1));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

const LOOK_KEYS = ['top', 'topColor', 'sleeves', 'jacket', 'bottom', 'bottomColor', 'belt', 'buckle', 'shoes', 'shoeColor', 'hat', 'hatColor', 'glasses'];
const lookKey = (look, lod) => LOOK_KEYS.map((k) => look[k] ?? '').join('|') + '|' + (look.acc || []).join(',') + '|' + lod;

/** The hero's merged geometry for a look and level of detail (cached for the last few looks). */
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
  const outfit = buildOutfit(tailor, look, ASSET.lm);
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
    bodyChunk(body, outfit.cover, outfit.firm),
    partChunk('eyes', MAT.eye),
    partChunk('beard', MAT.shell, layers(4, L1 ? [2, 4] : [2])),
    hat ? partChunk('scalpHat', MAT.shell, layers(4, L1 ? [1, 3] : [2])) : partChunk('scalp', MAT.shell, layers(6, L1 ? [2, 5] : [3])),
    partChunk(hat ? 'hairHat' : 'hair', MAT.hair, null, [1, 0.32, 0.12][lod]),
    partChunk('face', MAT.hair, null, [1, 0.32, 0][lod]),
    ...outfit.chunks,
  ];
  const geo = merge(chunks);
  geo.userData.heroKey = key;
  cache.set(key, geo);
  while (cache.size > 8) {
    const [k, g] = cache.entries().next().value;
    cache.delete(k);
    g.dispose();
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
  addShadowBody(mesh, look);
  return mesh;
}

let SHADOW_MAT = null;
/** The coarse body as one piece, for the shadow pass. */
function shadowGeometry(look) {
  const g = heroGeometry(look, 2);
  if (!g.userData.solid) {
    const s = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) if (g.attributes[k]) s.setAttribute(k, g.attributes[k]);
    s.setIndex(g.index);
    s.boundingSphere = g.boundingSphere;
    s.boundingBox = g.boundingBox;
    g.userData.solid = s;
  }
  return g.userData.solid;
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

/** Builds the levels of detail of a look that play switches between. */
export function prepareHero(look) {
  heroGeometry(look, 1);
  shadowGeometry(look);
}

/** Changes the level of detail in place: same bones, same materials. */
export function setHeroDetail(mesh, look, lod) {
  if (mesh.userData.shown === lod) return;
  mesh.userData.shown = lod;
  mesh.geometry = heroGeometry(look, lod);
}

export { B as HERO_BONES };

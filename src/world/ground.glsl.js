// The surface of streets and pavements (medium and high quality). Two looks at one small texture:
// close up the stones in the asphalt, far apart its patches, stains and cracks sealed with tar.

import { LOOK } from '../config/tuning.js';

export const GROUND_COMMON = /* glsl */ `
uniform sampler2D uRoadTex;
uniform sampler2D uRelief; // normal map (rg), roughness (b), height (a) of the same asphalt
uniform vec3 uRoad;
uniform float uPool;       // puddles that stand on the road in dry weather
uniform sampler2D uMirror; // what stands on the street, seen from below (fx/Mirror.js)
uniform vec4 uMirrorAt;    // 1 / size of the picture, strength, blur
uniform vec3 uKerb;
uniform vec3 uJooy;
uniform vec3 uTactile;
uniform sampler2D uPave;   // relief of the paving stones, laid out as their picture
varying vec2 vNcUv;
vec2 ncLean = vec2(0.0);   // slopes of joints and ribs, along uv
float ncSmooth = 1.0;      // times the roughness
vec3 ncRoad;      // stones, patches, cracks at this spot
vec4 ncRelief;
float ncIsRoad;
float ncNear;`;

/** Kerb stones, the jooy, the strip for the blind and worn paint: told by their colours. */
const SPECIAL = {
  ground: /* glsl */ `
float ncKerb = 1.0 - smoothstep(0.004, 0.016, distance(vColor.rgb, uKerb));
float ncJooy = 1.0 - smoothstep(0.004, 0.016, distance(vColor.rgb, uJooy));
if (ncKerb > 0.5) {
  // Stones of 80 cm, each with its own shade; mortar between them, tyre marks and grime below.
  float s = vNcUv.x / 0.8;
  float one = wetHash(vec2(floor(s), 5.0));
  float px = fwidth(s) * 0.8;
  float j = abs(fract(s) - 0.5);
  float joint = smoothstep(0.482 - px, 0.492, j) * (1.0 - smoothstep(0.1, 0.5, px));
  vec3 n1 = texture2D(uRoadTex, vec2(vNcUv.x * 0.37, vWetPos.y * 0.9 + vNcUv.y * 0.21)).rgb;
  diffuseColor.rgb *= (0.8 + 0.3 * one) * (0.84 + 0.36 * n1.r) * (1.0 - 0.55 * joint);
  float low = smoothstep(0.16, 0.0, vWetPos.y);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.39, 0.35), low * (0.45 + 0.55 * n1.g));
  // Here and there an edge is broken off.
  float chip = smoothstep(0.62, 0.8, texture2D(uRoadTex, vec2(vNcUv.x * 0.11, 0.3)).g) * smoothstep(0.45, 0.7, n1.r) * step(0.9, vNcUv.y) * step(vNcUv.y, 2.1);
  diffuseColor.rgb *= 1.0 - 0.35 * chip;
  ncLean.x = (step(0.5, fract(s)) * 2.0 - 1.0) * joint * 0.5;
}
if (ncJooy > 0.5) {
  // A slot ${LOOK.jooyDeep} m deep: the look goes down to its wall or to the water.
  vec2 dU = vec2(dFdx(vNcUv.y), dFdy(vNcUv.y));
  vec2 px = dFdx(vWetPos.xz);
  vec2 py = dFdy(vWetPos.xz);
  float det = px.x * py.y - px.y * py.x;
  vec2 across = normalize(vec2(dU.x * py.y - dU.y * px.y, dU.y * px.x - dU.x * py.x) * sign(det) + 1e-6);
  vec3 eye = normalize(cameraPosition - vWetPos);
  float over = abs(vNcUv.y);
  float grain = texture2D(uRoadTex, vNcUv * vec2(0.6, 1.3)).r;
  if (over < 0.24) {
    float go = -dot(eye.xz, across) / max(eye.y, 0.04);         // metres sideways for each metre down
    float edge = go > 0.0 ? 0.24 : -0.24;
    float down = min(abs(go) > 1e-3 ? (edge - vNcUv.y) / go : 9.0, ${LOOK.jooyDeep.toFixed(2)});
    vec2 on = vec2(vNcUv.x + dot(-eye.xz, vec2(across.y, -across.x)) / max(eye.y, 0.04) * down * sign(det), down);
    bool water = down > ${(LOOK.jooyDeep - 0.005).toFixed(3)};
    float moss = texture2D(uRoadTex, on * vec2(0.13, 0.7)).g;
    vec3 wall = mix(vec3(0.2, 0.19, 0.165), vec3(0.075, 0.095, 0.05), smoothstep(0.4, 0.8, moss + down));
    diffuseColor.rgb = water ? vec3(0.018, 0.026, 0.022) : wall * (0.55 + 0.9 * texture2D(uRoadTex, on * 1.7).r);
    // Little of the sky reaches the bottom.
    diffuseColor.rgb *= mix(1.0, 0.32, down / ${LOOK.jooyDeep.toFixed(2)});
    // A leaf or some litter floats by.
    if (water) {
      float lit = texture2D(uRoadTex, on.xx * vec2(0.31, 0.0) + vec2(uTime * 0.01, vNcUv.y * 0.5)).r;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.15, 0.06), step(0.9, lit) * 0.7);
      ncSmooth = 0.1;
      ncLean = vec2(sin(on.x * 9.0 + uTime * 1.7) + sin(on.x * 23.0 - uTime * 2.3), 0.0) * 0.012;
    }
  } else {
    float s = vNcUv.x / 0.6;
    float joint = smoothstep(0.47, 0.49, abs(fract(s) - 0.5));
    diffuseColor.rgb *= (1.25 + 0.5 * wetHash(vec2(floor(s), sign(vNcUv.y)))) * (0.75 + 0.5 * grain) * (1.0 - 0.5 * joint);
    diffuseColor.rgb *= 0.6 + 0.4 * smoothstep(0.24, 0.27, over);
  }
}`,
  paver: /* glsl */ `
float ncTactile = 1.0 - smoothstep(0.004, 0.02, distance(vColor.rgb, uTactile));
if (ncTactile > 0.5) {
  // Tiles of 40 cm with ribs along the way, yellow worn off on top of them.
  vec2 t = vNcUv / vec2(0.4, 1.0);
  vec2 f = fract(t);
  float far = fwidth(vNcUv.y) * 5.0;
  float rib = sin(f.y * 31.4 - 1.6);
  float gap = smoothstep(0.47, 0.49, abs(f.x - 0.5));
  float wear = texture2D(uRoadTex, vWetPos.xz * 0.31).g * 0.6 + texture2D(uRoadTex, vWetPos.xz * 0.9).r * 0.4;
  diffuseColor.rgb = uTactile * (0.72 + 0.28 * smoothstep(-0.4, 0.5, rib) * (1.0 - min(far, 1.0))) * (0.85 + 0.25 * wetHash(floor(t)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.29, 0.24), smoothstep(0.42, 0.75, wear) * 0.6) * (1.0 - 0.4 * gap);
  ncLean.y = cos(f.y * 31.4 - 1.6) * 0.4 * (1.0 - min(far, 1.0));
} else {
  vec4 pv = texture2D(uPave, vNcUv);
  ncLean = (pv.rg * 2.0 - 1.0) * 0.7;
  // Every stone was cast on its own; some have been replaced, some are stained.
  vec2 id = floor(vNcUv * 10.0);
  float one = wetHash(id);
  diffuseColor.rgb *= 0.9 + 0.16 * one - 0.14 * step(0.965, one);
  vec3 st = texture2D(uRoadTex, vWetPos.xz * 0.057).rgb;
  float spot = smoothstep(0.71, 0.8, texture2D(uRoadTex, vWetPos.xz * 0.23 + 0.4).g);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.68, 0.6), smoothstep(0.4, 0.85, st.g) * 0.55 + spot * 0.4);
}`,
  markings: /* glsl */ `
{
  // Paint is worn off where the tyres run, and cracked with the asphalt under it.
  float paint = smoothstep(0.5, 0.62, vColor.r);
  if (paint > 0.0 && vWetPos.y < 0.1) {
    vec3 a = texture2D(uRoadTex, vWetPos.xz * 0.6).rgb;
    float gone = texture2D(uRoadTex, vWetPos.xz * 0.083 + 0.7).g * 0.62 + texture2D(uRoadTex, vWetPos.xz * 0.29).g * 0.38;
    float worn = smoothstep(0.36, 0.66, gone + (0.5 - a.r) * 0.42) * ${LOOK.paintWorn.toFixed(2)};
    diffuseColor.rgb = mix(diffuseColor.rgb * (0.86 + 0.22 * a.r), uRoad * (0.55 + 1.1 * a.r), worn * paint);
  }
}`,
};

/** After <color_fragment>. vWetPos: the place in the world. */
export const GROUND_COLOR = (key) => /* glsl */ `
${SPECIAL[key] || ''}
{
  vec2 gp = vWetPos.xz;
  ncNear = smoothstep(46.0, 5.0, length(vViewPosition));
  vec3 wide = texture2D(uRoadTex, vec2(gp.x * 0.83 + gp.y * 0.56, gp.y * 0.83 - gp.x * 0.56) * 0.047).rgb;
  ncIsRoad = ${key === 'paver' ? '0.0' : `1.0 - smoothstep(0.012, 0.05, distance(vColor.rgb, uRoad${key === 'markings' ? ` * ${LOOK.asphaltPatch.toFixed(3)}` : ''}))`};
  float stones = ${key === 'paver' ? '0.43' : 'texture2D(uRoadTex, gp * 0.6).r'};
  ncRelief = texture2D(uRelief, gp * 0.6);
  ncRoad = vec3(stones, wide.g, wide.b * ncIsRoad);
  diffuseColor.rgb *= 0.88 + 0.24 * ncRoad.y;
  ${key === 'ground' ? '// (Grass, stone and sand get their grain here as well: this material needs no other texture.)\n  diffuseColor.rgb *= 0.8 * mix(0.9 + 0.23 * stones, 1.0, ncIsRoad);' : ''}
  ${key === 'ground' ? `// Lawns: blades close up, tufts and paler, drier patches further off.
  float lawn = smoothstep(1.42, 1.62, vColor.g / max(vColor.r, 1e-3)) * (1.0 - ncIsRoad);
  if (lawn > 0.01) {
    // (Two layers of short strokes, each stroke leaning its own way; they melt into one tone far off.)
    float px = max(length(dFdx(gp)), length(dFdy(gp)));
    float blades = 0.5;
    float seen = 1.0 - smoothstep(0.006, 0.03, px);
    if (seen > 0.0) {
      float bend = wetNoise(gp * 2.1) * 2.4;
      vec2 a1 = mat2(cos(bend), sin(bend), -sin(bend), cos(bend)) * gp;
      vec2 a2 = vec2(gp.x * 0.62 - gp.y * 0.78, gp.x * 0.78 + gp.y * 0.62);
      blades = mix(0.5, max(wetNoise(a1 * vec2(95.0, 15.0)), wetNoise(a2 * vec2(80.0, 13.0)) * 0.85), seen);
    }
    float tufts = wetNoise(gp * 5.3) * 0.6 + wetNoise(gp * 13.0) * 0.4;
    tufts = mix(tufts, 0.5, smoothstep(0.03, 0.12, px));
    float patchy = texture2D(uRoadTex, gp.yx * 0.021 + 0.37).g * 0.6 + wide.g * 0.4;
    vec3 turf = mix(vec3(0.040, 0.075, 0.018), vec3(0.135, 0.150, 0.045), smoothstep(0.3, 0.75, patchy * 0.75 + tufts * 0.25));
    turf = mix(turf, diffuseColor.rgb * 0.6, 0.3) * (0.35 + 1.05 * blades) * (0.72 + 0.56 * tufts) * 1.25;
    // Bare earth shows where the grass is thin.
    float thin = smoothstep(0.66, 0.86, patchy + (tufts - 0.5) * 0.3 + (blades - 0.5) * 0.2);
    turf = mix(turf, vec3(0.20, 0.145, 0.085) * (0.55 + 1.1 * stones), thin * 0.75);
    diffuseColor.rgb = mix(diffuseColor.rgb, turf, lawn);
  }` : ''}
  if (ncIsRoad > 0.0) {
    // Asphalt: pale stones in dark tar close up; further off worn grey stretches, darker mends,
    // oil under the traffic and dust blown over it; cracks sealed with tar.
    vec3 worn = texture2D(uRoadTex, gp.yx * 0.0131 + 0.21).rgb;
    float fine = texture2D(uRoadTex, gp * 1.87 + 0.4).r;
    float grit = mix(stones, stones * 0.62 + fine * 0.38, ncNear);
    vec3 tar = vec3(0.5 + ${LOOK.asphaltGrain.toFixed(2)} * grit);
    // (No stone is quite like its neighbour: some reddish, some bluish.)
    tar *= mix(vec3(1.0), vec3(1.12, 0.99, 0.86), clamp((fine - 0.45) * 1.6, -0.6, 0.8));
    tar *= 0.7 + 0.62 * smoothstep(0.2, 0.8, worn.g * 0.55 + wide.g * 0.45);
    float oil = smoothstep(0.66, 0.9, texture2D(uRoadTex, gp * 0.19 + 0.63).g) * smoothstep(0.35, 0.65, worn.g);
    tar *= 1.0 - 0.42 * oil;
    tar *= 1.0 - 0.6 * ncRoad.z;
    float dust = smoothstep(0.4, 0.85, 1.0 - worn.g) * (0.35 + 0.65 * (1.0 - stones));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * tar, vec3(0.20, 0.165, 0.12), dust * 0.8 * ${LOOK.dust.toFixed(2)}), ncIsRoad);
  }
}`;

/** After <roughnessmap_fragment>: worn, polished stones; tar shines. */
export const GROUND_ROUGH = /* glsl */ `
roughnessFactor = mix(roughnessFactor, clamp(ncRelief.b * mix(0.93, 1.08, ncRoad.y) - 0.3 * ncRoad.z, 0.45, 1.0), ncIsRoad) * ncSmooth;`;

/** After <normal_fragment_maps>: the grain catches the light (from the normal map); smooth under water. */
export const GROUND_BUMP = (key) => /* glsl */ `
{
  float flatUp = smoothstep(0.7, 0.95, vWetNY) * (1.0 - puddle);
  float grain = ${key === 'paver' ? '0.12' : 'mix(0.4, 1.0, ncIsRoad)'} * mix(0.25, 1.0, ncNear) * ${LOOK.asphaltBump.toFixed(2)};
  vec2 slope = (ncRelief.rg * 2.0 - 1.0) * grain;
  // Larger waves in the surface: hollows and bumps of an old street.
  vec4 wave = texture2D(uRelief, vWetPos.zx * 0.043 + 0.17);
  slope += (wave.rg * 2.0 - 1.0) * 0.05 * ncIsRoad;
  normal = normalize(normal + mat3(viewMatrix) * vec3(slope.x, 0.0, slope.y) * flatUp);
  ${key === 'markings' ? '' : `// Joints, ribs and grooves lean along uv.
  if (dot(ncLean, ncLean) > 1e-5 && ncNear > 0.0) {
    vec3 dx = dFdx(vViewPosition);
    vec3 dy = dFdy(vViewPosition);
    vec2 ux = dFdx(vNcUv);
    vec2 uy = dFdy(vNcUv);
    float d = ux.x * uy.y - ux.y * uy.x;
    vec3 t = -normalize((dx * uy.y - dy * ux.y) * sign(d) + 1e-7);
    vec3 b = -normalize((dy * ux.x - dx * uy.x) * sign(d) + 1e-7);
    normal = normalize(normal + (t * ncLean.x + b * ncLean.y) * ncNear * (1.0 - puddle));
  }`}
}`;

/** After <lights_fragment_maps>: smooth, wet places mirror what stands on them. */
export const GROUND_MIRROR = /* glsl */ `
#ifdef USE_ENVMAP
if (uMirrorAt.z > 0.0 && roughnessFactor < 0.5 && vWetNY > 0.8) {
  vec2 mn = (vec4(normal, 0.0) * viewMatrix).xz;
  vec2 muv = vec2(gl_FragCoord.x * uMirrorAt.x, 1.0 - gl_FragCoord.y * uMirrorAt.y) + mn * vec2(0.05, 0.09);
  vec4 seen = textureLod(uMirror, muv, roughnessFactor * uMirrorAt.w);
  float clear = smoothstep(0.5, 0.24, roughnessFactor) * uMirrorAt.z;
  radiance = radiance * (1.0 - seen.a * clear) + seen.rgb * clear * envMapIntensity * ${LOOK.mirror.toFixed(2)};
}
#endif`;

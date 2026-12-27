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
vec3 ncRoad;      // stones, patches, cracks at this spot
vec4 ncRelief;
float ncIsRoad;
float ncNear;`;

/** After <color_fragment>. vWetPos: the place in the world. */
export const GROUND_COLOR = (key) => /* glsl */ `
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
  ${key === 'ground' ? `// Lawns: blades close up, thicker, paler and drier patches further off.
  float lawn = smoothstep(1.7, 2.6, vColor.g / max(vColor.r, 1e-3)) * (1.0 - ncIsRoad);
  if (lawn > 0.01) {
    float blades = texture2D(uRoadTex, vec2(gp.x * 1.9 + gp.y * 0.4, gp.y * 0.85)).r;
    float patchy = texture2D(uRoadTex, gp.yx * 0.021 + 0.37).g * 0.6 + wide.g * 0.4;
    vec3 turf = diffuseColor.rgb * mix(vec3(0.95, 0.85, 0.9), vec3(2.1, 1.3, 1.5), smoothstep(0.25, 0.75, patchy)) * (0.3 + 1.7 * blades);
    // Bare earth shows where the grass is thin.
    float thin = smoothstep(0.62, 0.85, patchy + (blades - 0.5) * 0.35);
    turf = mix(turf, vec3(0.20, 0.145, 0.085) * (0.55 + 1.1 * stones), thin * 0.7);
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
roughnessFactor = mix(roughnessFactor, clamp(ncRelief.b * mix(0.93, 1.08, ncRoad.y) - 0.3 * ncRoad.z, 0.45, 1.0), ncIsRoad);`;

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

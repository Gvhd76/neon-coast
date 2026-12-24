// The surface of streets and pavements (medium and high quality). Two looks at one small texture:
// close up the stones in the asphalt, far apart its patches, stains and cracks sealed with tar.

import { LOOK } from '../config/tuning.js';

export const GROUND_COMMON = /* glsl */ `
uniform sampler2D uRoadTex;
uniform vec3 uRoad;
vec3 ncRoad;      // stones, patches, cracks at this spot
float ncIsRoad;`;

/** After <color_fragment>. vWetPos: the place in the world. */
export const GROUND_COLOR = (key) => /* glsl */ `
{
  vec2 gp = vWetPos.xz;
  vec3 wide = texture2D(uRoadTex, vec2(gp.x * 0.83 + gp.y * 0.56, gp.y * 0.83 - gp.x * 0.56) * 0.047).rgb;
  ncIsRoad = ${key === 'paver' ? '0.0' : `1.0 - smoothstep(0.012, 0.05, distance(vColor.rgb, uRoad${key === 'markings' ? ` * ${LOOK.asphaltPatch.toFixed(3)}` : ''}))`};
  float stones = ${key === 'paver' ? '0.43' : 'texture2D(uRoadTex, gp * 0.6).r'};
  ncRoad = vec3(stones, wide.g, wide.b * ncIsRoad);
  diffuseColor.rgb *= 0.88 + 0.24 * ncRoad.y;
  ${key === 'ground' ? '// (Grass, stone and sand get their grain here as well: this material needs no other texture.)\n  diffuseColor.rgb *= 0.8 * mix(0.9 + 0.23 * stones, 1.0, ncIsRoad);' : ''}
  ${key === 'ground' ? `// Lawns: blades close up, thicker, paler and drier patches further off.
  float lawn = smoothstep(1.7, 2.6, vColor.g / max(vColor.r, 1e-3)) * (1.0 - ncIsRoad);
  if (lawn > 0.01) {
    float blades = texture2D(uRoadTex, vec2(gp.x * 1.9 + gp.y * 0.4, gp.y * 0.85)).r;
    float patchy = texture2D(uRoadTex, gp.yx * 0.021 + 0.37).g * 0.6 + wide.g * 0.4;
    vec3 turf = diffuseColor.rgb * mix(vec3(0.95, 0.85, 0.9), vec3(2.1, 1.3, 1.5), smoothstep(0.25, 0.75, patchy)) * (0.3 + 1.7 * blades);
    diffuseColor.rgb = mix(diffuseColor.rgb, turf, lawn);
  }` : ''}
  diffuseColor.rgb *= mix(1.0, (0.73 + 0.62 * ncRoad.x) * (1.0 - 0.55 * ncRoad.z), ncIsRoad);
}`;

/** After <roughnessmap_fragment>: worn, polished stones; tar shines. */
export const GROUND_ROUGH = /* glsl */ `
roughnessFactor = mix(roughnessFactor, mix(0.72, 0.95, ncRoad.y) - 0.18 * ncRoad.x - 0.3 * ncRoad.z, ncIsRoad);`;

/** After <normal_fragment_maps>: the grain of the asphalt catches the light close up. */
export const GROUND_BUMP = /* glsl */ `
{
  float near = ncIsRoad * smoothstep(16.0, 3.0, length(vViewPosition));
  if (near > 0.01) {
    float h = ncRoad.x * 0.007 - ncRoad.z * 0.006;
    vec3 sx = dFdx(-vViewPosition);
    vec3 sy = dFdy(-vViewPosition);
    vec3 r1 = cross(sy, normal);
    vec3 r2 = cross(normal, sx);
    float det = dot(sx, r1);
    vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    normal = normalize(mix(normal, normalize(abs(det) * normal - grad), near));
  }
}`;

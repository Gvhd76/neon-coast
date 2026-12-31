// The walls of the houses. One quad per wall; everything else is worked out for each point here:
// windows that lie in the wall and not on it (with their reveals and the shadow the wall throws on
// them), rooms and shops behind the panes, the sky and the houses across the street mirrored in the
// glass, joints and grain that catch the light, dirt that has run down under the sills.
// `deep` (medium and up): windows set back, relief, rooms. `best` (high and up): sun shadow in the
// reveals, goods and furniture, physically based light.

import { LOOK } from '../config/tuning.js';

export const WALL_VERTEX = [
  [
    '#include <common>',
    `#include <common>
attribute vec4 atlas;
attribute float seed;
varying vec4 vAtlas;
varying vec2 vTile;
varying float vSeed;
varying vec3 vWallPos;
varying vec3 vWallN;`,
  ],
  [
    '#include <uv_vertex>',
    `#include <uv_vertex>
vAtlas = atlas;
vTile = uv;
vSeed = seed;`,
  ],
  [
    '#include <project_vertex>',
    `#include <project_vertex>
vWallPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWallN = mat3(modelMatrix) * objectNormal;`,
  ],
];

const COMMON = /* glsl */ `
uniform float uNight;
uniform sampler2D uWall;   // relief (rg), light at night and panes (b), openings (a)
uniform sampler2D uGrain;  // the noise of the asphalt: grain and stains (rgb)
uniform float uSoak;       // how wet the town is
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
varying vec4 vAtlas;
varying vec2 vTile;
varying float vSeed;
varying vec3 vWallPos;
varying vec3 vWallN;
// Sin-free hash (stable at any precision) so every window gets one constant value.
float nhash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 ncIn(vec2 t) { return vAtlas.xy + clamp(t, 0.0, 1.0) * vAtlas.zw; }`;

/** A room behind the pane: the ray goes on until it meets the floor, the ceiling or a wall. */
const ROOM = (best) => /* glsl */ `
// p: where the ray enters (0..1 of the storey), r: its way per metre; light: the room's lamp.
vec3 ncRoom(vec2 p, vec3 r, vec2 cell, float shop, vec3 lamp, float day) {
  float depth = shop > 0.5 ? 6.0 : 3.6;
  vec3 q = r / vec3(1.0, 1.0, depth);
  vec3 s = step(0.0, q);
  vec3 t = (s - vec3(p, 0.0)) / (abs(q) + 1e-4) * (s * 2.0 - 1.0);
  float d = min(t.x, min(t.y, t.z));
  vec3 h = vec3(p, 0.0) + q * d;
  float a = nhash(cell + 4.7);
  float b = nhash(cell + 9.1);
  vec3 wall = mix(mix(vec3(0.62, 0.55, 0.42), vec3(0.5, 0.56, 0.56), step(0.55, a)), vec3(0.66, 0.45, 0.36), step(0.85, a));
  vec3 c;
  if (t.y <= d) c = s.y > 0.5 ? vec3(0.78, 0.76, 0.7) : mix(vec3(0.3, 0.17, 0.09), vec3(0.42, 0.1, 0.09), step(abs(h.x - 0.5), 0.3) * step(0.5, b));
  else {
    c = wall;
    vec2 w = t.z <= d ? h.xy : h.zy;
${best ? `    if (shop > 0.5) {
      vec3 back = mix(wall, vec3(0.55, 0.53, 0.5), 0.5);
      if (a < 0.4) {
        // Clothes on two rails.
        vec2 g = vec2(w.x * 15.0, (w.y - 0.06) * 2.4);
        vec2 id = floor(g) + cell * 3.0;
        vec2 e = fract(g);
        float n = nhash(id);
        float on = step(0.88 - 0.25 - 0.35 * n, e.y) * step(e.y, 0.9) * smoothstep(0.06, 0.2, min(e.x, 1.0 - e.x) + (0.9 - e.y) * 0.4) * step(0.06, w.y) * step(w.y, 0.89) * step(0.1, n);
        vec3 dye = mix(vec3(0.13, 0.14, 0.18), mix(vec3(0.5, 0.46, 0.4), 0.5 + 0.5 * cos(6.2832 * (nhash(id + 2.2) + vec3(0.0, 0.33, 0.6))), 0.4), step(0.4, nhash(id + 7.7)));
        c = mix(abs(e.y - 0.93) < 0.02 ? vec3(0.12) : back, dye * (0.75 + 0.25 * sin(e.x * 25.0)), on);
      } else {
        // Shelves: goods of one kind stand together, of any width and height; here and there a gap.
        float rows = 4.0 + floor(b * 2.99);
        float line = floor(w.y * rows / 0.86);
        float e = fract(w.y * rows / 0.86);
        float x = w.x * (4.0 + 3.0 * nhash(vec2(line, a * 9.0)));
        float kind = nhash(vec2(floor(x), line) + cell * 3.0);
        float many = 2.0 + floor(kind * 6.0);
        float one = nhash(vec2(floor(x * many), line) + 5.3);
        float ex = fract(x * many);
        float tall = 0.32 + 0.5 * nhash(vec2(kind * 77.0, 1.0)) - 0.05 * one;
        float jar = step(0.6, kind) * smoothstep(tall * 0.72, tall, e) * 0.22;
        float full = step(e, tall) * step(0.05 + jar, min(ex, 1.0 - ex)) * step(w.y, 0.85) * step(0.14, one);
        vec3 paint = mix(vec3(0.42, 0.36, 0.28), 0.5 + 0.45 * cos(6.2832 * (kind * 3.0 + vec3(0.0, 0.31, 0.58))), 0.34) * (0.6 + 0.35 * one);
        paint = mix(paint, vec3(0.62, 0.6, 0.54), step(abs(e - tall * 0.45), tall * 0.14) * step(0.35, kind) * 0.7);
        c = mix(w.y < 0.86 ? (e > 0.93 ? vec3(0.38, 0.33, 0.27) : back * 0.45) : wall, paint, full);
      }
    } else {
      // A picture on the wall, a cupboard or a sofa under it.
      vec2 e = abs(w - vec2(0.3 + 0.4 * b, 0.56)) - vec2(0.09, 0.1);
      if (max(e.x, e.y) < 0.0) c = max(e.x, e.y) > -0.012 ? vec3(0.22, 0.13, 0.06) : mix(vec3(0.16, 0.3, 0.36), vec3(0.5, 0.36, 0.18), w.y * 1.6 * a);
      if (w.y < 0.16 + 0.34 * step(0.6, b) * step(w.x, 0.34)) c = mix(vec3(0.3, 0.18, 0.1), vec3(0.32, 0.36, 0.3), step(0.5, a));
    }` : `    if (shop > 0.5) c = mix(vec3(0.3, 0.2, 0.13), vec3(0.62, 0.42, 0.28), step(0.4, fract(w.y * 7.0)) * step(w.y, 0.8));
    else if (w.y < 0.17) c = vec3(0.28, 0.2, 0.13);`}
  }
  // Daylight comes in by the window and is soon lost; the lamp hangs from the ceiling.
  float into = h.z * depth;
  float fall = 1.0 / (1.0 + dot(h - vec3(0.5, 0.92, 0.4), (h - vec3(0.5, 0.92, 0.4)) * vec3(7.0, 5.0, 4.0)));
  return c * (day * 0.34 / (1.0 + into * into * 0.45) + lamp * fall);
}`;

export function wallFragment({ deep, best }) {
  return [
    ['#include <common>', `#include <common>\n${COMMON}\n${deep ? ROOM(best) : ''}`],
    [
      '#include <map_fragment>',
      /* glsl */ `
vec2 gdx = dFdx(vTile) * vAtlas.zw;
vec2 gdy = dFdy(vTile) * vAtlas.zw;
vec2 ncAt = fract(vTile);
vec4 ncWall = textureGrad(uWall, ncIn(ncAt), gdx, gdy);
vec3 ncN = normalize(vWallN);
vec3 ncEye = cameraPosition - vWallPos;
float ncFar = length(ncEye);
ncEye /= ncFar;
vec3 ncT = vec3(ncN.z, 0.0, -ncN.x);  // along the wall, the way u grows
float ncDeep = 0.0;                   // 1 inside an opening, with its reveal
float ncShade = 1.0;
vec3 ncRay = vec3(dot(ncEye, ncT), ncEye.y, max(dot(ncEye, ncN), 0.05));
${deep ? `float ncClose = smoothstep(${best ? '75.0, 45.0' : '48.0, 28.0'}, ncFar);
if (ncWall.a > 0.02 && abs(ncN.y) < 0.5 && ncClose > 0.0) {
  // The pane lies ${LOOK.reveal} m behind the wall: look for what the ray meets there.
  vec2 per = vec2(1.0 / 3.8, 1.0 / 3.2) * ${LOOK.reveal.toFixed(3)} * ncClose;
  vec2 on = ncAt - clamp(ncRay.xy / ncRay.z, -4.0, 4.0) * per;
  vec4 back = textureGrad(uWall, ncIn(on), gdx, gdy);
  float hole = smoothstep(0.35, 0.65, ncWall.a);
  ncDeep = hole * (1.0 - smoothstep(0.35, 0.65, back.a) * step(0.0, on.x) * step(on.x, 1.0) * step(0.0, on.y) * step(on.y, 1.0));
  ncAt = mix(ncAt, on, hole);
  ncWall = mix(ncWall, back, hole);
  // A reveal seen from the side is dark above, pale below.
  ncShade *= mix(1.0, ncRay.y > 0.0 && abs(ncRay.y) > abs(ncRay.x) ? 0.95 : 0.62, ncDeep);
${best ? `  // The edge of the wall throws its shadow on the pane.
  float toSun = dot(uSunDir, ncN);
  if (toSun > 0.02 && ncDeep < 0.5) {
    vec2 up = ncAt + clamp(vec2(dot(uSunDir, ncT), uSunDir.y) / toSun, -5.0, 5.0) * per;
    float open = textureGrad(uWall, ncIn(up), gdx, gdy).a * step(up.y, 1.0);
    ncShade *= mix(1.0, 0.42, hole * (1.0 - smoothstep(0.3, 0.7, open)) * (1.0 - uNight));
  }` : `  ncShade *= mix(1.0, 0.75, hole * smoothstep(0.72, 0.8, ncAt.y));`}
}` : ''}
vec4 texelColor = textureGrad(map, ncIn(ncAt), gdx, gdy);
diffuseColor *= texelColor;
float ncPane = smoothstep(0.68, 0.86, ncWall.b);
// Walls get darker towards the pavement, where less of the sky reaches them.
diffuseColor.rgb *= mix(0.74, 1.0, smoothstep(0.0, 5.0, vWallPos.y)) * ncShade;
${deep ? `{
  // Weather: grain close up, stains further off, dirt that has run down, damp by the ground.
  vec2 on = abs(ncN.y) > 0.5 ? vWallPos.xz : vec2(dot(vWallPos, ncT), vWallPos.y);
  vec3 stain = texture2D(uGrain, on * vec2(0.031, 0.019) + vSeed * 7.0).rgb;
${best ? `  float run = texture2D(uGrain, on * vec2(0.21, 0.012) + 0.3).g;
  float grain = texture2D(uGrain, on * 0.9).r;` : `  float run = stain.b;  // (one look at the noise has to do)
  float grain = 0.43;`}
  float wall = 1.0 - ncPane;
  float dirt = smoothstep(0.42, 0.95, run * 0.6 + stain.g * 0.55) * 0.34 + smoothstep(0.9, 0.0, vWallPos.y - 0.12) * (0.16 + 0.3 * stain.g);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.55, 0.46), dirt * wall);
  diffuseColor.rgb *= 1.0 + (grain - 0.43) * 0.3 * wall * smoothstep(26.0, 6.0, ncFar);
  diffuseColor.rgb *= 1.0 - 0.28 * uSoak * wall * smoothstep(0.3, 0.8, run + smoothstep(3.0, 0.0, vWallPos.y) * 0.5);
}` : ''}
diffuseColor.rgb *= 1.0 - 0.9 * ncPane;`,
    ],
    [
      '#include <roughnessmap_fragment>',
      `float roughnessFactor = mix(mix(0.9, 0.55, uSoak * 0.7), 0.06, ncPane);`,
    ],
    [
      '#include <normal_fragment_maps>',
      deep
        ? `#include <normal_fragment_maps>
{
  float side = abs(ncN.y) > 0.5 ? 0.0 : 1.0;
  vec2 slope = (ncWall.rg * 2.0 - 1.0) * ${LOOK.wallRelief.toFixed(2)} * (1.0 - ncDeep) * smoothstep(70.0, 20.0, ncFar);
  normal = normalize(normal + mat3(viewMatrix) * (ncT * slope.x + vec3(0.0, slope.y, 0.0)) * side);
}`
        : '#include <normal_fragment_maps>',
    ],
    [
      '#include <emissivemap_fragment>',
      /* glsl */ `
float wmask = max(ncPane, ncWall.b / 0.75 * step(ncWall.b, 0.68)) * (1.0 - ncDeep);
// The seed is interpolated: quantise it so it is identical for every pixel of a facade.
float qSeed = floor(vSeed * 97.0 + 0.5);
vec2 cell = floor(vTile) + vec2(qSeed * 17.0, qSeed * 31.0);
float r1 = nhash(cell);
float r2 = nhash(cell + 7.31);
float lit = step(0.45, r1) * uNight;
// Every room has its own lamp: warm, white, now and then the blue of a television, bright or dim,
// brighter towards the ceiling, some with the curtains half drawn.
float r3 = nhash(cell + 13.7);
vec2 pane = ncAt;
vec3 wcol = r2 < 0.62 ? vec3(1.0, 0.66, 0.32) : r2 < 0.9 ? vec3(1.0, 0.88, 0.7) : vec3(0.42, 0.62, 1.0);
${deep ? `float ncTile = floor(vAtlas.x * 4.0 + 0.01) + (7.0 - floor(vAtlas.y * 8.0 + 0.01)) * 4.0;
float shop = ncTile == 4.0 || ncTile == 13.0 ? 1.0 : 0.0;
float lamp = lit * (0.35 + 0.9 * r3 * r3);
if (shop > 0.5) { lamp = uNight * (0.8 + 0.5 * r3); wcol = mix(vec3(1.0, 0.78, 0.5), vec3(1.0, 0.94, 0.85), r2); }
vec3 inside = vec3(0.0);
if (wmask > 0.01) {
  vec3 sky = mix(uHorizon, uTop, 0.4) * (1.0 - 0.8 * uNight);
  if (ncPane > 0.01) {
    float day = dot(sky, vec3(0.4)) * 1.5;
    inside = ncClose > 0.0 ? ncRoom(pane, vec3(-ncRay.x / 3.8, -ncRay.y / 3.2, ncRay.z), cell, shop, wcol * lamp * 2.6, day) : vec3(0.1) * day + wcol * lamp * 0.8;
    // Curtains hang right behind the glass: drawn, half drawn or none.
    float cloth = nhash(cell + 21.3);
    float hang = shop > 0.5 ? 0.0 : cloth > 0.86 ? 1.0 : step(0.5 - (cloth > 0.3 ? 0.06 + 0.26 * cloth : 0.0), abs(pane.x - 0.5));
    float fold = 0.72 + 0.28 * sin(pane.x * 150.0 + r3 * 9.0);
    vec3 dye = mix(vec3(0.62, 0.58, 0.5), mix(vec3(0.45, 0.24, 0.2), vec3(0.3, 0.38, 0.42), step(0.5, r3)), step(0.72, r2));
    inside = mix(inside, dye * fold * (day * 0.42 + wcol * lamp * 0.75), hang * 0.92);
    inside *= mix(1.0, 0.55, 1.0 - ncShade);
  } else inside = wcol * lit * (0.3 + 0.95 * r3 * r3);
}
totalEmissiveRadiance = inside * wmask;` : `float room = (0.3 + 0.95 * r3 * r3) * mix(0.55, 1.2, pane.y);
float drawn = step(0.55, nhash(cell + 21.3));
room *= mix(1.0, mix(0.4, 1.0, smoothstep(0.02, 0.05, abs(pane.x - 0.5) - 0.12 * r3)), drawn * 0.6);
totalEmissiveRadiance = wcol * wmask * lit * room * 1.7;`}
// The panes mirror the sky, each hung a little differently, and over the street the dark row of
// houses on its other side; the sun flashes in some of them.
vec3 mir = reflect(-ncEye, ncN);
mir = normalize(mir + (vec3(r1, r2, nhash(cell + 3.7)) - 0.5) * 0.07);
float fres = 0.12 + 0.88 * pow(1.0 - abs(dot(ncEye, ncN)), 4.0);
vec3 seen = mix(uHorizon, uTop, sqrt(max(mir.y, 0.0)));
float way = atan(mir.x, mir.z) * 7.0;
float roofs = 0.16 + 0.2 * mix(nhash(vec2(floor(way), 3.0)), nhash(vec2(floor(way) + 1.0, 3.0)), smoothstep(0.46, 0.54, fract(way)));
seen = mix(seen, uHorizon * mix(vec3(0.34, 0.3, 0.25), vec3(0.12), uNight), smoothstep(0.02, -0.02, mir.y - roofs));
seen += uSunColor * pow(max(dot(mir, uSunDir), 0.0), 220.0) * 4.0 * (1.0 - uNight);
totalEmissiveRadiance += seen * ncPane * (1.0 - ncDeep) * fres * (1.0 - lit * 0.6) * ${(LOOK.glass * 1.25).toFixed(2)};`,
    ],
  ];
}

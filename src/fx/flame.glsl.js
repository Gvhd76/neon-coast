// Fire drawn by the shader: tongues torn up by rising noise, coloured by how hot they are. The
// colours are far brighter than white paint, so the bloom picks them up (game/PostFX.js) and ACES
// takes them to yellow-white in the core and deep orange at the tips.
export const FLAME_GLSL = /* glsl */ `
float fmHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fmNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fmHash(i), fmHash(i + vec2(1.0, 0.0)), f.x), mix(fmHash(i + vec2(0.0, 1.0)), fmHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 fmColor(float heat) {
  vec3 c = mix(vec3(0.55, 0.035, 0.004), vec3(1.9, 0.36, 0.025), smoothstep(0.1, 0.45, heat));
  c = mix(c, vec3(3.0, 1.15, 0.17), smoothstep(0.42, 0.72, heat));
  return mix(c, vec3(3.8, 2.3, 0.75), smoothstep(0.74, 1.0, heat));
}
/** x: -1..1 across, y: 0 at the foot .. 1 at the tip. Returns colour and how dense it is. */
vec4 fmTongue(vec2 p, float seed, float t, float old) {
  float n = fmNoise(vec2(p.x * 1.9 + seed * 37.0, p.y * 2.3 - t * 2.6 + seed * 91.0));
  float m = fmNoise(vec2(p.x * 4.6 - seed * 53.0, p.y * 4.8 - t * 4.4));
  float x = p.x + (n - 0.5) * 0.95 * p.y + (m - 0.5) * 0.3 * p.y;
  float w = (0.16 + 0.62 * pow(max(0.0, 1.0 - p.y), 0.75)) * smoothstep(-0.02, 0.2, p.y);
  float d = 1.0 - abs(x) / max(w, 0.001);
  d -= (n * 0.55 + m * 0.35) * (0.25 + p.y * 1.15) + old * 0.55;
  float dense = smoothstep(0.0, 0.34, d) * smoothstep(1.0, 0.82, p.y);
  return vec4(fmColor(clamp(d * 1.25 + 0.18 - p.y * 0.3 - old * 0.25, 0.0, 1.0)), dense);
}
/** A rolling ball of fire; p in -1..1. */
vec4 fmBall(vec2 p, float seed, float t, float old) {
  float n = fmNoise(p * 2.2 + seed * 61.0 + vec2(0.0, -t * 0.9));
  float m = fmNoise(p * 5.1 - seed * 23.0 + vec2(0.0, -t * 1.6));
  float d = 1.0 - length(p) - n * 0.42 - m * 0.24 + 0.12 - old * 0.35;
  return vec4(fmColor(clamp(d * 1.7 + 0.35 - old * 0.85, 0.0, 1.0)) * (1.0 - 0.75 * old * old), smoothstep(0.0, 0.24, d));
}
`;

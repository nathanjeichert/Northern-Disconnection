/*
  Shared GLSL for the world: noise, the terrain function (the same imaginary
  Sonoma hills the flat topo map has always drawn, now with rivers), the
  lighting "mood" uniforms, fog, and the paper finish every pass ends with.
*/

export const HEADER = `#version 300 es
precision highp float;
`

export const NOISE = `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
const mat2 ROT = mat2(0.8, -0.6, 0.6, 0.8);
float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = ROT * p * 2.03 + vec2(17.1, 9.7);
    a *= 0.5;
  }
  return v;
}
`

/*
  World units are the old map's noise units: one unit is roughly one hill.
  q = (x, −z), so +q.y is north and the flat view reads exactly like the
  2-D shader it replaces. Water sits at y = 0.
*/
export const TERRAIN = `
const float WL = 0.31;      // water level, in height-field units
const float VS = 1.55;      // vertical exaggeration
const float N_CONTOUR = 24.0;

vec2 warpField(vec2 q) {
  return vec2(fbm3(q * 0.6 + 3.1), fbm3(q * 0.6 + 8.3));
}

// 0 on a river's centre line, growing with distance from it. Rivers are the
// median level set of a slow noise, bent by the same warp as the hills.
float riverDist(vec2 q, vec2 w) {
  return abs(noise((q + w * 2.1) * 0.115 + vec2(4.7, 1.3)) - 0.5);
}

// a broad valley eased down toward the water, with a narrow channel cut in it
float carve(float g, float d) {
  float valley = smoothstep(0.036, 0.006, d);
  g = mix(g, min(g, WL + 0.05), valley * 0.86);
  float channel = smoothstep(0.0062, 0.0016, d);
  return mix(g, min(g, WL - 0.035), channel);
}

// x: smooth height used for geometry, shorelines and trees
// y: full-detail height that the contour lines are drawn from
vec2 heights(vec2 q) {
  vec2 w = warpField(q);
  vec2 p = q + w * 1.1;
  float v = 0.0;
  float g = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    if (i == 2) g = v + 0.047;
    p = ROT * p * 2.03 + vec2(17.1, 9.7);
    a *= 0.5;
  }
  float d = riverDist(q, w);
  return vec2(carve(g, d), carve(v, d));
}

// the broad shape of the land only (two octaves): light that falls in big
// planes is taken from this, so each hill has one lit face and one shadow
float heightLow(vec2 q) {
  vec2 w = warpField(q);
  vec2 p = q + w * 1.1;
  float v = 0.5 * noise(p);
  p = ROT * p * 2.03 + vec2(17.1, 9.7);
  v += 0.25 * noise(p);
  return carve(v + 0.11, riverDist(q, w));
}

// geometry-only height (three octaves): what the vertex stages use
float heightGeo(vec2 q) {
  vec2 w = warpField(q);
  return carve(fbm3(q + w * 1.1) + 0.047, riverDist(q, w));
}

float landY(float g) {
  return max(g - WL, 0.0) * VS;
}

// where the redwoods stand: sheltered lower slopes, in drifts
float groveField(vec2 q, float g) {
  float n = noise(q * 0.85 + vec2(31.4, 7.9)) * 0.65 + noise(q * 2.3 + vec2(3.3, 51.0)) * 0.35;
  float low = 1.0 - smoothstep(0.44, 0.60, g);
  float dry = smoothstep(WL + 0.004, WL + 0.03, g);
  return (n - 0.44) * 3.2 * low * dry + (low - 0.55) * 0.5 * dry;
}
`

/*
  Uniforms and palette shared by every shading pass. How they are used —
  the colour of the horizon, haze, the paper finish — is up to the look
  (see ./looks/*.ts), which appends its own helpers after this block.
*/
export const MOOD = `
uniform vec2 u_res;
uniform float u_t;
uniform float u_ink;        // 0 → 1 as the linework first inks in
uniform float u_drama;      // 0 flat map … 1 full landscape
uniform float u_gain;       // sky-framed looks: 0 dimmed behind text … 1 full print
uniform vec3 u_camPos;
uniform vec3 u_sunDir;      // towards the sun (or moon)
uniform vec3 u_sunCol;
uniform float u_sunSize;
uniform float u_stars;      // how many stars are out
uniform float u_moon;       // 0: the disc is the sun … 1: tonight's moon
uniform vec3 u_zenith;
uniform vec3 u_mid;
uniform vec3 u_horizon;
uniform vec3 u_glow;        // sky tint around the sun
uniform float u_fogDensity;
uniform float u_mist;       // low-lying valley fog amount
uniform vec3 u_mistCol;
uniform vec3 u_lit;         // sunlit ground tint
uniform vec3 u_shade;       // shadowed ground tint
uniform vec3 u_far;         // far ridges
uniform vec3 u_trunk;       // redwood bark
uniform vec3 u_line;        // contour ink
uniform vec3 u_rest;        // what a dimmed print fades toward
uniform float u_pulse;      // music: overall level 0…1
uniform float u_beat;       // music: decaying beat impulse

const float TAU = 6.2831853;
const vec3 PINE = vec3(0.047, 0.137, 0.094);
const vec3 MOSS = vec3(0.114, 0.251, 0.188);
const vec3 FOREST = vec3(0.208, 0.369, 0.231);
const vec3 CREAM = vec3(0.969, 0.949, 0.898);
const vec3 RUST = vec3(0.843, 0.706, 0.541);
const vec3 GOLD = vec3(0.914, 0.725, 0.286);
const vec3 BURGUNDY = vec3(0.478, 0.133, 0.188);
const vec3 SAGE = vec3(0.490, 0.518, 0.443);
const vec3 SAND = vec3(0.910, 0.863, 0.776);

// the colour of the sky at the horizon in a given compass direction
vec3 horizonColor(vec3 dir) {
  vec2 d = normalize(dir.xz + vec2(1e-5));
  vec2 s = normalize(u_sunDir.xz + vec2(1e-5));
  float toward = max(dot(d, s), 0.0);
  float sunLow = 1.0 - smoothstep(0.05, 0.55, u_sunDir.y);
  return mix(u_horizon, u_glow, pow(toward, 5.0) * (0.3 + 0.7 * sunLow));
}

// distance haze: far ridges sink into the colour of the horizon behind them
float hazeAmount(float dist) {
  return 1.0 - exp(-pow(dist * u_fogDensity, 1.6));
}

// mist pooled in the valleys, drifting, thicker the further you look through it
float mistAmount(vec3 wp, float dist) {
  float drift = noise(wp.xz * 0.5 + vec2(u_t * 0.02, u_t * 0.013));
  float bank = smoothstep(0.3, 0.75, drift);
  float low = exp(-max(wp.y - 0.02, 0.0) * 7.0);
  return clamp(u_mist * low * (0.25 + 0.75 * bank) * (1.0 - exp(-dist * 0.2)), 0.0, 0.92);
}
`

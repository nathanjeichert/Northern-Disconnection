import { HEADER, MOOD, NOISE, TERRAIN } from './glsl-common'
import { PARKS } from './looks/parks'
import { SURVEY } from './looks/survey'
import type { LookShading } from './looks/types'
import { WOODCUT } from './looks/woodcut'

/*
  The world's passes: sky, terrain (plus a depth-only twin), billboard
  redwoods, fireflies. Geometry, the terrain function, the redwood
  silhouette and the camera are the same for every look; how each surface
  is inked comes from the look (./looks/*.ts).
*/

export type WorldLook = 'survey' | 'parks' | 'woodcut'

const SHADING: Record<WorldLook, LookShading> = { survey: SURVEY, parks: PARKS, woodcut: WOODCUT }

export interface ShaderSet {
  terrainVert: string
  terrainFrag: string
  terrainDepthFrag: string
  skyVert: string
  skyFrag: string
  treeVert: string
  treeFrag: string
  moteVert: string
  moteFrag: string
}

/* ------------------------------ terrain ------------------------------ */

const TERRAIN_VERT = `${HEADER}
${NOISE}
${TERRAIN}
layout(location = 0) in vec2 a_pos;
uniform vec2 u_origin;
uniform mat4 u_viewProj;
out vec3 v_wp;
out vec2 v_gradL;
// the depth pre-pass and the colour pass must land on exactly the same depths
invariant gl_Position;
void main() {
  vec2 xz = a_pos + u_origin;
  vec2 q = vec2(xz.x, -xz.y);
  float g = heightGeo(q);
  vec3 wp = vec3(xz.x, landY(g), xz.y);
  v_wp = wp;
  // slope of the broad shape, per vertex: smooth across the ground, so tone
  // edges drawn from it are clean curves
  float l0 = heightLow(q);
  v_gradL = vec2(heightLow(q + vec2(0.12, 0.0)) - l0, heightLow(q + vec2(0.0, 0.12)) - l0) / 0.12;
  gl_Position = u_viewProj * vec4(wp, 1.0);
}
`

/** Depth pre-pass: the same vertices, nothing to shade. */
const TERRAIN_DEPTH_FRAG = `${HEADER}
in vec3 v_wp;
in vec2 v_gradL;
void main() {}
`

const terrainFrag = (look: LookShading) => `${HEADER}
${NOISE}
${TERRAIN}
${MOOD}
in vec3 v_wp;
in vec2 v_gradL;
out vec4 o_col;
${look.common}

void main() {
  vec2 q = vec2(v_wp.x, -v_wp.z);
  vec2 hh = heights(q);
  float g = hh.x;
  float wet = step(g, WL);
  // contour height: full detail inland, easing onto the smooth shoreline
  float h = mix(g, hh.y, smoothstep(0.0, 0.07, g - WL));

  // slopes across the ground: of the detailed surface and of the smooth one
  // the geometry follows (recovered from screen derivatives), and of the
  // broad shape of the land (from the vertices)
  vec2 dqx = dFdx(q);
  vec2 dqy = dFdy(q);
  float det = dqx.x * dqy.y - dqx.y * dqy.x;
  float idet = abs(det) > 1e-14 ? 1.0 / det : 0.0;
  vec2 dh = vec2(dFdx(h), dFdy(h));
  vec2 dg = vec2(dFdx(g), dFdy(g));
  vec2 grad = vec2(dqy.y * dh.x - dqx.y * dh.y, dqx.x * dh.y - dqy.x * dh.x) * idet;
  vec2 gradG = vec2(dqy.y * dg.x - dqx.y * dg.y, dqx.x * dg.y - dqy.x * dg.x) * idet;
  vec2 gradL = v_gradL;
  grad *= min(1.0, 3.0 / max(length(grad), 1e-4));
  gradG *= min(1.0, 3.0 / max(length(gradG), 1e-4));

  vec3 toEye = u_camPos - v_wp;
  float dist = length(toEye);
  vec3 V = toEye / max(dist, 1e-4);
  float grove = groveField(q, g);
${look.terrain}
  o_col = vec4(finish(col), 1.0);
}
`

/* -------------------------------- sky -------------------------------- */

const SKY_VERT = `${HEADER}
layout(location = 0) in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.9999, 1.0); }
`

const skyFrag = (look: LookShading) => `${HEADER}
${NOISE}
${MOOD}
uniform vec3 u_camR;
uniform vec3 u_camU;
uniform vec3 u_camF;
uniform float u_tanHalf;
uniform float u_aspect;
uniform float u_moonPhase;
out vec4 o_col;

// How much of this pixel is star: sparse points on a grid over the sky,
// the brightest few with the four-point sparkle of an old star chart.
float starField(float az, float el) {
  vec2 sp = vec2(az, asin(clamp(el, -1.0, 1.0))) * 64.0;
  float spx = fwidth(sp.y);
  vec2 id = floor(sp);
  vec2 f = fract(sp) - 0.5;
  vec2 h2 = hash22(id);
  float pick = hash12(id + 7.7);
  float big = pow(hash12(id + 3.1), 9.0);
  float size = mix(0.035, 0.12, big);
  vec2 d = f - (h2 - 0.5) * 0.7;
  float core = 1.0 - smoothstep(size - spx, size + spx, length(d));
  float spike = (1.0 - smoothstep(0.0, 0.012 + spx * 0.7, min(abs(d.x), abs(d.y)))) * (1.0 - smoothstep(0.0, size * 3.4, length(d)));
  float tw = 0.7 + 0.3 * sin(u_t * (1.2 + 2.8 * h2.x) + h2.y * TAU);
  return step(0.6, pick) * max(core, spike * step(0.55, big)) * tw * smoothstep(0.0, 0.1, el);
}

// Which part of the moon's disc is sunlit tonight: the terminator is an
// ellipse across it. sp2 is the position on the disc, −1…1.
float moonLit(vec2 sp2) {
  float limb = sqrt(max(1.0 - sp2.y * sp2.y, 0.0));
  float xt = cos(TAU * u_moonPhase) * limb;
  return u_moonPhase < 0.5
    ? smoothstep(xt - 0.04, xt + 0.04, sp2.x)
    : 1.0 - smoothstep(-xt - 0.04, -xt + 0.04, sp2.x);
}
${look.common}

void main() {
  vec2 ndc = gl_FragCoord.xy / u_res * 2.0 - 1.0;
  vec3 dir = normalize(u_camF + u_camR * (ndc.x * u_tanHalf * u_aspect) + u_camU * (ndc.y * u_tanHalf));
  float el = dir.y;
  float az = atan(dir.x, -dir.z);
  vec3 hc = horizonColor(dir);

  // the sun's (or moon's) own frame
  float ca = clamp(dot(dir, u_sunDir), -1.0, 1.0);
  float ang = acos(ca);
  float r = ang / u_sunSize;
  vec3 sx = normalize(cross(u_sunDir, vec3(0.0, 1.0, 0.0)));
  vec3 sy = cross(sx, u_sunDir);
  vec2 sp2 = vec2(dot(dir, sx), dot(dir, sy)) / sin(u_sunSize);
  float a = atan(sp2.y, sp2.x);
  float aa = fwidth(r) * 1.2;
${look.sky}
  o_col = vec4(finish(col), 1.0);
}
`

/* ------------------------------- trees ------------------------------- */

const TREE_VERT = `${HEADER}
${NOISE}
${TERRAIN}
layout(location = 0) in vec2 a_corner;   // x: −1…1 across, y: 0…1 up
layout(location = 1) in vec2 a_base;     // position inside the repeating tile (or in the world, for giants)
layout(location = 2) in vec4 a_rnd;
uniform mat4 u_viewProj;
uniform vec3 u_camR;
uniform vec2 u_tileCenter;
uniform float u_tile;
uniform float u_treeScale;
uniform float u_grow;
uniform float u_giant;     // 1: the handful of hand-placed giants that frame a page
uniform float u_t;
out vec2 v_uv;
out vec4 v_rnd;
out vec3 v_wp;
void main() {
  vec2 xz;
  float ht;
  float halfW;
  float g;
  if (u_giant > 0.5) {
    // placed by hand, as tall as a_rnd.x says, and half again as stout
    xz = a_base;
    g = heightGeo(vec2(xz.x, -xz.y));
    ht = mix(1.6, 4.4, a_rnd.x) * u_grow;
    halfW = ht * 0.19;
  } else {
    xz = a_base + u_tile * floor((u_tileCenter - a_base) / u_tile + 0.5);
    vec2 q = vec2(xz.x, -xz.y);
    g = heightGeo(q);
    float grove = groveField(q, g);
    if (grove < a_rnd.y * 0.55 || u_grow < 0.003) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float core = smoothstep(0.0, 0.6, grove);
    ht = u_treeScale * mix(0.5, 1.3, a_rnd.x * a_rnd.x) * (0.7 + 0.45 * core) * u_grow;
    halfW = ht * 0.125;
  }
  // the tops sway a little in the wind
  float sway = sin(u_t * (0.5 + a_rnd.z * 0.5) + a_rnd.w * 6.28 + xz.x * 2.0) * 0.012 * ht;
  vec3 wp = vec3(xz.x, landY(g) - 0.012, xz.y)
    + u_camR * (a_corner.x * halfW + sway * a_corner.y * a_corner.y)
    + vec3(0.0, a_corner.y * ht, 0.0);
  v_uv = a_corner;
  v_rnd = a_rnd;
  v_wp = wp;
  gl_Position = u_viewProj * vec4(wp, 1.0);
}
`

const treeFrag = (look: LookShading) => `${HEADER}
${NOISE}
${MOOD}
uniform vec3 u_camR;
in vec2 v_uv;
in vec4 v_rnd;
in vec3 v_wp;
out vec4 o_col;
${look.common}

// A coast redwood: a long bare trunk, flared at the foot, and a narrow crown
// built from separate drooping boughs (thick at the trunk, pointed at the
// tip, ragged underneath) with sky showing between them. Returns how far
// inside the silhouette we are (> 0 inside). along is 0 at the trunk … 1 at
// a bough tip, over is +1 on a bough's upper edge, isBough says which part
// of the tree this is.
float redwood(vec2 p, vec4 rnd, out float along, out float over, out float crownT, out float isBough) {
  float y = p.y;
  float x = p.x - (rnd.x - 0.5) * 0.14 * y * y - 0.025 * sin(y * 8.0 + rnd.y * 20.0) * y;
  float ax = abs(x);
  float side = step(0.0, x);
  float tw = mix(0.13, 0.012, smoothstep(0.0, 1.0, y)) + 0.11 * exp(-y * 30.0);
  float d = tw - ax;
  along = 0.0;
  over = 0.0;
  isBough = 0.0;
  float y0 = mix(0.22, 0.42, rnd.z);
  float span = 1.0 - y0;
  float t = (y - y0) / span;
  crownT = t;
  float n = floor(mix(9.0, 15.0, rnd.w));
  float h = 1.0 / n;
  float k0 = floor(t * n);
  for (int j = -1; j <= 2; j++) {
    float k = k0 + float(j);
    if (k < 0.0 || k > n - 1.0) continue;
    vec2 r = hash22(vec2(k * 1.31 + side * 7.7, rnd.y * 57.0 + 3.0));
    float c = (k + 0.5 + (r.x - 0.5) * 0.6) * h;
    float env = pow(max(1.0 - c, 0.0), 0.62) * smoothstep(-0.06, 0.24, c);
    float W = env * (0.42 + 0.58 * r.y) * 0.95 + 0.03;
    float u = clamp(ax / W, 0.0, 1.0);
    float line = c - h * (0.12 + 0.95 * u * u);
    float th = h * 0.6 * sqrt(max(1.0 - u * u, 0.0));
    th *= 0.72 + 0.5 * noise(vec2(ax * 24.0 + k * 3.0, rnd.y * 30.0 + side * 5.0));
    float dv = t - line;
    float bd = min((th - abs(dv)) * span * 8.0, W - ax);
    if (bd > d) {
      d = bd;
      along = u;
      over = clamp(dv / max(th, 1e-4), -1.0, 1.0);
      isBough = 1.0;
    }
  }
  return d;
}

void main() {
  float along;
  float over;
  float crownT;
  float isBough;
  float inside = redwood(v_uv, v_rnd, along, over, crownT, isBough);
  float aa = fwidth(inside) * 0.9 + 1e-4;
  float alpha = smoothstep(-aa, aa, inside);
  if (alpha < 0.04) discard;

  vec3 toEye = u_camPos - v_wp;
  float dist = length(toEye);

  // which side the light is on, as seen from here
  float sunSide = dot(u_camR, u_sunDir);
  float facing = v_uv.x * sign(sunSide + 1e-4);
  float litAmt = smoothstep(-0.35, 0.5, facing) * (0.4 + 0.6 * abs(sunSide));
${look.tree}
  o_col = vec4(finish(col), alpha);
}
`

/* ------------------------------- motes ------------------------------- */

const MOTE_VERT = `${HEADER}
${NOISE}
layout(location = 0) in vec4 a_seed;
uniform mat4 u_viewProj;
uniform vec3 u_camPos;
uniform vec3 u_boxCenter;
uniform float u_box;
uniform float u_t;
uniform float u_px;        // pixels per world unit at distance 1
uniform float u_beat;
uniform float u_pulse;
out float v_glow;
out float v_seed;
void main() {
  vec3 p = a_seed.xyz * u_box;
  // slow wander, each on its own lazy loop
  float s = a_seed.w * 61.0;
  p += vec3(sin(u_t * 0.21 + s), sin(u_t * 0.17 + s * 1.7) * 0.35, cos(u_t * 0.19 + s * 2.3)) * 0.22;
  p = p + u_box * floor((u_boxCenter - p) / u_box + 0.5);
  p.y = 0.05 + fract(a_seed.y * 3.7 + 0.31) * 0.62 + sin(u_t * 0.3 + s) * 0.03;
  // each one glows and fades on its own slow count; a beat lights half of them at once
  float blink = smoothstep(0.3, 1.0, sin(u_t * (0.6 + fract(s) * 0.9) + s * 4.0));
  v_glow = blink * (0.7 + 0.3 * u_pulse) + u_beat * 0.7 * step(0.5, fract(s * 3.3));
  v_seed = a_seed.w;
  vec4 clip = u_viewProj * vec4(p, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp(u_px * 0.028 / max(clip.w, 0.05), 1.5, 26.0) * (0.7 + 0.5 * v_glow);
}
`

const MOTE_FRAG = `${HEADER}
uniform vec3 u_moteCol;
uniform float u_moteAmt;
in float v_glow;
in float v_seed;
out vec4 o_col;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  float core = 1.0 - smoothstep(0.0, 0.34, r);
  float halo = pow(max(1.0 - r, 0.0), 2.4);
  float a = (core + halo * 0.6) * v_glow * u_moteAmt;
  o_col = vec4(u_moteCol * a, a);
}
`

export function buildShaders(look: WorldLook): ShaderSet {
  const shading = SHADING[look]
  return {
    terrainVert: TERRAIN_VERT,
    terrainFrag: terrainFrag(shading),
    terrainDepthFrag: TERRAIN_DEPTH_FRAG,
    skyVert: SKY_VERT,
    skyFrag: skyFrag(shading),
    treeVert: TREE_VERT,
    treeFrag: treeFrag(shading),
    moteVert: MOTE_VERT,
    moteFrag: MOTE_FRAG,
  }
}

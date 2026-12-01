import { HEADER, MOOD, NOISE, TERRAIN } from './glsl-common'

/*
  The world's four passes. Looking straight down, the terrain pass is the
  old topo sheet almost stroke for stroke; as the camera tilts (u_drama)
  the same sheet takes light, haze, water and trees and becomes a place.
*/

/* ------------------------------ terrain ------------------------------ */

export const TERRAIN_VERT = `${HEADER}
${NOISE}
${TERRAIN}
layout(location = 0) in vec2 a_pos;
uniform vec2 u_origin;
uniform mat4 u_viewProj;
out vec3 v_wp;
// the depth pre-pass and the colour pass must land on exactly the same depths
invariant gl_Position;
void main() {
  vec2 xz = a_pos + u_origin;
  float g = heightGeo(vec2(xz.x, -xz.y));
  vec3 wp = vec3(xz.x, landY(g), xz.y);
  v_wp = wp;
  gl_Position = u_viewProj * vec4(wp, 1.0);
}
`

/** Depth pre-pass: the same vertices, nothing to shade. */
export const TERRAIN_DEPTH_FRAG = `${HEADER}
in vec3 v_wp;
void main() {}
`

export const TERRAIN_FRAG = `${HEADER}
${NOISE}
${TERRAIN}
${MOOD}
in vec3 v_wp;
out vec4 o_col;

void main() {
  vec2 q = vec2(v_wp.x, -v_wp.z);
  vec2 hh = heights(q);
  float g = hh.x;
  float wet = step(g, WL);
  // contour height: full detail inland, easing onto the smooth shoreline
  float h = mix(g, hh.y, smoothstep(0.0, 0.07, g - WL));

  // gradients across the ground, recovered from screen derivatives:
  // the detailed one shades the flat sheet, the smooth one lights the land
  vec2 dqx = dFdx(q);
  vec2 dqy = dFdy(q);
  float det = dqx.x * dqy.y - dqx.y * dqy.x;
  float idet = abs(det) > 1e-14 ? 1.0 / det : 0.0;
  vec2 dh = vec2(dFdx(h), dFdy(h));
  vec2 dg = vec2(dFdx(g), dFdy(g));
  vec2 grad = vec2(dqy.y * dh.x - dqx.y * dh.y, dqx.x * dh.y - dqy.x * dh.x) * idet;
  vec2 gradG = vec2(dqy.y * dg.x - dqx.y * dg.y, dqx.x * dg.y - dqy.x * dg.x) * idet;
  grad *= min(1.0, 3.0 / max(length(grad), 1e-4));
  gradG *= min(1.0, 3.0 / max(length(gradG), 1e-4));

  vec3 toEye = u_camPos - v_wp;
  float dist = length(toEye);
  vec3 V = toEye / max(dist, 1e-4);

  // ---- the flat sheet: valleys a touch deeper, ridges a touch mossier ----
  vec3 col = mix(vec3(0.034, 0.098, 0.068), vec3(0.070, 0.150, 0.108), smoothstep(0.25, 0.8, h));
  float sheetShade = dot(normalize(vec3(-grad * 1.26, 1.0)), normalize(vec3(-0.6, 0.7, 0.6)));
  col *= 0.86 + 0.22 * sheetShade;

  // woodland tint, as on a survey sheet
  float grove = groveField(q, g);
  float wood = smoothstep(0.0, 0.22, grove) * (1.0 - wet);
  col *= 1.0 - 0.13 * wood;

  // ---- the landscape: quiet side-light, and a rim where a ridge turns away ----
  vec3 n = normalize(vec3(-VS * gradG.x, 1.0, VS * gradG.y));
  float lit = dot(n, u_sunDir);
  float l = smoothstep(-0.25, 0.7, lit);
  float crest = smoothstep(0.4, 0.7, g);
  vec3 scape = mix(u_shade, u_lit, l * (0.7 + 0.3 * crest));
  float graze = 1.0 - max(dot(n, V), 0.0);
  float rim = smoothstep(0.72, 0.98, graze) * smoothstep(-0.3, 0.3, lit);
  scape = mix(scape, mix(u_lit, u_sunCol, 0.45), rim * 0.5);
  scape = mix(scape, u_shade * 0.7, wood * 0.6);
  col = mix(col, scape, u_drama);

  // ---- contour lines ----
  float v = h * N_CONTOUR;
  float fw = max(fwidth(v), 1e-4);
  float cd = abs(fract(v + 0.5) - 0.5);
  float isIndex = step(mod(floor(v + 0.5), 5.0), 0.5);
  float minor = 1.0 - smoothstep(fw * 0.5, fw * 1.3, cd);
  float major = 1.0 - smoothstep(fw * 0.9, fw * 2.1, cd);
  float resolved = 1.0 - smoothstep(0.4, 1.0, fw);
  float lineA = mix(minor * 0.12, major * 0.24, isIndex) * (1.0 - wet) * resolved;
  vec3 lineCol = mix(u_line, mix(u_line, GOLD, 0.35), isIndex);
  float far = mix(1.0, exp(-dist * mix(0.2, 0.085, isIndex)), u_drama);
  float catchLight = (1.0 + u_drama * (1.1 + 1.4 * l)) * far;
  float throb = 1.0 + u_pulse * 0.5 + u_beat * isIndex * 0.9;
  col = mix(col, lineCol, clamp(lineA * catchLight * throb, 0.0, 0.62) * u_ink);

  // ---- water ----
  if (wet > 0.5) {
    float depth = WL - g;
    vec3 pool = mix(col, vec3(0.040, 0.105, 0.110), 0.85);
    // landscape: the water mirrors the sky, with a broken column of sun on it
    vec3 R = reflect(-V, vec3(0.0, 1.0, 0.0));
    vec3 mirror = mix(horizonColor(R), u_zenith, pow(clamp(R.y, 0.0, 1.0), 0.6)) * 0.9 + vec3(0.004, 0.02, 0.02);
    vec2 sxz = normalize(u_sunDir.xz + vec2(1e-5));
    vec2 rxz = normalize(R.xz + vec2(1e-5));
    float azd = 1.0 - dot(rxz, sxz);
    float column = exp(-azd * 70.0) * exp(-max(R.y - u_sunDir.y, 0.0) * 2.6);
    vec2 along = vec2(dot(v_wp.xz, sxz), dot(v_wp.xz, vec2(-sxz.y, sxz.x)));
    float dash = smoothstep(0.5, 0.56, noise(vec2(along.y * 7.0, along.x * 46.0 - u_t * 0.5)));
    mirror = mix(mirror, u_sunCol, column * dash * 0.85 * step(0.0, u_sunDir.y));
    // faint ripple rules across the mirror
    float rule = smoothstep(0.8, 0.86, noise(vec2(along.y * 3.0, along.x * 38.0 + u_t * 0.12)));
    mirror *= 1.0 + rule * 0.22;
    col = mix(pool, mirror, u_drama);

    // engraved water-lining that widens off shore, and the shoreline itself
    float wl = sqrt(max(depth, 0.0)) * 38.0;
    float wfw = max(fwidth(wl), 1e-4);
    float wd = abs(fract(wl + 0.5) - 0.5);
    float wline = (1.0 - smoothstep(wfw * 0.5, wfw * 1.3, wd)) * smoothstep(0.03, 0.002, depth);
    wline *= 1.0 - smoothstep(0.4, 1.0, wfw);
    col = mix(col, vec3(0.45, 0.62, 0.60), wline * (0.14 + 0.2 * u_drama) * u_ink);
  }
  float sfw = max(fwidth(g), 1e-5);
  float shore = 1.0 - smoothstep(sfw * 0.6, sfw * 1.6, abs(g - WL));
  col = mix(col, mix(vec3(0.55, 0.66, 0.60), u_line, u_drama * 0.6), shore * (0.25 + 0.3 * u_drama) * u_ink);

  // ---- survey crosses on a graticule (map furniture only) ----
  vec2 gq = q * 1.25;
  vec2 gcell = fract(gq) - 0.5;
  vec2 gfw = fwidth(gq);
  float arm = 0.035;
  float crossH = (1.0 - smoothstep(gfw.y * 0.5, gfw.y * 1.2, abs(gcell.y))) * step(abs(gcell.x), arm);
  float crossV = (1.0 - smoothstep(gfw.x * 0.5, gfw.x * 1.2, abs(gcell.x))) * step(abs(gcell.y), arm);
  col = mix(col, SAND, max(crossH, crossV) * 0.16 * u_ink * (1.0 - u_drama));

  // ---- haze and valley mist ----
  col = atmosphere(col, v_wp, toEye, dist);

  o_col = vec4(finish(col), 1.0);
}
`

/* -------------------------------- sky -------------------------------- */

export const SKY_VERT = `${HEADER}
layout(location = 0) in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.9999, 1.0); }
`

export const SKY_FRAG = `${HEADER}
${NOISE}
${MOOD}
uniform vec3 u_camR;
uniform vec3 u_camU;
uniform vec3 u_camF;
uniform float u_tanHalf;
uniform float u_aspect;
uniform float u_moonPhase;
out vec4 o_col;

const float TAU = 6.2831853;

void main() {
  vec2 ndc = gl_FragCoord.xy / u_res * 2.0 - 1.0;
  vec3 dir = normalize(u_camF + u_camR * (ndc.x * u_tanHalf * u_aspect) + u_camU * (ndc.y * u_tanHalf));
  float el = dir.y;
  vec3 hc = horizonColor(dir);

  // a split-fountain blend: stepped bands with grainy edges
  float tb = pow(clamp(el / 0.85, 0.0, 1.0), 0.5);
  float bands = 9.0;
  float grain = hash12(gl_FragCoord.xy * 0.71) - 0.5;
  float x = tb * bands;
  float tq = (floor(x) + smoothstep(0.3, 0.7, fract(x) + grain * 0.45)) / bands;
  vec3 col = mix(hc, u_zenith, mix(tb, tq, 0.8));

  // woodcut clouds: rows of fine horizontal strokes, low in the sky
  float az = atan(dir.x, -dir.z);
  float row = el * 92.0;
  float rid = floor(row);
  float rfr = abs(fract(row) - 0.5);
  float rpx = fwidth(row);
  float len = noise(vec2(az * 1.6 + rid * 3.71 + u_t * 0.003 * (1.0 + hash11(rid) * 2.0), rid * 0.37));
  float bank = smoothstep(0.5, 0.74, noise(vec2(az * 0.9 + 2.0, el * 9.0)));
  float stroke = (1.0 - smoothstep(0.12, 0.12 + rpx, rfr)) * smoothstep(0.56, 0.64, len) * bank * step(0.45, hash11(rid + 13.0));
  stroke *= smoothstep(0.02, 0.06, el) * (1.0 - smoothstep(0.26, 0.5, el));
  col = mix(col, mix(hc, u_glow, 0.6) * 1.2 + 0.02, stroke * 0.42);

  // ---- stars ----
  vec2 sp = vec2(az, asin(clamp(el, -1.0, 1.0))) * 64.0;
  float spx = fwidth(sp.y);
  {
    vec2 id = floor(sp);
    vec2 f = fract(sp) - 0.5;
    vec2 h2 = hash22(id);
    float pick = hash12(id + 7.7);
    float big = pow(hash12(id + 3.1), 9.0);
    float size = mix(0.035, 0.12, big);
    vec2 d = f - (h2 - 0.5) * 0.7;
    float core = 1.0 - smoothstep(size - spx, size + spx, length(d));
    // the brightest few get the four-point sparkle of an old star chart
    float spike = (1.0 - smoothstep(0.0, 0.012 + spx * 0.7, min(abs(d.x), abs(d.y)))) * (1.0 - smoothstep(0.0, size * 3.4, length(d)));
    float tw = 0.7 + 0.3 * sin(u_t * (1.2 + 2.8 * h2.x) + h2.y * TAU);
    float star = step(0.6, pick) * max(core, spike * step(0.55, big)) * tw;
    col = mix(col, CREAM, star * u_stars * smoothstep(0.0, 0.1, el) * 0.9);
  }

  // ---- sun / moon ----
  float ca = clamp(dot(dir, u_sunDir), -1.0, 1.0);
  float ang = acos(ca);
  float r = ang / u_sunSize;
  vec3 sx = normalize(cross(u_sunDir, vec3(0.0, 1.0, 0.0)));
  vec3 sy = cross(sx, u_sunDir);
  vec2 sp2 = vec2(dot(dir, sx), dot(dir, sy)) / sin(u_sunSize);
  float a = atan(sp2.y, sp2.x);
  float aa = fwidth(r) * 1.2;

  // glow soaking into the sky around it
  col = mix(col, u_glow, exp(-r * 0.55) * 0.42 * (1.0 - u_moon * 0.6));

  // engraved sunburst: long and short rays, turning very slowly
  float day = 1.0 - u_moon;
  float seg = fract(a / TAU * 24.0 + u_t * 0.006);
  float longRay = step(0.5, fract(a / TAU * 12.0 + u_t * 0.003 + 0.25));
  float reach = mix(2.3, 3.6, longRay);
  float taper = clamp(1.0 - (r - 1.22) / (reach - 1.22), 0.0, 1.0);
  float rayW = 0.2 * taper;
  float sfw = fwidth(a / TAU * 24.0);
  float ray = (1.0 - smoothstep(rayW - sfw, rayW + sfw, abs(seg - 0.5))) * step(1.22, r) * step(r, reach);
  col = mix(col, u_sunCol, ray * 0.34 * day);
  // a thin halo ring
  float halo = 1.0 - smoothstep(0.0, aa * 1.5, abs(r - 1.12));
  col = mix(col, u_sunCol, halo * 0.5 * day);
  float moonHalo = 1.0 - smoothstep(0.0, aa * 1.2, abs(r - 2.6));
  col = mix(col, CREAM, moonHalo * 0.16 * u_moon);

  // the disc: by day a cross-section of a tree, by night tonight's moon
  float disc = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
  float wob = 0.04 * noise(vec2(cos(a), sin(a)) * 1.7 + r * 2.2 + 1.7) + 0.02 * sin(a * 3.0 + 0.6);
  float ringv = (r + wob) * 10.0;
  float rfw = fwidth(ringv);
  float rings = 1.0 - smoothstep(0.07, 0.07 + rfw * 1.5, abs(fract(ringv) - 0.5));
  vec3 sunFace = mix(u_sunCol, u_sunCol * vec3(0.72, 0.42, 0.36), rings * 0.62 * day);
  // moon phase: terminator is an ellipse across the disc
  float limb = sqrt(max(1.0 - sp2.y * sp2.y, 0.0));
  float ph = u_moonPhase;
  float xt = cos(TAU * ph) * limb;
  float sunlit = ph < 0.5 ? smoothstep(xt - 0.04, xt + 0.04, sp2.x) : 1.0 - smoothstep(-xt - 0.04, -xt + 0.04, sp2.x);
  float maria = smoothstep(0.5, 0.75, noise(sp2 * 2.6 + 4.0));
  vec3 moonFace = mix(col * 1.35 + 0.012, CREAM * (0.93 - 0.14 * maria), sunlit);
  col = mix(col, mix(sunFace, moonFace, u_moon), disc);

  // below the horizon there is only haze
  col = mix(hc, col, smoothstep(-0.02, 0.012, el));

  o_col = vec4(finish(col), 1.0);
}
`

/* ------------------------------- trees ------------------------------- */

export const TREE_VERT = `${HEADER}
${NOISE}
${TERRAIN}
layout(location = 0) in vec2 a_corner;   // x: −1…1 across, y: 0…1 up
layout(location = 1) in vec2 a_base;     // position inside the repeating tile
layout(location = 2) in vec4 a_rnd;
uniform mat4 u_viewProj;
uniform vec3 u_camR;
uniform vec2 u_tileCenter;
uniform float u_tile;
uniform float u_treeScale;
uniform float u_grow;
uniform float u_t;
out vec2 v_uv;
out vec4 v_rnd;
out vec3 v_wp;
void main() {
  vec2 xz = a_base + u_tile * floor((u_tileCenter - a_base) / u_tile + 0.5);
  vec2 q = vec2(xz.x, -xz.y);
  float g = heightGeo(q);
  float grove = groveField(q, g);
  if (grove < a_rnd.y * 0.55 || u_grow < 0.003) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float core = smoothstep(0.0, 0.6, grove);
  float ht = u_treeScale * mix(0.5, 1.3, a_rnd.x * a_rnd.x) * (0.7 + 0.45 * core) * u_grow;
  float halfW = ht * 0.125;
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

export const TREE_FRAG = `${HEADER}
${NOISE}
${MOOD}
uniform vec3 u_camR;
in vec2 v_uv;
in vec4 v_rnd;
in vec3 v_wp;
out vec4 o_col;

// A coast redwood as a woodcut: a long bare trunk, flared at the foot, and
// a narrow crown built from separate drooping boughs (thick at the trunk,
// pointed at the tip, ragged underneath) with sky showing between them.
// Returns how far inside the silhouette we are (> 0 inside); along is
// 0 at the trunk … 1 at a bough tip, over is +1 on a bough's upper edge.
float redwood(vec2 p, vec4 rnd, out float along, out float over, out float crownT) {
  float y = p.y;
  float x = p.x - (rnd.x - 0.5) * 0.14 * y * y - 0.025 * sin(y * 8.0 + rnd.y * 20.0) * y;
  float ax = abs(x);
  float side = step(0.0, x);
  float tw = mix(0.13, 0.012, smoothstep(0.0, 1.0, y)) + 0.11 * exp(-y * 30.0);
  float d = tw - ax;
  along = 0.0;
  over = 0.0;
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
    }
  }
  return d;
}

void main() {
  float along;
  float over;
  float crownT;
  float inside = redwood(v_uv, v_rnd, along, over, crownT);
  float aa = fwidth(inside) * 0.9 + 1e-4;
  float alpha = smoothstep(-aa, aa, inside);
  if (alpha < 0.04) discard;

  vec3 toEye = u_camPos - v_wp;
  float dist = length(toEye);

  // which side the light is on, as seen from here
  float sunSide = dot(u_camR, u_sunDir);
  float facing = v_uv.x * sign(sunSide + 1e-4);
  float litAmt = smoothstep(-0.35, 0.5, facing) * (0.4 + 0.6 * abs(sunSide));

  vec3 dark = u_shade * 0.6;
  vec3 lite = mix(u_shade, u_lit, 0.8);
  vec3 col = dark;
  // each bough carries a cut highlight along its upper edge, on the lit side
  float cap = smoothstep(0.15, 0.55, over) * smoothstep(0.02, 0.2, along) * step(0.0, crownT);
  col = mix(col, lite, cap * (0.25 + 0.75 * litAmt));
  // bark: one lit edge and a few long gouges up the trunk
  float trunkZone = (1.0 - smoothstep(0.0, 0.03, along)) * (1.0 - smoothstep(0.02, 0.12, crownT) * 0.6);
  float gouge = step(0.62, fract(v_uv.x * 9.0 + v_rnd.y * 3.0 + sin(v_uv.y * 30.0) * 0.08));
  col = mix(col, lite, trunkZone * smoothstep(-0.02, 0.05, facing) * (0.45 + 0.4 * gouge) * (0.3 + 0.7 * litAmt));
  // a rim of low sun along the lit silhouette
  float rim = (1.0 - smoothstep(0.0, 0.09, inside)) * smoothstep(0.1, 0.6, litAmt);
  col = mix(col, u_sunCol, rim * 0.5);

  col = atmosphere(col, v_wp, toEye, dist);
  o_col = vec4(finish(col), alpha);
}
`

/* ------------------------------- motes ------------------------------- */

export const MOTE_VERT = `${HEADER}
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

export const MOTE_FRAG = `${HEADER}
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

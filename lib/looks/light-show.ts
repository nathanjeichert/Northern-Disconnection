/*
  Light Show — a full-screen "liquid light show" backdrop.

  Coloured oil and dye in a clock-glass dish on an overhead projector, thrown
  on a dark hall wall: big soft amoeboid cells with bright refractive rims,
  smaller cells floating inside them, slowly merging, splitting and drifting.
  One fragment pass, no textures, no loops: 8 value-noise evaluations per
  pixel (two of them 3D, for the slow fold of the liquid).

  Uniforms
    u_res      render size in pixels
    u_t        seconds; the dish "breathes" about every 26 s
    u_scroll   page scroll in viewport heights; the liquid drifts up 0.3x
    u_intro    0 -> 1 after load: plain pine, then the first drops bloom
               out from the centre; 1 is the normal rest image
    u_open     0 calm backdrop behind text, 1 showtime (brighter, richer)
    u_page     current page index (dyes: 0 home, 1 about, 2 shows,
               3 music, 4 press, 5 lost)
    u_next     page being navigated to
    u_trans    0 -> 1 page wipe: a drop of the next page's dye lands at
               u_click and its rim sweeps over the screen by ~0.85;
               (page A, next B, trans 1) renders exactly as (B, B, 0)
    u_click    where the visitor clicked, 0..1 with y up
    u_pointer  pointer, 0..1 with y up (0.5, 0.5 when none): a soft lens
    u_pulse    music level 0..1: the cells breathe and brighten
    u_beat     decaying kick-drum impulse: flashes the rims
*/
export const LIGHT_SHOW_FRAG = `#version 300 es
precision highp float;
uniform vec2 u_res;
uniform float u_t;
uniform float u_scroll;
uniform float u_intro;
uniform float u_open;
uniform float u_trans;
uniform float u_page;
uniform float u_next;
uniform vec2 u_pointer;
uniform vec2 u_click;
uniform float u_pulse;
uniform float u_beat;
out vec4 o_col;

const vec3 PINE = vec3(0.047, 0.137, 0.094);
const vec3 MOSS = vec3(0.114, 0.251, 0.188);
const vec3 FOREST = vec3(0.208, 0.369, 0.231);
const vec3 SAGE = vec3(0.490, 0.518, 0.443);
const vec3 BURG = vec3(0.478, 0.133, 0.188);
const vec3 TAN = vec3(0.843, 0.706, 0.541);
const vec3 GOLD = vec3(0.914, 0.725, 0.286);
const vec3 CREAM = vec3(0.969, 0.949, 0.898);
const vec3 EMBER = vec3(0.784, 0.392, 0.165);
const vec3 TEAL = vec3(0.071, 0.251, 0.247);

/* integer hashes: exact for any coordinate, so u_t can run for hours */
uint hu(uint x) {
  x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16;
  return x;
}
float h2(ivec2 c) { return float(hu(uint(c.x) * 1597334677u ^ hu(uint(c.y) + 0x9e3779b9u))) / 4294967295.0; }
float h3(ivec3 c) { return float(hu(uint(c.x) * 1597334677u ^ hu(uint(c.y) * 3812015801u ^ hu(uint(c.z) + 0x9e3779b9u)))) / 4294967295.0; }

/* value noise, quintic fade, 0..1 */
float vn2(vec2 p) {
  vec2 i = floor(p), f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 c = ivec2(i);
  float a = h2(c), b = h2(c + ivec2(1, 0)), d = h2(c + ivec2(0, 1)), e = h2(c + ivec2(1, 1));
  return mix(mix(a, b, u.x), mix(d, e, u.x), u.y);
}
float vn3(vec3 p) {
  vec3 i = floor(p), f = p - i;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec3 c = ivec3(i);
  float a = mix(h3(c), h3(c + ivec3(1, 0, 0)), u.x);
  float b = mix(h3(c + ivec3(0, 1, 0)), h3(c + ivec3(1, 1, 0)), u.x);
  float d = mix(h3(c + ivec3(0, 0, 1)), h3(c + ivec3(1, 0, 1)), u.x);
  float e = mix(h3(c + ivec3(0, 1, 1)), h3(c + ivec3(1, 1, 1)), u.x);
  return mix(mix(a, b, u.y), mix(d, e, u.y), u.z);
}

/* page dyes: a, b = the two washes, c = what shows through the oil cells,
   r = rim light, g = the wall, k = (rim strength, cream sparks, dye strength) */
struct Pal { vec3 a; vec3 b; vec3 c; vec3 r; vec3 g; vec3 k; };
Pal pal(float fi) {
  int i = int(clamp(floor(fi + 0.5), 0.0, 5.0));
  if (i == 1) return Pal(SAGE * 0.85, MOSS * 1.4, mix(TAN, SAGE, 0.35), mix(TAN, CREAM, 0.5), PINE * 0.74, vec3(0.8, 0.0, 0.85));
  if (i == 2) return Pal(TEAL * 1.6, MOSS * 1.4, mix(FOREST, TEAL, 0.4) * 1.3, CREAM, PINE * 0.6, vec3(0.7, 1.0, 1.15));
  if (i == 3) return Pal(BURG * 1.1, EMBER, GOLD, mix(GOLD, CREAM, 0.3), PINE * 0.62, vec3(1.0, 0.0, 1.0));
  if (i == 4) return Pal(FOREST * 1.15, GOLD * 0.8, mix(GOLD, TAN, 0.4), mix(GOLD, CREAM, 0.35), PINE * 0.7, vec3(0.9, 0.0, 0.9));
  if (i == 5) return Pal(MOSS, PINE * 1.25, MOSS * 1.2, CREAM, PINE * 0.72, vec3(0.4, 0.0, 0.5));
  return Pal(BURG * 1.1, mix(GOLD, EMBER, 0.2) * 0.9, mix(GOLD, EMBER, 0.35), mix(GOLD, CREAM, 0.3), PINE * 0.68, vec3(1.0, 0.0, 1.0));
}

/* dim dye goes deeper and warmer, the way thin colour looks on a dark wall */
vec3 dyeLight(vec3 c, float a) { return pow(c, vec3(1.0 + 0.9 * (1.0 - clamp(a, 0.0, 1.0)))) * a; }

/* signed distance (in screen heights) to a level set, from screen derivatives */
float levelDist(float f, float th) {
  float g = length(vec2(dFdx(f), dFdy(f))) * u_res.y;
  return (f - th) / max(g, 1e-3);
}

/* thin line just inside a cell edge */
float rimLine(float s, float w) { float x = (s - w) / w; return exp(-x * x); }

void main() {
  vec2 fc = gl_FragCoord.xy;
  vec2 p = (fc - 0.5 * u_res) / u_res.y;
  float t = u_t;
  float px = 1.0 / u_res.y;
  float open = clamp(u_open, 0.0, 1.0);
  float pulse = clamp(u_pulse, 0.0, 1.0);
  float beat = clamp(u_beat, 0.0, 1.0);

  /* breath: one slow swell about every 26 s, with a slower overlay */
  float br = sin(mod(t, 26.0) * 0.241661) * 0.65 + sin(mod(t, 71.0) * 0.088496) * 0.35;

  /* pointer lens: pressing on the dish */
  vec2 pp = (u_pointer - 0.5) * u_res / u_res.y;
  vec2 dq = p - pp;
  float lens = exp(-dot(dq, dq) / 0.0144);
  vec2 q = p - dq * lens * 0.5;

  /* music: the cells breathe with the level */
  q *= 1.0 - 0.06 * pulse;

  /* into the dish: scroll drift and a very slow turn of the glass */
  q.y -= u_scroll * 0.3;
  float ang = mod(t, 1200.0) * 0.0052360;
  q = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * q;
  vec2 w = q * 1.7 + vec2(11.3, 4.7);

  /* domain warp: the liquid slowly folding on itself (2 noise) */
  float T = t * 0.028;
  vec2 warp = vec2(vn3(vec3(w * 0.5, T)), vn3(vec3(w * 0.5 + 7.31, T + 13.7))) - 0.5;
  vec2 w2 = w + warp * 1.25;

  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  vec2 dA = vec2(0.010, 0.006) * t;
  vec2 dB = vec2(-0.008, 0.011) * t;

  /* dye washes: soft, no edges (2 noise) */
  float W = vn2(rot * w2 * 0.7 + dB + 17.0);
  float D = vn2(rot * rot * w2 * 1.15 - dA + 9.4);

  /* the intro bloom and the page wipe share one wobble (1 noise) */
  float wob = vn2(mat2(0.8, 0.6, -0.6, 0.8) * p * 2.4 + vec2(0.0, mod(t, 400.0) * 0.05)) - 0.5;
  vec2 hr = vec2(0.5 * u_res.x / u_res.y, 0.5);

  /* intro: the first drops hit the middle of the dish and the dye spreads;
     cells grow out of nothing as the threshold relaxes behind the front */
  float intro = clamp(u_intro, 0.0, 1.0);
  float ie = intro;
  float iR = ie * (length(hr) * 1.2 + 0.42) - 0.1;
  float iD = length(p * vec2(1.0, 1.15)) + wob * 0.24 * smoothstep(0.0, 0.3, iR);
  float spread = smoothstep(iR - 0.3, iR + 0.04, iD) * (1.0 - smoothstep(0.82, 1.0, intro));
  float bloom = smoothstep(0.05, 0.35, intro) * (1.0 - smoothstep(0.55, 1.0, intro));
  float iGlow = exp(-pow((iD - iR + 0.1) / 0.12, 2.0)) * (1.0 - smoothstep(0.5, 1.0, intro)) * step(0.001, intro);

  /* oil cells and the cells inside them (3 noise) */
  float O1 = 0.62 * vn2(w2 * 1.25 + dA) + 0.22 * W + 0.16 * vn2(rot * w2 * 3.7 - dB * 1.3 + 51.0);
  float O2 = vn2(rot * w2 * 2.6 + dA * 1.6 + 31.0);
  float O1i = O1 + 0.45 * (O2 - 0.5);
  float th1 = 0.54 - 0.02 * br - 0.035 * pulse;
  float thI = th1 + 0.075 + 0.01 * br;
  float fresh = (1.0 - spread) * (1.0 - smoothstep(0.1, 0.75, intro)) * (1.0 - step(1.0, intro));
  th1 += spread * 0.45 - fresh * (0.04 + 0.16 * smoothstep(iR * 0.8, 0.0, iD));
  thI += spread * 0.45;
  float s1 = levelDist(O1, th1);
  float sI = levelDist(O1i, thI);

  /* loose droplets of clear oil: one round drop per cell of a jittered
     lattice laid on the warped liquid, so they wobble and drift with it */
  vec2 dg = rot * (w + warp * 0.7) * 3.4 + dB * 2.0;
  float gS = 0.5 * (length(dFdx(dg)) + length(dFdy(dg))) * u_res.y;
  vec2 dc = floor(dg);
  ivec2 di3 = ivec2(dc);
  float hA = h2(di3 + ivec2(401, 977));
  float hB = h2(di3 + ivec2(1733, 59));
  float hC = h2(di3 + ivec2(83, 2311));
  vec2 jit = (vec2(hA, hB) - 0.5) * 0.36;
  float rad = (0.11 + 0.19 * hC * hC) * (0.88 + 0.12 * sin(mod(t * 0.21 + hA * 30.0, 6.2831853))) * (1.0 + 0.12 * pulse);
  float dropA = smoothstep(0.4, 0.7, D) * (1.0 - spread);
  float s3 = (rad - length(dg - dc - 0.5 - jit)) / max(gS, 1e-3);
  s3 = mix(-1.0, s3, step(0.62, hB * 0.6 + hC * 0.5));

  /* page wipe: a fresh drop of the next page's dye lands at the click and
     its meniscus sweeps outward, past the farthest corner by trans 0.85 */
  float tr = clamp(u_trans, 0.0, 1.0);
  float live = step(0.0005, tr) * (1.0 - smoothstep(0.85, 1.0, tr));
  vec2 cp = (u_click - 0.5) * u_res / u_res.y;
  float far = length(abs(cp) + hr) + 0.16;
  float wx = clamp(tr / 0.85, 0.0, 1.0);
  float wR = wx * (1.6 - 0.6 * wx) * far;
  float wD = length(p - cp) + wob * 0.26 * smoothstep(0.0, 0.35, wR);
  float wM = smoothstep(wR + 1.5 * px, wR - 1.5 * px, wD) * step(0.0005, tr);
  wM = mix(wM, 1.0, step(1.0, tr));
  float wW = 0.0045 * (1.0 + 0.8 * wob);
  float wRim = exp(-pow((wD - wR + wW) / wW, 2.0)) * live;
  float wFresh = exp(-max(wR - wD, 0.0) / 0.22) * wM * live;
  float wShadow = exp(-pow((wD - wR - 0.01) / 0.01, 2.0)) * live;

  /* palette for this pixel: behind the front, the next page */
  Pal P0 = pal(u_page);
  Pal P1 = pal(u_next);
  Pal P;
  P.a = mix(P0.a, P1.a, wM);
  P.b = mix(P0.b, P1.b, wM);
  P.c = mix(P0.c, P1.c, wM);
  P.r = mix(P0.r, P1.r, wM);
  P.g = mix(P0.g, P1.g, wM);
  P.k = mix(P0.k, P1.k, wM);

  float aa = 1.3 * px;
  float dyeAmt = P.k.z * mix(0.36, 0.85, open) * (1.0 + 0.3 * pulse) * (0.94 + 0.06 * br);
  dyeAmt *= 1.0 + (0.7 * bloom + 0.9 * wFresh) * (1.0 - open * 0.6);

  /* the wall and the washes of dye across it, mixed as light:
     dye darkens the wall a little and glows with its own colour */
  vec3 ground = mix(P.g * (0.94 + 0.06 * br), PINE, spread);
  vec3 wash = mix(P.a, P.b, smoothstep(0.38, 0.64, W));
  float dens = smoothstep(0.4, 0.82, 0.62 * D + 0.38 * O2) * (1.0 - spread);
  vec3 col = ground * (1.0 - 0.7 * dens) + dyeLight(wash, dens * dyeAmt * 0.8) * 0.7;

  /* big oil cells: the dye is pushed aside, light gathers in a caustic band
     just inside the meniscus, and the colour inside still swirls */
  float in1 = smoothstep(-aa, aa, s1);
  float band1 = exp(-max(s1, 0.0) / 0.035) * smoothstep(0.0, 0.006, s1);
  float swirl = smoothstep(0.2, 0.8, 0.5 * D + 0.5 * O2);
  vec3 inside1 = mix(wash, P.c, 0.35 + 0.3 * swirl);
  vec3 cell1 = ground * 0.5 + dyeLight(inside1, dyeAmt * (0.5 + 0.3 * swirl + 0.35 * band1));
  col = mix(col, cell1, in1);

  /* cells inside the cells: the other dye, with its own caustic band */
  float inI = smoothstep(-aa, aa, sI) * in1;
  float bandI = exp(-max(sI, 0.0) / 0.025) * smoothstep(0.0, 0.005, sI);
  vec3 cI = mix(mix(P.b, P.a, smoothstep(0.38, 0.64, W)), P.c, 0.2);
  col = mix(col, ground * 0.45 + dyeLight(cI, dyeAmt * (0.5 + 0.25 * (1.0 - swirl) + 0.4 * bandI)), inI);

  /* light spilling just outside the bigger cells */
  float halo = exp(-max(-s1, 0.0) / 0.04) * (1.0 - in1);
  col += dyeLight(P.c, dyeAmt * 0.18 * halo);

  /* loose droplets: clear oil, a little lens of light */
  float in3 = smoothstep(-aa, aa, s3) * dropA;
  float dome3 = smoothstep(0.0, 0.025, s3);
  col = mix(col, col * (0.7 + 0.5 * dome3) + P.c * 0.05 * dyeAmt * dome3, in3);

  /* oily meniscus: a dark line hugging each cell from outside */
  float m1 = exp(-pow((s1 + 0.007) / 0.007, 2.0));
  float mI = exp(-pow((sI + 0.004) / 0.004, 2.0)) * in1;
  float m3 = exp(-pow((s3 + 0.003) / 0.003, 2.0)) * dropA;
  col *= 1.0 - 0.45 * clamp(m1 + 0.8 * mI + 0.6 * m3, 0.0, 1.0);

  /* refractive rims: the bright line just inside the edge */
  float rw = 0.0026 + 0.0012 * open;
  float rim = rimLine(s1, rw) + 0.8 * rimLine(sI, rw * 0.85) * in1 + 0.55 * rimLine(s3, rw * 0.6) * dropA;
  float spark = P.k.y * pow(h2(ivec2(fc * 0.34) + ivec2(int(mod(t * 5.0, 997.0)) * 37)), 24.0) * 7.0;
  float rimI = P.k.x * mix(0.2, 0.55, open) * (0.85 + 0.15 * br + 0.35 * pulse + 1.3 * beat + 0.8 * bloom + 1.2 * wFresh);
  col += P.r * rim * rimI * (1.0 + spark);

  /* intro: a soft warm swell riding just behind the spreading dye */
  col += dyeLight(mix(P.c, CREAM, 0.3), 0.3 * iGlow * (1.0 - spread * 0.6));

  /* the wipe's front: a bright wobbling meniscus with a glow behind it */
  col *= 1.0 - 0.4 * wShadow;
  col += dyeLight(mix(GOLD, CREAM, 0.55), 0.75 * wRim);

  /* the pressed glass gathers a touch more light */
  col *= 1.0 + 0.07 * lens;

  /* showtime: a little more contrast and saturation */
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, 1.0 + 0.3 * open);

  /* projector falloff toward the corners */
  vec2 uv = fc / u_res;
  float vig = 0.80 + 0.20 * pow(16.0 * uv.x * uv.y * (1.0 - uv.x) * (1.0 - uv.y), 0.35);
  col *= vig;

  /* film grain, then a +-1.5/255 dither against banding */
  float gr = h2(ivec2(fc) + ivec2(int(mod(t * 24.0, 4096.0)) * 7919, 0)) - 0.5;
  col *= 1.0 + gr * 0.06;
  float di = h2(ivec2(fc) + ivec2(131071, 7)) + h2(ivec2(fc) + ivec2(3, 524287)) - 1.0;
  col += di * (1.5 / 255.0);

  o_col = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`

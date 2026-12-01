import type { LookShading } from './types'

/*
  Parks — the land as a Federal Art Project park poster. No linework at
  all: every surface is one flat ink, cut with a hard edge.

    • light falls in big planes: each hill gets a shadow, a middle tone
      and a highlight, taken from the broad shape of the land only
    • distance is a stack of flat planes stepping toward a blue-grey far
      ink, with flat bands of mist lying in the valleys
    • the sky is cut in horizontal bands under a full-sky sunburst, with
      almond stratus; the sun is a medallion of concentric rings
    • redwoods have brick-red bark with one light and one dark stripe and
      forest-green boughs, lit on the half that faces the sun
    • water is a flat mirror of the sky bands with a ladder of sun on it

  At rest (u_gain 0) the whole print is dimmed toward the mood's rest ink
  so page text reads over it; it comes up to full strength in a vista.
*/

const common = `
// One-pixel-wide soft step at integer crossings of x: flat bands, clean edges.
float bands(float x) {
  float w = fwidth(x) * 0.75 + 1e-4;
  return floor(x) + smoothstep(0.5 - w, 0.5 + w, fract(x));
}

// The sky's inks from horizon to zenith, cut into flat bands whose edges
// wander a little, as if cut by hand. Also what the water mirrors.
vec3 skyBands(float el, float az) {
  float t = pow(clamp(el / 0.92, 0.0, 1.0), 0.6);
  float cut = (noise(vec2(az * 2.1 + 5.0, t * 2.0)) - 0.5) * 0.55;
  float b = clamp(bands(t * 8.0 + cut - 0.5) / 7.0, 0.0, 1.0);
  return b < 0.5 ? mix(u_horizon, u_mid, b * 2.0) : mix(u_mid, u_zenith, b * 2.0 - 1.0);
}

// Receding planes: each step back is a flat tint closer to the far ink,
// then flat bands of mist in the valleys, then the horizon itself.
vec3 atmosphere(vec3 col, vec3 wp, vec3 toEye, float dist) {
  float d = max(dist + (noise(wp.xz * 0.45 + 9.0) - 0.5) * 1.4, 0.0);
  float plane = clamp(bands(pow(d * u_fogDensity * 1.25, 1.3) * 5.0) / 5.0, 0.0, 1.0);
  col = mix(col, u_far, plane * 0.92);
  float m = mistAmount(wp, dist);
  float layer = smoothstep(0.3, 0.33, m) * 0.5 + smoothstep(0.55, 0.58, m) * 0.32;
  col = mix(col, u_mistCol, layer);
  return mix(col, horizonColor(-toEye), smoothstep(0.8, 1.0, hazeAmount(dist)));
}

// Dim toward the rest ink behind text; then uneven ink on toothy paper.
vec3 finish(vec3 col) {
  vec2 fc = gl_FragCoord.xy;
  col = mix(u_rest, col, mix(0.3, 1.0, u_gain));
  float mottle = noise(fc / u_res.y * 6.0 + 3.0) - 0.5;
  col *= 1.0 + 0.05 * mottle + 0.035 * (noise(fc * 0.85) - 0.5);
  return col + (hash12(fc) - 0.5) / 255.0 * 1.5;
}
`

const terrain = `
  // broad light from the big shapes only: a shadow, a middle tone, a highlight
  vec3 nL = normalize(vec3(-VS * gradL.x * 1.5, 1.0, VS * gradL.y * 1.5));
  float lit = dot(nL, u_sunDir);
  float lw = fwidth(lit) * 0.8 + 2e-3;
  float inLight = smoothstep(0.09 - lw, 0.09 + lw, lit);
  float bright = smoothstep(0.415 - lw, 0.415 + lw, lit);
  vec3 col = mix(u_shade, mix(u_shade, u_lit, 0.52), inLight);
  col = mix(col, u_lit, bright);

  // woodland floor: one dark shape under the groves
  float woodMask = smoothstep(0.05, 0.075, grove) * (1.0 - wet);
  col = mix(col, u_shade * 0.74, woodMask * 0.88);

  // a cut-paper edge of light where a sunward ridge turns away from us
  vec3 n = normalize(vec3(-VS * gradG.x, 1.0, VS * gradG.y));
  float graze = 1.0 - max(dot(n, V), 0.0);
  float rim = smoothstep(0.9, 0.93, graze) * inLight;
  col = mix(col, mix(u_lit, u_glow, 0.6), rim * 0.85);

  if (wet > 0.5) {
    // the water is a flat mirror of the sky's bands
    vec3 R = reflect(-V, vec3(0.0, 1.0, 0.0));
    vec3 mirror = mix(skyBands(max(R.y, 0.0) * 0.75, atan(R.x, -R.z)), u_shade, 0.3);
    // the sun lies on it as a ladder of flat bars
    vec2 sxz = normalize(u_sunDir.xz + vec2(1e-5));
    vec2 rxz = normalize(R.xz + vec2(1e-5));
    float azd = 1.0 - dot(rxz, sxz);
    float column = exp(-azd * 55.0) * exp(-max(R.y - u_sunDir.y, 0.0) * 2.2);
    vec2 along = vec2(dot(v_wp.xz, sxz), dot(v_wp.xz, vec2(-sxz.y, sxz.x)));
    float bars = noise(vec2(along.y * 5.0, along.x * 30.0 - u_t * 0.4));
    float bw = fwidth(bars) + 0.01;
    float bar = smoothstep(0.5 - bw, 0.5 + bw, bars) * smoothstep(0.22, 0.36, column);
    mirror = mix(mirror, u_sunCol, bar * step(0.0, u_sunDir.y));
    // and a few flat ripples elsewhere
    float rip = noise(vec2(along.y * 2.2, along.x * 26.0 + u_t * 0.1));
    float rw = fwidth(rip) + 0.01;
    mirror = mix(mirror, mirror * 1.16 + 0.02, smoothstep(0.72 - rw, 0.72 + rw, rip) * 0.8);
    col = mirror;
  }
  // the shoreline is a thin light line
  float sfw = max(fwidth(g), 1e-5);
  float shore = 1.0 - smoothstep(sfw * 0.9, sfw * 2.2, abs(g - WL));
  col = mix(col, u_glow, shore * 0.75);

  col = atmosphere(col, v_wp, toEye, dist);
`

const sky = `
  vec3 col = skyBands(el, az);
  float day = 1.0 - u_moon;

  // the whole sky is a sunburst: alternate wedges a shade lighter
  float wedge = sin(a * 16.0 + u_t * 0.012);
  float ww = fwidth(wedge) * 0.8 + 1e-3;
  float burst = smoothstep(-ww, ww, wedge) * step(1.3, r) * exp(-max(r - 1.3, 0.0) * 0.04);
  col = mix(col, mix(col, u_glow, 0.3), burst * day);

  // almond stratus: lit on top, shaded underneath
  float row = el * 44.0 + 0.6 * sin(az * 3.0);
  float rid = floor(row);
  float rfr = abs(fract(row) - 0.5);
  float len = noise(vec2(az * 1.3 + rid * 3.71 + u_t * 0.004 * (1.0 + hash11(rid) * 2.0), rid * 0.37));
  float bank = smoothstep(0.5, 0.7, noise(vec2(az * 0.8 + 2.0, el * 7.0)));
  float thick = 0.46 * smoothstep(0.55, 0.74, len) * bank * step(0.5, hash11(rid + 13.0));
  float cw = fwidth(row) * 0.8 + 2e-3;
  float cloud = smoothstep(thick + cw, thick - cw, rfr) * step(0.002, thick);
  cloud *= smoothstep(0.03, 0.07, el) * (1.0 - smoothstep(0.32, 0.5, el));
  float belly = 1.0 - smoothstep(0.4, 0.46, fract(row));
  vec3 cloudCol = mix(mix(u_glow, vec3(1.0), 0.3), mix(u_mid, u_glow, 0.4), belly);
  col = mix(col, cloudCol, cloud * 0.92 * (1.0 - u_moon * 0.75));

  // stars
  col = mix(col, CREAM, starField(az, el) * u_stars);

  // flat rings of glow stepping out from the disc
  float halo = 0.5 - 0.2 * smoothstep(2.1 - aa, 2.1 + aa, r) - 0.16 * smoothstep(3.4 - aa, 3.4 + aa, r)
    - 0.14 * smoothstep(4.9 - aa, 4.9 + aa, r);
  col = mix(col, u_glow, halo * (1.0 - u_moon * 0.6) * step(0.0, el + 0.2));

  // the disc: a medallion of growth rings by day, tonight's moon by night
  float disc = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
  float inner = bands(clamp(r, 0.0, 1.0) * 3.0 + 0.5);
  vec3 sunFace = mix(u_sunCol, mix(u_sunCol, u_horizon, 0.45), mod(inner, 2.0) * 0.55);
  float maria = smoothstep(0.56, 0.6, noise(sp2 * 2.4 + 4.0));
  // the unlit part of the moon is only a breath lighter than the sky behind it
  vec3 moonFace = mix(mix(col, CREAM, 0.06), CREAM * (0.96 - 0.12 * maria), moonLit(sp2));
  col = mix(col, mix(sunFace, moonFace, u_moon), disc);

  // below the horizon there is only the last plane of haze
  col = mix(hc, col, smoothstep(-0.02, 0.012, el));
`

const tree = `
  // brick bark with one stripe of light and one of shadow, and a few furrows
  float toLight = v_uv.x * sign(sunSide + 1e-4);
  vec3 bark = mix(u_trunk * 0.6, u_trunk, smoothstep(-0.03, -0.012, toLight));
  bark = mix(bark, mix(u_trunk, u_glow, 0.5), smoothstep(0.03, 0.045, toLight) * (0.45 + 0.55 * abs(sunSide)));
  float furrow = step(0.84, fract(v_uv.x * 7.0 + v_rnd.y * 3.0 + sin(v_uv.y * 26.0) * 0.06));
  bark = mix(bark, u_trunk * 0.5, furrow * 0.55);

  // forest-green boughs in two flat tones: the half toward the sun is lit,
  // and each bough keeps a sliver of shadow along its underside
  vec3 leaf = u_shade * 0.78;
  vec3 leafLit = mix(u_shade, u_lit, 0.6);
  float sunHalf = smoothstep(0.02, 0.06, toLight) * smoothstep(-0.55, -0.35, over);
  vec3 col = mix(bark, mix(leaf, leafLit, sunHalf * (0.55 + 0.45 * abs(sunSide))), isBough);

  col = atmosphere(col, v_wp, toEye, dist);
`

export const PARKS: LookShading = { common, terrain, sky, tree }

import type { LookShading } from './types'

/*
  Survey — the original look. Looking straight down, the terrain pass is the
  old topo sheet almost stroke for stroke; as the camera tilts (u_drama) the
  same sheet takes light, haze, water and trees and becomes an engraved
  landscape under a tree-ring sun.
*/

const common = `
// haze and valley mist, applied to a lit surface colour
vec3 atmosphere(vec3 col, vec3 wp, vec3 toEye, float dist) {
  col = mix(col, mix(u_mistCol, horizonColor(-toEye), 0.35), mistAmount(wp, dist) * u_drama);
  return mix(col, horizonColor(-toEye), hazeAmount(dist) * u_drama);
}

// paper tooth, vignette, and dithering against banding in the long gradients
vec3 finish(vec3 col) {
  vec2 fc = gl_FragCoord.xy;
  vec2 uv = fc / u_res;
  col *= 0.97 + 0.05 * noise(fc * 0.9);
  col *= 1.0 - 0.3 * pow(length((uv - 0.5) * vec2(1.0, 0.9)) * 1.25, 2.2);
  return col + (hash12(fc) - 0.5) / 255.0 * 1.5;
}
`

const terrain = `
  // ---- the flat sheet: valleys a touch deeper, ridges a touch mossier ----
  vec3 col = mix(vec3(0.034, 0.098, 0.068), vec3(0.070, 0.150, 0.108), smoothstep(0.25, 0.8, h));
  float sheetShade = dot(normalize(vec3(-grad * 1.26, 1.0)), normalize(vec3(-0.6, 0.7, 0.6)));
  col *= 0.86 + 0.22 * sheetShade;

  // woodland tint, as on a survey sheet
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
`

const sky = `
  // a split-fountain blend: stepped bands with grainy edges
  float tb = pow(clamp(el / 0.85, 0.0, 1.0), 0.5);
  float bands = 9.0;
  float grain = hash12(gl_FragCoord.xy * 0.71) - 0.5;
  float x = tb * bands;
  float tq = (floor(x) + smoothstep(0.3, 0.7, fract(x) + grain * 0.45)) / bands;
  vec3 col = mix(hc, u_zenith, mix(tb, tq, 0.8));

  // woodcut clouds: rows of fine horizontal strokes, low in the sky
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
  col = mix(col, CREAM, starField(az, el) * u_stars * 0.9);

  // glow soaking into the sky around the disc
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
  float maria = smoothstep(0.5, 0.75, noise(sp2 * 2.6 + 4.0));
  vec3 moonFace = mix(col * 1.35 + 0.012, CREAM * (0.93 - 0.14 * maria), moonLit(sp2));
  col = mix(col, mix(sunFace, moonFace, u_moon), disc);

  // below the horizon there is only haze
  col = mix(hc, col, smoothstep(-0.02, 0.012, el));
`

const tree = `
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
`

export const SURVEY: LookShading = { common, terrain, sky, tree }

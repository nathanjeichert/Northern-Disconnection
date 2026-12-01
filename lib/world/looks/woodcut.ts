import type { LookShading } from './types'

/*
  Woodcut — the land as a relief print, kin to the linocut stump on the
  music page. Two inks only: the paper (u_shade) and one printing ink
  (u_lit), plus a single accent pulled for the sun or moon (u_sunCol).

    • light is carved, not tinted: strokes that follow the form of each
      hill swell where the sun strikes, thin toward the terminator and stop
      in shadow, which is left as solid paper
    • ridges that turn away from us are picked out with a cut line
    • the sky is rings rippling out from the sun, like growth rings, over a
      few long horizontal cuts; at night, stars and tonight's moon
    • water is horizontal dashes, crowding into a column under the sun
    • redwoods are solid shapes with a highlight cut along each bough

  At rest (u_gain 0) the print is dimmed toward the mood's rest ink so
  page text reads over it.
*/

const common = `
// How much of a pixel a stroke of half-width w covers, for a pattern
// coordinate v whose strokes sit on the integers.
float stroke(float v, float w) {
  float fw = fwidth(v) + 1e-4;
  float d = abs(fract(v + 0.5) - 0.5);
  float line = 1.0 - smoothstep(w - fw * 0.6, w + fw * 0.6, d);
  // where the strokes are too fine to draw, show their average instead;
  // and no stroke at all where the block is left uncut
  return mix(line, clamp(w * 2.0, 0.0, 1.0), smoothstep(0.45, 1.1, fw)) * step(1e-3, w);
}

// Distance takes the bite out of the print: far ground settles toward a
// pale half-tone, and valley mist is paper left almost uncut.
vec3 atmosphere(vec3 col, vec3 wp, vec3 toEye, float dist) {
  vec3 halftone = mix(u_shade, u_lit, 0.3);
  col = mix(col, halftone, hazeAmount(dist) * 0.9);
  float m = mistAmount(wp, dist);
  return mix(col, mix(u_shade, u_lit, 0.42), smoothstep(0.3, 0.36, m) * 0.6);
}

// Dim toward the rest ink behind text; then paper tooth.
vec3 finish(vec3 col) {
  vec2 fc = gl_FragCoord.xy;
  col = mix(u_rest, col, mix(0.3, 1.0, u_gain));
  col *= 0.965 + 0.06 * noise(fc * 0.9);
  return col + (hash12(fc) - 0.5) / 255.0 * 1.5;
}
`

const terrain = `
  // light, taken from the broad shape so whole faces are lit or not
  vec3 nL = normalize(vec3(-VS * gradL.x * 1.5, 1.0, VS * gradL.y * 1.5));
  float lit = dot(nL, u_sunDir);
  float tone = smoothstep(0.02, 0.55, lit);

  // form strokes: they ride the shape of the hill, a hand-width apart, and
  // swell with the light. A little wander keeps them from being rulings.
  float wander = (noise(q * 3.1 + 7.0) - 0.5) * 0.5;
  float cuts = h * 20.0 + wander;
  float nick = 0.72 + 0.5 * noise(q * vec2(9.0, 7.0) + 2.0);
  float ink = stroke(cuts, tone * 0.44 * nick) * step(0.02, tone);
  // the brightest faces are cleared right back to the ink
  ink = max(ink, smoothstep(0.93, 0.96, tone) * 0.8);

  // under the groves the block is left uncut
  float wood = smoothstep(0.04, 0.08, grove) * (1.0 - wet);
  ink *= 1.0 - wood * 0.85;

  // a cut line where a ridge turns away from us
  vec3 n = normalize(vec3(-VS * gradG.x, 1.0, VS * gradG.y));
  float graze = 1.0 - max(dot(n, V), 0.0);
  ink = max(ink, smoothstep(0.92, 0.94, graze) * (0.35 + 0.65 * tone));

  if (wet > 0.5) {
    // water: horizontal dashes, crowding into a column under the sun
    vec3 R = reflect(-V, vec3(0.0, 1.0, 0.0));
    vec2 sxz = normalize(u_sunDir.xz + vec2(1e-5));
    vec2 rxz = normalize(R.xz + vec2(1e-5));
    float column = exp(-(1.0 - dot(rxz, sxz)) * 55.0) * exp(-max(R.y - u_sunDir.y, 0.0) * 2.2);
    vec2 along = vec2(dot(v_wp.xz, sxz), dot(v_wp.xz, vec2(-sxz.y, sxz.x)));
    float dash = noise(vec2(along.y * 6.0, along.x * 34.0 - u_t * 0.4));
    float dw = fwidth(dash) + 0.01;
    float glitter = smoothstep(0.5 - dw, 0.5 + dw, dash) * smoothstep(0.2, 0.34, column) * step(0.0, u_sunDir.y);
    float ripple = noise(vec2(along.y * 2.4, along.x * 30.0 + u_t * 0.1));
    float rw = fwidth(ripple) + 0.01;
    ink = max(glitter, smoothstep(0.76 - rw, 0.76 + rw, ripple) * 0.75);
  }
  // the shoreline is a cut line too
  float sfw = max(fwidth(g), 1e-5);
  float shore = 1.0 - smoothstep(sfw * 0.9, sfw * 2.0, abs(g - WL));
  ink = max(ink, shore * 0.9);

  vec3 col = mix(u_shade, u_lit, clamp(ink, 0.0, 1.0));
  col = atmosphere(col, v_wp, toEye, dist);
`

const sky = `
  float day = 1.0 - u_moon;
  float ink = 0.0;

  // rings ripple out from the sun like growth rings, wider apart and
  // fainter the further they go
  float wob = 0.05 * noise(vec2(cos(a), sin(a)) * 1.6 + r * 0.35 + 1.7) + 0.03 * sin(a * 3.0 + 0.6);
  float rv = pow(max(r - 1.0, 0.0), 0.7) * 2.1 + wob * (1.0 + r * 0.25);
  float reach = mix(11.0, 4.6, u_moon);
  float weight = 0.075 * exp(-max(r - 1.0, 0.0) * 0.16) * (1.0 - smoothstep(reach * 0.6, reach, r));
  ink = max(ink, stroke(rv - u_t * 0.006, weight) * step(1.06, r) * smoothstep(-0.01, 0.03, el));

  // a few long horizontal cuts low in the sky
  float row = el * 80.0;
  float rid = floor(row);
  float len = noise(vec2(az * 1.5 + rid * 3.71 + u_t * 0.003 * (1.0 + hash11(rid) * 2.0), rid * 0.37));
  float bank = smoothstep(0.5, 0.72, noise(vec2(az * 0.9 + 2.0, el * 9.0)));
  float cut = stroke(row, 0.2 * smoothstep(0.6, 0.72, len) * bank * step(0.62, hash11(rid + 13.0)));
  cut *= smoothstep(0.02, 0.06, el) * (1.0 - smoothstep(0.26, 0.48, el));
  ink = max(ink, cut * 0.9 * (1.0 - u_moon * 0.7));

  // stars
  ink = max(ink, starField(az, el) * u_stars);

  vec3 col = mix(u_shade, u_lit, clamp(ink, 0.0, 1.0));

  // the disc, in the one accent colour: the end of a log by day, tonight's
  // moon by night
  float disc = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
  float ringv = (r + 0.04 * noise(vec2(cos(a), sin(a)) * 1.7 + r * 2.2 + 1.7) + 0.02 * sin(a * 3.0 + 0.6)) * 9.0;
  float carved = stroke(ringv, 0.2);
  vec3 sunFace = mix(u_sunCol, u_shade, carved * 0.92);
  vec3 moonFace = mix(u_shade, u_sunCol, moonLit(sp2));
  // the moon's dark side is only its outline
  float limb = (1.0 - smoothstep(0.0, aa * 2.2, abs(r - 0.97))) * u_moon;
  moonFace = mix(moonFace, u_sunCol, limb * 0.5);
  col = mix(col, mix(sunFace, moonFace, u_moon), disc);

  // below the horizon there is only the far half-tone
  col = mix(mix(u_shade, u_lit, 0.27), col, smoothstep(-0.02, 0.012, el));
`

const tree = `
  vec3 col = u_shade * 0.82;
  // each bough carries a highlight cut along its upper edge, bolder on the lit side
  float cap = smoothstep(0.2, 0.3, over) * smoothstep(0.03, 0.1, along) * isBough;
  col = mix(col, u_lit, cap * (0.3 + 0.7 * litAmt));
  // bark: one lit edge and a few long gouges up the trunk
  float trunk = 1.0 - isBough;
  float gouge = step(0.6, fract(v_uv.x * 9.0 + v_rnd.y * 3.0 + sin(v_uv.y * 30.0) * 0.08));
  col = mix(col, u_lit, trunk * smoothstep(-0.02, 0.03, facing) * (0.35 + 0.5 * gouge) * (0.35 + 0.65 * litAmt));
  // and the whole silhouette is outlined where the light catches it
  float rim = (1.0 - smoothstep(0.0, 0.07, inside)) * smoothstep(0.1, 0.5, litAmt);
  col = mix(col, u_lit, rim * 0.9);

  col = atmosphere(col, v_wp, toEye, dist);
`

export const WOODCUT: LookShading = { common, terrain, sky, tree }

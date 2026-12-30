// The painting: a guitar-redwood in front of a harvest moon at a Sonoma river
// mouth. The night sky is brushed in redwood growth rings around the moon,
// and the moon's reflection breaks up into the pixels of a QR code.
// All coordinates below are in inches on an 8.5 x 11 sheet.
import { Painting, makeRng, noise2, fbm, hex, mix, scale, clamp, smooth, ramp, vary } from './brush.mjs'

export const SHEET = { w: 8.5, h: 11 }
export const FRAME = { x0: 0.34, y0: 0.34, x1: 8.16, y1: 10.08 }
export const MOON = { x: 4.25, y: 4.62, r: 1.66 }
export const WATERLINE = 6.36
export const MARK = { x: 4.25, bottom: 6.62, h: 3.44 } // the logo's guitar-tree
export const WORDMARK = { x: 4.25, top: 0.57, w: 5.75 }
// field: 37 modules (29 + quiet zone) of exactly 26 px at 300 dpi, so every
// module edge lands on a pixel. Fat or uneven modules cost scan range.
export const QR = { x: 4.25, y: 8.26, field: (37 * 26) / 300, quiet: 4 }
export const PICK = { x: 7.22, y: 7.62, w: 1.62, h: 1.78 } // tap-to-tip trail marker

const C = {
  parchment: hex('#efe6cf'),
  cream: hex('#fbf1d6'),
  moon: hex('#f9dc93'),
  gold: hex('#e9b949'),
  amber: hex('#d98f3a'),
  rust: hex('#b55a34'),
  burgundy: hex('#7a2230'),
  plum: hex('#4a2036'),
  teal: hex('#1f5148'),
  forest: hex('#355e3b'),
  moss: hex('#1d4030'),
  pine: hex('#0c2318'),
  night: hex('#0a1f20'),
  sage: hex('#7d8471'),
}

const SKY = [
  [1.0, hex('#f3bd63')],
  [1.13, hex('#e99f4a')],
  [1.32, hex('#d67a3c')],
  [1.55, hex('#b9553a')],
  [1.8, hex('#8a2f38')],
  [2.08, hex('#5b2640')],
  [2.36, hex('#2c3a4a')],
  [2.65, hex('#1b4a48')],
  [3.05, hex('#123a34')],
  [3.8, hex('#0b2620')],
]

export function paintScene({ dpi, seed = 41, qr, mark, wordmark = null, pick = false, log = () => {} }) {
  const I = dpi
  const W = Math.round(SHEET.w * I), H = Math.round(SHEET.h * I)
  const P = new Painting(W, H, C.parchment)
  const clip = [FRAME.x0, FRAME.y0, FRAME.x1, FRAME.y1].map((v) => Math.round(v * I))
  P.clip = clip
  const rng = makeRng(seed)
  const px = (pts) => pts.map(([x, y]) => [x * I, y * I])
  const stroke = (pts, w, color, opts) => P.stroke(px(pts), Math.max(1.1, w * I), color, opts)
  const inFrame = (x, y, pad = 0) => x > FRAME.x0 - pad && x < FRAME.x1 + pad && y > FRAME.y0 - pad && y < FRAME.y1 + pad

  // ---------- sky: growth rings around the moon ----------
  // Irregular radius: rings wander the way real ones do, more so further out.
  const a0 = (cx, cy) => Math.atan2(cy, cx)
  const ringR = (x, y) => {
    const dx = (x - MOON.x) / MOON.r, dy = (y - MOON.y) / MOON.r
    const r = Math.hypot(dx, dy) || 1e-6
    const cx = dx / r, cy = dy / r
    const wob =
      0.045 * Math.sin(2 * a0(cx, cy) + 0.9 + r * 0.25) + 0.03 * Math.sin(3 * a0(cx, cy) - 1.1 - r * 0.45) +
      0.016 * Math.sin(5 * a0(cx, cy) + r * 1.1) + 0.008 * Math.sin(11 * a0(cx, cy) - r * 1.7) +
      0.06 * fbm(cx * 1.9 + r * 0.22 + 5.2, cy * 1.9 + 1.3, 2)
    return r * (1 + wob * smooth(0.95, 2.4, r)) + 0.035 * fbm(x * 1.3, y * 1.3, 2) * smooth(1, 1.6, r)
  }
  // Growth-year boundaries, uneven widths
  const years = []
  {
    const yr = makeRng(seed + 7)
    let r = 1.03
    while (r < 5.2) {
      years.push(r)
      r += yr.range(0.055, 0.15) * (1 + (yr() < 0.16 ? 0.7 : 0))
    }
  }
  const yearAt = (r) => {
    let lo = 0, hi = years.length - 1
    if (r < years[0]) return { i: -1, t: 0.4 }
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1
      if (years[m] <= r) lo = m
      else hi = m - 1
    }
    const a = years[lo], b = years[lo + 1] ?? a + 0.1
    return { i: lo, t: clamp((r - a) / (b - a)) }
  }
  const skyColor = (x, y) => {
    const r = ringR(x, y)
    const { i, t } = yearAt(r)
    const yearHue = ((Math.imul(i + 11, 2654435761) >>> 0) / 4294967296 - 0.5) * 0.22
    let c = ramp(SKY, r + yearHue * smooth(1.05, 1.8, r))
    // pale early wood, dark late wood at the end of each year
    const late = smooth(0.66, 0.97, t)
    c = scale(c, 1.1 - 0.34 * late * smooth(1, 1.35, r) - 0.05 * t)
    if (late > 0.4 && r < 2.1) c = mix(c, C.burgundy, 0.28 * late * smooth(1.05, 1.5, r))
    return c
  }
  const tangent = (x, y) => {
    const e = 0.02
    const gx = ringR(x + e, y) - ringR(x - e, y), gy = ringR(x, y + e) - ringR(x, y - e)
    const l = Math.hypot(gx, gy) || 1
    return [-gy / l, gx / l]
  }
  const ringStroke = (x, y, len, width, color, opts) => {
    const steps = Math.max(4, Math.round(len / 0.07))
    const pts = [[x, y]]
    const dir = opts?.dir ?? 1
    for (let k = 0; k < steps; k++) {
      const [tx, ty] = tangent(x, y)
      x += (tx * dir * len) / steps
      y += (ty * dir * len) / steps
      pts.push([x, y])
    }
    stroke(pts, width, color, opts)
  }

  log('sky')
  const skyBottom = WATERLINE + 0.05
  P.wash(clip[0], clip[1], clip[2], clip[3], (qx, qy) => [...ramp(SKY, ringR(qx / I, qy / I)), 1])
  const skyPass = (count, len, width, jitter, opts = {}) => {
    for (let n = 0; n < count; n++) {
      const x = rng.range(FRAME.x0 - 0.2, FRAME.x1 + 0.2), y = rng.range(FRAME.y0 - 0.2, skyBottom)
      const c = vary(rng, skyColor(x, y), jitter, 0.012)
      ringStroke(x, y, rng.range(len[0], len[1]), rng.range(width[0], width[1]), c, {
        dir: rng.chance(0.5) ? 1 : -1, streak: 0.12, dry: 0.5, ...opts,
      })
    }
  }
  skyPass(4200, [0.4, 0.9], [0.07, 0.12], 0.05, { dry: 0 })
  skyPass(9500, [0.25, 0.7], [0.03, 0.06], 0.07)
  // crisp late-wood lines, one wandering line per year
  for (let k = 0; k < years.length; k++) {
    const target = years[k] - 0.008
    for (let n = 0; n < 60; n++) {
      if (rng.chance(0.38)) continue
      const ang = (n / 60) * Math.PI * 2 + rng.range(-0.05, 0.05)
      let r = target
      for (let q = 0; q < 6; q++) {
        const rr = ringR(MOON.x + Math.cos(ang) * r * MOON.r, MOON.y + Math.sin(ang) * r * MOON.r)
        r += (target - rr) * 0.8
      }
      const x = MOON.x + Math.cos(ang) * r * MOON.r, y = MOON.y + Math.sin(ang) * r * MOON.r
      if (!inFrame(x, y, 0.3) || y > skyBottom) continue
      const dark = rng.chance(0.72)
      const base = ramp(SKY, target)
      const c = dark
        ? mix(scale(base, 0.62), target < 2 ? C.burgundy : C.night, 0.3)
        : mix(base, target < 1.25 ? hex('#f7d083') : target < 1.9 ? hex('#f0b070') : hex('#6fa08c'), 0.3)
      ringStroke(x, y, rng.range(0.25, 0.75), rng.range(0.009, 0.019), vary(rng, c, 0.06), { alpha: 0.85, streak: 0.05, dry: 0.7, taperIn: 0.3, taperOut: 0.5 })
    }
  }
  // glints of far-off colour that keep the dark sky alive
  for (let n = 0; n < 900; n++) {
    const x = rng.range(FRAME.x0, FRAME.x1), y = rng.range(FRAME.y0, 5.6)
    const r = ringR(x, y)
    if (r < 1.9) continue
    const c = mix(ramp(SKY, r), rng.pick([C.rust, C.sage, hex('#3f7f72'), hex('#8a4a52'), C.gold]), rng.range(0.16, 0.36))
    ringStroke(x, y, rng.range(0.12, 0.4), rng.range(0.012, 0.028), c, { alpha: 0.7, dry: 0.8, taperIn: 0.25, taperOut: 0.5 })
  }

  // the lettering keeps its patch of sky clear
  const word = wordmark && (() => {
    const lines = []
    const top = WORDMARK.top * I
    for (const [m, dy] of [[wordmark.northern, 0], [wordmark.disconnection, 246 * wordmark.k]]) {
      lines.push({ m, x: Math.round(WORDMARK.x * I - m.w / 2), y: Math.round(top + dy) })
    }
    return lines
  })()
  const avoid = (x, y, pad) => (word ?? []).some(({ m, x: lx, y: ly }) => x * I > lx - pad * I && x * I < lx + m.w + pad * I && y * I > ly - pad * I && y * I < ly + m.h + pad * I)

  // stars
  for (let n = 0; n < 260; n++) {
    const x = rng.range(FRAME.x0, FRAME.x1), y = rng.range(FRAME.y0, 4.9)
    const r = ringR(x, y)
    if (r < 2.15 || avoid(x, y, 0.05)) continue
    const s = 0.008 + 0.02 * rng() ** 4
    const c = mix(C.cream, rng.pick([C.gold, hex('#bfe0d2'), C.cream]), 0.35)
    P.dot(x * I, y * I, s * I * 0.95, c, rng.range(0.5, 1))
  }

  // The Big Dipper, where it belongs: Merak and Dubhe point to Polaris, which
  // sits over the word "Northern". [degrees from the pole, right ascension h, size]
  const pole = [5.3, 0.52], perDeg = 0.0495
  const dipper = [[28.25, 11.06, 1], [33.6, 11.03, 0.9], [36.3, 11.9, 0.85], [33, 12.26, 0.65], [34, 12.9, 1], [35, 13.4, 0.92], [40.7, 13.79, 0.95]]
  const named = dipper.map(([d, ra, s]) => {
    const a = ((ra - 12.4) * 15 - 29) * (Math.PI / 180)
    return [pole[0] + Math.cos(a) * d * perDeg, pole[1] - Math.sin(a) * d * perDeg, s]
  })
  named.push([...pole, 1.25])
  for (const [x, y, s] of named) {
    const R = 0.1 * s
    P.wash((x - R) * I, (y - R) * I, (x + R) * I, (y + R) * I, (qx, qy) => {
      const d = Math.hypot(qx / I - x, qy / I - y) / R
      return [...hex('#dff0d8'), 0.5 * clamp(1 - d) ** 2.4]
    })
    const q = 0.021 * s
    P.dot(x * I, y * I, q * I * 1.15, hex('#fffbe9'))
    if (s > 1.2) for (const [dx, dy] of [[1, 0], [0, 1]]) stroke([[x - dx * 0.075, y - dy * 0.075], [x, y], [x + dx * 0.075, y + dy * 0.075]], 0.012, hex('#fff6d8'), { taperIn: 0.5, taperOut: 0.5, dry: 0, streak: 0 })
  }

  // ---------- the moon ----------
  log('moon')
  const moonGlow = (x, y) => Math.hypot(x - MOON.x, y - MOON.y) / MOON.r
  P.wash(clip[0], clip[1], clip[2], skyBottom * I, (qx, qy) => {
    const d = moonGlow(qx / I, qy / I)
    if (d < 0.98 || d > 1.5) return null
    return [...hex('#ffe6a6'), 0.5 * (1 - smooth(0.98, 1.5, d)) ** 2]
  })
  const moonColor = (x, y) => {
    const dx = (x - MOON.x) / MOON.r, dy = (y - MOON.y) / MOON.r
    const d = Math.hypot(dx, dy)
    let c = mix(hex('#fdf0c6'), hex('#f9d987'), smooth(0.25, 1, d))
    c = mix(c, hex('#f0b257'), smooth(0.4, 1.05, dy) * 0.8) // warmer toward the horizon
    const maria = smooth(0.0, 0.32, fbm(dx * 1.5 + 9.2, dy * 1.5 + 2.4, 4)) * (1 - smooth(0.75, 0.98, d))
    return mix(c, hex('#e3ab5c'), maria * 0.6)
  }
  const moonPass = (count, len, width) => {
    for (let n = 0; n < count; n++) {
      const a = rng() * 6.283, d = Math.sqrt(rng()) * (1 - width[1] / 2 / MOON.r)
      const span = rng.range(len[0], len[1]) / (Math.max(0.12, d) * MOON.r)
      const pts = []
      for (let k = 0; k <= 6; k++) {
        const t = a + (span * k) / 6
        pts.push([MOON.x + Math.cos(t) * d * MOON.r, MOON.y + Math.sin(t) * d * MOON.r])
      }
      stroke(pts, rng.range(width[0], width[1]), vary(rng, moonColor(pts[3][0], pts[3][1]), 0.02, 0.012), { streak: 0.045, dry: 0.4, body: 1.25 })
    }
  }
  moonPass(900, [0.3, 0.7], [0.08, 0.13])
  moonPass(2600, [0.12, 0.45], [0.03, 0.055])

  // ---------- land ----------
  const toMoon = (x, y) => {
    const dx = MOON.x - x, dy = MOON.y - y, l = Math.hypot(dx, dy) || 1
    return [dx / l, dy / l]
  }

  /**
   * A redwood: tall, narrow, ragged, boughs drooping. `lit` is the colour the
   * moon puts on the near side, `dark` the shadow mass.
   */
  const redwood = (x, base, h, { dark, lit, trunk, density = 1, crown = 0.72, spread = 0.115, dab = 1, lean = 0, rim = 0.5, r = rng }) => {
    const side = Math.sign(MOON.x - x) || 1
    const at = (t) => [x + lean * h * (1 - t) + Math.sin(t * 5 + x * 9) * h * 0.004, base - h * (1 - t)] // t: 0 top, 1 base
    const tw = h * 0.021
    stroke([at(0.02), at(0.3), at(0.6), at(1)], tw, vary(r, trunk ?? dark, 0.05), { taperIn: 0.7, taperOut: 0.01, dry: 0, color2: null })
    if (trunk && h > 1.2) {
      for (let k = 0; k < 7; k++) {
        const o = r.range(-0.4, 0.4) * tw, t0 = r.range(0.45, 0.8)
        const p = at(t0), q = at(Math.min(1, t0 + r.range(0.1, 0.25)))
        stroke([[p[0] + o, p[1]], [q[0] + o, q[1]]], tw * 0.18, o * side > 0 ? mix(trunk, lit, 0.55) : scale(trunk, 0.6), { dry: 0.7 })
      }
    }
    const levels = Math.max(10, Math.round(h * 15 * density))
    const phase = r() * 100
    for (let k = levels; k >= 0; k--) {
      const t = (k / levels) * crown
      const clump = 0.62 + 0.75 * noise2(t * 11 + phase, x * 3)
      const reach = h * (0.012 + spread * Math.pow(t / crown, 0.72)) * clump * (t > crown * 0.86 ? 0.75 : 1)
      const [ax, ay] = at(t)
      for (const s of r.chance(0.5) ? [1, -1] : [-1, 1]) {
        const len = reach * r.range(0.7, 1.15)
        const droop = len * r.range(0.25, 0.62)
        const n = Math.max(3, Math.round((len / (0.045 * dab)) * density))
        for (let j = 0; j < n; j++) {
          const u = (j + r()) / n
          const bx = ax + s * len * u, by = ay + droop * u * u + r.gauss() * h * 0.006
          const lightSide = s === side ? 1 : 0.18
          const edge = u ** 1.4 * lightSide
          let c = mix(dark, lit, clamp(edge * rim * r.range(0.2, 1.35)))
          c = vary(r, c, 0.09, 0.01)
          const l = 0.055 * dab * r.range(0.6, 1.3)
          stroke([[bx, by], [bx + s * l * 0.55, by + l * 0.42], [bx + s * l * 0.8, by + l]], 0.021 * dab * r.range(0.7, 1.4), c, { dry: 0.4, streak: 0.1, taperIn: 0.2, taperOut: 0.6 })
        }
      }
    }
  }

  /** A forested ridge. `top(x)` gives the ground line. */
  const ridge = ({ top, dark, lit, trees, height, spacing, dab, rim, mist, mistDepth, xs = [FRAME.x0 - 0.3, FRAME.x1 + 0.3], ground = dark, trunk, density = 1 }) => {
    // ground mass
    for (let n = 0; n < 1500; n++) {
      const x = rng.range(xs[0], xs[1]), t0 = top(x)
      if (t0 > WATERLINE + 0.04) continue
      const y = t0 + rng() ** 1.3 * Math.max(0.03, WATERLINE + 0.04 - t0)
      const sl = (top(x + 0.05) - top(x - 0.05)) / 0.1
      const l = rng.range(0.1, 0.26)
      stroke([[x - l / 2, y - (sl * l) / 2], [x + l / 2, y + (sl * l) / 2]], rng.range(0.035, 0.07), vary(rng, ground, 0.07), { dry: 0.2 })
    }
    if (trees) {
      const list = []
      for (let x = xs[0]; x < xs[1]; x += spacing * rng.range(0.45, 1.5)) {
        const t0 = top(x)
        if (t0 > WATERLINE) continue
        const depth = rng() * Math.min(0.35, Math.max(0, WATERLINE - t0))
        list.push([x, t0 + depth + 0.03, rng.range(height[0], height[1]) * (0.75 + 0.5 * noise2(x * 2.1, 3.3))])
      }
      list.sort((a, b) => a[1] - b[1])
      for (const [x, y, h] of list) redwood(x, y, h, { dark: vary(rng, dark, 0.08), lit, trunk, dab, rim, density, lean: rng.gauss() * 0.008 })
    }
    if (mist) {
      P.wash(clip[0], clip[1], clip[2], (WATERLINE + 0.03) * I, (qx, qy) => {
        const x = qx / I, y = qy / I, t0 = top(x)
        if (t0 > WATERLINE) return null
        const lift = 0.35 * fbm(x * 0.9 + mistDepth * 7, y * 2.4, 4)
        const k = smooth(Math.min(t0 - 0.12 + lift, WATERLINE - 0.05), WATERLINE + 0.12, y)
        if (k <= 0) return null
        const near = 1 - smooth(0.8, 3.2, Math.hypot(x - MOON.x, (y - MOON.y) * 0.8))
        const c = mix(mist[0], mist[1], near)
        return [c[0], c[1], c[2], k * mistDepth]
      })
    }
  }

  log('ridges')
  const dxm = (x) => Math.abs(x - MOON.x)
  const hill = (edge, center, start, end, f, amp) => (x) => {
    const t = smooth(start, end, dxm(x))
    return center + (edge - center) * Math.pow(t, 1.15) + fbm(x * f + edge * 3, edge, 3) * amp * t
  }
  // far headlands, all haze
  ridge({ top: hill(5.42, 6.42, 0.55, 3.9, 1.1, 0.5), dark: hex('#9a4f45'), lit: hex('#e2954f'), trees: true, height: [0.16, 0.3], spacing: 0.05, dab: 0.42, rim: 0.5, density: 0.9, mist: [hex('#a8604f'), hex('#efb161')], mistDepth: 0.72 })
  ridge({ top: hill(4.95, 6.46, 0.85, 3.7, 1.3, 0.5), dark: hex('#5c3a45'), lit: hex('#c77848'), trees: true, height: [0.32, 0.6], spacing: 0.075, dab: 0.55, rim: 0.55, density: 0.9, mist: [hex('#7d5a57'), hex('#d99a58')], mistDepth: 0.7 })
  ridge({ top: hill(4.75, 6.5, 1.2, 3.6, 1.6, 0.4), dark: hex('#27484a'), lit: hex('#b98a54'), trees: true, height: [0.7, 1.25], spacing: 0.13, dab: 0.75, rim: 0.5, density: 0.95, mist: [hex('#45645c'), hex('#b98f5e')], mistDepth: 0.62 })
  ridge({ top: hill(5.3, 6.5, 1.42, 3.3, 1.9, 0.3), dark: hex('#153a34'), lit: hex('#c49a56'), trees: true, height: [1.35, 2.3], spacing: 0.24, dab: 0.8, rim: 0.5, density: 1.3, trunk: hex('#4a3230'), mist: [hex('#2f5a50'), hex('#8d8a5e')], mistDepth: 0.42 })
  // near stand on both banks
  ridge({ top: hill(5.9, 6.52, 1.75, 3.4, 2.3, 0.2), dark: hex('#0d2b22'), lit: hex('#d3a457'), trees: true, height: [2.3, 3.5], spacing: 0.42, dab: 1.0, rim: 0.45, density: 1.45, trunk: hex('#4d2b26'), mist: [hex('#1a4238'), hex('#4d6a50')], mistDepth: 0.22 })

  // ---------- water ----------
  log('water')
  const src = { r: P.r.slice(), g: P.g.slice(), b: P.b.slice() }
  const mirror = (x, y) => {
    const my = clamp(2 * WATERLINE - y, FRAME.y0 + 0.05, WATERLINE - 0.02)
    const mx = clamp(x, FRAME.x0 + 0.02, FRAME.x1 - 0.02)
    const i = Math.round(my * I) * W + Math.round(mx * I)
    return [src.r[i], src.g[i], src.b[i]]
  }
  const waterColor = (x, y) => {
    const d = y - WATERLINE
    const ripple = (0.03 + d * 0.05) * (fbm(x * 1.4, y * 9, 3) * 2)
    let c = mirror(x + ripple * 1.6, y + ripple * 0.8 + rng.gauss() * 0.02)
    c = mix(scale(c, 0.8), hex('#123c3b'), 0.26 + 0.16 * smooth(0, 3.4, d))
    return scale(c, 1 - 0.2 * smooth(1.2, 3.8, d))
  }
  P.wash(clip[0], WATERLINE * I, clip[2], clip[3], (qx, qy) => [...waterColor(qx / I, qy / I), 1])
  const waterPass = (count, len, width, jitter) => {
    for (let n = 0; n < count; n++) {
      const t = rng() ** 0.85
      const y = WATERLINE + t * (FRAME.y1 - WATERLINE + 0.05), x = rng.range(FRAME.x0 - 0.2, FRAME.x1 + 0.2)
      const grow = 0.45 + 0.9 * smooth(0, 2.5, y - WATERLINE)
      const l = rng.range(len[0], len[1]) * grow, w = rng.range(width[0], width[1]) * grow
      const bend = rng.range(-0.012, 0.012) * grow
      stroke([[x - l / 2, y], [x - l / 6, y + bend], [x + l / 6, y - bend], [x + l / 2, y]], w, vary(rng, waterColor(x, y), jitter, 0.012), { dry: 0.5, streak: 0.12, taperIn: 0.2, taperOut: 0.4 })
    }
  }
  waterPass(5200, [0.3, 0.7], [0.04, 0.075], 0.05)
  waterPass(7000, [0.12, 0.5], [0.016, 0.036], 0.1)
  // a bright seam where sea meets sky
  for (let n = 0; n < 260; n++) {
    const x = MOON.x + rng.gauss() * 0.95, y = WATERLINE + Math.abs(rng.gauss()) * 0.035
    const l = rng.range(0.08, 0.3)
    stroke([[x - l / 2, y], [x + l / 2, y]], rng.range(0.008, 0.018), vary(rng, mix(C.moon, C.amber, rng()), 0.04), { alpha: 0.85, taperIn: 0.3, taperOut: 0.5 })
  }

  // ---------- the reflection, breaking into pixels ----------
  log('reflection')
  const cells = qr.length + QR.quiet * 2
  const m = QR.field / cells
  const fx0 = QR.x - QR.field / 2, fy0 = QR.y - QR.field / 2
  const lightAt = (x, y, fadeOut) => {
    const base = mix(hex('#fdf3d8'), hex('#f8dc9c'), smooth(1.0, 1.95, Math.hypot(x - QR.x, y - QR.y)))
    return mix(base, ramp([[0, hex('#f8d98f')], [0.35, C.gold], [0.7, C.amber], [1, hex('#a4583c')]], fadeOut), smooth(0, 0.12, fadeOut))
  }
  // loose shimmer first, then cells on the grid
  for (let n = 0; n < 1500; n++) {
    const a = rng() * 6.283, d = Math.abs(rng.gauss()) * 0.62
    const x = QR.x + Math.cos(a) * (QR.field / 2 + d * 1.25), y = QR.y + Math.sin(a) * (QR.field / 2 + d * 0.9)
    if (y < WATERLINE + 0.03 || y > FRAME.y1) continue
    const f = clamp(d / 1.5)
    const l = rng.range(0.06, 0.26) * (0.6 + f)
    stroke([[x - l / 2, y], [x, y + rng.range(-0.008, 0.008)], [x + l / 2, y]], rng.range(0.01, 0.026), vary(rng, lightAt(x, y, clamp(f + rng.range(0.05, 0.4))), 0.05), { alpha: 0.85, dry: 0.7, taperIn: 0.3, taperOut: 0.5 })
  }
  const outer = Math.ceil(2.1 / m)
  for (let j = -outer; j < cells + outer; j++) {
    for (let i = -outer; i < cells + outer; i++) {
      if (i >= 0 && j >= 0 && i < cells && j < cells) continue
      const x = fx0 + (i + 0.5) * m, y = fy0 + (j + 0.5) * m
      if (!inFrame(x, y, -m * 0.6) || y < WATERLINE + m * 0.6) continue
      const ox = Math.max(0, Math.abs(x - QR.x) - QR.field / 2), oy = Math.max(0, Math.abs(y - QR.y) - QR.field / 2)
      const d = Math.hypot(ox / 1.15, oy / 0.8)
      const p = Math.exp(-((d / 0.42) ** 1.15)) * 0.95
      if (!rng.chance(p)) continue
      const f = clamp(d / 1.05)
      const run = 1 + Math.floor(rng() * (1 + f * 2.4))
      const hgt = m * (1.02 - 0.55 * smooth(0.05, 0.75, f) * rng.range(0.7, 1.1))
      const x0 = x - m / 2, x1 = x0 + m * run
      stroke([[x0, y], [x1, y]], hgt, vary(rng, lightAt(x, y, f * rng.range(0.6, 1.25)), 0.025, 0.01), { alpha: 0.96, square: true, dry: 0.15 * f, streak: 0.04, body: 1.2 })
    }
  }

  // the pool itself: solid light, then the dark modules painted on top
  const pool = (count, len, w) => {
    for (let n = 0; n < count; n++) {
      const x = rng.range(fx0, fx0 + QR.field), y = rng.range(fy0, fy0 + QR.field)
      const l = rng.range(len[0], len[1])
      const xa = Math.max(fx0, x - l / 2), xb = Math.min(fx0 + QR.field, x + l / 2)
      stroke([[xa, y], [xb, y]], w, vary(rng, lightAt(x, y, 0), 0.01, 0.006), { alpha: 1, square: true, dry: 0, streak: 0.015, body: 0.5 })
    }
  }
  P.wash(fx0 * I, fy0 * I, (fx0 + QR.field) * I, (fy0 + QR.field) * I, (qx, qy) => [...lightAt(qx / I, qy / I, 0), 1])
  const keep = P.clip
  P.clip = [fx0, fy0, fx0 + QR.field, fy0 + QR.field].map((v, k) => Math[k < 2 ? 'floor' : 'ceil'](v * I))
  pool(1500, [0.3, 0.9], m * 0.7)
  P.clip = keep
  // gold laps over the outermost module of the quiet zone, so the pool has no
  // hard edge (three clear modules remain, which is what cameras need)
  for (const [vertical, edge] of [[true, 0], [true, cells - 1], [false, 0], [false, cells - 1]]) {
    let eaten = false
    for (let k = 0; k < cells; k++) {
      eaten = rng.chance(eaten ? 0.55 : 0.38)
      if (!eaten) continue
      const i = vertical ? edge : k, j = vertical ? k : edge
      const x = fx0 + i * m, y = fy0 + (j + 0.5) * m
      const c = lightAt(x, y, rng.range(0.1, 0.42))
      stroke([[x, y], [x + m, y]], m * 1.02, vary(rng, c, 0.03), { square: true, dry: 0, streak: 0.05 })
    }
  }
  const dark = [hex('#0b261e'), hex('#0c2926'), hex('#10231e'), hex('#0a2320')]
  for (let j = 0; j < qr.length; j++) {
    for (let i = 0; i < qr.length; i++) {
      if (!qr[j][i]) continue
      let run = 1
      while (i + run < qr.length && qr[j][i + run] && run < 7) run++
      const x0 = fx0 + (i + QR.quiet) * m, y = fy0 + (j + QR.quiet + 0.5) * m
      // flat edges, tiny hand wobble: camera-safe
      const c = vary(rng, rng.pick(dark), 0.05, 0.006)
      const snap = (v) => Math.round(v * I)
      P.wash(snap(x0), snap(y - m / 2), snap(x0 + run * m), snap(y + m / 2), () => [...c, 1])
      for (let k = 0; k < 3; k++) {
        const yy = y + (k - 1) * m * 0.31
        P.stroke([[(x0 + m * 0.1) * I, yy * I], [(x0 + run * m - m * 0.1) * I, yy * I]], m * 0.36 * I, vary(rng, c, 0.07, 0.006), { alpha: 0.9, square: true, dry: 0, streak: 0.1, body: 0.35 })
      }
      i += run - 1
    }
  }

  // ---------- foreground: old-growth trunks, boughs and sword ferns ----------
  log('foreground')
  const bank = (x) => {
    const d = Math.min(x - FRAME.x0, FRAME.x1 - x)
    return 9.02 + 1.35 * smooth(0, 2.25, d) + 0.12 * fbm(x * 2.3, 4.4, 3)
  }
  for (let n = 0; n < 1500; n++) {
    const d = rng.range(-0.1, 2.3), x = rng.chance(0.5) ? FRAME.x0 + d : FRAME.x1 - d
    const y0 = bank(x)
    if (y0 > FRAME.y1) continue
    const y = y0 + rng() * (FRAME.y1 - y0 + 0.1), l = rng.range(0.08, 0.24)
    const sl = (bank(x + 0.04) - bank(x - 0.04)) / 0.08
    const c = y - y0 < 0.05 ? hex('#4d5a34') : mix(hex('#17301f'), hex('#0a1a14'), smooth(0, 0.6, y - y0))
    stroke([[x - l / 2, y - (sl * l) / 2], [x + l / 2, y + (sl * l) / 2]], rng.range(0.025, 0.055), vary(rng, c, 0.14, 0.015), { dry: 0.3 })
  }
  const bigTrunk = (side, off, width, base, tone = 1) => {
    // side -1 left, 1 right; inner edge faces the moon
    const cx = (y) => (side < 0 ? FRAME.x0 + off : FRAME.x1 - off) + side * -0.03 * Math.sin(y * 0.55 + off * 5)
    const hw = (y) => (width / 2) * (0.8 + 0.2 * (y / base) + 0.85 * smooth(base - 1.5, base + 0.15, y) ** 2.2)
    const bark = (v, y) => {
      // v: -1 outer edge .. 1 inner (moonlit) edge
      const furrow = noise2(v * 5.5 + off * 31 + Math.sin(y * 0.7) * 0.5, y * 0.55 + off * 9)
      let c = ramp([[-1, hex('#142621')], [-0.4, hex('#241815')], [0.25, hex('#482620')], [0.7, hex('#7c3d2a')], [0.92, hex('#c9763f')], [1, hex('#f0b45f')]], v)
      c = scale(c, (0.5 + 0.85 * furrow) * tone)
      const moonward = 1 - 0.55 * smooth(1.2, 4.4, Math.abs(y - MOON.y))
      return mix(scale(c, 0.55), c, moonward)
    }
    for (let y = FRAME.y0; y < base; y += 0.05) {
      stroke([[cx(y) - hw(y) * 0.93, y], [cx(y) + hw(y) * 0.93, y]], 0.08, hex('#1d1412'), { square: true, dry: 0 })
    }
    const N = Math.round(width * 2600)
    for (let n = 0; n < N; n++) {
      const v = rng.range(-1, 1) * 0.985, y = rng.range(FRAME.y0 - 0.2, base)
      const l = rng.range(0.15, 0.75)
      const pts = []
      for (let k = 0; k <= 5; k++) {
        const yy = Math.min(base + 0.05, y + (l * k) / 5)
        const vv = clamp(v + 0.05 * Math.sin(yy * 3 + v * 9), -0.99, 0.99)
        pts.push([cx(yy) - side * vv * hw(yy), yy])
      }
      const fine = n > N * 0.45
      stroke(pts, fine ? rng.range(0.008, 0.02) : rng.range(0.025, 0.05), vary(rng, bark(v, y), 0.16, 0.012), { dry: 0.6, streak: 0.16, taperIn: 0.25, taperOut: 0.45, body: 1.3 })
    }
  }
  const bough = (x, y, side, len, droop, tone = 1) => {
    // side: direction it reaches
    const spine = (u) => [x + side * len * u, y + droop * u * u - 0.05 * Math.sin(u * 3)]
    stroke([spine(0), spine(0.3), spine(0.6), spine(1)], 0.03, hex('#2a1a16'), { taperOut: 0.8 })
    const sprays = Math.round(len * 26)
    for (let k = 0; k < sprays; k++) {
      const u = rng() ** 0.8
      const [sx, sy] = spine(u)
      const l = len * rng.range(0.12, 0.3) * (1.1 - 0.45 * u)
      const a = rng.range(0.25, 1.25)
      const dir = rng.chance(0.86) ? side : -side
      const ex = sx + dir * Math.cos(a) * l, ey = sy + Math.sin(a) * l
      const needles = Math.round(l * 85)
      const c0 = mix(hex('#0c261d'), hex('#2f5a3a'), rng() * 0.7)
      stroke([[sx, sy], [(sx + ex) / 2, (sy + ey) / 2 - 0.01], [ex, ey]], 0.012, scale(c0, 0.8), { taperOut: 0.6 })
      for (let q = 0; q < needles; q++) {
        const t = q / needles, w = 0.075 * (1 - 0.65 * t)
        const px0 = sx + (ex - sx) * t, py0 = sy + (ey - sy) * t
        for (const s of [-1, 1]) {
          const na = Math.atan2(ey - sy, ex - sx) + s * rng.range(0.7, 1.05)
          const lit = clamp((0.15 + 0.7 * t) * rng.range(0.1, 1.1)) * tone
          stroke([[px0, py0], [px0 + Math.cos(na) * w, py0 + Math.sin(na) * w + 0.008]], 0.011, vary(rng, mix(c0, hex('#c99b52'), lit * 0.55), 0.12), { taperOut: 0.7, taperIn: 0.1 })
        }
      }
    }
  }
  const fern = (x, y, size, count, tilt = 0) => {
    const fronds = []
    for (let k = 0; k < count; k++) fronds.push(-Math.PI / 2 + tilt + (k / (count - 1) - 0.5) * 2.7 + rng.gauss() * 0.07)
    fronds.sort((p, q) => Math.abs(q + Math.PI / 2) - Math.abs(p + Math.PI / 2))
    for (const a of fronds) {
      const L = size * rng.range(0.75, 1.1), curl = Math.cos(a) * 1.0
      const spine = (u) => {
        const aa = a + curl * u * u * 0.95
        return [x + Math.cos(aa) * L * u, y + Math.sin(aa) * L * u * 0.95]
      }
      const deep = rng()
      const base = mix(hex('#0b2219'), hex('#24513a'), deep)
      const moonSide = Math.sign(MOON.x - x) * Math.cos(a)
      const lit = mix(hex('#5f8f58'), hex('#e6b65a'), clamp(0.5 * rng() + 0.5 * Math.max(0, moonSide)))
      const n = Math.round(L * 34)
      for (let q = 1; q <= n; q++) {
        const u = q / n, [ax, ay] = spine(u), [bx, by] = spine(Math.min(1.02, u + 0.03))
        const dir = Math.atan2(by - ay, bx - ax)
        const w = L * 0.17 * Math.sin(Math.PI * Math.min(1, u * 0.92 + 0.1)) ** 0.8 * (1 - 0.35 * u)
        for (const s of [-1, 1]) {
          const na = dir + s * 1.15
          const k = clamp(0.04 + 0.42 * u + 0.34 * moonSide) * rng.range(0.3, 1) * (0.55 + 0.6 * deep) * (s * Math.cos(dir) < 0 ? 1 : 0.4)
          stroke([[ax, ay], [ax + Math.cos(na) * w * 0.6, ay + Math.sin(na) * w * 0.6], [ax + Math.cos(na - s * 0.25) * w, ay + Math.sin(na - s * 0.25) * w]], 0.02 * (size / 0.9), vary(rng, mix(base, lit, k), 0.1), { taperIn: 0.05, taperOut: 0.7, dry: 0.2, streak: 0.1 })
        }
      }
      stroke([0, 0.25, 0.5, 0.75, 1].map(spine), 0.012, mix(base, lit, 0.35), { taperOut: 0.8 })
    }
  }
  bigTrunk(-1, 0.16, 0.74, 9.35)
  bigTrunk(1, 0.12, 0.66, 9.25)
  for (const [y, len, droop] of [[0.62, 1.05, 0.34], [1.12, 0.72, 0.4], [1.95, 0.5, 0.34], [0.36, 1.45, 0.12]]) bough(FRAME.x0 + 0.42, y, 1, len, droop)
  for (const [y, len, droop] of [[0.4, 0.62, 0.2], [2.02, 0.5, 0.36], [2.75, 0.34, 0.26]]) bough(FRAME.x1 - 0.36, y, -1, len, droop)
  fern(1.75, 10.12, 0.62, 13, 0.1)
  fern(6.75, 10.14, 0.6, 13, -0.1)
  fern(0.62, 9.75, 1.0, 15, 0.25)
  fern(7.9, 9.72, 0.98, 15, -0.25)
  fern(1.12, 10.2, 0.85, 15, 0.1)
  fern(7.36, 10.22, 0.85, 15, -0.1)

  // ---------- the islet the guitar-tree stands on ----------
  const isl = (x) => WATERLINE + 0.2 - 0.17 * Math.sqrt(Math.max(0, 1 - ((x - MARK.x) / 0.98) ** 2))
  for (let n = 0; n < 420; n++) {
    const x = MARK.x + rng.range(-0.97, 0.97), y0 = isl(x)
    const y = y0 + rng() * (WATERLINE + 0.24 - y0), l = rng.range(0.05, 0.2)
    stroke([[x - l / 2, y], [x + l / 2, y]], rng.range(0.018, 0.035), vary(rng, y - y0 < 0.02 ? hex('#8a6a3a') : hex('#152a22'), 0.14, 0.012), { dry: 0.3 })
  }
  for (let n = 0; n < 260; n++) {
    const x = MARK.x + rng.gauss() * 0.48
    if (Math.abs(x - MARK.x) > 0.95) continue
    const y = isl(x) + 0.03, h = rng.range(0.05, 0.15), b = rng.gauss() * 0.04
    stroke([[x, y], [x + b * 0.4, y - h * 0.6], [x + b, y - h]], 0.009, vary(rng, mix(hex('#17352a'), hex('#a8813f'), rng() ** 2), 0.1), { taperOut: 0.8 })
  }

  // ---------- the logo: the mark's own linework over fresh paint ----------
  if (mark) {
    log('mark')
    const { w: mw, h: mh, ink, fill, solid } = mark
    const L = new Painting(mw, mh, C.amber)
    const mrng = makeRng(seed + 99)
    const ms = (pts, w, c, o) => L.stroke(pts.map(([x, y]) => [x * mw, y * mh]), Math.max(1.1, w * mh), c, o)
    // regions of the drawing, in fractions of its width and height
    const at = (table, y) => ramp(table.map(([p, v]) => [p, [v, 0, 0]]), y)[0]
    const trunkL = (y) => at([[0.2, 0.355], [0.28, 0.33], [0.34, 0.3], [0.56, 0.3], [0.58, 0.35], [0.66, 0.365]], y)
    const trunkR = (y) => at([[0.2, 0.497], [0.27, 0.515], [0.31, 0.53], [0.34, 0.6], [0.56, 0.6], [0.58, 0.545], [0.66, 0.54]], y)
    // fresh ground colours first, so no bare board shows between strokes
    const trunkTop = (x) => 0.194 + 0.05 * Math.max(0, x - 0.36)
    const isTrunk = (x, y) => y > trunkTop(x) && y < 0.585 && x > trunkL(y) && x < trunkR(y)
    // guitar body: sunburst
    const burst = (x, y) => {
      const d = Math.hypot((x - 0.5) / 0.49, (y - 0.812) / 0.2)
      return ramp([[0, hex('#fbdc8e')], [0.35, hex('#f3bd5c')], [0.62, hex('#dd8a3c')], [0.84, hex('#ab4a2e')], [1.02, hex('#6e2429')]], d + 0.05 * fbm(x * 6, y * 9, 2))
    }
    L.wash(0, 0, mw, mh, (qx, qy) => {
      const x = qx / mw, y = qy / mh
      return [...(isTrunk(x, y) ? hex('#a04e33') : y < 0.45 ? hex('#1f4d37') : burst(x, y)), 1]
    })
    for (let n = 0; n < 2600; n++) {
      const x = mrng(), y = mrng.range(0.56, 1), l = mrng.range(0.02, 0.07)
      ms([[x, y - l / 2], [x + 0.004, y], [x, y + l / 2]], mrng.range(0.003, 0.008), vary(mrng, burst(x, y), 0.035, 0.012), { streak: 0.07, dry: 0.3 })
    }
    // crown
    for (let n = 0; n < 3200; n++) {
      const x = mrng(), y = mrng.range(0, 0.34)
      // lobes catch light on their upper left, fall to shadow below
      const lobe = fbm(x * 4.2 + 3, y * 13, 2) - fbm(x * 4.2 + 3.35, y * 13 + 0.5, 2)
      const shade = 0.5 + 1.5 * lobe + 0.5 * fbm(x * 9, y * 28, 2) - 0.45 * smooth(0.08, 0.32, y)
      const c = ramp([[0, hex('#12382b')], [0.35, hex('#265c40')], [0.62, hex('#4a7f4b')], [0.85, hex('#8ba656')], [1.1, hex('#cfc46c')]], shade + mrng.gauss() * 0.12)
      const l = mrng.range(0.006, 0.016), a = 1.1 + (x - 0.5) * -1.3 + mrng.gauss() * 0.3
      ms([[x, y], [x + (Math.cos(a) * l * mh) / mw, y + Math.sin(a) * l]], mrng.range(0.0035, 0.007), vary(mrng, c, 0.07), { dry: 0.4, taperOut: 0.5 })
    }
    // trunk, running down into the strings
    for (let n = 0; n < 1500; n++) {
      const y = mrng.range(0.198, 0.655), v = mrng()
      const xl = trunkL(y), xr = trunkR(y), x = xl + (xr - xl) * v
      if (y < trunkTop(x) + 0.004) continue
      const fadeK = 1 - smooth(0.575, 0.65, y)
      if (!mrng.chance(fadeK)) continue
      let c = ramp([[0, hex('#7d3428')], [0.35, hex('#b45a38')], [0.65, hex('#d98a50')], [1, hex('#8c3d2b')]], v + mrng.gauss() * 0.1)
      c = scale(c, 0.82 + 0.45 * noise2(v * 7, y * 14))
      const l = mrng.range(0.015, 0.05)
      ms([[x, y], [x + 0.004, y + l * 0.5], [x, Math.min(0.66, y + l)]], mrng.range(0.0025, 0.006), vary(mrng, c, 0.07, 0.012), { dry: 0.5, taperIn: 0.15, taperOut: 0.4 })
    }
    const ox = Math.round(MARK.x * I - mw * mark.axis), oy = Math.round(MARK.bottom * I - mh)
    P.place(L, solid, ox, oy)
    // the artist's ink, untouched
    const inkLayer = new Painting(mw, mh, hex('#0c1d17'))
    P.place(inkLayer, ink, ox, oy)
  }

  // ---------- tap-to-tip: a guitar-pick trail marker nailed to the redwood ----------
  if (pick) {
    log('pick')
    const { w: pw, h: ph, mask, soft } = pick
    const ox = Math.round(PICK.x * I - pw / 2), oy = Math.round(PICK.y * I - ph / 2)
    const pr = makeRng(seed + 5)
    const shade = new Painting(pw, ph, hex('#050f0c'))
    P.place(shade, soft, ox + Math.round(0.05 * I), oy + Math.round(0.07 * I), 0.75)
    const L = new Painting(pw, ph, hex('#e9b14e'))
    const face = (x, y) => mix(hex('#f6cf6c'), hex('#dd9a3a'), clamp(0.75 * y + 0.35 * Math.abs(x - 0.45)))
    for (let n = 0; n < 1500; n++) {
      const x = pr(), y = pr(), l = pr.range(0.1, 0.35)
      L.stroke([[x * pw, y * ph], [(x + l / 2) * pw, (y - 0.012) * ph], [(x + l) * pw, y * ph]], pr.range(0.02, 0.05) * I, vary(pr, face(x, y), 0.03, 0.01), { streak: 0.05, dry: 0.3, body: 0.6 })
    }
    const rim = new Painting(pw, ph, C.burgundy)
    P.place(rim, mask, ox, oy)
    P.place(L, pick.face, ox, oy)
    for (const nx of [-0.6, 0.6]) {
      const x = (PICK.x + nx) * I, y = (PICK.y - PICK.h / 2 + 0.27) * I
      P.dot(x + 0.008 * I, y + 0.01 * I, 0.036 * I, hex('#7a4a1c'), 0.7)
      P.dot(x, y, 0.033 * I, hex('#3a2a22'))
      P.dot(x - 0.009 * I, y - 0.01 * I, 0.012 * I, hex('#e9d3a4'), 0.9)
    }
  }

  // ---------- the lettering ----------
  if (word) {
    log('lettering')
    const off = 0.03 * I
    for (const { m: mk, x, y } of word) {
      // soft pocket of dusk behind the letters, then a hard poster shadow
      const shade = new Painting(mk.w, mk.h, hex('#07181a'))
      for (let k = 3; k >= 1; k--) P.place(shade, mk.soft, x + Math.round(off * 0.4), y + Math.round(off * 0.4), 0.22)
      for (let k = Math.ceil(off); k >= 1; k--) P.place(shade, mk.mask, x + k, y + k, 0.96)
      const L = new Painting(mk.w, mk.h, C.cream)
      const lr = makeRng(seed + mk.w)
      for (let n = 0; n < 1100; n++) {
        const px0 = lr() * mk.w, py0 = lr() * mk.h, l = lr.range(0.08, 0.3) * I, t = py0 / mk.h
        L.stroke([[px0, py0], [px0 + l * 0.5, py0 - l * 0.02], [px0 + l, py0 + l * 0.03]], lr.range(0.03, 0.06) * I, vary(lr, mix(hex('#fffaeb'), hex('#f7e3b6'), smooth(0.25, 1.1, t)), 0.012, 0.008), { streak: 0.025, dry: 0.3, body: 0.45 })
      }
      P.place(L, mk.mask, x, y)
    }
  }

  return { P, W, H, I, module: m }
}

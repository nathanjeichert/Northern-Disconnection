// A small software paintbrush: strokes are laid one at a time into a float
// pixel buffer, each with its own bristle streaks, paint load and thickness.
// Thickness is kept in a height map so the finished painting can be lit from
// the side, the way real paint catches a lamp.

// ---------- randomness & noise ----------
export function makeRng(seed) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const rng = () => next()
  rng.range = (lo, hi) => lo + (hi - lo) * next()
  rng.gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(6.2831853 * next())
  rng.pick = (list) => list[Math.floor(next() * list.length)]
  rng.chance = (p) => next() < p
  return rng
}

const hash2 = (x, y) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const fade = (t) => t * t * (3 - 2 * t)

/** Value noise in 0..1. */
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y)
  const fx = fade(x - xi), fy = fade(y - yi)
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1)
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}
/** Fractal noise, centred on 0, roughly -0.5..0.5. */
export function fbm(x, y, octaves = 4) {
  let sum = 0, amp = 0.5, norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x + i * 17.3, y - i * 9.1)
    norm += amp
    amp *= 0.5
    x *= 2.03
    y *= 2.03
  }
  return sum / norm - 0.5
}

// ---------- colour ----------
export const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255)
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export const scale = (c, k) => [c[0] * k, c[1] * k, c[2] * k]
export const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v)
export const smooth = (lo, hi, v) => fade(clamp((v - lo) / (hi - lo)))
/** Piecewise-linear colour ramp: stops = [[position, colour], ...]. */
export function ramp(stops, t) {
  if (t <= stops[0][0]) return stops[0][1]
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      return mix(stops[i - 1][1], stops[i][1], (t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]))
    }
  }
  return stops[stops.length - 1][1]
}
/** Nudge a colour the way a half-mixed palette does: value plus warm/cool. */
export function vary(rng, c, value = 0.05, temp = 0.02) {
  const v = 1 + rng.gauss() * value, w = rng.gauss() * temp
  return [clamp(c[0] * v + w), clamp(c[1] * v + w * 0.2), clamp(c[2] * v - w)]
}

// ---------- canvas ----------
export class Painting {
  constructor(width, height, base = [0, 0, 0]) {
    this.w = width
    this.h = height
    const n = width * height
    this.r = new Float32Array(n).fill(base[0])
    this.g = new Float32Array(n).fill(base[1])
    this.b = new Float32Array(n).fill(base[2])
    this.z = new Float32Array(n) // paint thickness
    this.a = new Float32Array(n) // coverage (for separate layers)
    this.mark = new Int32Array(n)
    this.strokeId = 0
    this.clip = null // [x0, y0, x1, y1]
  }

  get(x, y) {
    x = clamp(Math.round(x), 0, this.w - 1)
    y = clamp(Math.round(y), 0, this.h - 1)
    const i = y * this.w + x
    return [this.r[i], this.g[i], this.b[i]]
  }

  /**
   * One brush stroke along `pts` ([[x, y], ...] in pixels).
   *   width    full width in px
   *   alpha    paint opacity
   *   streak   how strongly bristles show (value variation across the stroke)
   *   dry      0 = fully loaded to the end, 1 = runs dry
   *   taperIn / taperOut   fraction of the length over which it swells/thins
   *   body     paint thickness
   *   square   flat ends and an even width, for the pixel cells
   *   color2   optional second colour picked up on one side of the brush
   */
  stroke(pts, width, color, opts = {}) {
    const { alpha = 0.95, streak = 0.1, dry = 0.35, taperIn = 0.08, taperOut = 0.3, body = 1, color2 = null, seed = 0, square = false } = opts
    const n = pts.length
    if (n < 2) return
    const id = ++this.strokeId
    const half = width / 2
    const lens = [0]
    for (let i = 1; i < n; i++) lens.push(lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    const total = lens[n - 1] || 1
    const [cx0, cy0, cx1, cy1] = this.clip ?? [0, 0, this.w, this.h]
    const { r, g, b, z, a, mark, w } = this
    const sx = (seed * 91.7 + id * 13.37) % 4096
    const bristles = Math.max(2, width / 2.6)
    for (let s = 0; s < n - 1; s++) {
      const [ax, ay] = pts[s], [bx, by] = pts[s + 1]
      const dx = bx - ax, dy = by - ay
      const len = Math.hypot(dx, dy)
      if (len < 1e-6) continue
      const ux = dx / len, uy = dy / len
      const pad = half + 1.5
      const x0 = Math.max(cx0, Math.floor(Math.min(ax, bx) - pad)), x1 = Math.min(cx1 - 1, Math.ceil(Math.max(ax, bx) + pad))
      const y0 = Math.max(cy0, Math.floor(Math.min(ay, by) - pad)), y1 = Math.min(cy1 - 1, Math.ceil(Math.max(ay, by) + pad))
      const capA = s === 0 ? (square ? 0 : half * 0.6) : 1.2, capB = s === n - 2 ? (square ? 0 : half * 0.6) : 1.2
      for (let y = y0; y <= y1; y++) {
        const py = y + 0.5 - ay
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5 - ax
          const along = px * ux + py * uy
          if (along < -capA || along > len + capB) continue
          const across = -px * uy + py * ux
          if (across > pad || across < -pad) continue
          const i = y * w + x
          if (mark[i] === id) continue
          const u = clamp((lens[s] + along) / total)
          // width profile, with a slightly ragged edge
          let prof = 1
          if (!square && u < taperIn) prof *= Math.sqrt(u / taperIn + 0.05)
          if (!square && u > 1 - taperOut) prof *= Math.sqrt((1 - u) / taperOut + 0.02)
          const hw = half * prof
          const v = across / half
          const br = noise2(v * bristles + sx, u * 1.7 + sx * 0.31)
          const rag = hw * (0.9 + 0.22 * (noise2((lens[s] + along) * 0.11 + sx, v > 0 ? 7.7 : 3.1) - 0.5)) + 0.5
          let cov = clamp(rag - Math.abs(across) + 0.5)
          if (cov <= 0) continue
          // rounded ends
          if (along < 0 && s === 0) cov *= clamp(1 - (along * along + across * across) / (half * half) + 0.5)
          if (along > len && s === n - 2) cov *= clamp(1 - ((along - len) ** 2 + across * across) / (half * half) + 0.5)
          // bristles run out of paint toward the end
          const run = dry * smooth(0.35, 1, u)
          cov *= clamp(1.15 - run * (0.35 + 1.5 * (1 - br)))
          const k = alpha * cov
          if (k <= 0.003) continue
          mark[i] = id
          const value = 1 + (br - 0.5) * 2 * streak
          let cr = color[0], cg = color[1], cb = color[2]
          if (color2) {
            const m = smooth(-0.6, 0.9, v + (br - 0.5) * 0.9)
            cr += (color2[0] - cr) * m
            cg += (color2[1] - cg) * m
            cb += (color2[2] - cb) * m
          }
          r[i] += (cr * value - r[i]) * k
          g[i] += (cg * value - g[i]) * k
          b[i] += (cb * value - b[i]) * k
          a[i] += (1 - a[i]) * k
          const edge = smooth(0.45, 0.95, Math.abs(across) / (hw + 0.01))
          const relief = body * (0.35 + 0.75 * br + 0.35 * edge) * (1 - 0.5 * u)
          z[i] += (relief + z[i] * 0.25 - z[i]) * k
        }
      }
    }
  }

  /** A round touch of the brush tip. */
  dot(x, y, radius, color, alpha = 1) {
    const [cx0, cy0, cx1, cy1] = this.clip ?? [0, 0, this.w, this.h]
    for (let yy = Math.max(cy0, Math.floor(y - radius - 1)); yy < Math.min(cy1, y + radius + 1); yy++) {
      for (let xx = Math.max(cx0, Math.floor(x - radius - 1)); xx < Math.min(cx1, x + radius + 1); xx++) {
        const k = alpha * clamp(radius + 0.5 - Math.hypot(xx + 0.5 - x, yy + 0.5 - y))
        if (k <= 0) continue
        const i = yy * this.w + xx
        this.r[i] += (color[0] - this.r[i]) * k
        this.g[i] += (color[1] - this.g[i]) * k
        this.b[i] += (color[2] - this.b[i]) * k
      }
    }
  }

  /** Soft airbrush pass: fn(x, y) returns [r, g, b, alpha] or null. */
  wash(x0, y0, x1, y1, fn) {
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0))
    x1 = Math.min(this.w, Math.ceil(x1)); y1 = Math.min(this.h, Math.ceil(y1))
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const c = fn(x, y)
        if (!c || c[3] <= 0) continue
        const i = y * this.w + x, k = c[3]
        this.r[i] += (c[0] - this.r[i]) * k
        this.g[i] += (c[1] - this.g[i]) * k
        this.b[i] += (c[2] - this.b[i]) * k
        this.a[i] += (1 - this.a[i]) * k
        this.z[i] *= 1 - k * 0.4
      }
    }
  }

  /** Composite `layer` through a 0..1 mask (Float32Array, same size as layer) at x, y. */
  place(layer, mask, ox, oy, opacity = 1) {
    for (let y = 0; y < layer.h; y++) {
      const ty = y + oy
      if (ty < 0 || ty >= this.h) continue
      for (let x = 0; x < layer.w; x++) {
        const tx = x + ox
        if (tx < 0 || tx >= this.w) continue
        const j = y * layer.w + x, k = mask[j] * opacity
        if (k <= 0.002) continue
        const i = ty * this.w + tx
        this.r[i] += (layer.r[j] - this.r[i]) * k
        this.g[i] += (layer.g[j] - this.g[i]) * k
        this.b[i] += (layer.b[j] - this.b[i]) * k
        this.z[i] += (layer.z[j] - this.z[i]) * k
      }
    }
  }

  /** Light the paint surface and return 8-bit RGB. */
  finish({ relief = 0.05, grain = 0.012, paper = null } = {}) {
    const { w, h, z } = this
    const out = Buffer.alloc(w * h * 3)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        const zx = z[y * w + Math.min(w - 1, x + 1)] - z[y * w + Math.max(0, x - 1)]
        const zy = z[Math.min(h - 1, y + 1) * w + x] - z[Math.max(0, y - 1) * w + x]
        // lamp from the upper left
        let l = clamp((-zx * 0.6 - zy * 0.8) * relief, -0.16, 0.2)
        l += (hash2(x, y) - 0.5) * grain
        const lum = 0.35 + 0.65 * Math.max(this.r[i], this.g[i], this.b[i])
        for (let c = 0; c < 3; c++) {
          const v = c === 0 ? this.r[i] : c === 1 ? this.g[i] : this.b[i]
          out[i * 3 + c] = Math.round(clamp(v + l * lum) * 255)
        }
      }
    }
    return out
  }
}

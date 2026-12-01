/*
  The world's height field, again, in JavaScript — a port of heightGeo() in
  glsl-common.ts. The camera uses it to stay above the hills it flies over.
  Arithmetic is rounded to float32 at each step so it tracks the shader to
  well within the clearance the camera keeps; it does not need to be exact.
*/

const f = Math.fround
const fract = (x: number) => f(x - Math.floor(x))
const K = f(0.1031)
const C = f(33.33)

function hash12(px: number, py: number): number {
  let x = fract(f(px * K))
  let y = fract(f(py * K))
  let z = x
  const d = f(f(x * f(y + C)) + f(y * f(z + C)) + f(z * f(x + C)))
  x = f(x + d)
  y = f(y + d)
  z = f(z + d)
  return fract(f(f(x + y) * z))
}

function noise(px: number, py: number): number {
  const ix = Math.floor(px)
  const iy = Math.floor(py)
  const fx = px - ix
  const fy = py - iy
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
  const a = hash12(ix, iy)
  const b = hash12(ix + 1, iy)
  const c = hash12(ix, iy + 1)
  const d = hash12(ix + 1, iy + 1)
  return a + (b - a) * ux + (c + (d - c) * ux - (a + (b - a) * ux)) * uy
}

function fbm3(px: number, py: number): number {
  let v = 0
  let a = 0.5
  for (let i = 0; i < 3; i++) {
    v += a * noise(px, py)
    const nx = (0.8 * px + 0.6 * py) * 2.03 + 17.1
    const ny = (-0.6 * px + 0.8 * py) * 2.03 + 9.7
    px = nx
    py = ny
    a *= 0.5
  }
  return v
}

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

export const WL = 0.31
export const VS = 1.55

function carve(g: number, d: number): number {
  const valley = smoothstep(0.036, 0.006, d)
  g = g + (Math.min(g, WL + 0.05) - g) * valley * 0.86
  const channel = smoothstep(0.0062, 0.0016, d)
  return g + (Math.min(g, WL - 0.035) - g) * channel
}

/** Height of the ground above the water line at world (x, z). */
export function groundY(x: number, z: number): number {
  const qx = x
  const qy = -z
  const wx = fbm3(qx * 0.6 + 3.1, qy * 0.6 + 3.1)
  const wy = fbm3(qx * 0.6 + 8.3, qy * 0.6 + 8.3)
  const g = fbm3(qx + wx * 1.1, qy + wy * 1.1) + 0.047
  const d = Math.abs(noise((qx + wx * 2.1) * 0.115 + 4.7, (qy + wy * 2.1) * 0.115 + 1.3) - 0.5)
  return Math.max(carve(g, d) - WL, 0) * VS
}

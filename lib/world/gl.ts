/*
  The few WebGL2 conveniences the world needs: program compilation with a
  uniform cache, and just enough matrix maths for one perspective camera.
  No dependency — the whole engine is a handful of shaders.
*/

export type GL = WebGL2RenderingContext

export class Program {
  readonly program: WebGLProgram
  private readonly locs = new Map<string, WebGLUniformLocation | null>()

  constructor(
    private readonly gl: GL,
    program: WebGLProgram
  ) {
    this.program = program
  }

  use() {
    this.gl.useProgram(this.program)
  }

  loc(name: string): WebGLUniformLocation | null {
    let l = this.locs.get(name)
    if (l === undefined) {
      l = this.gl.getUniformLocation(this.program, name)
      this.locs.set(name, l)
    }
    return l
  }

  f(name: string, x: number) {
    this.gl.uniform1f(this.loc(name), x)
  }
  v2(name: string, x: number, y: number) {
    this.gl.uniform2f(this.loc(name), x, y)
  }
  v3(name: string, v: ArrayLike<number>) {
    this.gl.uniform3f(this.loc(name), v[0], v[1], v[2])
  }
  m4(name: string, m: Float32Array) {
    this.gl.uniformMatrix4fv(this.loc(name), false, m)
  }

  destroy() {
    this.gl.deleteProgram(this.program)
  }
}

export function buildProgram(gl: GL, vert: string, frag: string, label: string): Program | null {
  const compile = (type: number, src: string) => {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, src)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error(`[world] ${label} shader:`, gl.getShaderInfoLog(shader))
      gl.deleteShader(shader)
      return null
    }
    return shader
  }
  const vs = compile(gl.VERTEX_SHADER, vert)
  const fs = compile(gl.FRAGMENT_SHADER, frag)
  if (!vs || !fs) return null
  const program = gl.createProgram()
  if (!program) return null
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(`[world] ${label} link:`, gl.getProgramInfoLog(program))
    gl.deleteProgram(program)
    return null
  }
  return new Program(gl, program)
}

/* ------------------------------ camera ------------------------------ */

export type Vec3 = [number, number, number]

export interface CameraPose {
  /** Ground point the camera orbits, in world x / z (north is −z). */
  fx: number
  fz: number
  /** Height of that point above the water line. */
  fy: number
  /** Heading in radians, 0 = facing north, positive turns east. */
  yaw: number
  /** Elevation of the view direction in radians: −π/2 looks straight down. */
  pitch: number
  /** Distance from the focus point back to the eye. */
  dist: number
  /** Vertical field of view in radians. */
  fov: number
}

export interface CameraRig {
  pos: Vec3
  right: Vec3
  up: Vec3
  forward: Vec3
  viewProj: Float32Array
  tanHalf: number
  aspect: number
}

export function makeRig(): CameraRig {
  return {
    pos: [0, 0, 0],
    right: [1, 0, 0],
    up: [0, 0, -1],
    forward: [0, -1, 0],
    viewProj: new Float32Array(16),
    tanHalf: 0.2,
    aspect: 1,
  }
}

/**
 * Fills `rig` from an orbit pose. The right vector comes from the heading
 * alone, so looking straight down is not a special case: "up" on screen is
 * simply north.
 */
export function poseToRig(pose: CameraPose, aspect: number, near: number, far: number, rig: CameraRig) {
  const cy = Math.cos(pose.yaw)
  const sy = Math.sin(pose.yaw)
  const cp = Math.cos(pose.pitch)
  const sp = Math.sin(pose.pitch)
  const f: Vec3 = [sy * cp, sp, -cy * cp]
  const r: Vec3 = [cy, 0, sy]
  // up = right × forward
  const u: Vec3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
  const px = pose.fx - f[0] * pose.dist
  const py = pose.fy - f[1] * pose.dist
  const pz = pose.fz - f[2] * pose.dist
  rig.pos = [px, py, pz]
  rig.right = r
  rig.up = u
  rig.forward = f
  rig.aspect = aspect
  const t = Math.tan(pose.fov / 2)
  rig.tanHalf = t

  // projection * view, written out (column-major)
  const A = 1 / (t * aspect)
  const B = 1 / t
  const C = (far + near) / (near - far)
  const D = (2 * far * near) / (near - far)
  const tx = -(r[0] * px + r[1] * py + r[2] * pz)
  const ty = -(u[0] * px + u[1] * py + u[2] * pz)
  const tz = f[0] * px + f[1] * py + f[2] * pz
  const m = rig.viewProj
  // view rows: r, u, −f
  m[0] = A * r[0]
  m[1] = B * u[0]
  m[2] = C * -f[0]
  m[3] = f[0]
  m[4] = A * r[1]
  m[5] = B * u[1]
  m[6] = C * -f[1]
  m[7] = f[1]
  m[8] = A * r[2]
  m[9] = B * u[2]
  m[10] = C * -f[2]
  m[11] = f[2]
  m[12] = A * tx
  m[13] = B * ty
  m[14] = C * tz + D
  m[15] = -tz
}

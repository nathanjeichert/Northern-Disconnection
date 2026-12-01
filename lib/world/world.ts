import { buildProgram, makeRig, poseToRig, type CameraPose, type GL, type Program } from './gl'
import type { Mood } from './moods'
import { buildShaders, type WorldLook } from './shaders'

/*
  The site's world: one WebGL2 canvas holding a piece of imaginary Sonoma
  County. It only draws what it is told to — a camera pose, a mood, a clock.
  The director (./stage.ts) decides those; this file owns the GPU.

  Two ways of drawing, chosen per frame:

  • The sheet (drama 0, looking straight down): just the terrain pass,
    straight to the canvas at full resolution so the contour lines stay
    crisp. No depth buffer, no antialiasing — there are no edges to smooth.

  • The landscape (any tilt): sky → terrain → billboard redwoods →
    fireflies, into an offscreen multisampled target at a bounded
    resolution, then scaled onto the canvas. A depth pre-pass means the
    expensive terrain shading runs once per pixel however the hills
    overlap. Everything this needs is built lazily (see warm()).
*/

export interface WorldFrame {
  time: number
  pose: CameraPose
  mood: Mood
  /** 0 flat map … 1 landscape. */
  drama: number
  /** 0 → 1 as the linework first inks in. */
  ink: number
  /** Sky-framed looks: 0 dimmed behind text … 1 the full print. */
  gain: number
  /** Music level 0…1 and a decaying beat impulse (both 0 when silent). */
  pulse: number
  beat: number
  moonPhase: number
}

/** A hand-placed giant redwood: where it stands, and how tall (0…1 of the range). */
export interface Giant {
  x: number
  z: number
  size: number
  /** Where up the trunk the boughs begin (0…1 or a little over): bare trunk below. */
  bare: number
  seed: number
}

export interface WorldOptions {
  /** Which look inks the passes. */
  look?: WorldLook
  /** Fewer vertices and trees for phones. */
  lite?: boolean
  /** Giants that frame the pages (sky-framed looks). */
  giants?: Giant[]
}

export interface World {
  render: (frame: WorldFrame) => void
  /** Match the drawing buffer to the canvas's CSS size × scale. */
  resize: (scale: number) => void
  /** Build the landscape passes ahead of the first tilt. */
  warm: () => void
  /** Scale the landscape resolution (1 = default); the stage lowers it if frames run long. */
  setQuality: (q: number) => void
  destroy: () => void
  readonly lost: boolean
  /** True if the landscape passes could not be built: only the flat sheet can be drawn. */
  readonly flatOnly: boolean
}

const NEAR = 0.04
const FAR = 70
/** Side length of the terrain grid and of the repeating tree tile. */
const EXTENT = 30
/** Landscape resolution: at most this many CSS pixels per pixel, and this many pixels in all. */
const LANDSCAPE_SCALE = 1.3
const LANDSCAPE_PIXELS = 1_750_000

function mulberry(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Landscape {
  sky: Program
  trees: Program
  motes: Program
  depth: Program
  skyVao: WebGLVertexArrayObject
  treeVao: WebGLVertexArrayObject
  giantVao: WebGLVertexArrayObject | null
  giantCount: number
  moteVao: WebGLVertexArrayObject
  buffers: WebGLBuffer[]
  treeCount: number
  moteCount: number
}

interface Target {
  w: number
  h: number
  msaa: WebGLFramebuffer
  color: WebGLRenderbuffer
  depth: WebGLRenderbuffer
  resolve: WebGLFramebuffer
  texture: WebGLTexture
}

export function createWorld(canvas: HTMLCanvasElement, opts: WorldOptions = {}): World | null {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    powerPreference: 'low-power',
  }) as GL | null
  if (!gl) return null

  const lite = !!opts.lite
  const src = buildShaders(opts.look ?? 'survey')
  const giants = opts.giants ?? []
  const cells = lite ? 224 : 384
  const treeTarget = lite ? 15000 : 34000
  const moteCount = lite ? 260 : 520

  const terrain = buildProgram(gl, src.terrainVert, src.terrainFrag, 'terrain')
  if (!terrain) return null

  /* ---- terrain grid ---- */
  const cell = EXTENT / cells
  const side = cells + 1
  const gridPos = new Float32Array(side * side * 2)
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const k = (j * side + i) * 2
      gridPos[k] = (i - cells / 2) * cell
      gridPos[k + 1] = (j - cells / 2) * cell
    }
  }
  const gridIdx = new Uint32Array(cells * cells * 6)
  let n = 0
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const a = j * side + i
      const b = a + 1
      const c = a + side
      const d = c + 1
      gridIdx[n++] = a
      gridIdx[n++] = c
      gridIdx[n++] = b
      gridIdx[n++] = b
      gridIdx[n++] = c
      gridIdx[n++] = d
    }
  }
  const gridVao = gl.createVertexArray()
  gl.bindVertexArray(gridVao)
  const gridVbo = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, gridVbo)
  gl.bufferData(gl.ARRAY_BUFFER, gridPos, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const gridIbo = gl.createBuffer()
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gridIbo)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, gridIdx, gl.STATIC_DRAW)
  gl.bindVertexArray(null)

  let land: Landscape | null = null
  let landFailed = false
  let target: Target | null = null
  let quality = 1
  let cssW = 1
  let cssH = 1
  const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number)

  /** Sky, redwoods, fireflies and the depth pre-pass: only needed once the camera tilts. */
  const buildLandscape = (): Landscape | null => {
    const sky = buildProgram(gl, src.skyVert, src.skyFrag, 'sky')
    const trees = buildProgram(gl, src.treeVert, src.treeFrag, 'trees')
    const motes = buildProgram(gl, src.moteVert, src.moteFrag, 'motes')
    const depth = buildProgram(gl, src.terrainVert, src.terrainDepthFrag, 'depth')
    if (!sky || !trees || !motes || !depth) return null
    const buffers: WebGLBuffer[] = []
    const buffer = (data: Float32Array) => {
      const b = gl.createBuffer()!
      gl.bindBuffer(gl.ARRAY_BUFFER, b)
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
      buffers.push(b)
      return b
    }

    // sky: one triangle over the screen
    const skyVao = gl.createVertexArray()!
    gl.bindVertexArray(skyVao)
    buffer(new Float32Array([-1, -1, 3, -1, -1, 3]))
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

    // redwoods: instanced upright cards on a jittered grid
    const rand = mulberry(1967)
    const treeSide = Math.floor(Math.sqrt(treeTarget))
    const treeCount = treeSide * treeSide
    const treeBase = new Float32Array(treeCount * 2)
    const treeRnd = new Float32Array(treeCount * 4)
    for (let j = 0; j < treeSide; j++) {
      for (let i = 0; i < treeSide; i++) {
        const k = j * treeSide + i
        treeBase[k * 2] = ((i + rand()) / treeSide - 0.5) * EXTENT
        treeBase[k * 2 + 1] = ((j + rand()) / treeSide - 0.5) * EXTENT
        treeRnd[k * 4] = rand()
        treeRnd[k * 4 + 1] = rand()
        treeRnd[k * 4 + 2] = rand()
        treeRnd[k * 4 + 3] = rand()
      }
    }
    const treeVao = gl.createVertexArray()!
    gl.bindVertexArray(treeVao)
    buffer(new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]))
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    buffer(treeBase)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0)
    gl.vertexAttribDivisor(1, 1)
    buffer(treeRnd)
    gl.enableVertexAttribArray(2)
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0)
    gl.vertexAttribDivisor(2, 1)

    // the giants: the same card, placed by hand
    let giantVao: WebGLVertexArrayObject | null = null
    if (giants.length) {
      const gBase = new Float32Array(giants.length * 2)
      const gRnd = new Float32Array(giants.length * 4)
      giants.forEach((t, i) => {
        gBase[i * 2] = t.x
        gBase[i * 2 + 1] = t.z
        gRnd[i * 4] = t.size
        gRnd[i * 4 + 1] = t.seed
        gRnd[i * 4 + 2] = t.bare
        gRnd[i * 4 + 3] = (t.seed * 7.31) % 1
      })
      giantVao = gl.createVertexArray()!
      gl.bindVertexArray(giantVao)
      buffer(new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]))
      gl.enableVertexAttribArray(0)
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
      buffer(gBase)
      gl.enableVertexAttribArray(1)
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0)
      gl.vertexAttribDivisor(1, 1)
      buffer(gRnd)
      gl.enableVertexAttribArray(2)
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0)
      gl.vertexAttribDivisor(2, 1)
    }

    // fireflies
    const moteSeed = new Float32Array(moteCount * 4)
    for (let i = 0; i < moteCount * 4; i++) moteSeed[i] = rand()
    const moteVao = gl.createVertexArray()!
    gl.bindVertexArray(moteVao)
    buffer(moteSeed)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)

    return { sky, trees, motes, depth, skyVao, treeVao, giantVao, giantCount: giants.length, moteVao, buffers, treeCount, moteCount }
  }

  const warm = () => {
    if (land || landFailed) return
    land = buildLandscape()
    if (!land) landFailed = true
  }

  const dropTarget = () => {
    if (!target) return
    gl.deleteFramebuffer(target.msaa)
    gl.deleteFramebuffer(target.resolve)
    gl.deleteRenderbuffer(target.color)
    gl.deleteRenderbuffer(target.depth)
    gl.deleteTexture(target.texture)
    target = null
  }

  /** The offscreen landscape target, (re)built when its size changes. */
  const ensureTarget = (): Target | null => {
    let s = Math.min(LANDSCAPE_SCALE, Math.sqrt(LANDSCAPE_PIXELS / Math.max(1, cssW * cssH))) * quality
    s = Math.min(s, canvas.width / Math.max(1, cssW))
    const w = Math.max(2, Math.round(cssW * s))
    const h = Math.max(2, Math.round(cssH * s))
    if (target && target.w === w && target.h === h) return target
    dropTarget()
    const msaa = gl.createFramebuffer()
    const resolve = gl.createFramebuffer()
    const color = gl.createRenderbuffer()
    const depth = gl.createRenderbuffer()
    const texture = gl.createTexture()
    if (!msaa || !resolve || !color || !depth || !texture) return null
    gl.bindRenderbuffer(gl.RENDERBUFFER, color)
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h)
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h)
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
    const okA = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, resolve)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    const okB = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    target = { w, h, msaa, color, depth, resolve, texture }
    if (!okA || !okB) {
      dropTarget()
      return null
    }
    return target
  }

  const rig = makeRig()
  let lost = false
  const onLost = (e: Event) => {
    e.preventDefault()
    lost = true
  }
  canvas.addEventListener('webglcontextlost', onLost)

  const applyMood = (p: Program, f: WorldFrame, sun: [number, number, number], w: number, h: number) => {
    const m = f.mood
    p.v2('u_res', w, h)
    p.f('u_t', f.time)
    p.f('u_ink', f.ink)
    p.f('u_drama', f.drama)
    p.f('u_gain', f.gain)
    p.v3('u_camPos', rig.pos)
    p.v3('u_sunDir', sun)
    p.v3('u_sunCol', m.sunCol)
    p.f('u_sunSize', m.sunSize)
    p.f('u_stars', m.stars)
    p.f('u_moon', m.moon)
    p.v3('u_zenith', m.zenith)
    p.v3('u_mid', m.mid)
    p.v3('u_horizon', m.horizon)
    p.v3('u_glow', m.glow)
    p.f('u_fogDensity', m.fogDensity)
    p.f('u_mist', m.mist)
    p.v3('u_mistCol', m.mistCol)
    p.v3('u_lit', m.lit)
    p.v3('u_shade', m.shade)
    p.v3('u_far', m.far)
    p.v3('u_trunk', m.trunk)
    p.v3('u_line', m.line)
    p.v3('u_rest', m.rest)
    p.f('u_pulse', f.pulse)
    p.f('u_beat', f.beat)
  }

  const render = (f: WorldFrame) => {
    if (lost) return
    const m = f.mood
    const ce = Math.cos(m.sunEl)
    const sun: [number, number, number] = [Math.sin(m.sunAz) * ce, Math.sin(m.sunEl), -Math.cos(m.sunAz) * ce]
    // fireflies belong to the landscape, but music brings them out over the flat map too
    const moteAmt = m.motes * Math.max(f.drama, Math.min(1, f.pulse * 2.4)) * (0.45 + 0.55 * f.gain)

    // tilted at all, it is a landscape; fireflies alone can still be drawn over the sheet
    if (f.drama > 0.002 || moteAmt > 0.01) warm()
    const tgt = f.drama > 0.002 && land ? ensureTarget() : null
    const w = tgt ? tgt.w : canvas.width
    const h = tgt ? tgt.h : canvas.height

    gl.bindFramebuffer(gl.FRAMEBUFFER, tgt ? tgt.msaa : null)
    gl.viewport(0, 0, w, h)
    poseToRig(f.pose, w / h, NEAR, FAR, rig)

    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    gl.depthMask(true)
    gl.colorMask(true, true, true, true)
    gl.clearColor(0.047, 0.137, 0.094, 1)
    gl.clear(tgt ? gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT : gl.COLOR_BUFFER_BIT)

    // keep the grid (and the tree tile) under what the camera can see:
    // centred on the focus when looking down, pushed ahead when looking out
    const fwdLen = Math.hypot(rig.forward[0], rig.forward[2]) || 1
    const ahead = EXTENT * 0.3 * f.drama
    const cx = rig.pos[0] * f.drama + f.pose.fx * (1 - f.drama) + (rig.forward[0] / fwdLen) * ahead
    const cz = rig.pos[2] * f.drama + f.pose.fz * (1 - f.drama) + (rig.forward[2] / fwdLen) * ahead
    const ox = Math.round(cx / cell) * cell
    const oz = Math.round(cz / cell) * cell

    if (tgt && land) {
      // sky first, behind everything
      gl.depthMask(false)
      land.sky.use()
      applyMood(land.sky, f, sun, w, h)
      land.sky.v3('u_camR', rig.right)
      land.sky.v3('u_camU', rig.up)
      land.sky.v3('u_camF', rig.forward)
      land.sky.f('u_tanHalf', rig.tanHalf)
      land.sky.f('u_aspect', rig.aspect)
      land.sky.f('u_moonPhase', f.moonPhase)
      gl.bindVertexArray(land.skyVao)
      gl.drawArrays(gl.TRIANGLES, 0, 3)

      // depth only: find the nearest hillside at every pixel
      gl.enable(gl.DEPTH_TEST)
      gl.depthFunc(gl.LESS)
      gl.depthMask(true)
      gl.colorMask(false, false, false, false)
      land.depth.use()
      land.depth.m4('u_viewProj', rig.viewProj)
      land.depth.v2('u_origin', ox, oz)
      gl.bindVertexArray(gridVao)
      gl.drawElements(gl.TRIANGLES, gridIdx.length, gl.UNSIGNED_INT, 0)
      gl.colorMask(true, true, true, true)
      gl.depthFunc(gl.LEQUAL)
      gl.depthMask(false)
    }

    terrain.use()
    applyMood(terrain, f, sun, w, h)
    terrain.m4('u_viewProj', rig.viewProj)
    terrain.v2('u_origin', ox, oz)
    gl.bindVertexArray(gridVao)
    gl.drawElements(gl.TRIANGLES, gridIdx.length, gl.UNSIGNED_INT, 0)

    if (tgt && land) {
      gl.depthFunc(gl.LESS)
      gl.depthMask(true)
      const grow = Math.min(1, Math.max(0, (f.drama - 0.04) / 0.7))
      if (grow > 0.003) {
        gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
        land.trees.use()
        applyMood(land.trees, f, sun, w, h)
        land.trees.m4('u_viewProj', rig.viewProj)
        land.trees.v3('u_camR', rig.right)
        land.trees.v2('u_tileCenter', ox, oz)
        land.trees.f('u_tile', EXTENT)
        land.trees.f('u_treeScale', 0.36)
        land.trees.f('u_grow', grow * grow * (3 - 2 * grow))
        land.trees.f('u_giant', 0)
        gl.bindVertexArray(land.treeVao)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, land.treeCount)
        if (land.giantVao) {
          land.trees.f('u_giant', 1)
          gl.bindVertexArray(land.giantVao)
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, land.giantCount)
        }
        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
      }

    }

    if (land && moteAmt > 0.01) {
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.depthMask(false)
      land.motes.use()
      land.motes.m4('u_viewProj', rig.viewProj)
      land.motes.v3('u_camPos', rig.pos)
      // around the eye when looking out; around what the map shows when looking down
      const reach = 3.2 * f.drama
      land.motes.v3('u_boxCenter', [
        rig.pos[0] + (rig.forward[0] / fwdLen) * reach,
        0,
        rig.pos[2] + (rig.forward[2] / fwdLen) * reach,
      ])
      land.motes.f('u_box', 7)
      land.motes.f('u_t', f.time)
      land.motes.f('u_px', h / (2 * rig.tanHalf))
      land.motes.f('u_beat', f.beat)
      land.motes.f('u_pulse', f.pulse)
      land.motes.v3('u_moteCol', m.moteCol)
      land.motes.f('u_moteAmt', moteAmt)
      gl.bindVertexArray(land.moteVao)
      gl.drawArrays(gl.POINTS, 0, land.moteCount)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    }

    if (tgt) {
      // resolve the samples, then scale onto the canvas
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, tgt.msaa)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, tgt.resolve)
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, tgt.resolve)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null)
      gl.blitFramebuffer(0, 0, w, h, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.LINEAR)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    }
    gl.bindVertexArray(null)
  }

  const resize = (scale: number) => {
    const rect = canvas.getBoundingClientRect()
    cssW = Math.max(1, rect.width)
    cssH = Math.max(1, rect.height)
    const w = Math.max(2, Math.round(cssW * scale))
    const h = Math.max(2, Math.round(cssH * scale))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
  }

  const destroy = () => {
    canvas.removeEventListener('webglcontextlost', onLost)
    dropTarget()
    terrain.destroy()
    gl.deleteBuffer(gridVbo)
    gl.deleteBuffer(gridIbo)
    gl.deleteVertexArray(gridVao)
    if (land) {
      for (const p of [land.sky, land.trees, land.motes, land.depth]) p.destroy()
      for (const b of land.buffers) gl.deleteBuffer(b)
      for (const v of [land.skyVao, land.treeVao, land.moteVao]) gl.deleteVertexArray(v)
    }
  }

  return {
    render,
    resize,
    warm,
    setQuality: (q: number) => {
      quality = Math.min(1, Math.max(0.5, q))
    },
    destroy,
    get lost() {
      return lost
    },
    get flatOnly() {
      return landFailed
    },
  }
}

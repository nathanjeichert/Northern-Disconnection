import { buildProgram, makeRig, poseToRig, type CameraPose, type GL, type Program } from './gl'
import type { Mood } from './moods'
import { MOTE_FRAG, MOTE_VERT, SKY_FRAG, SKY_VERT, TERRAIN_FRAG, TERRAIN_VERT, TREE_FRAG, TREE_VERT } from './shaders'

/*
  The site's world: one WebGL2 canvas holding a piece of imaginary Sonoma
  County. It only draws what it is told to — a camera pose, a mood, a clock.
  The director (./director.ts) decides those; this file owns the GPU.

  Passes, back to front: sky → terrain grid → billboard redwoods → fireflies.
  Looking straight down (drama 0) only the terrain pass runs, and it draws
  the familiar contour sheet.
*/

export interface WorldFrame {
  time: number
  pose: CameraPose
  mood: Mood
  /** 0 flat map … 1 landscape. */
  drama: number
  /** 0 → 1 as the linework first inks in. */
  ink: number
  /** Music level 0…1 and a decaying beat impulse (both 0 when silent). */
  pulse: number
  beat: number
  moonPhase: number
}

export interface WorldOptions {
  /** Fewer vertices and trees for phones. */
  lite?: boolean
}

export interface World {
  render: (frame: WorldFrame) => void
  /** Match the drawing buffer to the canvas's CSS size × scale. */
  resize: (scale: number) => void
  destroy: () => void
  readonly lost: boolean
}

const NEAR = 0.04
const FAR = 70
/** Side length of the terrain grid and of the repeating tree tile. */
const EXTENT = 30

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

export function createWorld(canvas: HTMLCanvasElement, opts: WorldOptions = {}): World | null {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    depth: true,
    stencil: false,
    premultipliedAlpha: false,
    powerPreference: 'low-power',
  }) as GL | null
  if (!gl) return null

  const lite = !!opts.lite
  const cells = lite ? 224 : 384
  const treeCount = lite ? 15000 : 34000
  const moteCount = lite ? 260 : 520

  const terrain = buildProgram(gl, TERRAIN_VERT, TERRAIN_FRAG, 'terrain')
  const sky = buildProgram(gl, SKY_VERT, SKY_FRAG, 'sky')
  const trees = buildProgram(gl, TREE_VERT, TREE_FRAG, 'trees')
  const motes = buildProgram(gl, MOTE_VERT, MOTE_FRAG, 'motes')
  if (!terrain || !sky || !trees || !motes) return null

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

  /* ---- sky: one triangle over the screen ---- */
  const skyVao = gl.createVertexArray()
  gl.bindVertexArray(skyVao)
  const skyVbo = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

  /* ---- redwoods: instanced upright cards on a jittered grid ---- */
  const rand = mulberry(1967)
  const treeSide = Math.floor(Math.sqrt(treeCount))
  const treeN = treeSide * treeSide
  const treeBase = new Float32Array(treeN * 2)
  const treeRnd = new Float32Array(treeN * 4)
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
  const treeVao = gl.createVertexArray()
  gl.bindVertexArray(treeVao)
  const cornerVbo = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, cornerVbo)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const baseVbo = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, baseVbo)
  gl.bufferData(gl.ARRAY_BUFFER, treeBase, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0)
  gl.vertexAttribDivisor(1, 1)
  const rndVbo = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, rndVbo)
  gl.bufferData(gl.ARRAY_BUFFER, treeRnd, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(2)
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0)
  gl.vertexAttribDivisor(2, 1)

  /* ---- fireflies ---- */
  const moteSeed = new Float32Array(moteCount * 4)
  for (let i = 0; i < moteCount * 4; i++) moteSeed[i] = rand()
  const moteVao = gl.createVertexArray()
  gl.bindVertexArray(moteVao)
  const moteVbo = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, moteVbo)
  gl.bufferData(gl.ARRAY_BUFFER, moteSeed, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0)
  gl.bindVertexArray(null)

  const rig = makeRig()
  let lost = false
  const onLost = (e: Event) => {
    e.preventDefault()
    lost = true
  }
  canvas.addEventListener('webglcontextlost', onLost)

  const applyMood = (p: Program, f: WorldFrame, sun: [number, number, number]) => {
    const m = f.mood
    p.v2('u_res', canvas.width, canvas.height)
    p.f('u_t', f.time)
    p.f('u_ink', f.ink)
    p.f('u_drama', f.drama)
    p.v3('u_camPos', rig.pos)
    p.v3('u_sunDir', sun)
    p.v3('u_sunCol', m.sunCol)
    p.f('u_sunSize', m.sunSize)
    p.f('u_stars', m.stars)
    p.f('u_moon', m.moon)
    p.v3('u_zenith', m.zenith)
    p.v3('u_horizon', m.horizon)
    p.v3('u_glow', m.glow)
    p.f('u_fogDensity', m.fogDensity)
    p.f('u_mist', m.mist)
    p.v3('u_mistCol', m.mistCol)
    p.v3('u_lit', m.lit)
    p.v3('u_shade', m.shade)
    p.v3('u_line', m.line)
    p.f('u_pulse', f.pulse)
    p.f('u_beat', f.beat)
    p.f('u_paper', 1)
  }

  const render = (f: WorldFrame) => {
    if (lost) return
    const w = canvas.width
    const h = canvas.height
    gl.viewport(0, 0, w, h)
    poseToRig(f.pose, w / h, NEAR, FAR, rig)

    const m = f.mood
    const ce = Math.cos(m.sunEl)
    const sun: [number, number, number] = [Math.sin(m.sunAz) * ce, Math.sin(m.sunEl), -Math.cos(m.sunAz) * ce]

    gl.disable(gl.BLEND)
    gl.depthMask(true)
    gl.clearColor(0.047, 0.137, 0.094, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

    if (f.drama > 0.002) {
      gl.disable(gl.DEPTH_TEST)
      gl.depthMask(false)
      sky.use()
      applyMood(sky, f, sun)
      sky.v3('u_camR', rig.right)
      sky.v3('u_camU', rig.up)
      sky.v3('u_camF', rig.forward)
      sky.f('u_tanHalf', rig.tanHalf)
      sky.f('u_aspect', rig.aspect)
      sky.f('u_moonPhase', f.moonPhase)
      gl.bindVertexArray(skyVao)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.depthMask(true)
    }

    // keep the grid (and the tree tile) under what the camera can see:
    // centred on the focus when looking down, pushed ahead when looking out
    const fwdLen = Math.hypot(rig.forward[0], rig.forward[2]) || 1
    const ahead = EXTENT * 0.3 * f.drama
    const cx = rig.pos[0] * f.drama + f.pose.fx * (1 - f.drama) + (rig.forward[0] / fwdLen) * ahead
    const cz = rig.pos[2] * f.drama + f.pose.fz * (1 - f.drama) + (rig.forward[2] / fwdLen) * ahead
    const ox = Math.round(cx / cell) * cell
    const oz = Math.round(cz / cell) * cell

    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LESS)
    terrain.use()
    applyMood(terrain, f, sun)
    terrain.m4('u_viewProj', rig.viewProj)
    terrain.v2('u_origin', ox, oz)
    gl.bindVertexArray(gridVao)
    gl.drawElements(gl.TRIANGLES, gridIdx.length, gl.UNSIGNED_INT, 0)

    const grow = Math.min(1, Math.max(0, (f.drama - 0.04) / 0.7))
    if (grow > 0.003) {
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
      trees.use()
      applyMood(trees, f, sun)
      trees.m4('u_viewProj', rig.viewProj)
      trees.v3('u_camR', rig.right)
      trees.v2('u_tileCenter', ox, oz)
      trees.f('u_tile', EXTENT)
      trees.f('u_treeScale', 0.36)
      trees.f('u_grow', grow * grow * (3 - 2 * grow))
      gl.bindVertexArray(treeVao)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, treeN)
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
    }

    const moteAmt = m.motes * f.drama
    if (moteAmt > 0.01) {
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.depthMask(false)
      motes.use()
      motes.m4('u_viewProj', rig.viewProj)
      motes.v3('u_camPos', rig.pos)
      const reach = 3.2
      motes.v3('u_boxCenter', [
        rig.pos[0] + (rig.forward[0] / fwdLen) * reach,
        0,
        rig.pos[2] + (rig.forward[2] / fwdLen) * reach,
      ])
      motes.f('u_box', 7)
      motes.f('u_t', f.time)
      motes.f('u_px', h / (2 * rig.tanHalf))
      motes.f('u_beat', f.beat)
      motes.f('u_pulse', f.pulse)
      motes.v3('u_moteCol', m.moteCol)
      motes.f('u_moteAmt', moteAmt)
      gl.bindVertexArray(moteVao)
      gl.drawArrays(gl.POINTS, 0, moteCount)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    }
    gl.bindVertexArray(null)
  }

  const resize = (scale: number) => {
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(2, Math.round(rect.width * scale))
    const h = Math.max(2, Math.round(rect.height * scale))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
  }

  const destroy = () => {
    canvas.removeEventListener('webglcontextlost', onLost)
    for (const p of [terrain, sky, trees, motes]) p.destroy()
    for (const b of [gridVbo, gridIbo, skyVbo, cornerVbo, baseVbo, rndVbo, moteVbo]) gl.deleteBuffer(b)
    for (const v of [gridVao, skyVao, treeVao, moteVao]) gl.deleteVertexArray(v)
  }

  return {
    render,
    resize,
    destroy,
    get lost() {
      return lost
    },
  }
}

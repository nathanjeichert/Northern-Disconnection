/*
  Runner for the looks that are a single full-screen fragment shader rather
  than a world (Light Show). The stage drives it with the same events it
  gives the 3-D looks, boiled down to a handful of uniforms:

    u_res      render size in pixels
    u_t        seconds (frozen under reduced motion)
    u_scroll   page scroll, in viewport heights
    u_intro    0 → 1 over the first seconds after load
    u_open     0 calm behind text … 1 a vista window is open: showtime
    u_trans    0 → 1 across a page change, 0 when idle
    u_page     index of the page shown;  u_next  the page being travelled to
    u_pointer  pointer position 0…1, y up
    u_click    where the page change was clicked, 0…1, y up
    u_pulse    music level 0…1;  u_beat  decaying beat impulse
*/

export interface FlatUniforms {
  t: number
  scroll: number
  intro: number
  open: number
  trans: number
  page: number
  next: number
  pointer: [number, number]
  click: [number, number]
  pulse: number
  beat: number
}

export interface FlatBackdrop {
  render: (u: FlatUniforms) => void
  /** Match the drawing buffer to the canvas's CSS size × scale. */
  resize: (scale: number) => void
  destroy: () => void
  readonly lost: boolean
}

const VERT = `#version 300 es
layout(location = 0) in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`

export function createFlat(canvas: HTMLCanvasElement, frag: string): FlatBackdrop | null {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    powerPreference: 'low-power',
  })
  if (!gl) return null

  const compile = (type: number, src: string) => {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, src)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error('[backdrop] shader:', gl.getShaderInfoLog(shader))
      return null
    }
    return shader
  }
  const vs = compile(gl.VERTEX_SHADER, VERT)
  const fs = compile(gl.FRAGMENT_SHADER, frag)
  const program = gl.createProgram()
  if (!vs || !fs || !program) return null
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('[backdrop] link:', gl.getProgramInfoLog(program))
    return null
  }
  gl.useProgram(program)

  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

  const loc = (name: string) => gl.getUniformLocation(program, name)
  const U = {
    res: loc('u_res'),
    t: loc('u_t'),
    scroll: loc('u_scroll'),
    intro: loc('u_intro'),
    open: loc('u_open'),
    trans: loc('u_trans'),
    page: loc('u_page'),
    next: loc('u_next'),
    pointer: loc('u_pointer'),
    click: loc('u_click'),
    pulse: loc('u_pulse'),
    beat: loc('u_beat'),
  }

  let lost = false
  const onLost = (e: Event) => {
    e.preventDefault()
    lost = true
  }
  canvas.addEventListener('webglcontextlost', onLost)

  return {
    render(u) {
      if (lost) return
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(U.res, canvas.width, canvas.height)
      gl.uniform1f(U.t, u.t)
      gl.uniform1f(U.scroll, u.scroll)
      gl.uniform1f(U.intro, u.intro)
      gl.uniform1f(U.open, u.open)
      gl.uniform1f(U.trans, u.trans)
      gl.uniform1f(U.page, u.page)
      gl.uniform1f(U.next, u.next)
      gl.uniform2f(U.pointer, u.pointer[0], u.pointer[1])
      gl.uniform2f(U.click, u.click[0], u.click[1])
      gl.uniform1f(U.pulse, u.pulse)
      gl.uniform1f(U.beat, u.beat)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    resize(scale) {
      const rect = canvas.getBoundingClientRect()
      const w = Math.max(2, Math.round(rect.width * scale))
      const h = Math.max(2, Math.round(rect.height * scale))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
    },
    destroy() {
      canvas.removeEventListener('webglcontextlost', onLost)
      gl.deleteBuffer(buf)
      gl.deleteProgram(program)
    },
    get lost() {
      return lost
    },
  }
}

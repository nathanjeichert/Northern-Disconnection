'use client'

import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'framer-motion'

/*
  The rule under the nav is a guitar string. At rest it is the same hairline
  the nav has always had, with the gold "you are here" length under the
  current page. Point at a link and the string is plucked there; click and
  it is plucked harder. The marker slides along the string to the page you
  chose and rides whatever wave is passing.

  A small damped wave equation, fixed at both ends, drawn on a canvas that
  only animates while the string is actually moving.
*/

const POINTS = 72
/** Wave speed, in points per second: sets the pitch you can see (~6 Hz). */
const SPEED = 860
const DAMPING = 3.2
/** Extra loss for sharp kinks, so the high harmonics die first. */
const VISCOSITY = 170
const HOVER_PX = 4.5
const CLICK_PX = 10
const HEIGHT = 30

const SAND = '232, 220, 198'
const GOLD = '#e9b949'

interface NavStringProps {
  /** Path of the page to mark; links are found by their data-nav-path. */
  active: string
}

export default function NavString({ active }: NavStringProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const reduced = useReducedMotion() ?? false
  const activeRef = useRef(active)
  const kick = useRef<() => void>(() => {})
  activeRef.current = active

  useEffect(() => {
    const canvas = canvasRef.current
    const nav = canvas?.closest('nav')
    const ctx = canvas?.getContext('2d')
    if (!canvas || !nav || !ctx) return
    nav.dataset.string = ''

    const u = new Float32Array(POINTS)
    const v = new Float32Array(POINTS)
    const pull = new Float32Array(POINTS)
    let pulling = 0
    let width = 0
    let dpr = 1
    // the gold marker: its ends ease toward the active link
    let m0 = 0
    let m1 = 0
    let t0 = 0
    let t1 = 0
    let placed = false
    let raf = 0
    let last = 0

    const linkSpan = (path: string): [number, number] | null => {
      const el = nav.querySelector<HTMLElement>(`[data-nav-path="${path}"]`)
      if (!el) return null
      const box = el.getBoundingClientRect()
      const origin = canvas.getBoundingClientRect()
      return [box.left - origin.left, box.right - origin.left]
    }

    const retarget = () => {
      const span = linkSpan(activeRef.current)
      if (!span) {
        // a page that isn't in the nav (press kit, 404): no marker
        t0 = t1 = (m0 + m1) / 2
      } else {
        ;[t0, t1] = span
      }
      if (!placed) {
        m0 = t0
        m1 = t1
        placed = true
      }
    }

    const fit = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.clientWidth
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(HEIGHT * dpr)
      retarget()
      wake()
    }

    /** Pull the string into a triangle peaked at x (CSS px), then let go. */
    const pluck = (x: number, amount: number) => {
      if (reduced || width === 0) return
      const p = Math.min(0.94, Math.max(0.06, x / width))
      for (let i = 0; i < POINTS; i++) {
        const s = i / (POINTS - 1)
        pull[i] = amount * (s < p ? s / p : (1 - s) / (1 - p))
      }
      pulling = 0.07
      wake()
    }

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, HEIGHT)
      const mid = HEIGHT / 2
      const trace = (from: number, to: number) => {
        ctx.beginPath()
        const step = width / (POINTS - 1)
        const i0 = Math.max(0, Math.floor(from / step))
        const i1 = Math.min(POINTS - 1, Math.ceil(to / step))
        const at = (x: number) => {
          const f = Math.min(POINTS - 1.001, Math.max(0, x / step))
          const i = Math.floor(f)
          return mid + u[i] + (u[i + 1] - u[i]) * (f - i)
        }
        ctx.moveTo(from, at(from))
        for (let i = i0 + 1; i < i1; i++) ctx.lineTo(i * step, mid + u[i])
        ctx.lineTo(to, at(to))
      }
      ctx.lineCap = 'butt'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = `rgba(${SAND}, 0.92)`
      ctx.lineWidth = 1
      trace(0, width)
      ctx.stroke()
      if (m1 - m0 > 1) {
        ctx.strokeStyle = GOLD
        ctx.lineWidth = 3
        trace(m0, m1)
        ctx.stroke()
      }
    }

    const tick = (now: number) => {
      raf = 0
      const dt = Math.min(0.033, last ? (now - last) / 1000 : 1 / 60)
      last = now

      if (pulling > 0) {
        // the finger drags the string out before releasing it
        const k = Math.min(1, dt / pulling)
        for (let i = 1; i < POINTS - 1; i++) {
          u[i] += (pull[i] - u[i]) * k
          v[i] = 0
        }
        pulling = Math.max(0, pulling - dt)
      } else {
        // enough substeps to keep the scheme stable whatever the frame rate
        const steps = Math.ceil((dt * SPEED) / 0.85)
        const h = dt / steps
        const c2 = SPEED * SPEED
        for (let s = 0; s < steps; s++) {
          for (let i = 1; i < POINTS - 1; i++) {
            const lap = u[i - 1] - 2 * u[i] + u[i + 1]
            const lapV = v[i - 1] - 2 * v[i] + v[i + 1]
            v[i] += (c2 * lap - DAMPING * v[i] + VISCOSITY * lapV) * h
          }
          for (let i = 1; i < POINTS - 1; i++) u[i] += v[i] * h
        }
      }

      // critically-damped glide of the marker
      const g = 1 - Math.exp(-dt / 0.085)
      m0 += (t0 - m0) * g
      m1 += (t1 - m1) * g

      let energy = pulling > 0 ? 1 : 0
      for (let i = 1; i < POINTS - 1; i++) energy = Math.max(energy, Math.abs(u[i]), Math.abs(v[i]) * 0.01)
      const sliding = Math.abs(t0 - m0) + Math.abs(t1 - m1) > 0.3
      draw()
      if (energy > 0.04 || sliding) raf = requestAnimationFrame(tick)
      else {
        u.fill(0)
        v.fill(0)
        m0 = t0
        m1 = t1
        last = 0
        draw()
      }
    }

    const wake = () => {
      if (!raf) raf = requestAnimationFrame(tick)
    }

    kick.current = () => {
      retarget()
      if (reduced) {
        m0 = t0
        m1 = t1
        draw()
      } else wake()
    }

    const linkCentre = (target: EventTarget | null) => {
      const el = (target as Element | null)?.closest?.('[data-nav-path]')
      if (!el) return null
      const box = el.getBoundingClientRect()
      return (box.left + box.right) / 2 - canvas.getBoundingClientRect().left
    }
    let hovered: Element | null = null
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const el = (e.target as Element | null)?.closest?.('[data-nav-path]') ?? null
      if (el === hovered) return
      hovered = el
      const x = linkCentre(el)
      if (x !== null) pluck(x, HOVER_PX)
    }
    const onLeave = () => {
      hovered = null
    }
    const onDown = (e: PointerEvent) => {
      const x = linkCentre(e.target)
      if (x !== null) pluck(x, CLICK_PX)
    }

    nav.addEventListener('pointerover', onOver)
    nav.addEventListener('pointerleave', onLeave)
    nav.addEventListener('pointerdown', onDown)
    const ro = new ResizeObserver(fit)
    ro.observe(nav)
    fit()
    // web fonts can nudge the links after first layout
    document.fonts?.ready.then(() => kick.current()).catch(() => {})

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      nav.removeEventListener('pointerover', onOver)
      nav.removeEventListener('pointerleave', onLeave)
      nav.removeEventListener('pointerdown', onDown)
      delete nav.dataset.string
      kick.current = () => {}
    }
  }, [reduced])

  useEffect(() => {
    kick.current()
  }, [active])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 w-full"
      style={{ height: HEIGHT, bottom: -HEIGHT / 2 }}
    />
  )
}

'use client'

import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { runShaderScene } from '@/lib/art/shader-scene'
import { TOPO_FRAG } from '@/lib/art/backdrops'
import { stage } from '@/lib/world/stage'
import CompassRose from './compass-rose'

/*
  Site-wide art behind every page: a small piece of imaginary Sonoma County
  (lib/world). Seen from straight above it is a dim survey sheet that
  drifts and pans with scroll; where a page opens a vista window, and
  between pages, the camera drops into it — hills, redwoods, river, sky.

  It lives in the root layout, so it persists across client-side
  navigation. Without WebGL2 it falls back to the flat 2-D contour shader,
  and without WebGL at all the body's CSS gradient shows through.
*/
export default function SiteBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const reducedMotion = useReducedMotion() ?? false
  const [ready, setReady] = useState(false)
  const [flat, setFlat] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (flat) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const scene = runShaderScene(canvas, {
        frag: TOPO_FRAG,
        scale: Math.min(1.25 * dpr, 2),
        fps: 24,
        reducedMotion,
        onReady: () => setReady(true),
      })
      return () => {
        scene?.destroy()
        setReady(false)
      }
    }
    const ok = stage.mount(canvas, {
      route: window.location.pathname,
      reducedMotion,
      onReady: () => setReady(true),
    })
    if (!ok) {
      // a canvas keeps whichever context it was first asked for, so the
      // fallback gets a fresh one (see the key below)
      setFlat(true)
      return
    }
    return () => {
      stage.unmount()
      setReady(false)
    }
  }, [reducedMotion, flat])

  return (
    <>
      <canvas
        key={flat ? 'sheet' : 'world'}
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-0 h-[100lvh] w-screen transition-opacity duration-1000"
        style={{ opacity: ready ? 1 : 0 }}
      />
      <CompassRose />
    </>
  )
}

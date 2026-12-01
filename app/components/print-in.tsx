'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useReducedMotion } from 'framer-motion'

/*
  A picture that develops as it comes into view: blank paper first, then
  the image swelling out of a halftone screen, the way the home hero photo
  arrives (see print-in in global.css). The picture itself is untouched —
  once developed there is no mask left on it.

  It never hides something the visitor has already seen: on a hard page
  load whatever is on screen simply stays as server-rendered. Pictures
  further down the page, and every picture on a page arrived at by
  navigating within the site, start blank and develop.
*/

type Stage = 'shown' | 'pending' | 'printing'

const DEVELOP_MS = 1150

/** Flipped once the app is running in the browser (see RouteTransition). */
let booted = false
export function markBooted() {
  booted = true
}

export default function PrintIn({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion() ?? false
  const [stage, setStage] = useState<Stage>(() => (booted ? 'pending' : 'shown'))
  const current = useRef(stage)
  current.current = stage

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (reduced || typeof IntersectionObserver === 'undefined') {
      setStage('shown')
      return
    }
    let first = true
    let timer = 0
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          io.disconnect()
          if (current.current === 'pending') {
            setStage('printing')
            timer = window.setTimeout(() => setStage('shown'), DEVELOP_MS + 80)
          }
        } else if (first) {
          // off screen at first sight: safe to start it blank
          setStage('pending')
        }
        first = false
      },
      { threshold: 0.25 }
    )
    io.observe(el)
    return () => {
      io.disconnect()
      window.clearTimeout(timer)
    }
  }, [reduced])

  return (
    <div ref={ref} className={className} data-print={stage === 'shown' ? undefined : stage}>
      {children}
    </div>
  )
}

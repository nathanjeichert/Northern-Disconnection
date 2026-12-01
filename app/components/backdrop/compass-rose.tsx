'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { stage, stationFor } from '@/lib/world/stage'

/* Map furniture for the backdrop: a small engraved compass rose and survey
   caption pinned to the lower-right corner. It is live: the rose swings
   (and overshoots, like a real needle) as the camera banks between pages,
   and the caption rolls to the coordinates of the page you land on.
   Purely decorative. */

const format = (lat: number, lon: number) => {
  const part = (m: number) => {
    const r = Math.round(m)
    return `${Math.floor(r / 60)}°${String(r % 60).padStart(2, '0')}′`
  }
  return `${part(lat)} N · ${part(lon)} W`
}

export default function CompassRose() {
  const pathname = usePathname()
  const roseRef = useRef<SVGSVGElement>(null)
  const captionRef = useRef<HTMLParagraphElement>(null)
  const here = stationFor(pathname)
  const initial = format(here.lat[0] * 60 + here.lat[1], here.lon[0] * 60 + here.lon[1])

  useEffect(() => {
    let angle = 0
    let velocity = 0
    let last = performance.now()
    let text = ''
    return stage.subscribe((s) => {
      const now = performance.now()
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      // the rose turns against the camera, so N keeps pointing at map north
      const want = (-s.yaw * 180) / Math.PI
      velocity += ((want - angle) * 70 - velocity * 7.5) * dt
      angle += velocity * dt
      if (roseRef.current) roseRef.current.style.transform = `rotate(${angle.toFixed(2)}deg)`
      const next = format(s.lat, s.lon)
      if (next !== text && captionRef.current) {
        text = next
        captionRef.current.textContent = next
      }
    })
  }, [])

  const points = [0, 90, 180, 270]
  const minor = [45, 135, 225, 315]
  return (
    <div
      aria-hidden="true"
      className="compass-rose pointer-events-none fixed bottom-5 right-5 z-0 hidden flex-col items-center gap-1.5 text-rust opacity-[0.32] sm:flex"
    >
      <svg ref={roseRef} viewBox="-60 -60 120 120" className="h-20 w-20" fill="none" stroke="currentColor">
        <circle r="44" strokeWidth="0.8" />
        <circle r="40" strokeWidth="0.4" strokeDasharray="1 2.2" />
        {Array.from({ length: 72 }, (_, i) => (
          <line key={i} x1="0" y1="-44" x2="0" y2={i % 6 === 0 ? -38.5 : -41.5} strokeWidth="0.5" transform={`rotate(${i * 5})`} />
        ))}
        {minor.map((a) => (
          <path key={a} d="M0 -28 L4 -4 L0 0 L-4 -4 Z" transform={`rotate(${a})`} strokeWidth="0.6" />
        ))}
        {points.map((a) => (
          <g key={a} transform={`rotate(${a})`}>
            <path d="M0 -50 L6 -6 L0 0 Z" fill="currentColor" stroke="none" />
            <path d="M0 -50 L-6 -6 L0 0 Z" strokeWidth="0.7" />
          </g>
        ))}
        <circle r="2.2" fill="currentColor" stroke="none" />
        <text y="-53" textAnchor="middle" fontSize="9" fill="currentColor" stroke="none" style={{ fontFamily: 'var(--font-display), serif' }}>
          N
        </text>
      </svg>
      <p ref={captionRef} className="text-[0.55rem] uppercase tracking-[0.3em] tabular-nums" suppressHydrationWarning>
        {initial}
      </p>
    </div>
  )
}

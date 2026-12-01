'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useReducedMotion } from 'framer-motion'
import { isPage, stage } from '@/lib/world/stage'
import { markBooted } from '../print-in'

/*
  Page-to-page travel. A click on an internal link doesn't swap the page at
  once: the old page lifts away, the backdrop camera flies over the hills
  to the next page's station (lib/world/stage.ts), and the new page settles
  in as the camera comes down over it.

  Only plain left-clicks on the site's own pages are choreographed.
  Modified clicks, new tabs, downloads and external links behave as ever,
  and with reduced motion (or no WebGL2) navigation is the instant default.
  Back/forward can't be delayed, so there the page swaps immediately and
  the camera catches up behind it.
*/

type Phase = 'idle' | 'out' | 'in'

interface RouteTransitionState {
  phase: Phase
  /** Where we are headed while a flight is under way. */
  target: string | null
}

const Ctx = createContext<RouteTransitionState>({ phase: 'idle', target: null })

export const useRouteTransition = () => useContext(Ctx)

/** When, as a fraction of the flight, the new page starts to arrive. */
const ARRIVE_AT = 0.55
const ENTER_MS = 650
/** If a navigation never lands, give the old page back after this long. */
const RESCUE_MS = 7000

export default function RouteTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const reduced = useReducedMotion() ?? false
  const [phase, setPhase] = useState<Phase>('idle')
  const [target, setTarget] = useState<string | null>(null)
  const pending = useRef<string | null>(null)
  const prevPath = useRef(pathname)
  const timers = useRef<number[]>([])

  const clearTimers = useCallback(() => {
    for (const t of timers.current) window.clearTimeout(t)
    timers.current = []
  }, [])
  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms))
  }, [])

  const settle = useCallback(() => {
    setPhase('in')
    setTarget(null)
    later(() => setPhase('idle'), ENTER_MS + 60)
  }, [later])

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a')
      if (!a || a.hasAttribute('download')) return
      const frame = a.getAttribute('target')
      if (frame && frame !== '_self') return
      let url: URL
      try {
        url = new URL(a.href)
      } catch {
        return
      }
      if (url.origin !== window.location.origin || !isPage(url.pathname)) return
      if (url.pathname === window.location.pathname || url.pathname === pending.current) {
        // already here, or already on the way: nothing new to fly to
        if (url.pathname === pending.current) e.preventDefault()
        return
      }
      if (reduced || !stage.active) return
      e.preventDefault()

      const href = url.pathname + url.search + url.hash
      clearTimers()
      pending.current = url.pathname
      setTarget(url.pathname)
      setPhase('out')
      const flight = stage.goto(url.pathname, {
        fly: true,
        at: [e.clientX / window.innerWidth, 1 - e.clientY / window.innerHeight],
      })
      router.prefetch(href)
      later(() => router.push(href), Math.max(240, flight * ARRIVE_AT - 60))
      later(() => {
        // the page never came (offline?): stop holding the old one hostage
        pending.current = null
        setTarget(null)
        setPhase('idle')
        stage.goto(window.location.pathname, { fly: true })
      }, RESCUE_MS)
    }
    // capture phase, so this runs before next/link's own handler
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [reduced, router, clearTimers, later])

  useEffect(() => {
    if (prevPath.current === pathname) return
    prevPath.current = pathname
    clearTimers()
    if (pending.current === pathname) {
      pending.current = null
      settle()
      return
    }
    // back/forward, or a navigation we did not start
    pending.current = null
    stage.goto(pathname, { fly: !reduced })
    if (reduced) {
      setPhase('idle')
      setTarget(null)
    } else settle()
  }, [pathname, reduced, clearTimers, settle])

  useEffect(() => {
    // from here on, pages are arrived at rather than loaded
    markBooted()
    return clearTimers
  }, [clearTimers])

  return <Ctx.Provider value={{ phase, target }}>{children}</Ctx.Provider>
}

/** The part of the page that leaves and arrives; the nav stays put. */
export function PageStage({ children }: { children: ReactNode }) {
  const { phase } = useRouteTransition()
  return (
    <div className="page-stage" data-phase={phase}>
      {children}
    </div>
  )
}

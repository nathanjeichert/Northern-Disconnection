'use client'

import { useEffect, useRef } from 'react'
import { stage } from '@/lib/world/stage'

/**
 * Marks an element as a window onto the landscape: while it is on screen
 * the backdrop tilts up from the flat map into this page's vista.
 */
export function useVistaWindow<T extends Element>() {
  const ref = useRef<T>(null)
  useEffect(() => (ref.current ? stage.addVista(ref.current) : undefined), [])
  return ref
}

/**
 * Marks an opaque element. While one fills the whole viewport the backdrop
 * stops drawing — nobody can see it.
 */
export function useWorldCover<T extends Element>() {
  const ref = useRef<T>(null)
  useEffect(() => (ref.current ? stage.addCover(ref.current) : undefined), [])
  return ref
}

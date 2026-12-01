'use client'

import { usePathname } from 'next/navigation'
import { stationFor } from '@/lib/world/stage'
import { useVistaWindow } from './use-world'

interface VistaWindowProps {
  className?: string
  /**
   * Pin the window to the whole viewport: this page is seen against the
   * landscape from top to bottom. (Without it the window is ordinary empty
   * space in the page, and the view opens and closes as it scrolls by.)
   */
  always?: boolean
}

/**
 * Empty space left open so the landscape behind the page can be seen.
 *
 * It also carries a title plate naming the place, the way a park poster
 * does. Only the Parks look shows it (app/looks.css); it is decoration, so
 * it is hidden from assistive technology with the rest of the window.
 */
export default function VistaWindow({ className = '', always = false }: VistaWindowProps) {
  const ref = useVistaWindow<HTMLDivElement>()
  const station = stationFor(usePathname())
  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-vista={always ? 'always' : 'window'}
      className={always ? 'pointer-events-none fixed inset-0 -z-10' : `relative ${className}`}
    >
      {!always && (
        <div className="overlook-plate">
          <span className="overlook-plate__place">{station.place}</span>
          <span className="overlook-plate__region">{station.region}</span>
        </div>
      )}
    </div>
  )
}

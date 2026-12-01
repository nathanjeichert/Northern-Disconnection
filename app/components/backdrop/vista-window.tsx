'use client'

import { useVistaWindow } from './use-world'

/** Empty space left open so the landscape behind the page can be seen. */
export default function VistaWindow({ className = '' }: { className?: string }) {
  const ref = useVistaWindow<HTMLDivElement>()
  return <div ref={ref} aria-hidden="true" className={className} />
}

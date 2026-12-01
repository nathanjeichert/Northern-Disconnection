'use client'

import { useEffect, useState } from 'react'
import { LOOKS, currentLook, type LookName } from '@/lib/looks'

/*
  Review tool: flip between the site's alternative art directions (lib/looks)
  on a preview deployment. Rendered only when the layout says so — never on
  the live site. Choosing a look reloads the page with ?look=<name>, which
  also makes a link you can share for that look; the home intro is allowed
  to play again so each look's opening can be seen.
*/
export default function LookSwitcher() {
  const [look, setLook] = useState<LookName | null>(null)
  const [open, setOpen] = useState(true)

  useEffect(() => setLook(currentLook()), [])

  const choose = (name: LookName) => {
    try {
      window.sessionStorage.setItem('nd-look', name)
      window.sessionStorage.removeItem('nd-intro')
    } catch {
      // the query string below carries the choice anyway
    }
    const url = new URL(window.location.href)
    url.searchParams.set('look', name)
    window.location.assign(url.toString())
  }

  if (!look) return null
  return (
    <div className="look-switcher" data-open={open}>
      <button type="button" className="look-switcher__toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        Art direction
      </button>
      {open && (
        <div className="look-switcher__list" role="group" aria-label="Choose an art direction to preview">
          {LOOKS.map((l) => (
            <button
              key={l.name}
              type="button"
              className="look-switcher__look"
              aria-pressed={l.name === look}
              title={l.blurb}
              onClick={() => choose(l.name)}
            >
              {l.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/*
  Looks: alternative art directions for the whole site, so they can be
  compared on one deployment before one of them goes live.

  A look decides what is drawn behind every page, how the camera frames it,
  the light on each page, and (through html[data-look] in app/looks.css) a
  handful of matching styles. Everything else — content, layout, the page-
  to-page choreography, the home intro — is shared.

    survey     the dim survey sheet that tilts up into an engraved landscape
    parks      WPA / national-parks serigraph: flat inks, layered ridges,
               brick-red redwoods, a sunburst sky; no map
    woodcut    the same land as a relief print, cream ink on pine; no map
    lightshow  no landscape at all: a slow liquid-light projection

  The look is fixed for a page load. It is chosen before first paint by the
  small script in app/layout.tsx: `?look=<name>` picks one and remembers it
  for the browser tab; otherwise DEFAULT_LOOK applies. Once a look is
  chosen for good, make it the default and the rest can be deleted.
*/

export type LookName = 'survey' | 'parks' | 'woodcut' | 'lightshow'

export const DEFAULT_LOOK: LookName = 'survey'

export const LOOKS: { name: LookName; label: string; blurb: string }[] = [
  { name: 'survey', label: 'Survey', blurb: 'Map that tilts into an engraved landscape' },
  { name: 'parks', label: 'Parks', blurb: 'WPA national-parks poster' },
  { name: 'woodcut', label: 'Woodcut', blurb: 'Relief print, cream on pine' },
  { name: 'lightshow', label: 'Light Show', blurb: 'Liquid light projection' },
]

const NAMES = LOOKS.map((l) => l.name)

export function isLook(value: unknown): value is LookName {
  return typeof value === 'string' && (NAMES as string[]).includes(value)
}

/** The look this page load is using (client only; the default on the server). */
export function currentLook(): LookName {
  if (typeof document === 'undefined') return DEFAULT_LOOK
  const look = document.documentElement.dataset.look
  return isLook(look) ? look : DEFAULT_LOOK
}

/** Looks drawn by the 3-D world; the rest are flat shaders. */
export function isWorldLook(look: LookName): look is 'survey' | 'parks' | 'woodcut' {
  return look !== 'lightshow'
}

/**
 * How a world look frames a page at rest:
 *   map — straight down onto the survey sheet
 *   sky — level, looking up: content sits in the sky with the land along
 *         the bottom of the screen, dimmed until a vista opens
 */
export function framingOf(look: LookName): 'map' | 'sky' {
  return look === 'survey' ? 'map' : 'sky'
}

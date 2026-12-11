// Show posters: when a show has real poster art, the show's entry in
// content/shows.json carries a `poster` object (written by
// scripts/add-show-poster.mjs) and everything that presents the show picks it
// up — the /shows card and its share dialog, the home "Next Show" banner, the
// MusicEvent structured data and the announcement / reminder emails.
//
// Shared by the website and the newsletter scripts (plain Node in GitHub
// Actions), like show-dates.mjs: plain ESM with JSDoc types.
import { parseShowDate } from './show-dates.mjs'

/**
 * @typedef {{ src: string, width: number, height: number, alt?: string }} ShowPoster
 * @typedef {{ date: string, venue: string, location?: string, poster?: ShowPoster }} PosterShow
 */

/** Where poster files live, as a site path (under public/). */
export const POSTER_DIR = '/posters'

/** "The Starry Plough" -> "starry-plough" */
function slugify(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * File-name stem for a show's poster: "2027-01-02-starry-plough". Undated
 * shows fall back to the venue alone.
 * @param {PosterShow} show
 */
export function posterSlug(show) {
  const date = parseShowDate(show.date)
  const pad = (n) => String(n).padStart(2, '0')
  const stamp = date ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` : ''
  return [stamp, slugify(show.venue) || 'show'].filter(Boolean).join('-')
}

/**
 * The show's poster, or null when it has none (or the entry is malformed —
 * a hand-edited JSON typo should cost the poster, not the page).
 * @param {PosterShow} show
 * @returns {ShowPoster | null}
 */
export function showPoster(show) {
  const poster = show?.poster
  if (!poster || typeof poster.src !== 'string' || !poster.src.startsWith('/')) return null
  if (!(poster.width > 0) || !(poster.height > 0)) return null
  return poster
}

/**
 * Alt text: the poster's own description if it has one, else a plain label.
 * @param {PosterShow} show
 */
export function posterAlt(show) {
  return show.poster?.alt?.trim() || `Poster for Northern Disconnection at ${show.venue}, ${show.date}`
}

/**
 * The smaller copy made for emails, next to the full-size file:
 * "/posters/x.jpg" -> "/posters/x-email.jpg".
 * @param {ShowPoster} poster
 */
export function posterEmailSrc(poster) {
  return poster.src.replace(/(\.[a-z0-9]+)$/i, '-email.jpg')
}

/**
 * Name for a downloaded / shared copy of the poster.
 * @param {PosterShow} show
 */
export function posterFilename(show) {
  const ext = show.poster?.src.match(/\.[a-z0-9]+$/i)?.[0].toLowerCase() ?? '.jpg'
  return `northern-disconnection-${posterSlug(show)}-poster${ext}`
}

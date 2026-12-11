// Attaches poster art to a show in content/shows.json.
//
//   node scripts/add-show-poster.mjs <poster.pdf|png|jpg|webp> --date "January 2nd, 2027"
//     [--venue "The Starry Plough"]   only needed when two shows share the date
//     [--alt "What the poster shows"] description for screen readers and emails
//
// Writes two files to public/posters/, named after the show
// (e.g. 2027-01-02-starry-plough):
//
//   <slug>.jpg        full-size web copy (long edge 2000px) — shown on /shows,
//                     downloaded and shared from the poster dialog
//   <slug>-email.jpg  960px wide, for the announcement / reminder emails
//
// and sets the show's `poster` field ({ src, width, height, alt }). That field
// is all the site and the emails look at; see lib/show-posters.mjs. Add the
// show to shows.json first, then run this. Re-running replaces the poster.
//
// PDFs need the `pdftoppm` command (poppler-utils); images only need sharp.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import sharp from 'sharp'
import { parseShowDate } from '../lib/show-dates.mjs'
import { POSTER_DIR, posterSlug } from '../lib/show-posters.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SHOWS_FILE = path.join(ROOT, 'content/shows.json')

const FULL_LONG_EDGE = 2000
const EMAIL_WIDTH = 960 // 2x the ~480px it is displayed at

function fail(message) {
  console.error(message)
  process.exit(1)
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { date: { type: 'string' }, venue: { type: 'string' }, alt: { type: 'string' } },
})
const [input] = positionals
if (!input || !values.date) {
  fail('Usage: node scripts/add-show-poster.mjs <poster file> --date "<show date>" [--venue "<venue>"] [--alt "<description>"]')
}
if (!fs.existsSync(input)) fail(`No such file: ${input}`)

// ── find the show ───────────────────────────────────────────────────────────
const content = JSON.parse(fs.readFileSync(SHOWS_FILE, 'utf8').replace(/^﻿/, ''))
const wanted = parseShowDate(values.date)
const sameDay = (show) => {
  const date = parseShowDate(show.date)
  return wanted && date
    ? date.getTime() === wanted.getTime()
    : show.date.trim().toLowerCase() === values.date.trim().toLowerCase()
}
const sameVenue = (show) =>
  !values.venue || show.venue.trim().toLowerCase().includes(values.venue.trim().toLowerCase())
const matches = content.upcomingShows.filter((show) => sameDay(show) && sameVenue(show))
if (matches.length === 0) fail(`No show on "${values.date}"${values.venue ? ` at "${values.venue}"` : ''} in content/shows.json — add the show first.`)
if (matches.length > 1) fail(`${matches.length} shows match "${values.date}" — pass --venue to pick one.`)
const show = matches[0]

// ── read the art ────────────────────────────────────────────────────────────
let source = input
let tmp = null
if (path.extname(input).toLowerCase() === '.pdf') {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-poster-'))
  const stem = path.join(tmp, 'page')
  try {
    // first page, rendered well above the output size so the downscale is clean
    execFileSync('pdftoppm', ['-png', '-singlefile', '-f', '1', '-scale-to', String(FULL_LONG_EDGE * 2), input, stem])
  } catch {
    fail('Could not render the PDF — is `pdftoppm` (poppler-utils) installed? Otherwise export the poster as a PNG or JPG and pass that.')
  }
  source = `${stem}.png`
}

// ── write the web copies ────────────────────────────────────────────────────
const slug = posterSlug(show)
const outDir = path.join(ROOT, 'public', POSTER_DIR)
fs.mkdirSync(outDir, { recursive: true })
const fullFile = path.join(outDir, `${slug}.jpg`)
const emailFile = path.join(outDir, `${slug}-email.jpg`)

const base = () => sharp(source).rotate().flatten({ background: '#ffffff' })
const full = await base()
  .resize({ width: FULL_LONG_EDGE, height: FULL_LONG_EDGE, fit: 'inside', withoutEnlargement: true })
  .jpeg({ quality: 86, mozjpeg: true })
  .toFile(fullFile)
await base()
  .resize({ width: EMAIL_WIDTH, withoutEnlargement: true })
  .jpeg({ quality: 80, mozjpeg: true })
  .toFile(emailFile)
if (tmp) fs.rmSync(tmp, { recursive: true, force: true })

// ── point the show at it ────────────────────────────────────────────────────
const alt = values.alt?.trim() || show.poster?.alt
show.poster = {
  src: `${POSTER_DIR}/${slug}.jpg`,
  width: full.width,
  height: full.height,
  ...(alt ? { alt } : {}),
}
fs.writeFileSync(SHOWS_FILE, `${JSON.stringify(content, null, 2)}\n`)

const kb = (file) => `${Math.round(fs.statSync(file).size / 1024)} KB`
console.log(`Poster attached to ${show.venue} (${show.date}):`)
console.log(`  ${path.relative(ROOT, fullFile)}  ${full.width}×${full.height}, ${kb(fullFile)}`)
console.log(`  ${path.relative(ROOT, emailFile)}  ${kb(emailFile)}`)
if (!alt) console.log('  (no --alt given: a plain "Poster for … at <venue>" label will be used)')

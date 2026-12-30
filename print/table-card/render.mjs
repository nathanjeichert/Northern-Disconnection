// Paints the table card and writes print-ready files:
//
//   northern-disconnection-table-card.pdf              8.5 x 11, QR only
//   northern-disconnection-table-card-tap-to-tip.pdf   same, with the "tap to tip" marker
//   (plus a .png of each)
//
//   node print/table-card/render.mjs                 both cards at 300 dpi
//   node print/table-card/render.mjs --dpi 110       quick look
//   node print/table-card/render.mjs --only tap      one of: card, tap
//   node print/table-card/render.mjs --out some/dir --seed 7
//
// Needs `npm i --no-save qrcode` and Playwright with Chromium (see
// scripts/make-press-kit.mjs). Change LINK to point the code somewhere else.
import fs from 'fs'
import path from 'path'
import { createRequire } from 'module'
import { execFileSync } from 'child_process'
import sharp from 'sharp'
import { paintScene, MARK, WORDMARK, PICK } from './scene.mjs'
import { ROOT, loadMark, loadWordmark, loadPick, qrMatrix } from './assets.mjs'

// A plain, static code: it opens this address directly, with no redirect
// service in between that could expire.
const LINK = 'https://linktr.ee/NorthernDisconnection'

const require = createRequire(import.meta.url)
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : fallback
}
const dpi = Number(arg('dpi', 300))
const seed = Number(arg('seed', 41))
const only = arg('only', '')
const out = path.resolve(arg('out', path.join(ROOT, 'print/table-card')))
fs.mkdirSync(out, { recursive: true })

function loadPlaywright() {
  for (const from of [() => 'playwright', () => path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'playwright')]) {
    try {
      return require(from())
    } catch {}
  }
  throw new Error('Needs Playwright with Chromium: npm i --no-save playwright && npx playwright install chromium')
}

const pickIcon = '<svg class="dot" viewBox="0 0 100 110"><path d="M50 109 C39 109 2 48 2 25 C2 7 24 1 50 1 C76 1 98 7 98 25 C98 48 61 109 50 109 Z"/></svg>'

const page = (image, tap) => `<!doctype html><html><head><meta charset="utf-8">
<title>Northern Disconnection</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rokkitt:wght@600;700;800;900&family=Alegreya+Sans:wght@500;700;800&display=block">
<style>
  @page { size: 8.5in 11in; margin: 0 }
  * { margin: 0; padding: 0; box-sizing: border-box }
  html, body { width: 8.5in; height: 11in; overflow: hidden; -webkit-print-color-adjust: exact; print-color-adjust: exact }
  body { position: relative; background: #efe6cf }
  .art { position: absolute; inset: 0; width: 8.5in; height: 11in }
  .calls { position: absolute; left: 0.34in; right: 0.34in; top: 10.17in; display: flex; justify-content: center; align-items: center; gap: 0.2in;
    font: 700 31pt/1 Rokkitt, Rockwell, serif; letter-spacing: -0.012em; word-spacing: -0.09em; color: #0f2a1e; white-space: nowrap }
  .dot { width: 0.13in; height: 0.143in; fill: #7a2230; flex: none }
  .url { position: absolute; left: 0; right: 0; top: 10.63in; text-align: center; font: 800 9.5pt/1 'Alegreya Sans', sans-serif; letter-spacing: 0.2em; color: #7a2230 }
  .pick { position: absolute; left: ${PICK.x - PICK.w / 2}in; top: ${PICK.y - PICK.h / 2}in; width: ${PICK.w}in; height: ${PICK.h}in; text-align: center; color: #0f2a1e; font-family: Rokkitt, Rockwell, serif }
  .pick svg { position: absolute; left: 50%; top: 0.1in; width: 0.42in; margin-left: -0.21in; fill: none; stroke: #7a2230; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round }
  .pick p { word-spacing: -0.08em; position: absolute; left: 0; right: 0; line-height: 1; white-space: nowrap }
  .pick .a { top: 0.53in; font-weight: 900; font-size: 17pt }
  .pick .b { top: 0.775in; font-weight: 800; font-size: 13.5pt }
  .pick .c { top: 0.96in; font-weight: 900; font-size: 37pt; color: #7a2230; letter-spacing: -0.02em }
</style></head><body>
<img class="art" src="${image}">
<div class="calls"><span>Leave a tip</span>${pickIcon}<span>Give a listen</span>${pickIcon}<span>Find a show</span></div>
<p class="url">northerndisconnection.com</p>
${tap ? `<div class="pick">
  <svg viewBox="0 -3 40 37"><rect x="13" y="12" width="14" height="21" rx="2.6"/><path d="M18 29.5h4"/><path d="M14.5 7.4a8 8 0 0 1 11 0M10.5 3.2a14 14 0 0 1 19 0"/></svg>
  <p class="a">Tap phone</p><p class="b">to tip</p><p class="c">$5</p></div>` : ''}
</body></html>`

const started = Date.now()
const qr = qrMatrix(LINK)
const [mark, wordmark, pick] = await Promise.all([
  loadMark(MARK.h * dpi), loadWordmark(WORDMARK.w * dpi), loadPick(Math.round(PICK.w * dpi), Math.round(PICK.h * dpi)),
])
const cards = [
  { id: 'card', name: 'northern-disconnection-table-card', tap: false },
  { id: 'tap', name: 'northern-disconnection-table-card-tap-to-tip', tap: true },
].filter((c) => !only || c.id === only)

const browser = await loadPlaywright().chromium.launch()
for (const { name, tap } of cards) {
  const { P, W, H } = paintScene({ dpi, seed, qr, mark, wordmark, pick: tap ? pick : null })
  const jpg = await sharp(P.finish(), { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toBuffer()
  const tab = await browser.newPage({ viewport: { width: 816, height: 1056 }, deviceScaleFactor: dpi / 96 })
  await tab.setContent(page(`data:image/jpeg;base64,${jpg.toString('base64')}`, tap), { waitUntil: 'networkidle' })
  await tab.evaluate(() => document.fonts.ready)
  const loaded = await tab.evaluate(() => [...document.fonts].some((f) => f.family.includes('Rokkitt') && f.status === 'loaded'))
  if (!loaded) console.warn('Rokkitt did not load; the captions will use a fallback font')
  await tab.pdf({ path: path.join(out, `${name}.pdf`), width: '8.5in', height: '11in', printBackground: true, pageRanges: '1' })
  await tab.screenshot({ path: path.join(out, `${name}.png`) })
  await tab.close()
  console.log(`${name}  ${((Date.now() - started) / 1000).toFixed(0)}s`)
}
await browser.close()

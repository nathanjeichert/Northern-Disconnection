// The sign for the 8.5 x 11 stand at shows: the logo as drawn, a QR code and
// three lines of type. One ink, no background, so it prints on any printer
// and any paper stock.
//
//   npm i --no-save qrcode
//   node print/table-card/render.mjs        (needs Playwright with Chromium)
import fs from 'fs'
import path from 'path'
import { createRequire } from 'module'
import { execFileSync } from 'child_process'
import { fileURLToPath } from 'url'

// Static code: opens this address directly, no QR service that could expire.
const LINK = 'https://linktr.ee/NorthernDisconnection'
const LINES = ['TIPS', 'UPCOMING SHOWS', 'SECRETS OF THE UNIVERSE']

const require = createRequire(import.meta.url)
const HERE = path.dirname(fileURLToPath(import.meta.url))
const LOGOS = path.resolve(HERE, '../../public/press/logos')

function load(name, hint) {
  for (const from of [() => name, () => path.join(execFileSync('npm', ['root', '-g']).toString().trim(), name)]) {
    try {
      return require(from())
    } catch {}
  }
  throw new Error(`Needs ${name}: ${hint}`)
}

const uri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
const mark = fs.readFileSync(path.join(LOGOS, 'northern-disconnection-mark.svg'), 'utf8')
// The lettering alone: a window onto the full logo, which is drawn on a 1280 x 720 board.
const [x0, y0, x1, y1] = [251, 124, 1260, 560]
const unit = 378.75112 / 1280
const lettering = fs.readFileSync(path.join(LOGOS, 'northern-disconnection-logo.svg'), 'utf8')
  .replace('width="1280"', `width="${x1 - x0}"`)
  .replace('height="720"', `height="${y1 - y0}"`)
  .replace(/viewBox="[^"]+"/, `viewBox="${[x0, y0, x1 - x0, y1 - y0].map((v) => v * unit).join(' ')}"`)

const { modules } = load('qrcode', 'npm i --no-save qrcode').create(LINK, { errorCorrectionLevel: 'M' })
let squares = ''
for (let y = 0; y < modules.size; y++) for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) squares += `M${x} ${y}h1v1h-1z`

const html = `<!doctype html><html><head><meta charset="utf-8"><title>Northern Disconnection</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rokkitt:wght@600&display=block">
<style>
  @page { size: 8.5in 11in; margin: 0 }
  * { margin: 0; padding: 0; box-sizing: border-box }
  body { position: relative; width: 8.5in; height: 11in; overflow: hidden; background: #fff; color: #000 }
  body > * { position: absolute; display: block }
  .mark { left: 0.55in; top: 0.75in; height: 9.5in }
  .lettering { left: 3.83in; top: 1.05in; width: 4.2in }
  .qr { left: 4in; top: 5.2in; width: 3.1in }
  .lines { left: 3.98in; bottom: 0.79in; font: 600 22.3pt/1.42 Rokkitt, Rockwell, serif; letter-spacing: -0.005em; white-space: nowrap }
</style></head><body>
<img class="mark" src="${uri(mark)}">
<img class="lettering" src="${uri(lettering)}">
<svg class="qr" viewBox="0 0 ${modules.size} ${modules.size}" shape-rendering="crispEdges"><path d="${squares}"/></svg>
<div class="lines">${LINES.map((l) => `<div>${l}</div>`).join('')}</div>
</body></html>`

const browser = await load('playwright', 'npm i --no-save playwright && npx playwright install chromium').chromium.launch()
const page = await browser.newPage()
await page.setContent(html, { waitUntil: 'networkidle' })
await page.evaluate(() => document.fonts.ready)
if (!(await page.evaluate(() => [...document.fonts].some((f) => f.status === 'loaded')))) console.warn('Rokkitt did not load; the type will use a fallback font')
const out = path.join(HERE, 'northern-disconnection-table-card.pdf')
await page.pdf({ path: out, width: '8.5in', height: '11in', printBackground: true, pageRanges: '1' })
await browser.close()
console.log('wrote', out)

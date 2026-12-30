// Loads the band's logo art as ink masks. Recolour and mask only: the drawing
// is never altered.
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { createRequire } from 'module'
import sharp from 'sharp'

const require = createRequire(import.meta.url)
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const alphaOf = async (img) => {
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const out = new Float32Array(info.width * info.height)
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4 + 3] / 255
  return { mask: out, w: info.width, h: info.height }
}

/** The guitar-tree mark at `height` px: ink lines, plus the solid silhouette behind them. */
export async function loadMark(height) {
  const load = (f) => alphaOf(sharp(path.join(ROOT, 'public/logo', f), { density: Math.min(2000, (72 * height) / 972 * 1.6) }).resize({ height: Math.round(height) }))
  const [ink, fill] = [await load('mark-ink.svg'), await load('mark-fill.svg')]
  const { w, h } = ink
  // Everything the outline encloses: flood in from outside, keep the rest.
  const both = ink.mask.map((v, i) => Math.min(1, v + fill.mask[i]))
  const outside = new Uint8Array(w * h)
  const stack = []
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return
    const i = y * w + x
    if (outside[i] || both[i] > 0.5) return
    outside[i] = 1
    stack.push(i)
  }
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1) }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y) }
  while (stack.length) {
    const i = stack.pop(), x = i % w, y = (i / w) | 0
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1)
  }
  const solid = both.map((v, i) => (outside[i] ? v : 1))
  return { w, h, ink: ink.mask, fill: fill.mask, solid, axis: 0.5 }
}

/** The lettering from the vector logo, one mask per line, `width` px for the full wordmark. */
export async function loadWordmark(width) {
  const k = width / 1004 // logo is drawn on a 1280x720 board; lettering spans x 253..1257
  const board = await sharp(path.join(ROOT, 'public/press/logos/northern-disconnection-logo.svg'), { density: Math.max(72, 72 * k * 1.4), limitInputPixels: false })
    .resize({ width: Math.round(1280 * k) }).png().toBuffer()
  const line = (x0, y0, x1, y1) =>
    alphaOf(sharp(board).extract({ left: Math.round(x0 * k), top: Math.round(y0 * k), width: Math.round((x1 - x0) * k), height: Math.round((y1 - y0) * k) }))
  const withGlow = async (l) => ({ ...l, soft: await blurred(l, 9 * k) })
  return { k, northern: await withGlow(await line(251, 124, 916, 368)), disconnection: await withGlow(await line(251, 370, 1260, 566)) }
}

const blurred = async (l, sigma) => {
  const { data } = await sharp(Buffer.from(Uint8Array.from(l.mask, (v) => Math.round(v * 255))), { raw: { width: l.w, height: l.h, channels: 1 } }).blur(Math.max(0.5, sigma)).raw().toBuffer({ resolveWithObject: true })
  const ch = data.length / (l.w * l.h)
  return Float32Array.from({ length: l.w * l.h }, (_, i) => data[i * ch] / 255)
}

/** Guitar-pick outline, drawn in a 100 x 110 box. */
export const PICK_PATH = 'M50 109 C39 109 2 48 2 25 C2 7 24 1 50 1 C76 1 98 7 98 25 C98 48 61 109 50 109 Z'
export async function loadPick(width, height) {
  const draw = (inset) => {
    const k = 1 - (2 * inset) / 100
    return alphaOf(sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 100 110" preserveAspectRatio="none"><g transform="translate(${inset} ${inset * 0.95}) scale(${k})"><path d="${PICK_PATH}"/></g></svg>`)).resize(Math.round(width), Math.round(height), { fit: 'fill' }))
  }
  const outer = await draw(0), face = await draw(4)
  return { ...outer, soft: await blurred(outer, width * 0.03), face: face.mask }
}

/** QR modules for `text` as rows of booleans. */
export function qrMatrix(text, level = 'M') {
  let QRCode
  try {
    QRCode = require('qrcode')
  } catch {
    throw new Error('Needs the "qrcode" package: npm i --no-save qrcode')
  }
  const { modules } = QRCode.create(text, { errorCorrectionLevel: level })
  return Array.from({ length: modules.size }, (_, y) => Array.from({ length: modules.size }, (_, x) => Boolean(modules.get(y, x))))
}

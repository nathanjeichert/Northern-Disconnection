// Renders the social promo's graphics to transparent PNG sequences.
// node cards.mjs <workdir> <timeline.json>   (needs Playwright's Chromium)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [work, tl] = [path.resolve(process.argv[2]), JSON.parse(fs.readFileSync(process.argv[3]))];
const root = path.resolve(import.meta.dirname, '../..'), types = { '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]);
  const f = p.startsWith('/__work/') ? path.join(work, p.slice(8)) : path.join(root, p);
  if (!fs.existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(0, '127.0.0.1');
await new Promise((r) => srv.once('listening', r));
const url = `http://127.0.0.1:${srv.address().port}/scripts/social-promo/cards.html`, fps = tl.fps, jobs = [];
for (const f of ['vertical', 'square']) for (const c of tl.cards) {
  const dir = path.join(work, 'cards', f, c.id); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const n = Math.round(c.dur * fps), at = [];
  // frames in the still middle of a card are rendered once; the compositor reuses the last one
  for (let i = 0; i < n; i++) { const t = i / fps; if (t < c.settle || c.dur - t < (c.leave || 0) + 1 / fps) at.push(i); }
  const per = Math.ceil(at.length / Math.ceil(at.length / 30));
  for (let i = 0; i < at.length; i += per) jobs.push({ f, c, dir, at: at.slice(i, i + per) });
}
const only = process.argv[4]; // e.g. "title:90,end:80" renders single preview frames
if (only) { jobs.length = 0; for (const f of ['vertical', 'square']) for (const s of only.split(',')) { const [id, i] = s.split(':'); const dir = path.join(work, 'preview'); fs.mkdirSync(dir, { recursive: true }); jobs.push({ f, c: tl.cards.find((c) => c.id === id), dir, at: [+i], name: `${f}-${id}-${i}.png` }); } }
const browser = await chromium.launch(); let done = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  const pages = {};
  for (let j; (j = jobs.shift());) {
    const pg = pages[j.f] ??= await (async () => { const p = await browser.newPage({ viewport: { width: 1080, height: j.f === 'vertical' ? 1920 : 1080 } }); p.on('pageerror', (e) => { console.error(e); process.exit(1); }); await p.goto(`${url}?f=${j.f}`); await p.evaluate(() => Promise.all([document.fonts.load('600 80px Fraunces'), document.fonts.load('700 30px "Alegreya Sans"')])); await p.evaluate(() => { for (const c of ['title', 'end', 'songs']) render(c, 1); }); await p.waitForTimeout(300); return p; })();
    for (const i of j.at) { await pg.evaluate(([c, t, l]) => render(c, t, l), [j.c.id, i / fps, j.c.dur - i / fps]); await pg.screenshot({ path: path.join(j.dir, j.name || String(i).padStart(4, '0') + '.png'), omitBackground: true }); done++; }
  }
}));
await browser.close(); srv.close(); console.log('card frames', done);

# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Development Commands

- `npm run dev` - Start development server on localhost:3000
- `npm run build` - Build production application
- `npx tsc --noEmit` - Typecheck

## Project Architecture

Next.js 16 (App Router, React 19, Turbopack) website for Northern Disconnection, a psychedelic americana band from Sonoma County, CA. Deployed on Vercel; GitHub repo `nathanjeichert/Northern-Disconnection`. The design language is "vintage handbill meets redwood forest": deep pine greens, parchment cream, warm tan and marigold, film-grain overlay, and hard-offset "poster" shadows.

- **Styling**: Tailwind CSS v4 plus custom utilities in `app/global.css`
- **Animations**: Framer Motion
- **Typography**: Rokkitt (display slab, `--font-display`) and Alegreya Sans (body, `--font-body`), loaded via `next/font/google` in `app/layout.tsx`. The nav shows the band name as the hand-lettered wordmark (`public/logo/wordmark-*.png`, cut line by line from `logo-wordmark.png`), not as typed text. Site copy avoids em-dashes: use a comma, colon or period instead.
- **Analytics**: Vercel Analytics & Speed Insights

### Theme System

Palette lives in `app/global.css` `:root` variables (`--pine`, `--cream`, `--rust`, `--gold`, ...) with matching utility classes (`.text-cream`, `.bg-pine`, `.border-rust`, ...). Reusable pieces:

- `.retro-button` / `.retro-button--ghost` — poster-style buttons with hard offset shadows
- `.eyebrow` — small-caps section label
- `.ornament` — fleuron divider (`<div class="ornament">❦</div>`)
- `.vintage-shadow` — letterpress heading shadow
- `.logo-cream` — CSS-filter recolor rendering the black-ink logo in cream (nav, footer)

### Art pieces

- **Logo layers** — `public/logo/mark-ink.svg` and `mark-fill.svg` split the hand-drawn mark's vector trace (`public/logonotext.svg`) into its ink lines and fill regions; with `public/logo-wordmark.png` they're used as CSS masks so each can be inked separately. Never redraw or distort the artwork — recolor/mask only.
- **Home hero logo** — `app/components/hero/hero-logo.tsx` (+ `hero-logo.css`): a three-colour "screenprint" — burgundy and gold plates pull in, the cream key plate lands almost in register on top, and the plates drift slightly with the pointer. Geometry mirrors `/logo-hero.png`; offsets use container-query units.
- **Site backdrop** — `app/components/backdrop/site-backdrop.tsx` mounts a fixed, dim topographic-map fragment shader (`lib/art/backdrops.ts`) behind every page via the small runner in `lib/art/shader-scene.ts` (resolution scaling, fps cap, offscreen/hidden pause, reduced-motion still frame), plus a compass rose.

### Layout Structure

- `app/layout.tsx` — fonts, metadata, sitewide `MusicGroup` JSON-LD, grain overlay, `Navbar`, page content, `Footer`
- `app/components/nav.tsx` — fixed nav, hides on scroll down
- `app/components/footer.tsx` — booking email and socials

### Architecture Notes

- Server components load content at build time; client components handle interactivity
- "Next show" is computed server-side and passed as props to avoid hydration mismatches
- Horizontal overflow is clipped globally (`overflow-x: clip`) so decorative elements can bleed off-canvas safely

## Content

The only dynamic content file is `content/shows.json`, loaded at build time by `lib/content.ts` (`getShowsContent()`). Edit the JSON (locally or via GitHub's web UI) and Vercel redeploys automatically. Dates are strings like `"June 26th, 2026"` (abbreviations like "Sept 5, 2026" work; a missing year means the next occurrence; anything unreadable, e.g. "TBA", is displayed as written and treated as undated); `lib/show-dates.mjs` parses them strictly (shared by the site via `lib/dates.ts` and by the newsletter scripts, so both always agree), and the site sorts them and finds the next upcoming show (home hero banner + highlighted card on the shows page). Past shows drop off automatically: `/` and `/shows` filter out any show whose day is over in Pacific time and re-render hourly (`revalidate = 3600`), so a gig disappears the day after it happens with no edit or redeploy — the JSON entry itself can stay. Pushing new upcoming shows also triggers the subscriber announcement email (see Newsletter below).

Rules for show entries:

- **Show descriptions: add no text of your own.** Never add anything to a show's `description` (end times, neighborhoods, vibes, "free show", and so on) unless Nathan explicitly asks for that text. Put in exactly what he gives you; if he gives nothing, leave it `""`. The same goes for the other show fields: use the venue's name and details as he states them.
- **Every show gets an `id`**, set once when the show is added: the date and a short venue slug, e.g. `"2027-03-19-savoy-tivoli"`. Never change or reuse an id, even when the show's date or venue changes later. It's how the newsletter knows a show was already announced, so editing a show never emails subscribers again.

### Show posters

When a show has real poster art, attach it and everything that presents the show picks it up. Add the show to `shows.json` first, then:

`node scripts/add-show-poster.mjs <poster.pdf|png|jpg> --date "January 2nd, 2027" [--venue "..."] [--alt "what the poster shows"]`

The script (needs `pdftoppm` for PDFs) writes `public/posters/<date>-<venue>.jpg` (full size, long edge 2000px) and `-email.jpg` (960px wide), and sets the show's `poster` field (`{ src, width, height, alt }`, type `ShowPoster`). `lib/show-posters.mjs` holds the shared helpers (site + newsletter scripts). A show with a `poster` gets:

- `/shows` — a thumbnail on the card and "Share Poster" in place of "Share Flyer"; both open `ShowPosterModal` (`app/components/show-poster.tsx`: full poster, Download, native Share of the image file). Shows without one keep the generated flyers. The card poster is sized by how many shows are listed (`POSTER_LAYOUTS` in `app/shows/shows-client.tsx`): one show — a large print beside the details (full card width below them on phones); 2–3 — medium; 4+ — thumbnails.
- Home — the thumbnail in the "Next Show" banner (`PosterThumb`).
- Emails — the poster above the show's details in announcements and reminders. `resolveEmailPosters()` in `newsletter-lib.mjs` only includes an image the site is already serving; the announcement waits up to 10 minutes (`POSTER_WAIT_MINUTES`) for the deploy that carries a new poster, then sends without it.
- Structured data — the MusicEvent `image`.

Adding or replacing a poster on an already-announced show emails no one (see Announcements under Newsletter).

Other page content is inline in its component:

- `app/page.tsx` (server: loads next show) → `app/components/home-client.tsx` — live-photo hero, next-show banner, latest YouTube video, subscribe form
- `app/about/page.tsx` — about + booking call-out
- `app/music/page.tsx` — "Live at G-Fest 2025" tape-deck player (`app/components/live-tape-player.tsx`): tracklist/seek/volume UI around the redwood-stump audio visualizer (`app/components/stump-visualizer.tsx` → `app/components/stump/woodcut.tsx`: a living linocut whose inked rings, one per frequency band, are carved by the music; analysis in `stump/analysis.ts`). Streams the item's VBR MP3s via `lib/archive.ts`, which builds per-track URL lists straight to the item's datanodes (`d1`, `d2`, …) with `archive.org/download` last — its redirect mirror has been returning HTTP 500s. The player retries the analysed (CORS + Web Audio) pipeline host by host, falls back to a plain pipeline per song only, pre-buffers the first song while the page is open and the next song near the end of each track. Degrades to the old Archive.org iframe embed if the metadata API is unreachable. Future tapes: render another `<LiveTapePlayer identifier="..." />`.

- `app/press/page.tsx` — the press kit (EPK), linked from the footer and sitemap. All its words and lists live in `content/press.json` (bios, tagline, highlights, venues, booking facts, input list, featured tracks, photos, downloads, links); `seoGenres` go only into metadata. The Photos section is a justified collage split into rows by the photos' aspect ratios; their order in `photos` sets what sits next to what. It opens on `press-intro.tsx`: the promo fills the first screen and starts muted on load (looping, paused when scrolled away), with a play button superimposed; clicking/tapping restarts it from the top with sound and locks the page. Where the 16:9 picture doesn't match the screen, a blurred canvas copy of the current frame fills the rest and the picture's edges are feathered into it. The nav stays hidden while the hero fills the screen (`html[data-press-immersive] .site-nav`) and returns on scroll or when the pointer touches the top edge (`data-press-peek`). During sound playback, scroll, swipe, Esc, "Skip intro" or the video ending glide down to `#press-kit`; controls fade after 2.5 s idle. `press-tracks.tsx` streams the featured songs from the Archive tape. The example stage plot is `public/press/stage-plot.svg`, inlined on the page.
  - Downloads (`public/press/*.zip|pdf`) are generated by `node scripts/make-press-kit.mjs` (needs `zip` and Playwright for the PDFs); re-run after editing `press.json`, the photos in `public/press/photos/`, the logo sources in `public/press/logos/` or the stage plot.
  - Promo video: `promo-1080.mp4` / `promo-720.mp4` are re-encoded from the 1080p master in the band Drive ("Promo Video (G-Fest 2026)"), since the share file is over GitHub's 100 MB limit: `ffmpeg -i master.mp4 -c:v libx264 -preset veryslow -crf 24 -maxrate 4M -bufsize 8M -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart promo-1080.mp4`, and the same with `-vf scale=-2:720 -crf 25 -maxrate 2M -bufsize 4M -b:a 128k` for 720p. Phones and small screens get the 720p file.

Show flyers ("Share Flyer" on /shows, for shows without a poster): `app/components/show-flyer-modal.tsx` draws seeded canvas posters via `lib/flyer/` — `index.ts` (API), `kit.ts` (paper/ink/misregistration/text helpers), and one file per style in `lib/flyer/styles/` (Hatch Show, National Park, Tree Rings, Topo, Night Sky, Marbled, Fillmore, Woodcut, Golden State, Ticket Stub). Extra flyer fonts are self-hosted in `public/fonts/flyer/` and loaded only when a flyer is drawn. Flyers print only the date, venue, place and time: never the show's description text or the website address (`ShowCopy` in `kit.ts` deliberately has no description).

`/api/youtube/latest` resolves the channel's newest upload: RSS feed first, then a scrape of the channel's Videos tab, then the hardcoded `FALLBACK_VIDEO_ID` in the route. New uploads appear on the homepage without code changes.

## Printed table card

`print/table-card/` holds the 8.5 x 11 sign for the acrylic stand at shows: `northern-disconnection-table-card.pdf` (QR only) and `...-tap-to-tip.pdf` (adds a guitar-pick "Tap phone to tip $5" marker; an NFC sticker goes on the back of the sheet, right behind the pick). Only print the tap version once a sticker is programmed with a working tip link.

- Painted in code: `brush.mjs` (bristle-stroke paint engine), `scene.mjs` (the picture; all coordinates in inches), `assets.mjs` (logo masks, QR), `render.mjs` (writes PDFs and PNGs). The logo is masked and recoloured, never redrawn.
- Re-render: `npm i --no-save qrcode && node print/table-card/render.mjs` (needs Playwright with Chromium; `--dpi 110` for a quick look, `--only card|tap`). The PNGs are git-ignored.
- The QR code is static and opens `https://linktr.ee/NorthernDisconnection` directly (`LINK` in `render.mjs`). Never route it through a QR-generator redirect: the 2025 flyer's qr.io code was deactivated and stopped working.
- Keep the module size at a whole number of pixels (`QR.field`) and the dark squares dark; re-test scanning after changing anything near the code.

## SEO & Structured Data

`lib/structured-data.ts` builds all JSON-LD:

- **MusicGroup** (`musicGroupJsonLd`) — rendered sitewide in `app/layout.tsx`. Update its `sameAs` array whenever the band gains a new official profile (Facebook, Spotify, Bandsintown, ...).
- **MusicEvent** (`upcomingEventsJsonLd`) — one `@graph` script on `/shows`, generated from `shows.json`. Past-dated shows are excluded; shows with a `time` get a full ISO datetime with the correct PDT/PST offset, otherwise date-only. Ticket offers render only when `hasTickets` + `ticketsUrl` are set. The event `image` is the show's poster when it has one.

Every page sets its own `alternates.canonical` and per-page `openGraph` (title/url/image) — keep this pattern for any new page. `app/sitemap.ts` exports `baseUrl` and the sitemap; `app/robots.ts` references it.

## Newsletter (Resend — live since June 2026)

Fully automatic gig-alert emails; day-to-day it needs nothing. Architecture:

- **Subscribers** live in a Resend Audience (free tier: 3,000 emails/mo, 100/day, 1,000 contacts).
- **Signups**: site form POSTs to `/api/subscribe` → adds contact + sends best-effort welcome email. Spam defense: hidden honeypot field (`company`) plus a best-effort in-memory rate limit.
- **Announcements**: `.github/workflows/announce-shows.yml` runs on pushes touching `content/shows.json`, diffs against the previous commit, and sends one digest Broadcast only for genuinely new, upcoming shows. `showsToAnnounce()` in `newsletter-lib.mjs` pairs every show with its earlier entry, by `id` first, then by day + venue name (case, punctuation and a leading "The" ignored), then, for an entry that changed, by the same day (venue renamed) or the same venue (date moved). So editing a show that's already listed (venue name, date, time, description, tickets, poster) never emails anyone. Undated shows ("TBA") aren't announced; filling in the real date later announces it then. Before merging a change to shows.json, a dry run (below) shows whether it would email anyone.
- **Reminders**: `.github/workflows/remind-shows.yml` (daily cron, 16:00 UTC) emails for shows within 7 days (days counted in Pacific time). Dedupe via deterministic broadcast names (`reminderName()`: `Reminder | id:<id>`, or `<date>|<venue>` for a show without an id), matched by id (or day + venue for older reminders) — each show reminded exactly once, even if it's edited after its reminder. Resend rejects broadcast names over 70 characters, so every name goes through `broadcastName()`.
- **Shared chrome**: `scripts/newsletter-lib.mjs` (`renderChrome()`, `renderWelcomeEmail()`, Resend helpers). Unsubscribes are Resend one-click, auto-suppressed.

Email design: built to survive Gmail's forced dark-mode inversion (no opt-out exists) — the masthead is an image (`public/email-masthead.png`, regenerate with `node scripts/make-email-masthead.mjs` after logo/palette changes), the HTML palette uses light surfaces and midtone accents that invert gracefully, and clients with real hooks (Apple Mail, Outlook.com) get the branded `DARK` palette in `newsletter-lib.mjs`.

Ops reference:

- Secrets: `RESEND_API_KEY` + `RESEND_AUDIENCE_ID` in Vercel env (signup form) **and** GitHub Actions secrets (broadcasts). Rotate with `npx vercel env rm/add` + `gh secret set RESEND_API_KEY --repo nathanjeichert/Northern-Disconnection`.
- Every email sets `Reply-To: booking@northerndisconnection.com` (the same address the site shows for booking). Inbound mail is free DNS-only forwarding via Forward Email: root MX `mx1`/`mx2.forwardemail.net` plus TXT `forward-email=booking:<gmail>` on `@` (change the TXT to add or reroute addresses; no account involved). It coexists with Resend because Namecheap's Custom MX mode allows both the root and `send` MX records.
- DNS (Namecheap → Advanced DNS): DKIM TXT `resend._domainkey`, SPF TXT + MX on `send` (Resend); MX + `forward-email=` TXT on `@` (forwarding). If re-verifying a domain in Resend, click Verify once and wait ~15 min — repeated clicks restart detection.
- Dry-run an announcement locally (renders HTML, sends nothing):
  `BEFORE_FILE=old-shows.json AFTER_FILE=content/shows.json DRY_RUN=1 node scripts/announce-shows.mjs`

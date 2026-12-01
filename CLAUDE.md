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
- **Typography**: Fraunces (display, `--font-display`) and Alegreya Sans (body, `--font-body`), loaded via `next/font/google` in `app/layout.tsx`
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
- **Site backdrop (the world)** — `app/components/backdrop/site-backdrop.tsx` mounts one fixed canvas behind every page, driven by the director in `lib/world/stage.ts`. It draws a small piece of imaginary Sonoma County with a dependency-free WebGL2 engine (`lib/world/world.ts`; passes: sky → terrain behind a depth pre-pass → instanced billboard redwoods → fireflies). The land is a fixed function (`TERRAIN` in `lib/world/glsl-common.ts`, mirrored in JS by `terrain-cpu.ts` so the camera clears the hills), so it never changes between visits.
  - **Stations and moods**: every page has a station in `STATIONS` (a spot in the land, a place name, coordinates) and a mood from `lib/world/moods.ts` (golden hour for home/press, morning mist for about, moonlit night for shows and the 404 with the moon at its real phase, ember dusk for music). Stations were scouted so water leads toward the light; `lightAt` aims a view by where the sun or moon should sit on screen, so compositions hold at any aspect ratio.
  - **Vista windows**: `<VistaWindow />` (`app/components/backdrop/vista-window.tsx`) is empty space through which the landscape is shown at full strength. Home has one after the hero, the footer adds one at the foot of every inner page (`.scenic-overlook`), and `<VistaWindow always />` pins one behind a whole page (shows with no dates, the 404). `useWorldCover` marks opaque heroes so the backdrop rests behind them.
  - **The home trail**: the home page is one continuous walk through the land over a day. Its sections are stops at their own stations and hours (river afternoon, then music at dusk, shows at night, about on the morning after), and between stops sits a passage, `<VistaWindow from="/" to="/music" />`: empty space through which the camera travels to the next station as the page scrolls (`trailNow` in `stage.ts`; in Parks each passage ends on a title plate naming the place reached). It is scroll-linked, never scroll-jacked: nothing moves unless the visitor scrolls, and the travelling happens where there is nothing to read. The nav still goes straight to the real pages, whose URLs and metadata are unchanged. To add a stop, add a section and a passage in `home-client.tsx`.
  - **Page travel**: `app/components/transition/route-transition.tsx` intercepts plain left-clicks on internal links, lifts the old page away (`.page-stage[data-phase]` in `global.css`), flies the camera to the next station while the light turns, and settles the new page in. Back/forward, modified clicks, reduced motion and browsers without WebGL2 get plain instant navigation.
  - **Home intro** (first visit per browser tab): `html[data-nd-intro]` is set before first paint by the gate script in `app/layout.tsx`; the camera glides in while the hero photo develops out of a halftone screen (`hero-develop` in `global.css`, timed in CSS from first paint so the photo arrives whatever the script does).
  - **Music**: while a tape plays, `woodcut.tsx` reports level and kicks through `stage.setAudio`, and the backdrop responds.
  - **Housekeeping**: 24 fps at rest and every frame during motion; pauses when the tab is hidden or an opaque cover fills the screen; landscape views render to a bounded-resolution multisampled target that steps down if frames run long; reduced motion draws still frames and never tilts; no WebGL2 falls back to the old 2-D contour shader (`lib/art/`), and no WebGL to the CSS gradient.
- **Looks (alternative art directions)** — `lib/looks/index.ts`. The same site can be drawn four ways, chosen per page load by `?look=<name>` (remembered for the tab) and applied as `html[data-look]` before first paint; `DEFAULT_LOOK` is what visitors get. A switcher (`app/components/look-switcher.tsx`) appears on preview deployments and in development only.
  - `survey` (default) — a dim survey sheet seen from above that tilts up into an engraved landscape; has the compass rose.
  - `parks` — a WPA / national-parks serigraph: flat inks, stepped distance planes, brick-red redwoods, banded sunburst sky, poster lettering and framed overlooks titled with the station name.
  - `woodcut` — the same land as a two-ink relief print, kin to the linocut stump.
  - `lightshow` — no land: a liquid-light-show fragment shader (`lib/looks/light-show.ts`, run by `lib/looks/flat.ts`) with a bloom wipe between pages.
  - Each world look supplies only its inking (`lib/world/looks/*.ts`: GLSL for sky, ground, trees, atmosphere) and a set of moods; geometry, camera and choreography are shared. `parks` and `woodcut` use "sky framing": the camera looks up so content sits in the sky between a few giant redwoods, with the print dimmed behind text (`u_gain`). Per-look CSS lives in `app/looks.css`. Once one look is chosen, set `DEFAULT_LOOK` and delete the rest.
- **Nav string** — `app/components/nav-string.tsx`: the rule under the nav is a damped-wave guitar string that plucks on hover and click and carries the gold current-page marker.
- **Print-in** — `app/components/print-in.tsx`: pictures (the about-page snapshots) develop out of halftone as they scroll into view; never hides anything already seen on a hard load.

### Layout Structure

- `app/layout.tsx` — fonts, metadata, the pre-paint gate script (look + home intro), sitewide `MusicGroup` JSON-LD, grain overlay, backdrop, then `RouteTransition` wrapping `Navbar` and the `PageStage` (page content + `Footer`)
- `app/components/nav.tsx` — fixed nav, hides on scroll down; its rule is the nav string
- `app/components/footer.tsx` — scenic overlook (inner pages), booking email and socials

### Architecture Notes

- Server components load content at build time; client components handle interactivity
- "Next show" is computed server-side and passed as props to avoid hydration mismatches
- Horizontal overflow is clipped globally (`overflow-x: clip`) so decorative elements can bleed off-canvas safely
- CSS gotcha: this Tailwind alpha silently drops the rule that follows any comment containing an unpaired apostrophe. Keep apostrophes out of comments in `global.css` and `looks.css`.
- Art is checked by rendering it: headless Chromium (`--use-angle=swiftshader`) draws WebGL in software, and `page.clock` plus `document.getAnimations()` give deterministic filmstrips of flights and intros.

## Content

The only dynamic content file is `content/shows.json`, loaded at build time by `lib/content.ts` (`getShowsContent()`). Edit the JSON (locally or via GitHub's web UI) and Vercel redeploys automatically. Dates are strings like `"June 26th, 2026"` (abbreviations like "Sept 5, 2026" work; a missing year means the next occurrence; anything unreadable, e.g. "TBA", is displayed as written and treated as undated); `lib/show-dates.mjs` parses them strictly (shared by the site via `lib/dates.ts` and by the newsletter scripts, so both always agree), and the site sorts them and finds the next upcoming show (home hero banner + shows page badge). Past shows drop off automatically: `/` and `/shows` filter out any show whose day is over in Pacific time and re-render hourly (`revalidate = 3600`), so a gig disappears the day after it happens with no edit or redeploy — the JSON entry itself can stay. Pushing new upcoming shows also triggers the subscriber announcement email (see Newsletter below).

Other page content is inline in its component:

- `app/page.tsx` (server: loads the next shows) → `app/components/home-client.tsx` — the trail: live-photo hero with next-show banner, subscribe form, then stops for music (latest YouTube video), shows (next three dates) and about (first section of `content/about.ts`), each linking to its full page
- `app/about/page.tsx` — about (text and photos in `content/about.ts`) + booking call-out
- `app/music/page.tsx` — "Live at G-Fest 2025" tape-deck player (`app/components/live-tape-player.tsx`): tracklist/seek/volume UI around the redwood-stump audio visualizer (`app/components/stump-visualizer.tsx` → `app/components/stump/woodcut.tsx`: a living linocut whose inked rings, one per frequency band, are carved by the music; analysis in `stump/analysis.ts`). Streams the item's VBR MP3s via `lib/archive.ts`, which builds per-track URL lists straight to the item's datanodes (`d1`, `d2`, …) with `archive.org/download` last — its redirect mirror has been returning HTTP 500s. The player retries the analysed (CORS + Web Audio) pipeline host by host, falls back to a plain pipeline per song only, pre-buffers the first song while the page is open and the next song near the end of each track. Degrades to the old Archive.org iframe embed if the metadata API is unreachable. Future tapes: render another `<LiveTapePlayer identifier="..." />`.

- `app/press/page.tsx` — the press kit (EPK), linked from the footer and sitemap. All its words and lists live in `content/press.json` (bios, tagline, highlights, venues, booking facts, input list, featured tracks, photos, downloads, links); `seoGenres` go only into metadata. It opens on `press-intro.tsx`: the promo fills the first screen and starts muted on load (looping, paused when scrolled away), with a play button superimposed; clicking/tapping restarts it from the top with sound and locks the page. Where the 16:9 picture doesn't match the screen, a blurred canvas copy of the current frame fills the rest and the picture's edges are feathered into it. The nav stays hidden while the hero fills the screen (`html[data-press-immersive] .site-nav`) and returns on scroll or when the pointer touches the top edge (`data-press-peek`). During sound playback, scroll, swipe, Esc, "Skip intro" or the video ending glide down to `#press-kit`; controls fade after 2.5 s idle. `press-tracks.tsx` streams the featured songs from the Archive tape. The example stage plot is `public/press/stage-plot.svg`, inlined on the page.
  - Downloads (`public/press/*.zip|pdf`) are generated by `node scripts/make-press-kit.mjs` (needs `zip` and Playwright for the PDFs); re-run after editing `press.json`, the photos in `public/press/photos/`, the logo sources in `public/press/logos/` or the stage plot.
  - Promo video: `promo-1080.mp4` / `promo-720.mp4` are re-encoded from the 1080p master in the band Drive ("Promo Video (G-Fest 2026)"), since the share file is over GitHub's 100 MB limit: `ffmpeg -i master.mp4 -c:v libx264 -preset veryslow -crf 24 -maxrate 4M -bufsize 8M -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart promo-1080.mp4`, and the same with `-vf scale=-2:720 -crf 25 -maxrate 2M -bufsize 4M -b:a 128k` for 720p. Phones and small screens get the 720p file.

Show flyers ("Share Flyer" on /shows): `app/components/show-flyer-modal.tsx` draws seeded canvas posters via `lib/flyer/` — `index.ts` (API), `kit.ts` (paper/ink/misregistration/text helpers), and one file per style in `lib/flyer/styles/` (Hatch Show, National Park, Tree Rings, Topo, Night Sky, Marbled, Fillmore, Woodcut, Golden State, Ticket Stub). Extra flyer fonts are self-hosted in `public/fonts/flyer/` and loaded only when a flyer is drawn.

`/api/youtube/latest` resolves the channel's newest upload: RSS feed first, then a scrape of the channel's Videos tab, then the hardcoded `FALLBACK_VIDEO_ID` in the route. New uploads appear on the homepage without code changes.

## SEO & Structured Data

`lib/structured-data.ts` builds all JSON-LD:

- **MusicGroup** (`musicGroupJsonLd`) — rendered sitewide in `app/layout.tsx`. Update its `sameAs` array whenever the band gains a new official profile (Facebook, Spotify, Bandsintown, ...).
- **MusicEvent** (`upcomingEventsJsonLd`) — one `@graph` script on `/shows`, generated from `shows.json`. Past-dated shows are excluded; shows with a `time` get a full ISO datetime with the correct PDT/PST offset, otherwise date-only. Ticket offers render only when `hasTickets` + `ticketsUrl` are set.

Every page sets its own `alternates.canonical` and per-page `openGraph` (title/url/image) — keep this pattern for any new page. `app/sitemap.ts` exports `baseUrl` and the sitemap; `app/robots.ts` references it.

## Newsletter (Resend — live since June 2026)

Fully automatic gig-alert emails; day-to-day it needs nothing. Architecture:

- **Subscribers** live in a Resend Audience (free tier: 3,000 emails/mo, 100/day, 1,000 contacts).
- **Signups**: site form POSTs to `/api/subscribe` → adds contact + sends best-effort welcome email. Spam defense: hidden honeypot field (`company`) plus a best-effort in-memory rate limit.
- **Announcements**: `.github/workflows/announce-shows.yml` runs on pushes touching `content/shows.json`, diffs against the previous commit, and sends one digest Broadcast only for genuinely new, upcoming shows. Edits/typo fixes never email anyone. Undated shows ("TBA") aren't announced; filling in the real date later counts as a new show and announces it then.
- **Reminders**: `.github/workflows/remind-shows.yml` (daily cron, 16:00 UTC) emails for shows within 7 days (days counted in Pacific time). Dedupe via deterministic broadcast names (`Reminder | <date> | <venue>`) — each show reminded exactly once.
- **Shared chrome**: `scripts/newsletter-lib.mjs` (`renderChrome()`, `renderWelcomeEmail()`, Resend helpers). Unsubscribes are Resend one-click, auto-suppressed.

Email design: built to survive Gmail's forced dark-mode inversion (no opt-out exists) — the masthead is an image (`public/email-masthead.png`, regenerate with `node scripts/make-email-masthead.mjs` after logo/palette changes), the HTML palette uses light surfaces and midtone accents that invert gracefully, and clients with real hooks (Apple Mail, Outlook.com) get the branded `DARK` palette in `newsletter-lib.mjs`.

Ops reference:

- Secrets: `RESEND_API_KEY` + `RESEND_AUDIENCE_ID` in Vercel env (signup form) **and** GitHub Actions secrets (broadcasts). Rotate with `npx vercel env rm/add` + `gh secret set RESEND_API_KEY --repo nathanjeichert/Northern-Disconnection`.
- Every email sets `Reply-To: booking@northerndisconnection.com` (the same address the site shows for booking). Inbound mail is free DNS-only forwarding via Forward Email: root MX `mx1`/`mx2.forwardemail.net` plus TXT `forward-email=booking:<gmail>` on `@` (change the TXT to add or reroute addresses; no account involved). It coexists with Resend because Namecheap's Custom MX mode allows both the root and `send` MX records.
- DNS (Namecheap → Advanced DNS): DKIM TXT `resend._domainkey`, SPF TXT + MX on `send` (Resend); MX + `forward-email=` TXT on `@` (forwarding). If re-verifying a domain in Resend, click Verify once and wait ~15 min — repeated clicks restart detection.
- Dry-run an announcement locally (renders HTML, sends nothing):
  `BEFORE_FILE=old-shows.json AFTER_FILE=content/shows.json DRY_RUN=1 node scripts/announce-shows.mjs`

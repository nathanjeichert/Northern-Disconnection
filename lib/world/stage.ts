import { createFlat, type FlatBackdrop } from '@/lib/looks/flat'
import { DEFAULT_LOOK, framingOf, isWorldLook, type LookName } from '@/lib/looks'
import { LIGHT_SHOW_FRAG } from '@/lib/looks/light-show'
import type { CameraPose } from './gl'
import { MOODS_BY_LOOK, SURVEY_MOODS, mixMood, moonPhase, type Mood, type MoodName, type MoodSet } from './moods'
import { groundY } from './terrain-cpu'
import { createWorld, type Giant, type World } from './world'

/*
  The director. It owns the clock and the camera and tells the backdrop
  what to draw each frame.

  • Every page has a station: a spot in the land and the light it lives in.
  • At rest the camera frames the page the way its look asks (lib/looks):
      map — straight down onto the survey sheet, drifting, panning with scroll
      sky — level and looking up, the land along the bottom of the screen
            between a few giant redwoods, the print dimmed behind the text
  • Wherever a page leaves a "vista window" open (see useVistaWindow), the
    camera comes round to that station's landscape at full strength.
  • Changing page flies the camera low over the hills to the next station
    while the light turns from one mood to the other.
  • The home page is a trail: passages between its sections carry the
    camera from station to station as the page scrolls (see trailNow).

  One look has no land at all (Light Show). For it the same events — scroll,
  open windows, page changes, the intro, music — become a few numbers handed
  to a single full-screen shader (lib/looks/flat.ts).

  React talks to all of this through the small API at the bottom; if WebGL2
  is missing nothing here runs and the site keeps its simpler backdrop.
*/

const DEG = Math.PI / 180
const FLAT_PITCH = -90 * DEG
const FLAT_DIST = 4.94 // 2.1 map units of height on screen, as before
const FLAT_FOV = 24 * DEG

export interface Vista {
  /** Offset of the look-at point from the station, map units. */
  dx: number
  dz: number
  /** Heading in degrees (0 north, + east). */
  yaw: number
  /**
   * Instead of a fixed heading, aim so the sun or moon sits this far across
   * the screen (0 left … 1 right), for wide and for tall screens. Keeps the
   * composition, and the page title clear of the disc, at any aspect ratio.
   */
  lightAt?: [number, number]
  /** Degrees below the horizon the camera looks. */
  pitch: number
  dist: number
  fov: number
  /** Height of the look-at point above the ground there. */
  lift: number
}

export interface Station {
  x: number
  z: number
  mood: MoodName
  vista: Vista
  /** Shown on the compass rose: where this page "is". */
  lat: [number, number]
  lon: [number, number]
  /** The place, as a park poster would title it, and the line under it. */
  place: string
  region: string
}

// Positions were scouted on the terrain itself (the hills are a fixed
// function, so the land never changes): each sits where its landscape view
// has water leading toward the light and redwoods to either side.
export const STATIONS: Record<string, Station> = {
  // Petaluma riverfront, golden hour: the river runs straight into the sun
  '/': {
    x: 4.05,
    z: 11.2,
    mood: 'golden',
    vista: { dx: 0, dz: 0, yaw: -23, lightAt: [0.5, 0.5], pitch: -8, dist: 2.3, fov: 50, lift: 0.3 },
    lat: [38, 14],
    lon: [122, 38],
    place: 'Petaluma River',
    region: 'Sonoma County · California',
  },
  // the Russian River towns, morning fog on the water
  '/about': {
    x: 12.25,
    z: 14,
    mood: 'mist',
    vista: { dx: 0, dz: 0, yaw: 29, lightAt: [0.5, 0.5], pitch: -9, dist: 2.5, fov: 48, lift: 0.3 },
    lat: [38, 28],
    lon: [122, 53],
    place: 'Russian River',
    region: 'Sonoma County · California',
  },
  // down in the city, showtime: moon on a pond
  '/shows': {
    x: 10.5,
    z: 3.5,
    mood: 'night',
    // the moon sits off to one side, clear of the page title
    vista: { dx: 0, dz: 0, yaw: -8, lightAt: [0.86, 0.84], pitch: -7, dist: 2.3, fov: 50, lift: 0.34 },
    lat: [37, 46],
    lon: [122, 25],
    place: 'San Francisco Bay',
    region: 'California',
  },
  // Armstrong Woods, the last of the light
  '/music': {
    x: 4,
    z: -0.25,
    mood: 'ember',
    vista: { dx: 0, dz: 0, yaw: -11, lightAt: [0.5, 0.5], pitch: -8, dist: 2.3, fov: 50, lift: 0.34 },
    lat: [38, 32],
    lon: [123, 0],
    place: 'Armstrong Woods',
    region: 'Sonoma County · California',
  },
  // a lake in the hills east of the river, same golden hour as home
  '/press': {
    x: 22,
    z: 9,
    mood: 'golden',
    vista: { dx: 0, dz: 0, yaw: -23, lightAt: [0.5, 0.5], pitch: -9, dist: 2.4, fov: 50, lift: 0.3 },
    lat: [38, 24],
    lon: [122, 49],
    place: 'Sonoma Mountain',
    region: 'Sonoma County · California',
  },
}

/** Where a page that does not exist ends up: out in the dark, at Null Island. */
const LOST = 'lost'
STATIONS[LOST] = {
  x: 16,
  z: -7.5,
  mood: 'night',
  vista: { dx: 0, dz: 0, yaw: 17, lightAt: [0.5, 0.5], pitch: -7, dist: 2.3, fov: 50, lift: 0.34 },
  lat: [0, 0],
  lon: [0, 0],
  place: 'Off the Map',
  region: '',
}

/** Page order, for the looks that only need to know "which page". */
const PAGE_INDEX: Record<string, number> = { '/': 0, '/about': 1, '/shows': 2, '/music': 3, '/press': 4, [LOST]: 5 }

/** The station key for a pathname. */
export function stationKey(path: string): string {
  return STATIONS[path] ? path : LOST
}

/** Whether a pathname is one of the site's real pages. */
export function isPage(path: string): boolean {
  return path !== LOST && !!STATIONS[path]
}

export function stationFor(path: string): Station {
  return STATIONS[stationKey(path)]
}

export interface StageSnapshot {
  /** Camera heading in radians (0 = north). */
  yaw: number
  /** 0 flat map … 1 landscape. */
  drama: number
  flying: boolean
  lat: number
  lon: number
}

type Listener = (s: StageSnapshot) => void

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (t: number) => t * t * (3 - 2 * t)
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const lerpAngle = (a: number, b: number, t: number) => a + wrapAngle(b - a) * t
/** How far a flight is into its low cruise: up by 30%, held, down from 55%. */
const cruise = (s: number) => smooth(clamp01(s / 0.3)) * (1 - smooth(clamp01((s - 0.55) / 0.45)))

function mixPose(a: CameraPose, b: CameraPose, t: number): CameraPose {
  return {
    fx: lerp(a.fx, b.fx, t),
    fz: lerp(a.fz, b.fz, t),
    fy: lerp(a.fy, b.fy, t),
    yaw: lerpAngle(a.yaw, b.yaw, t),
    pitch: lerp(a.pitch, b.pitch, t),
    dist: lerp(a.dist, b.dist, t),
    fov: lerp(a.fov, b.fov, t),
  }
}

const NO_POSE: CameraPose = { fx: 0, fz: 0, fy: 0, yaw: 0, pitch: 0, dist: 1, fov: 1 }

interface Flight {
  from: CameraPose
  fromMood: Mood
  fromLat: number
  fromLon: number
  to: string
  start: number
  dur: number
  /** An opening shot eases out the whole way instead of swooping. */
  intro: boolean
}

const state = {
  world: null as World | null,
  flat: null as FlatBackdrop | null,
  look: DEFAULT_LOOK as LookName,
  framing: 'map' as 'map' | 'sky',
  moods: SURVEY_MOODS as MoodSet,
  reduced: false,
  route: '/',
  flight: null as Flight | null,
  clock: 0,
  born: 0,
  introMs: 2500,
  scroll: 0,
  smoothScroll: 0,
  tilt: 0,
  tiltTarget: 0,
  /** A vista is pinned behind the whole page (text sits over it). */
  pinned: false,
  /** Position along the home trail: k + f is a fraction f of the way through passage k. */
  trail: 0,
  trailReady: false,
  lift: 0,
  pointerX: 0,
  pointerY: 0,
  px: 0,
  py: 0,
  click: [0.5, 0.5] as [number, number],
  pulse: 0,
  beat: 0,
  heardAt: 0,
  hold: false,
  scale: 1,
  slow: 0,
  raf: 0,
  running: false,
  lastNow: 0,
  lastDraw: 0,
  pose: null as CameraPose | null,
  mood: SURVEY_MOODS.golden as Mood,
  phase: 0.5,
  ready: false,
  onReady: null as (() => void) | null,
}

const vistas = new Set<Element>()
const covers = new Set<Element>()
const listeners = new Set<Listener>()

function tall() {
  return typeof window !== 'undefined' && window.innerHeight > window.innerWidth * 1.15
}

/* ------------------------------ framing ------------------------------ */

function flatPose(s: Station, scroll: number, t: number): CameraPose {
  return {
    fx: s.x + t * 0.0035,
    fz: s.z + scroll * 0.42 - t * 0.002,
    fy: 0,
    yaw: 0,
    pitch: FLAT_PITCH,
    dist: FLAT_DIST,
    fov: FLAT_FOV,
  }
}

/** Heading and lens of a station's vista on this screen (before any sway). */
function vistaAim(s: Station): { yaw: number; fov: number } {
  const v = s.vista
  const isTall = tall()
  // tall screens see a narrow slice: open the lens up
  const fov = (isTall ? Math.min(v.fov * 1.36, 74) : v.fov) * DEG
  let yaw = v.yaw * DEG
  if (v.lightAt && typeof window !== 'undefined') {
    const across = (v.lightAt[isTall ? 1 : 0] - 0.5) * 2
    const aspect = window.innerWidth / Math.max(1, window.innerHeight)
    yaw = state.moods[s.mood].sunAz - Math.atan(across * Math.tan(fov / 2) * aspect)
  }
  return { yaw, fov }
}

function vistaPose(s: Station, t: number): CameraPose {
  const v = s.vista
  const { yaw, fov } = vistaAim(s)
  const fx = s.x + v.dx
  const fz = s.z + v.dz
  // a slow breath: the view is never quite still
  const sway = Math.sin(t * 0.11) * 0.9 * DEG
  return {
    fx,
    fz,
    fy: groundY(fx, fz) + v.lift,
    yaw: yaw + sway + state.px * 1.5 * DEG,
    pitch: v.pitch * DEG - state.py * 0.7 * DEG,
    dist: v.dist + Math.sin(t * 0.07) * 0.05,
    fov,
  }
}

/** Where the eye stands for a station's vista, given the heading it looks along. */
function eyeOf(s: Station, yaw: number): [number, number, number] {
  const v = s.vista
  const pitch = v.pitch * DEG
  const cp = Math.cos(pitch)
  const fx = s.x + v.dx
  const fz = s.z + v.dz
  return [
    fx - Math.sin(yaw) * cp * v.dist,
    groundY(fx, fz) + v.lift - Math.sin(pitch) * v.dist,
    fz + Math.cos(yaw) * cp * v.dist,
  ]
}

/** A pose that looks out from a fixed eye, rather than orbiting a point on the ground. */
function fromEye(eye: [number, number, number], yaw: number, pitch: number, dist: number, fov: number): CameraPose {
  const cp = Math.cos(pitch)
  return {
    fx: eye[0] + Math.sin(yaw) * cp * dist,
    fy: eye[1] + Math.sin(pitch) * dist,
    fz: eye[2] - Math.cos(yaw) * cp * dist,
    yaw,
    pitch,
    dist,
    fov,
  }
}

/**
 * Sky framing: stand where the vista is seen from and look up, so the page
 * sits in the sky with the land along the bottom of the screen. Scrolling
 * pans slowly along the horizon; an open vista brings the eye back down.
 */
function skyPose(s: Station, t: number, pan: number): CameraPose {
  const v = s.vista
  const aim = vistaAim(s)
  const eye = eyeOf(s, aim.yaw)
  const isTall = tall()
  const k = smooth(state.tilt)
  const sway = Math.sin(t * 0.11) * 0.9 * DEG
  const upYaw = aim.yaw + pan * 3 * DEG
  const upPitch = (isTall ? 21 : 16) * DEG
  const upFov = (isTall ? 58 : 46) * DEG
  return fromEye(
    eye,
    lerpAngle(upYaw, aim.yaw, k) + sway + state.px * 1.5 * DEG,
    lerp(upPitch, v.pitch * DEG, k) - state.py * 0.7 * DEG,
    v.dist + Math.sin(t * 0.07) * 0.05,
    lerp(upFov, aim.fov, k)
  )
}

/** The pose a station is seen from at rest. `pan` is how far the page has scrolled past it, in viewport heights. */
function restPose(route: string, t: number, pan = state.smoothScroll): CameraPose {
  const s = stationFor(route)
  if (state.framing === 'sky') return skyPose(s, t, pan)
  const flat = flatPose(s, pan, t)
  if (state.tilt < 0.001) return flat
  return mixPose(flat, vistaPose(s, t), smooth(state.tilt))
}

/** Rise fast, hold a low cruise through the middle, settle at the end. */
function flightPose(a: CameraPose, b: CameraPose, s: number, mood: Mood): CameraPose {
  const base = mixPose(a, b, easeInOut(s))
  const bell = cruise(s)
  const dx = b.fx - a.fx
  const dz = b.fz - a.fz
  let heading = Math.atan2(dx, -dz)
  // flying south is a pull-back shot: keep looking north-ish
  if (Math.abs(heading) > Math.PI / 2) heading = wrapAngle(heading + Math.PI)
  heading = Math.max(-0.9, Math.min(0.9, heading)) * 0.8
  // keep the sun (or moon) in the frame; tall screens have to aim right at it
  const yaw = lerp(heading, mood.sunAz, tall() ? 0.92 : 0.6)
  const fov = (tall() ? 70 : 54) * DEG
  return {
    fx: base.fx,
    fz: base.fz,
    fy: lerp(base.fy, 0.3, bell),
    yaw: lerpAngle(base.yaw, yaw, bell),
    pitch: lerp(base.pitch, -12 * DEG, bell),
    dist: lerp(base.dist, 2.7, bell),
    fov: lerp(base.fov, fov, bell),
  }
}

/** Never let the eye sink into a hillside. */
function clearGround(pose: CameraPose, dt: number): CameraPose {
  const cp = Math.cos(pose.pitch)
  const fx = Math.sin(pose.yaw) * cp
  const fz = -Math.cos(pose.yaw) * cp
  const ex = pose.fx - fx * pose.dist
  const ez = pose.fz - fz * pose.dist
  const ey = pose.fy - Math.sin(pose.pitch) * pose.dist
  if (ey > 1.25) {
    state.lift = 0
    return pose
  }
  const ground = Math.max(groundY(ex, ez), groundY(ex + fx * 0.25, ez + fz * 0.25), groundY(ex + fx * 0.6, ez + fz * 0.6) - 0.05)
  const need = Math.max(0, ground + 0.17 - ey)
  // up at once, down gently
  state.lift = need > state.lift ? need : lerp(state.lift, need, 1 - Math.exp(-dt / 0.5))
  return state.lift > 0.0005 ? { ...pose, fy: pose.fy + state.lift } : pose
}

/**
 * The giants of a sky-framed look: a few redwoods far taller than the rest,
 * standing just ahead of each station's eye and off to either side, so the
 * page is seen between their trunks the way park posters frame a view.
 */
function giantsFor(moods: MoodSet): Giant[] {
  const out: Giant[] = []
  let seed = 0.137
  for (const s of Object.values(STATIONS)) {
    const v = s.vista
    // the nominal heading: where the light is, as on a wide screen
    const yaw = v.lightAt ? moods[s.mood].sunAz : v.yaw * DEG
    const cp = Math.cos(v.pitch * DEG)
    const ex = s.x + v.dx - Math.sin(yaw) * cp * v.dist
    const ez = s.z + v.dz + Math.cos(yaw) * cp * v.dist
    const fwd: [number, number] = [Math.sin(yaw), -Math.cos(yaw)]
    const right: [number, number] = [Math.cos(yaw), Math.sin(yaw)]
    const spots: [number, number, number, number][] = [
      // ahead, across (− left), size, bare trunk
      [1.45, -0.98, 0.78, 1.7],
      [2.05, 1.3, 0.95, 1.45],
      [3.5, -2.4, 0.5, 1.2],
      [4.2, 2.9, 0.42, 1.1],
    ]
    for (const [ahead, across, size, bare] of spots) {
      let x = ex + fwd[0] * ahead + right[0] * across
      let z = ez + fwd[1] * ahead + right[1] * across
      // not in the river: step outward until there is ground to stand on
      for (let i = 0; i < 8 && groundY(x, z) < 0.012; i++) {
        x += right[0] * Math.sign(across) * 0.22
        z += right[1] * Math.sign(across) * 0.22
      }
      seed = (seed * 7.913 + 0.271) % 1
      out.push({ x, z, size, bare, seed })
    }
  }
  return out
}

/* ------------------------------ the trail ----------------------------- */

interface Passage {
  el: Element
  from: string
  to: string
}
const passages: Passage[] = []

/**
 * The trail: a page can string several stations together (home does), with
 * a passage between each pair: a window through which the camera travels
 * from one station to the next as the page scrolls. Nothing moves unless
 * the visitor scrolls, and the travelling is done inside the windows, where
 * there is nothing to read.
 *
 * Returns where scroll has brought us (a fraction f of the way through
 * passage k), eased so that a jump in scroll becomes a quick journey
 * rather than a cut, and the scroll offset at which each station is
 * reached, in viewport heights.
 */
function trailNow(dt: number): { k: number; f: number; bases: number[] } | null {
  if (!passages.length || state.route !== passages[0].from) return null
  const vh = window.innerHeight || 1
  let target = 0
  const bases = [0]
  for (let i = 0; i < passages.length; i++) {
    const r = passages[i].el.getBoundingClientRect()
    // 0 as the window comes up from the foot of the screen, 1 as its last edge leaves the top
    const u = clamp01((vh - r.top) / (vh + r.height))
    // travel while the window fills more than half the screen (a collapsed
    // window, under reduced motion, simply changes station as it passes)
    const f = r.height < 8 ? (u > 0.5 ? 1 : 0) : clamp01((u - 0.27) / 0.46)
    if (f > 0) target = i + f
    bases.push((window.scrollY + r.bottom) / vh)
  }
  if (!state.trailReady || state.reduced) {
    state.trail = target
    state.trailReady = true
  } else {
    state.trail = lerp(state.trail, target, 1 - Math.exp(-dt / 0.22))
    if (Math.abs(state.trail - target) < 0.0004) state.trail = target
  }
  const k = Math.min(passages.length - 1, Math.floor(state.trail))
  return { k, f: state.trail - k, bases }
}

/* ------------------------------ the loop ------------------------------ */

function measure() {
  const vh = window.innerHeight || 1
  state.scroll = window.scrollY / vh
  let seen = 0
  let pinned = false
  for (const el of vistas) {
    const always = (el as HTMLElement).dataset.vista === 'always'
    pinned = pinned || always
    // reduced motion: no scroll-linked tilting, only pages that are a landscape throughout
    if (state.reduced && !always) continue
    const r = el.getBoundingClientRect()
    seen += Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0))
  }
  state.tiltTarget = clamp01(seen / (vh * 0.5))
  state.pinned = pinned
}

function covered(): boolean {
  if (state.hold || state.flight) return false
  const vh = window.innerHeight
  for (const el of covers) {
    const r = el.getBoundingClientRect()
    if (r.top <= 0 && r.bottom >= vh && r.left <= 0 && r.right >= window.innerWidth) return true
  }
  return false
}

function baseScale(): number {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  // contour lines want to be crisp, so follow the display density a little
  return Math.min(1.25 * dpr, 2)
}

function announceReady() {
  if (state.ready) return
  state.ready = true
  state.onReady?.()
  // compile the landscape passes once the page has settled, so the first
  // flight doesn't pay for it
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback
  if (idle) idle(() => state.world?.warm(), { timeout: 2500 })
  else window.setTimeout(() => state.world?.warm(), 1200)
}

function frame(now: number, force = false) {
  const world = state.world
  const flat = state.flat
  if ((!world || world.lost) && (!flat || flat.lost)) return
  const dt = Math.min(0.1, Math.max(0, (now - state.lastNow) / 1000))
  state.lastNow = now

  measure()
  if (world?.flatOnly) {
    // the landscape passes would not build on this GPU: stay a map, cut instead of flying
    state.tiltTarget = 0
    state.tilt = 0
    if (state.flight) {
      state.route = state.flight.to
      state.flight = null
    }
  }
  const flying = !!state.flight
  const tilting = Math.abs(state.tiltTarget - state.tilt) > 0.002
  const scrolling = Math.abs(state.scroll - state.smoothScroll) > 0.002
  const opening = now - state.born < state.introMs + 200
  // at rest everything only drifts or sways: 24 fps is plenty (30 while music
  // drives it). Real motion — a flight, a tilt, a scroll — gets every frame.
  const gap = flying || tilting || scrolling || opening ? 0 : state.pulse > 0.02 ? 1000 / 30 : 1000 / 24
  if (!force && gap && now - state.lastDraw < gap - 2) return
  const sinceDraw = now - state.lastDraw
  state.lastDraw = now
  // behind an opaque cover nobody can see it: rest (after one frame, so it is ready when uncovered)
  if (!force && state.ready && covered() && !tilting) return

  if (!state.reduced) state.clock += dt
  const t = state.clock
  const k = 1 - Math.exp(-dt / 0.28)
  state.smoothScroll = state.reduced ? state.scroll : lerp(state.smoothScroll, state.scroll, k)
  state.tilt = state.reduced ? state.tiltTarget : lerp(state.tilt, state.tiltTarget, 1 - Math.exp(-dt / 0.32))
  state.px = lerp(state.px, state.pointerX, 1 - Math.exp(-dt / 0.6))
  state.py = lerp(state.py, state.pointerY, 1 - Math.exp(-dt / 0.6))
  state.beat *= Math.exp(-dt / 0.28)
  // the tape deck reports every frame while it plays; when it goes quiet, so does the land
  if (now - state.heardAt > 250) state.pulse *= Math.exp(-dt / 0.5)
  const intro = state.reduced ? 1 : clamp01((now - state.born) / state.introMs)

  /* ---- a look that is one shader: hand it the numbers ---- */
  if (flat) {
    const fl = state.flight
    let trans = 0
    let page = PAGE_INDEX[state.route] ?? 0
    let next = page
    if (fl) {
      trans = clamp01((now - fl.start) / fl.dur)
      next = PAGE_INDEX[fl.to] ?? 0
      if (trans >= 1) {
        state.route = fl.to
        state.flight = null
        state.trailReady = false
        page = next
        trans = 0
      }
    } else {
      const trail = trailNow(dt)
      if (trail) {
        page = PAGE_INDEX[passages[trail.k].from] ?? 0
        next = PAGE_INDEX[passages[trail.k].to] ?? 0
        trans = trail.f
        if (trans >= 1) {
          page = next
          trans = 0
        }
        // the next dye wells up from the foot of the screen as you scroll
        state.click = [0.5, 0.02]
      }
    }
    flat.resize(Math.min(window.devicePixelRatio || 1, 1.25))
    flat.render({
      t,
      scroll: state.smoothScroll,
      intro,
      open: smooth(state.tilt) * (state.pinned ? 0.5 : 1),
      trans,
      page,
      next,
      pointer: [0.5 + state.px * 0.5, 0.5 - state.py * 0.5],
      click: state.click,
      pulse: state.pulse,
      beat: state.beat,
    })
    announceReady()
    return
  }
  if (!world) return

  /* ---- a look that is a world: place the camera ---- */
  let pose: CameraPose
  let mood: Mood
  let lat: number
  let lon: number
  let bell = 0
  const fl = state.flight
  if (fl) {
    const s = clamp01((now - fl.start) / fl.dur)
    const dest = stationFor(fl.to)
    const target = restPose(fl.to, t)
    const e = fl.intro ? easeOut(s) : easeInOut(s)
    mood = mixMood(fl.fromMood, state.moods[dest.mood], fl.intro ? 1 : clamp01(s / 0.68))
    pose = fl.intro ? mixPose(fl.from, target, e) : flightPose(fl.from, target, s, mood)
    bell = fl.intro ? 1 : cruise(s)
    lat = lerp(fl.fromLat, dest.lat[0] * 60 + dest.lat[1], e)
    lon = lerp(fl.fromLon, dest.lon[0] * 60 + dest.lon[1], e)
    if (s >= 1) {
      state.route = fl.to
      state.flight = null
      state.trailReady = false
    }
  } else {
    const trail = trailNow(dt)
    if (trail) {
      const { k, f, bases } = trail
      const a = stationFor(passages[k].from)
      const b = stationFor(passages[k].to)
      const poseA = restPose(passages[k].from, t, state.smoothScroll - bases[k])
      const poseB = restPose(passages[k].to, t, state.smoothScroll - bases[k + 1])
      if (f <= 0) {
        pose = poseA
        mood = state.moods[a.mood]
      } else if (f >= 1) {
        pose = poseB
        mood = state.moods[b.mood]
      } else {
        mood = mixMood(state.moods[a.mood], state.moods[b.mood], clamp01(f / 0.68))
        pose = flightPose(poseA, poseB, f, mood)
        bell = cruise(f)
      }
      const e = easeInOut(clamp01(f))
      lat = lerp(a.lat[0] * 60 + a.lat[1], b.lat[0] * 60 + b.lat[1], e)
      lon = lerp(a.lon[0] * 60 + a.lon[1], b.lon[0] * 60 + b.lon[1], e)
    } else {
      const st = stationFor(state.route)
      pose = restPose(state.route, t)
      mood = state.moods[st.mood]
      lat = st.lat[0] * 60 + st.lat[1]
      lon = st.lon[0] * 60 + st.lon[1]
    }
  }
  pose = clearGround(pose, dt)
  state.pose = pose
  state.mood = mood

  const sky = state.framing === 'sky'
  // map framing: how far the camera has tilted off the sheet. sky framing is always a landscape.
  const drama = sky ? 1 : smooth(clamp01((pose.pitch / DEG + 88) / 52))
  // sky framing: the print is dimmed behind text and comes up in a vista or a flight
  // (only half-way where the vista is the whole page and text sits on it)
  const gain = sky ? Math.max(smooth(state.tilt) * (state.pinned ? 0.5 : 1), bell) : 1

  // a landscape costs more than the sheet: ease its resolution if frames run long
  if (drama > 0.5 && sinceDraw < 200) {
    state.slow = lerp(state.slow, sinceDraw, 0.08)
    if (state.slow > 30 && state.scale > 0.52) {
      state.scale = Math.max(0.5, state.scale * 0.84)
      state.slow = 18
      world.setQuality(state.scale)
    }
  }
  world.resize(sky ? Math.min(window.devicePixelRatio || 1, 1.3) : baseScale())

  world.render({
    time: t,
    pose,
    mood,
    drama,
    ink: sky ? 1 : intro,
    gain,
    pulse: state.pulse,
    beat: state.beat,
    moonPhase: state.phase,
  })
  announceReady()

  if (listeners.size) {
    const snap: StageSnapshot = { yaw: pose.yaw, drama, flying: !!state.flight, lat, lon }
    for (const l of listeners) l(snap)
  }
}

function loop() {
  state.raf = requestAnimationFrame(loop)
  // one clock for everything (flights are timed with performance.now too)
  frame(performance.now())
}

function start() {
  if (state.running || state.reduced || (!state.world && !state.flat) || document.hidden) return
  state.running = true
  state.lastNow = performance.now()
  state.raf = requestAnimationFrame(loop)
}

function stop() {
  state.running = false
  cancelAnimationFrame(state.raf)
}

function still() {
  if (state.world || state.flat) frame(performance.now(), true)
}

const onVisibility = () => (document.hidden ? stop() : start())
const onScroll = () => {
  if (state.reduced) still()
}
const onResize = () => {
  if (state.reduced) still()
}
const onPointer = (e: PointerEvent) => {
  if (e.pointerType !== 'mouse') return
  state.pointerX = (e.clientX / window.innerWidth - 0.5) * 2
  state.pointerY = (e.clientY / window.innerHeight - 0.5) * 2
}

/* ------------------------------- API -------------------------------- */

export const stage = {
  /** Start the backdrop on a canvas. Returns false if WebGL2 is unavailable. */
  mount(
    canvas: HTMLCanvasElement,
    opts: { route: string; reducedMotion: boolean; look?: LookName; onReady?: () => void }
  ): boolean {
    const look = opts.look ?? DEFAULT_LOOK
    state.look = look
    state.framing = framingOf(look)
    state.world = null
    state.flat = null
    if (isWorldLook(look)) {
      state.moods = MOODS_BY_LOOK[look]
      const lite = Math.min(window.innerWidth, window.innerHeight) < 600 || (navigator.hardwareConcurrency ?? 8) <= 4
      state.world = createWorld(canvas, {
        look,
        lite,
        giants: state.framing === 'sky' ? giantsFor(state.moods) : [],
      })
      if (!state.world) return false
    } else {
      state.flat = createFlat(canvas, LIGHT_SHOW_FRAG)
      if (!state.flat) return false
    }
    state.reduced = opts.reducedMotion
    state.route = stationKey(opts.route)
    state.flight = null
    state.pose = state.flat ? NO_POSE : null
    state.mood = state.moods[stationFor(state.route).mood]
    state.clock = opts.reducedMotion ? 12 : 0
    state.born = performance.now()
    state.introMs = 2500
    state.phase = moonPhase()
    state.scale = 1
    state.ready = false
    state.onReady = opts.onReady ?? null
    state.lastDraw = 0
    measure()
    state.smoothScroll = state.scroll
    state.tilt = state.tiltTarget
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    window.addEventListener('pointermove', onPointer, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    if (state.reduced) still()
    else start()
    return true
  },

  unmount() {
    stop()
    window.removeEventListener('scroll', onScroll)
    window.removeEventListener('resize', onResize)
    window.removeEventListener('pointermove', onPointer)
    document.removeEventListener('visibilitychange', onVisibility)
    state.world?.destroy()
    state.flat?.destroy()
    state.world = null
    state.flat = null
    state.ready = false
  },

  get active() {
    return (!!state.world && !state.world.lost) || (!!state.flat && !state.flat.lost)
  },

  get look() {
    return state.look
  },

  get route() {
    return state.flight?.to ?? state.route
  },

  /**
   * Travel to a page's station. With `fly` the camera swoops there; without
   * it (or under reduced motion) it simply cuts. `at` is where on screen the
   * visitor clicked (0…1, y up), for looks whose page change starts at a
   * point. Returns the travel time in milliseconds, 0 for a cut.
   */
  goto(path: string, opts: { fly?: boolean; duration?: number; at?: [number, number] } = {}): number {
    const to = stationKey(path)
    if ((!state.world && !state.flat) || state.reduced || !opts.fly || !state.pose) {
      state.route = to
      state.flight = null
      state.lift = 0
      if (state.reduced) still()
      return 0
    }
    if ((state.flight?.to ?? state.route) === to) return state.flight ? state.flight.dur : 0
    const here = stationFor(state.flight?.to ?? state.route)
    const there = stationFor(to)
    if (opts.at) state.click = opts.at
    const hop = Math.hypot(there.x - state.pose.fx, there.z - state.pose.fz)
    const dur = opts.duration ?? (state.flat ? 1250 : Math.min(1550, Math.max(1150, 900 + 40 * hop)))
    state.flight = {
      from: state.pose,
      fromMood: state.mood,
      fromLat: here.lat[0] * 60 + here.lat[1],
      fromLon: here.lon[0] * 60 + here.lon[1],
      to,
      start: performance.now(),
      dur,
      intro: false,
    }
    return dur
  },

  /** The opening shot: glide in over the hills to the home vista, over `duration` ms. */
  intro(duration: number) {
    if (state.reduced) return
    if (state.flat) {
      // no land to fly over: the shader blooms in on its own clock
      state.born = performance.now()
      state.introMs = duration
      return
    }
    if (!state.world) return
    const home = STATIONS['/']
    const end = vistaPose(home, 0)
    const from: CameraPose = {
      ...end,
      fx: end.fx - Math.sin(end.yaw) * 2.6,
      fz: end.fz + Math.cos(end.yaw) * 2.6,
      fy: end.fy + 0.75,
      pitch: -27 * DEG,
      dist: end.dist + 1.4,
      fov: end.fov * 0.9,
    }
    state.route = '/'
    state.flight = {
      from,
      fromMood: state.moods[home.mood],
      fromLat: home.lat[0] * 60 + home.lat[1],
      fromLon: home.lon[0] * 60 + home.lon[1],
      to: '/',
      start: performance.now(),
      dur: duration,
      intro: true,
    }
  },

  /** Keep drawing even while a cover element hides the canvas (the intro needs this). */
  setHold(hold: boolean) {
    state.hold = hold
  },

  /** Music from the tape deck: overall level 0…1, and whether a beat just landed. */
  setAudio(level: number, beat: boolean) {
    state.heardAt = performance.now()
    state.pulse = lerp(state.pulse, clamp01(level), 0.2)
    if (beat) state.beat = 1
  },

  /** An element through which the landscape should be seen. */
  addVista(el: Element) {
    vistas.add(el)
    return () => {
      vistas.delete(el)
    }
  },

  /** An opaque element; while one fills the viewport the backdrop rests. */
  addCover(el: Element) {
    covers.add(el)
    return () => {
      covers.delete(el)
    }
  },

  /**
   * A window through which the camera travels from one station to the next
   * as the page scrolls (see trailNow). Passages on a page form a chain,
   * starting from that page's own station.
   */
  addPassage(el: Element, from: string, to: string) {
    const passage: Passage = { el, from: stationKey(from), to: stationKey(to) }
    passages.push(passage)
    // keep them in page order however they were mounted
    passages.sort((p, q) => (p.el.compareDocumentPosition(q.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    state.trailReady = false
    return () => {
      const i = passages.indexOf(passage)
      if (i >= 0) passages.splice(i, 1)
      state.trailReady = false
    }
  },

  subscribe(l: Listener) {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  },

  /** Tests only: jump every eased value to its target and draw one frame. */
  _settle() {
    if (!state.world && !state.flat) return
    measure()
    state.smoothScroll = state.scroll
    state.tilt = state.tiltTarget
    state.px = state.pointerX
    state.py = state.pointerY
    state.trailReady = false
    if (state.flight) {
      state.route = state.flight.to
      state.flight = null
    }
    frame(performance.now(), true)
  },
}

// handy when poking at the backdrop from the console
if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'production') {
  ;(window as unknown as { __stage: typeof stage }).__stage = stage
}

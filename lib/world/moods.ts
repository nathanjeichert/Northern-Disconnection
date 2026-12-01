import type { Vec3 } from './gl'

/*
  A mood is the light a page lives in: where the sun or moon hangs, the
  inks of sky and ground, how much haze. There are four — golden hour,
  morning mist, moonlit night, ember dusk — and each look (lib/looks) has
  its own set of inks for them:

    survey   engraved linework, kept low and inky so cream type reads on it
    parks    a WPA serigraph: six or seven flat, saturated inks per poster
    woodcut  two inks, paper and one colour, plus an accent for the sun
*/

export interface Mood {
  /** Compass bearing of the sun/moon in radians (0 = north, + = east). */
  sunAz: number
  /** Elevation above the horizon in radians. */
  sunEl: number
  sunCol: Vec3
  /** Angular radius of the disc, radians — poster-sized on purpose. */
  sunSize: number
  /** How many stars are out, 0…1. */
  stars: number
  /** 0: the disc is the sun. 1: it is tonight's moon, at its real phase. */
  moon: number
  zenith: Vec3
  /** Sky half-way up (the looks with banded skies use it). */
  mid: Vec3
  horizon: Vec3
  /** Sky tint around the sun. */
  glow: Vec3
  fogDensity: number
  mist: number
  mistCol: Vec3
  /** Sunlit and shadowed ground. In woodcut: the ink and the paper. */
  lit: Vec3
  shade: Vec3
  /** The tint of the far ridges (parks). */
  far: Vec3
  /** Redwood bark (parks). */
  trunk: Vec3
  /** Contour ink (survey). */
  line: Vec3
  /** What a sky-framed look fades toward at rest, behind page text. */
  rest: Vec3
  /** Fireflies. */
  motes: number
  moteCol: Vec3
}

export type MoodName = 'golden' | 'mist' | 'night' | 'ember'
export type MoodSet = Record<MoodName, Mood>

const RUST: Vec3 = [0.843, 0.706, 0.541]
const GOLD: Vec3 = [0.914, 0.725, 0.286]
const PINE: Vec3 = [0.047, 0.137, 0.094]

/* ------------------------------ survey ------------------------------ */

export const SURVEY_MOODS: MoodSet = {
  // Home — the hour the photo was taken: low marigold sun, golden hills.
  golden: {
    sunAz: -0.4,
    sunEl: 0.105,
    sunCol: [0.93, 0.74, 0.3],
    sunSize: 0.082,
    stars: 0,
    moon: 0,
    zenith: [0.03, 0.105, 0.085],
    mid: [0.08, 0.16, 0.115],
    horizon: [0.17, 0.23, 0.15],
    glow: [0.74, 0.47, 0.2],
    fogDensity: 0.085,
    mist: 0.75,
    mistCol: [0.5, 0.43, 0.27],
    lit: [0.2, 0.27, 0.14],
    shade: [0.034, 0.1, 0.07],
    far: [0.17, 0.23, 0.15],
    trunk: [0.034, 0.1, 0.07],
    line: RUST,
    rest: PINE,
    motes: 0.25,
    moteCol: [0.95, 0.8, 0.45],
  },
  // About — morning fog lifting off the river.
  mist: {
    sunAz: 0.5,
    sunEl: 0.125,
    sunCol: [0.96, 0.9, 0.72],
    sunSize: 0.06,
    stars: 0,
    moon: 0,
    zenith: [0.075, 0.18, 0.15],
    mid: [0.2, 0.3, 0.24],
    horizon: [0.4, 0.45, 0.36],
    glow: [0.72, 0.68, 0.5],
    fogDensity: 0.14,
    mist: 1.2,
    mistCol: [0.56, 0.6, 0.5],
    lit: [0.24, 0.34, 0.23],
    shade: [0.05, 0.13, 0.095],
    far: [0.4, 0.45, 0.36],
    trunk: [0.05, 0.13, 0.095],
    line: [0.78, 0.74, 0.6],
    rest: PINE,
    motes: 0,
    moteCol: GOLD,
  },
  // Shows — showtime: moon up, stars out, fireflies in the grove.
  night: {
    sunAz: 0.3,
    sunEl: 0.105,
    sunCol: [0.95, 0.93, 0.84],
    sunSize: 0.052,
    stars: 1,
    moon: 1,
    zenith: [0.016, 0.06, 0.055],
    mid: [0.04, 0.11, 0.095],
    horizon: [0.07, 0.17, 0.14],
    glow: [0.15, 0.29, 0.24],
    fogDensity: 0.1,
    mist: 0.8,
    mistCol: [0.16, 0.3, 0.26],
    lit: [0.115, 0.24, 0.18],
    shade: [0.02, 0.066, 0.048],
    far: [0.07, 0.17, 0.14],
    trunk: [0.02, 0.066, 0.048],
    line: RUST,
    rest: PINE,
    motes: 1,
    moteCol: GOLD,
  },
  // Music — the last of the afterglow, burgundy under the pines.
  ember: {
    sunAz: -0.2,
    sunEl: 0.035,
    sunCol: [0.9, 0.52, 0.28],
    sunSize: 0.1,
    stars: 0.5,
    moon: 0,
    zenith: [0.025, 0.075, 0.07],
    mid: [0.13, 0.1, 0.1],
    horizon: [0.3, 0.13, 0.13],
    glow: [0.66, 0.26, 0.17],
    fogDensity: 0.1,
    mist: 0.75,
    mistCol: [0.42, 0.2, 0.18],
    lit: [0.3, 0.2, 0.13],
    shade: [0.03, 0.085, 0.065],
    far: [0.3, 0.13, 0.13],
    trunk: [0.03, 0.085, 0.065],
    line: [0.86, 0.66, 0.44],
    rest: PINE,
    motes: 0.8,
    moteCol: [0.95, 0.7, 0.3],
  },
}

/* ------------------------------- parks ------------------------------- */
// Flat inks in the manner of the Federal Art Project park posters: a warm
// horizon under a teal sky, blue-grey distance, olive light on forest-green
// shadow, and brick-red bark. Bright on purpose — at rest the look dims the
// whole print toward `rest`, and it only reaches full strength where a
// vista is open and nothing has to be read over it.

export const PARKS_MOODS: MoodSet = {
  golden: {
    sunAz: -0.4,
    sunEl: 0.115,
    sunCol: [0.99, 0.9, 0.6],
    sunSize: 0.085,
    stars: 0,
    moon: 0,
    zenith: [0.07, 0.27, 0.31],
    mid: [0.32, 0.56, 0.5],
    horizon: [0.95, 0.74, 0.38],
    glow: [0.99, 0.86, 0.54],
    fogDensity: 0.08,
    mist: 0.7,
    mistCol: [0.93, 0.82, 0.56],
    lit: [0.62, 0.55, 0.22],
    shade: [0.07, 0.23, 0.17],
    far: [0.36, 0.53, 0.5],
    trunk: [0.63, 0.27, 0.14],
    line: RUST,
    rest: [0.04, 0.13, 0.125],
    motes: 0.2,
    moteCol: [0.99, 0.86, 0.5],
  },
  mist: {
    sunAz: 0.5,
    sunEl: 0.13,
    sunCol: [0.99, 0.95, 0.8],
    sunSize: 0.062,
    stars: 0,
    moon: 0,
    zenith: [0.16, 0.36, 0.38],
    mid: [0.5, 0.66, 0.6],
    horizon: [0.88, 0.88, 0.74],
    glow: [0.98, 0.95, 0.8],
    fogDensity: 0.115,
    mist: 1.25,
    mistCol: [0.86, 0.9, 0.8],
    lit: [0.38, 0.54, 0.38],
    shade: [0.07, 0.22, 0.19],
    far: [0.56, 0.69, 0.64],
    trunk: [0.5, 0.27, 0.18],
    line: RUST,
    rest: [0.045, 0.14, 0.13],
    motes: 0,
    moteCol: GOLD,
  },
  night: {
    sunAz: 0.3,
    sunEl: 0.105,
    sunCol: [0.97, 0.95, 0.85],
    sunSize: 0.052,
    stars: 1,
    moon: 1,
    zenith: [0.02, 0.075, 0.12],
    mid: [0.045, 0.15, 0.2],
    horizon: [0.1, 0.27, 0.3],
    glow: [0.24, 0.44, 0.45],
    fogDensity: 0.09,
    mist: 0.85,
    mistCol: [0.2, 0.4, 0.42],
    lit: [0.13, 0.31, 0.3],
    shade: [0.02, 0.085, 0.095],
    far: [0.09, 0.24, 0.28],
    trunk: [0.26, 0.11, 0.09],
    line: RUST,
    rest: [0.02, 0.075, 0.09],
    motes: 1,
    moteCol: [0.99, 0.82, 0.4],
  },
  ember: {
    sunAz: -0.2,
    sunEl: 0.045,
    sunCol: [0.99, 0.74, 0.36],
    sunSize: 0.1,
    stars: 0.35,
    moon: 0,
    zenith: [0.08, 0.12, 0.2],
    mid: [0.42, 0.18, 0.24],
    horizon: [0.9, 0.38, 0.17],
    glow: [0.98, 0.62, 0.24],
    fogDensity: 0.085,
    mist: 0.8,
    mistCol: [0.8, 0.36, 0.24],
    lit: [0.6, 0.27, 0.15],
    shade: [0.06, 0.105, 0.12],
    far: [0.36, 0.2, 0.26],
    trunk: [0.5, 0.17, 0.1],
    line: RUST,
    rest: [0.05, 0.085, 0.1],
    motes: 0.7,
    moteCol: [0.99, 0.72, 0.3],
  },
}

/* ------------------------------ woodcut ------------------------------ */
// Two inks. `shade` is the paper, `lit` the ink, `sunCol` the one accent
// colour pulled for the sun or moon. Everything else is carving.

const PAPER: Vec3 = [0.059, 0.153, 0.106]
const INK: Vec3 = [0.945, 0.91, 0.824]

function cut(over: Partial<Mood>): Mood {
  return {
    sunAz: -0.4,
    sunEl: 0.115,
    sunCol: GOLD,
    sunSize: 0.085,
    stars: 0,
    moon: 0,
    zenith: PAPER,
    mid: PAPER,
    horizon: PAPER,
    glow: PAPER,
    fogDensity: 0.085,
    mist: 0.7,
    mistCol: PAPER,
    lit: INK,
    shade: PAPER,
    far: PAPER,
    trunk: PAPER,
    line: INK,
    rest: [0.052, 0.14, 0.098],
    motes: 0.2,
    moteCol: GOLD,
    ...over,
  }
}

export const WOODCUT_MOODS: MoodSet = {
  golden: cut({}),
  mist: cut({
    sunAz: 0.5,
    sunEl: 0.13,
    sunSize: 0.062,
    sunCol: [0.96, 0.92, 0.78],
    lit: [0.86, 0.89, 0.8],
    shade: [0.075, 0.17, 0.13],
    fogDensity: 0.115,
    mist: 1.25,
    motes: 0,
  }),
  night: cut({
    sunAz: 0.3,
    sunEl: 0.105,
    sunSize: 0.052,
    sunCol: [0.96, 0.94, 0.86],
    stars: 1,
    moon: 1,
    lit: [0.82, 0.88, 0.84],
    shade: [0.03, 0.095, 0.075],
    fogDensity: 0.09,
    mist: 0.85,
    rest: [0.03, 0.09, 0.07],
    motes: 1,
  }),
  ember: cut({
    sunAz: -0.2,
    sunEl: 0.045,
    sunSize: 0.1,
    sunCol: [0.9, 0.42, 0.2],
    stars: 0.35,
    lit: [0.95, 0.76, 0.56],
    shade: [0.075, 0.11, 0.09],
    mist: 0.8,
    rest: [0.06, 0.095, 0.08],
    motes: 0.7,
    moteCol: [0.95, 0.6, 0.3],
  }),
}

export const MOODS_BY_LOOK = {
  survey: SURVEY_MOODS,
  parks: PARKS_MOODS,
  woodcut: WOODCUT_MOODS,
} as const

/** Kept for the lab and anything else that just wants the original set. */
export const MOODS = SURVEY_MOODS

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]

/**
 * Blend two moods. Crossing between day and night the sun sets early and
 * the moon is already climbing by the middle, so a flight between a day
 * page and a night page gets a sunset *and* a moonrise rather than a disc
 * that morphs (or an empty sky).
 */
export function mixMood(a: Mood, b: Mood, t: number): Mood {
  if (t <= 0) return a
  if (t >= 1) return b
  const crossing = Math.abs(a.moon - b.moon) > 0.5
  const SWAP = 0.36
  const UNDER = -0.14
  const ss = (x: number) => {
    const c = Math.min(1, Math.max(0, x))
    return c * c * (3 - 2 * c)
  }
  // which disc is in the sky, and how high
  const id = crossing ? (t < SWAP ? 0 : 1) : t
  const sunEl = crossing
    ? t < SWAP
      ? lerp(a.sunEl, UNDER, ss(t / SWAP))
      : lerp(UNDER, b.sunEl, ss((t - SWAP) / 0.46))
    : lerp(a.sunEl, b.sunEl, t)
  return {
    sunAz: crossing ? (t < SWAP ? a.sunAz : b.sunAz) : lerp(a.sunAz, b.sunAz, t),
    sunEl,
    sunCol: lerp3(a.sunCol, b.sunCol, id),
    sunSize: lerp(a.sunSize, b.sunSize, id),
    stars: lerp(a.stars, b.stars, t),
    moon: lerp(a.moon, b.moon, id),
    zenith: lerp3(a.zenith, b.zenith, t),
    mid: lerp3(a.mid, b.mid, t),
    horizon: lerp3(a.horizon, b.horizon, t),
    glow: lerp3(a.glow, b.glow, t),
    fogDensity: lerp(a.fogDensity, b.fogDensity, t),
    mist: lerp(a.mist, b.mist, t),
    mistCol: lerp3(a.mistCol, b.mistCol, t),
    lit: lerp3(a.lit, b.lit, t),
    shade: lerp3(a.shade, b.shade, t),
    far: lerp3(a.far, b.far, t),
    trunk: lerp3(a.trunk, b.trunk, t),
    line: lerp3(a.line, b.line, t),
    rest: lerp3(a.rest, b.rest, t),
    motes: lerp(a.motes, b.motes, t),
    moteCol: lerp3(a.moteCol, b.moteCol, t),
  }
}

/** Fraction of the lunar month elapsed: 0 new, 0.5 full. */
export function moonPhase(date = new Date()): number {
  const synodic = 29.530588853
  // a known new moon: 6 January 2000, 18:14 UTC
  const days = (date.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000
  return (((days / synodic) % 1) + 1) % 1
}

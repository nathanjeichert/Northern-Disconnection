import type { Vec3 } from './gl'

/*
  A mood is the light a page lives in: where the sun or moon hangs, the
  inks of sky and ground, how much haze. All colours are drawn from the
  site palette (pine, moss, rust, gold, cream, burgundy), kept low and
  inky so cream type always reads over them.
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
  horizon: Vec3
  glow: Vec3
  fogDensity: number
  mist: number
  mistCol: Vec3
  lit: Vec3
  shade: Vec3
  line: Vec3
  /** Fireflies. */
  motes: number
  moteCol: Vec3
}

export type MoodName = 'golden' | 'mist' | 'night' | 'ember'

const RUST: Vec3 = [0.843, 0.706, 0.541]
const GOLD: Vec3 = [0.914, 0.725, 0.286]

export const MOODS: Record<MoodName, Mood> = {
  // Home — the hour the photo was taken: low marigold sun, golden hills.
  golden: {
    sunAz: -0.4,
    sunEl: 0.105,
    sunCol: [0.93, 0.74, 0.3],
    sunSize: 0.082,
    stars: 0,
    moon: 0,
    zenith: [0.03, 0.105, 0.085],
    horizon: [0.17, 0.23, 0.15],
    glow: [0.74, 0.47, 0.2],
    fogDensity: 0.085,
    mist: 0.75,
    mistCol: [0.5, 0.43, 0.27],
    lit: [0.2, 0.27, 0.14],
    shade: [0.034, 0.1, 0.07],
    line: RUST,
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
    horizon: [0.4, 0.45, 0.36],
    glow: [0.72, 0.68, 0.5],
    fogDensity: 0.14,
    mist: 1.2,
    mistCol: [0.56, 0.6, 0.5],
    lit: [0.24, 0.34, 0.23],
    shade: [0.05, 0.13, 0.095],
    line: [0.78, 0.74, 0.6],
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
    horizon: [0.07, 0.17, 0.14],
    glow: [0.15, 0.29, 0.24],
    fogDensity: 0.1,
    mist: 0.8,
    mistCol: [0.16, 0.3, 0.26],
    lit: [0.115, 0.24, 0.18],
    shade: [0.02, 0.066, 0.048],
    line: RUST,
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
    horizon: [0.3, 0.13, 0.13],
    glow: [0.66, 0.26, 0.17],
    fogDensity: 0.1,
    mist: 0.75,
    mistCol: [0.42, 0.2, 0.18],
    lit: [0.3, 0.2, 0.13],
    shade: [0.03, 0.085, 0.065],
    line: [0.86, 0.66, 0.44],
    motes: 0.8,
    moteCol: [0.95, 0.7, 0.3],
  },
}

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
    horizon: lerp3(a.horizon, b.horizon, t),
    glow: lerp3(a.glow, b.glow, t),
    fogDensity: lerp(a.fogDensity, b.fogDensity, t),
    mist: lerp(a.mist, b.mist, t),
    mistCol: lerp3(a.mistCol, b.mistCol, t),
    lit: lerp3(a.lit, b.lit, t),
    shade: lerp3(a.shade, b.shade, t),
    line: lerp3(a.line, b.line, t),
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

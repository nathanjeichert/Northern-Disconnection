'use client'

import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import Link from 'next/link'
import Image from 'next/image'
import { Music, Calendar, Mail, MapPin, Users } from 'lucide-react'
import type { Show } from '@/types/content'
import { getDateParts, getWeekday } from '@/lib/dates'
import { aboutSections } from '@/content/about'
import PrintIn from './print-in'
import SubscribeForm from './subscribe-form'
import HeroLogo from './hero/hero-logo'
import Ornament from './ornament'
import VistaWindow from './backdrop/vista-window'
import { stage } from '@/lib/world/stage'

type LatestVideo = {
  videoId: string
  title: string
  publishedAt: string | null
  thumbnail?: string | null
  url: string
}

interface HomeClientProps {
  nextShow: Show | null
  /** The next few upcoming shows, soonest first. */
  shows: Show[]
  showsTitle: string
}

/** A passage on the trail: tall enough that the journey takes about a screen of scrolling. */
const PASSAGE = 'scenic-overlook h-[100svh] sm:h-[115svh]'

/** When the hero photo has fully developed, in ms after first paint (see hero-develop in global.css). */
const HERO_DEVELOPED_MS = 3450

export default function HomeClient({ nextShow, shows, showsTitle }: HomeClientProps) {
  const about = aboutSections[0]
  const [latestVideo, setLatestVideo] = useState<LatestVideo | null>(null)
  const [videoError, setVideoError] = useState<string | null>(null)
  const [isLoadingVideo, setIsLoadingVideo] = useState(true)

  useEffect(() => {
    let isMounted = true

    const loadLatestVideo = async () => {
      try {
        const response = await fetch('/api/youtube/latest')

        if (!response.ok) {
          throw new Error(`Failed to fetch latest video (status ${response.status})`)
        }

        const data: LatestVideo = await response.json()

        if (isMounted) {
          setLatestVideo(data)
          setVideoError(null)
        }
      } catch (error) {
        console.error('Error fetching latest YouTube video', error)
        if (isMounted) {
          setVideoError('Unable to load the latest video right now.')
        }
      } finally {
        if (isMounted) {
          setIsLoadingVideo(false)
        }
      }
    }

    loadLatestVideo()

    return () => {
      isMounted = false
    }
  }, [])

  const nextShowWeekday = nextShow ? getWeekday(nextShow) : null

  // The hero is both a cover (the world behind it can rest once the photo
  // is up) and a vista (the camera waits in the landscape, not on the map,
  // so that is what scrolling past the photo reveals).
  const heroRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const hero = heroRef.current
    if (!hero) return
    const offCover = stage.addCover(hero)
    const offVista = stage.addVista(hero)
    return () => {
      offCover()
      offVista()
    }
  }, [])

  // First visit of the session: glide in over the hills, and let the photo
  // develop out of halftone on top of the landscape. The develop is pure CSS,
  // keyed off html[data-nd-intro] (set before first paint in layout.tsx) and
  // timed from first paint, so the photo arrives on schedule whatever this
  // script does; the flight is fitted to whatever time is left.
  useEffect(() => {
    const root = document.documentElement
    if (!('ndIntro' in root.dataset)) return
    const painted = performance.getEntriesByName('first-paint')[0]?.startTime ?? 0
    const left = painted + HERO_DEVELOPED_MS - performance.now()
    try {
      window.sessionStorage.setItem('nd-intro', '1')
    } catch {
      // private mode: the intro simply plays again next time
    }
    if (!stage.active || left < 1400) {
      // no world to fly through, or the page woke up too late to bother:
      // let the photo finish developing (or just show it) and move on
      if (!stage.active || left <= 0) {
        delete root.dataset.ndIntro
        return
      }
      const settle = window.setTimeout(() => delete root.dataset.ndIntro, left + 100)
      return () => {
        window.clearTimeout(settle)
        delete root.dataset.ndIntro
      }
    }
    stage.setHold(true)
    stage.intro(left)
    const done = window.setTimeout(() => {
      delete root.dataset.ndIntro
      stage.setHold(false)
    }, left + 120)
    return () => {
      window.clearTimeout(done)
      delete root.dataset.ndIntro
      stage.setHold(false)
    }
  }, [])

  const renderVideoEmbed = () => {
    if (isLoadingVideo) {
      return <div className="aspect-video w-full animate-pulse rounded-sm bg-moss/60" />
    }

    if (videoError || !latestVideo) {
      return (
        <div className="flex aspect-video items-center justify-center rounded-sm border border-rust/40 bg-moss/40 p-6 text-center text-sm text-rust/80">
          {videoError ?? 'No recent video found. Check back soon!'}
        </div>
      )
    }

    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-sm">
        <iframe
          src={`https://www.youtube.com/embed/${latestVideo.videoId}`}
          title={latestVideo.title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          className="h-full w-full"
        />
      </div>
    )
  }

  return (
    <div className="min-h-screen text-cream">
      {/* ============ HERO — live at G-Fest ============ */}
      <section ref={heroRef} className="relative flex min-h-[100svh] flex-col overflow-hidden px-4 pb-12">
        {/* the photo and its washes: one "plate" that develops over the landscape on first visit */}
        <div className="hero-plate absolute inset-0">
          {/* zoomed and bottom-anchored so the band's faces sit above the text block */}
          {/* the photo settles in as the logo lands */}
          <motion.div
            className="absolute inset-0 origin-bottom"
            initial={{ scale: 1.07, opacity: 0.6 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 2.6, ease: [0.2, 0.7, 0.2, 1] }}
          >
            <Image
              src="/band-photos/gfest-live.jpg"
              alt="Northern Disconnection performing live on the riverfront stage at G-Fest"
              fill
              priority
              sizes="100vw"
              className="origin-bottom -translate-y-12 scale-[1.2] object-cover object-center"
            />
          </motion.div>
          {/* light dusk wash so the type reads over the daylight photo */}
          <div className="absolute inset-0 bg-[#0c2318]/15" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0c2318]/40 via-transparent to-[#0c2318]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_transparent_40%,_rgba(12,35,24,0.35)_100%)]" />
        </div>

        {/*
          Spacer that tracks the band's faces across aspect ratios. The photo
          (1744x902) is object-cover'd, scaled 1.2x from the bottom, and
          shifted up 48px, so its rendered height is 1.2 * max(100svh, vw/1.933)
          and the faces' chins sit ~43% from the image top. The calc reserves
          exactly that much viewport (plus a 32px buffer; 7rem floor clears the
          fixed nav) so the logo always starts just below the faces.
        */}
        <div
          aria-hidden="true"
          className="h-[max(7rem,calc(100svh_-_max(68.4svh,35.39vw)_-_32px))] shrink-0"
        />

        <div className="relative z-10 mx-auto flex w-full max-w-4xl flex-col items-center gap-6 text-center">
          {/* the screenprint logo carries its own landing choreography */}
          <div className="w-full max-w-[min(52.5rem,92svh)]">
            <HeroLogo />
          </div>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.5 }}
            className="max-w-xl text-lg italic leading-relaxed text-sand sm:text-xl"
          >
            Psychedelic americana from Sonoma County
          </motion.p>

          {nextShow && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.9, delay: 0.75 }}
              className="w-full max-w-2xl"
            >
              <Link
                href="/shows"
                className="group block border-y-2 border-rust/60 bg-pine/40 px-6 py-4 backdrop-blur-sm transition-colors hover:bg-pine/60"
              >
                <p className="eyebrow mb-1 text-gold">Next Show</p>
                <p className="font-display text-xl text-cream sm:text-2xl">
                  {nextShowWeekday ? `${nextShowWeekday}, ` : ''}
                  {nextShow.date}
                  {nextShow.time ? ` · ${nextShow.time}` : ''}
                </p>
                <p className="mt-1 flex items-center justify-center gap-1.5 text-sand">
                  <MapPin size={15} className="shrink-0" />
                  {nextShow.venue} — {nextShow.location}
                  <span className="ml-1 text-rust transition-transform group-hover:translate-x-1">→</span>
                </p>
              </Link>
            </motion.div>
          )}

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 1.0 }}
            className="flex flex-wrap items-center justify-center gap-4"
          >
            <Link href="/music" className="retro-button">
              <Music size={16} />
              Listen Now
            </Link>
            <Link href="/shows" className="retro-button retro-button--ghost">
              <Calendar size={16} />
              All Shows
            </Link>
            <a href="mailto:booking@northerndisconnection.com" className="retro-button retro-button--ghost">
              <Mail size={16} />
              Contact
            </a>
          </motion.div>
        </div>
      </section>

      {/* ============ SHOW ALERTS ============ */}
      <section className="border-y-2 border-rust/40 bg-moss/40 px-4 py-5">
        <SubscribeForm />
      </section>

      {/*
        ============ THE TRAIL ============
        From here the page is a walk through the land over one day. Each
        section below is a stop at its own station and hour; between stops
        is a passage: empty space through which the backdrop camera travels
        to the next station as you scroll (lib/world/stage.ts). The world
        only moves when the visitor scrolls, and only where there is
        nothing to read.

        afternoon on the river → dusk in the woods
      */}
      <VistaWindow from="/" to="/music" className={PASSAGE} />

      {/* ============ STOP: MUSIC (dusk) ============ */}
      <section className="relative mx-auto w-full max-w-4xl px-4 py-24">
        {/* The lone classic fleuron — page headers carry the logo mark instead */}
        <Ornament className="mb-6 text-xl" glyph="❦" />
        <h2 className="font-display mb-8 text-center text-2xl text-cream sm:text-3xl">
          {latestVideo?.title ?? (isLoadingVideo ? 'Tuning up…' : 'New video coming soon')}
        </h2>

        <div className="border-2 border-rust/50 bg-pine/60 p-2 shadow-[8px_8px_0_rgba(215,180,138,0.25)] sm:p-3">
          {renderVideoEmbed()}
        </div>

        <div className="mt-10 text-center">
          <Link href="/music" className="retro-button">
            <Music size={16} />
            Listen Now
          </Link>
        </div>
      </section>

      {/* dusk → showtime */}
      <VistaWindow from="/music" to="/shows" className={PASSAGE} />

      {/* ============ STOP: SHOWS (night) ============ */}
      <section className="relative mx-auto w-full max-w-3xl px-4 py-24">
        <h2 className="font-display vintage-shadow mb-10 text-center text-4xl text-cream sm:text-5xl">{showsTitle}</h2>
        {shows.length > 0 ? (
          <ul className="space-y-4">
            {shows.map((show) => {
              const parts = getDateParts(show)
              const weekday = getWeekday(show)
              return (
                <li
                  key={`${show.date}-${show.venue}`}
                  className="flex items-center gap-5 border-2 border-rust/30 bg-pine/50 px-5 py-4 backdrop-blur-sm"
                >
                  <div className="w-20 shrink-0 text-center">
                    {parts ? (
                      <>
                        <p className="text-[0.65rem] font-bold uppercase tracking-[0.25em] text-rust">
                          {weekday?.slice(0, 3)} · {parts.month}
                        </p>
                        <p className="font-display text-4xl leading-none text-cream">{parts.day}</p>
                      </>
                    ) : (
                      <p className="font-display text-lg text-cream">{show.date}</p>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-xl text-cream sm:text-2xl">{show.venue}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-sand">
                      <MapPin size={14} className="shrink-0 text-rust" />
                      {show.location}
                      {show.time ? ` · ${show.time}` : ''}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="font-display vintage-shadow text-center text-2xl text-sand">Check back soon for more shows!</p>
        )}
        <div className="mt-10 text-center">
          <Link href="/shows" className="retro-button retro-button--ghost">
            <Calendar size={16} />
            All Shows
          </Link>
        </div>
      </section>

      {/* night → the morning after */}
      <VistaWindow from="/shows" to="/about" className={PASSAGE} />

      {/* ============ STOP: ABOUT (morning) ============ */}
      <section className="relative mx-auto w-full max-w-5xl px-4 py-24">
        <h2 className="font-display vintage-shadow mb-12 text-center text-4xl text-cream sm:text-5xl">About the Band</h2>
        <div className="grid items-center gap-12 md:grid-cols-2 md:gap-16">
          <p className="text-lg leading-relaxed text-sand">{about.text}</p>
          <div className="mx-auto w-full max-w-sm rotate-1 border-[10px] border-cream bg-cream shadow-2xl">
            <PrintIn className="relative aspect-[3/4] overflow-hidden">
              <Image src={about.image.src} alt={about.image.alt} fill sizes="(min-width: 768px) 384px, 80vw" className="object-cover" />
            </PrintIn>
          </div>
        </div>
        <div className="mt-12 flex flex-wrap items-center justify-center gap-4">
          <Link href="/about" className="retro-button retro-button--ghost">
            <Users size={16} />
            About
          </Link>
          <a href="mailto:booking@northerndisconnection.com" className="retro-button">
            <Mail size={16} />
            Contact Us
          </a>
        </div>
      </section>
    </div>
  )
}

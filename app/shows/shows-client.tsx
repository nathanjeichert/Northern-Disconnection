'use client'

import { useState } from 'react'
import { motion } from 'framer-motion'
import { MapPin, Clock, Ticket, ChevronRight, Share2 } from 'lucide-react'
import type { Show } from '@/types/content'
import { getDateParts, getWeekday } from '@/lib/dates'
import SubscribeForm from '@/app/components/subscribe-form'
import Ornament from '@/app/components/ornament'
import ShowFlyerModal from '@/app/components/show-flyer-modal'
import AddToCalendar from '@/app/components/add-to-calendar'
import { PosterThumb, ShowPosterModal } from '@/app/components/show-poster'
import { showPoster } from '@/lib/show-posters.mjs'

/*
  How much room a show's poster gets on its card. The shorter the list, the
  more of the page the art can have: a lone show's poster is the feature of
  its card, a few shows get a medium print, and a long list keeps to
  thumbnails so the dates stay scannable.

  `poster` sizes and places the thumbnail, `sizes` tells the browser how wide
  that is, and `stub` keeps an undated show's text clear of a corner thumbnail
  on phones.
*/
const POSTER_LAYOUTS = {
  // in the flow below the details on phones, a large print beside them from sm up
  feature: {
    poster:
      'order-last w-full max-w-[20rem] self-center rotate-1 sm:order-none sm:w-40 sm:self-auto md:w-56 lg:w-64',
    sizes: '(min-width: 1024px) 256px, (min-width: 768px) 224px, (min-width: 640px) 160px, min(20rem, calc(100vw - 5.25rem))',
    stub: '',
  },
  // tacked to the card's corner on phones, set beside the details from sm up
  medium: {
    poster: 'absolute right-6 top-6 w-20 rotate-2 sm:static sm:w-28 md:w-36',
    sizes: '(min-width: 768px) 144px, (min-width: 640px) 112px, 80px',
    stub: 'min-h-[6.25rem] pr-24 sm:min-h-0',
  },
  compact: {
    poster: 'absolute right-6 top-6 w-[4.25rem] rotate-2 sm:static sm:w-[6.5rem]',
    sizes: '(min-width: 640px) 104px, 68px',
    stub: 'min-h-[5.5rem] pr-20 sm:min-h-0',
  },
} as const

function posterLayout(showCount: number) {
  if (showCount <= 1) return POSTER_LAYOUTS.feature
  if (showCount <= 3) return POSTER_LAYOUTS.medium
  return POSTER_LAYOUTS.compact
}

interface ShowsPageProps {
  title: string
  shows: Show[]
  nextShowIndex: number
}

export default function ShowsClient({ title, shows, nextShowIndex }: ShowsPageProps) {
  // sharing a show: its own poster when it has one, else a generated flyer
  const [flyerShow, setFlyerShow] = useState<Show | null>(null)
  const [posterShow, setPosterShow] = useState<Show | null>(null)
  const layout = posterLayout(shows.length)

  return (
    <div className="min-h-screen px-4 pb-24 pt-32">
      <div className="mx-auto max-w-4xl">
        <motion.header
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-14 text-center"
        >
          <h1 className="font-display vintage-shadow text-5xl text-cream sm:text-6xl">{title}</h1>
          <Ornament className="mt-6" />
        </motion.header>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="mb-10 border-2 border-rust/30 bg-moss/30 px-5 py-4"
        >
          <SubscribeForm />
        </motion.div>

        <div className="space-y-5">
          {shows.map((show, index) => {
            const parts = getDateParts(show)
            const weekday = getWeekday(show)
            const isNext = index === nextShowIndex
            const hasPoster = showPoster(show) !== null

            return (
              <motion.article
                key={`${show.date}-${show.venue}`}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.08 }}
                className="relative"
              >
                {/* Badge sits outside the masked card so the punch holes can't clip it */}
                {isNext && (
                  <span className="absolute -top-3 left-5 z-10 bg-gold px-3 py-0.5 text-[0.65rem] font-bold uppercase tracking-[0.25em] text-pine">
                    Next Show
                  </span>
                )}

                <div
                  className={`ticket-stub relative flex flex-col gap-5 border-2 p-6 transition-colors sm:flex-row sm:items-center sm:gap-8 ${
                    isNext
                      ? 'border-gold/70 bg-moss/50 shadow-[6px_6px_0_rgba(233,185,73,0.25)]'
                      : 'border-rust/30 bg-pine/40 hover:border-rust/60 hover:bg-moss/30'
                  }`}
                >
                  {/* Date block — the tear-off stub, perforation and all */}
                  {parts ? (
                    <div className="flex shrink-0 items-center gap-4 sm:w-32 sm:flex-col sm:gap-0 sm:border-r-2 sm:border-dashed sm:border-rust/40 sm:pr-8 sm:text-center">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-[0.3em] text-rust">
                          {weekday?.slice(0, 3)} · {parts.month}
                        </p>
                        <p className="font-display text-5xl leading-none text-cream sm:text-6xl">{parts.day}</p>
                        <p className="mt-1 text-xs tracking-[0.2em] text-sand/60">{parts.year}</p>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`shrink-0 sm:w-32 sm:border-r-2 sm:border-dashed sm:border-rust/40 sm:pr-8 sm:text-center ${
                        hasPoster ? layout.stub : ''
                      }`}
                    >
                      <p className="font-display text-2xl text-cream">{show.date}</p>
                    </div>
                  )}

                  {/* Venue + details */}
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-2xl text-cream sm:text-3xl">{show.venue}</h3>
                    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sand">
                      <span className="flex items-center gap-1.5">
                        <MapPin size={16} className="shrink-0 text-rust" />
                        {show.location}
                      </span>
                      {show.time && (
                        <span className="flex items-center gap-1.5">
                          <Clock size={16} className="shrink-0 text-rust" />
                          {show.time}
                        </span>
                      )}
                    </div>
                    {show.description && (
                      <p className="mt-3 text-sm italic leading-relaxed text-sand/80">{show.description}</p>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5">
                      {parts && <AddToCalendar show={show} />}
                      <button
                        type="button"
                        onClick={() => (hasPoster ? setPosterShow(show) : setFlyerShow(show))}
                        className="inline-flex items-center gap-1.5 text-[0.7rem] font-bold uppercase tracking-[0.2em] text-rust/80 transition-colors hover:text-gold"
                      >
                        <Share2 size={14} className="shrink-0" />
                        {hasPoster ? 'Share Poster' : 'Share Flyer'}
                      </button>
                    </div>
                  </div>

                  {/* Poster art, sized by how many shows are listed */}
                  <PosterThumb
                    show={show}
                    onOpen={() => setPosterShow(show)}
                    className={layout.poster}
                    sizes={layout.sizes}
                  />

                  {/* Tickets / status */}
                  {(show.soldOut || show.hasTickets) && (
                    <div className="shrink-0 sm:self-center">
                      {show.soldOut ? (
                        <span className="font-bold uppercase tracking-[0.2em] text-burgundy">Sold Out</span>
                      ) : (
                        <a
                          href={show.ticketsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group inline-flex items-center gap-2 border-2 border-gold/70 px-4 py-2 text-sm font-bold uppercase tracking-[0.15em] text-gold transition-colors hover:bg-gold hover:text-pine"
                        >
                          <Ticket size={16} />
                          Tickets
                          <ChevronRight size={14} className="transition-transform group-hover:translate-x-1" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </motion.article>
            )
          })}
        </div>

        {shows.length === 0 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-20 text-center">
            <p className="font-display text-2xl text-sand">Check back soon for more shows!</p>
          </motion.div>
        )}
      </div>

      {flyerShow && <ShowFlyerModal show={flyerShow} onClose={() => setFlyerShow(null)} />}
      {posterShow && <ShowPosterModal show={posterShow} onClose={() => setPosterShow(null)} />}
    </div>
  )
}

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { motion } from 'framer-motion'
import { X, Download, Share2 } from 'lucide-react'
import type { Show } from '@/types/content'
import { posterAlt, posterFilename, showPoster } from '@/lib/show-posters.mjs'

/*
  Poster art for a show (the `poster` field in shows.json, see
  lib/show-posters.mjs). Two pieces: a small tacked-up thumbnail for wherever
  the show is listed, and the dialog it opens — the poster at full size with
  Download / Share, which stands in for the generated flyers on shows that
  have real art.
*/

interface PosterThumbProps {
  show: Show
  /** Makes the thumbnail a button; without it the thumbnail is decoration. */
  onOpen?: () => void
  /** How wide it renders, as an <img sizes> value (e.g. "96px"), for picking the image size. */
  sizes?: string
  /** Width and tilt (e.g. "w-24 rotate-2"). */
  className?: string
}

export function PosterThumb({ show, onOpen, sizes = '96px', className = '' }: PosterThumbProps) {
  const poster = showPoster(show)
  if (!poster) return null

  const frame = `block shrink-0 border border-cream/25 bg-pine shadow-[4px_4px_0_rgba(233,185,73,0.3)] ${className}`
  // alt is empty on purpose: the show's details sit beside the thumbnail, and
  // the dialog's full-size image carries the description
  const image = (
    <Image
      src={poster.src}
      alt=""
      width={poster.width}
      height={poster.height}
      sizes={sizes}
      className="block h-auto w-full"
    />
  )

  if (!onOpen) return <span className={frame}>{image}</span>

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`View the poster for ${show.venue}, ${show.date}`}
      className={`${frame} cursor-zoom-in transition-transform duration-200 hover:rotate-0 hover:scale-105 focus-visible:rotate-0 focus-visible:scale-105`}
    >
      {image}
    </button>
  )
}

interface ShowPosterModalProps {
  show: Show
  onClose: () => void
}

export function ShowPosterModal({ show, onClose }: ShowPosterModalProps) {
  const poster = showPoster(show)
  const src = poster?.src
  const [canShare, setCanShare] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  // the full-size file, fetched up front so Share can hand it over without
  // an await between the tap and the share sheet
  const file = useRef<Promise<File> | null>(null)

  const loadFile = useCallback(() => {
    if (!src) return Promise.reject(new Error('No poster'))
    file.current ??= fetch(src)
      .then((response) => {
        if (!response.ok) throw new Error(`Poster request failed (${response.status})`)
        return response.blob()
      })
      .then((blob) => new File([blob], posterFilename(show), { type: blob.type || 'image/jpeg' }))
    return file.current
  }, [src, show])

  useEffect(() => {
    const probe = new File([new Blob()], 'poster.jpg', { type: 'image/jpeg' })
    const shareable = typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] })
    setCanShare(shareable)
    if (shareable) {
      loadFile().catch(() => {
        file.current = null // retried on tap
      })
    }
  }, [loadFile])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = ''
    }
  }, [onClose])

  const share = useCallback(async () => {
    if (isBusy) return
    setIsBusy(true)
    try {
      await navigator.share({
        files: [await loadFile()],
        title: `Northern Disconnection at ${show.venue}`,
      })
    } catch {
      // user dismissed the share sheet (or the file could not be fetched)
      file.current?.catch(() => {
        file.current = null
      })
    } finally {
      setIsBusy(false)
    }
  }, [isBusy, loadFile, show.venue])

  if (!poster) return null
  const ratio = poster.width / poster.height

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-pine/85 px-3 py-4 backdrop-blur-sm sm:px-4 sm:py-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Poster for ${show.venue}, ${show.date}`}
    >
      <style>{`
        .poster-frame { max-width: calc(66vh * var(--ratio)); }
        @media (min-width: 640px) { .poster-frame { max-width: calc(72vh * var(--ratio)); } }
      `}</style>
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative flex max-h-full w-full max-w-xl flex-col border-2 border-rust/50 bg-pine p-4 shadow-[8px_8px_0_rgba(215,180,138,0.25)] sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
          <p className="eyebrow truncate !tracking-[0.25em]">
            Show Poster <span className="text-sand/50">·</span> <span className="text-gold">{show.venue}</span>
          </p>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 p-1 text-rust transition-colors hover:text-cream">
            <X size={20} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 items-center justify-center">
          <div
            className="poster-frame relative w-full overflow-hidden border border-rust/30 bg-moss/40"
            style={{ aspectRatio: `${poster.width} / ${poster.height}`, ['--ratio' as string]: ratio }}
          >
            <Image
              src={poster.src}
              alt={posterAlt(show)}
              fill
              sizes="(min-width: 640px) 36rem, 100vw"
              className="object-contain"
            />
          </div>
        </div>

        <div className="mt-4 flex shrink-0 flex-wrap items-center justify-center gap-3">
          <a href={poster.src} download={posterFilename(show)} className="retro-button retro-button--sm">
            <Download size={14} />
            Download
          </a>
          {canShare && (
            <button
              type="button"
              onClick={share}
              disabled={isBusy}
              className="retro-button retro-button--sm retro-button--ghost disabled:opacity-50"
            >
              <Share2 size={14} />
              Share
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  )
}

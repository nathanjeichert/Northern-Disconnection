import './global.css'
import type { Metadata } from 'next'
import { Rokkitt, Alegreya_Sans } from 'next/font/google'
import { Navbar } from './components/nav'
import Footer from './components/footer'
import MotionProvider from './components/motion-provider'
import SiteBackdrop from './components/backdrop/site-backdrop'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/next'
import { baseUrl } from './sitemap'
import { musicGroupJsonLd } from '@/lib/structured-data'

const rokkitt = Rokkitt({
  subsets: ['latin'],
  variable: '--font-display',
})

const alegreyaSans = Alegreya_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '700', '800'],
  style: ['normal', 'italic'],
  variable: '--font-body',
})

const description =
  'Northern Disconnection plays psychedelic americana around the San Francisco Bay Area, playing original songs alongside the music of the Grateful Dead, CSNY, and Steely Dan.'

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  title: {
    default: 'Northern Disconnection',
    template: '%s | Northern Disconnection',
  },
  description,
  icons: {
    icon: '/favicon.svg',
    shortcut: '/favicon.svg',
    apple: '/northern-disconnection-logo.svg',
  },
  openGraph: {
    title: 'Northern Disconnection',
    description,
    url: baseUrl,
    siteName: 'Northern Disconnection',
    locale: 'en_US',
    type: 'website',
    images: ['/band-photos/gfest-live.jpg'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${rokkitt.variable} ${alegreyaSans.variable}`}
    >
      <body className="antialiased min-h-screen">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(musicGroupJsonLd) }}
        />
        <div className="grain-overlay"></div>
        <SiteBackdrop />
        <main className="relative z-10">
          <MotionProvider>
            <Navbar />
            {children}
            <Footer />
          </MotionProvider>
          <Analytics />
          <SpeedInsights />
        </main>
      </body>
    </html>
  )
}

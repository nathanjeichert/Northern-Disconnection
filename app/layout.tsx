import './global.css'
import './looks.css'
import type { Metadata } from 'next'
import { Fraunces, Alegreya_Sans } from 'next/font/google'
import { Navbar } from './components/nav'
import Footer from './components/footer'
import MotionProvider from './components/motion-provider'
import SiteBackdrop from './components/backdrop/site-backdrop'
import RouteTransition, { PageStage } from './components/transition/route-transition'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/next'
import { baseUrl } from './sitemap'
import { musicGroupJsonLd } from '@/lib/structured-data'
import { DEFAULT_LOOK, LOOKS } from '@/lib/looks'
import LookSwitcher from './components/look-switcher'

const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-display',
  axes: ['SOFT', 'WONK', 'opsz'],
})

const alegreyaSans = Alegreya_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '700', '800'],
  style: ['normal', 'italic'],
  variable: '--font-body',
})

const description =
  'Northern Disconnection plays psychedelic americana around the San Francisco Bay Area — original songs alongside the music of the Grateful Dead, CSNY, and Steely Dan.'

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

// Runs before first paint. Picks the look for this page load (?look=<name>
// chooses one and remembers it for the tab; see lib/looks) and decides
// whether the home page opens with its intro (first visit this session,
// motion allowed, WebGL2 present), so the photo never flashes in and out.
const GATE = `(function(){var d=document.documentElement,L=${JSON.stringify(LOOKS.map((l) => l.name))},k='${DEFAULT_LOOK}';try{var q=new URLSearchParams(location.search).get('look');if(L.indexOf(q)>=0){k=q;try{sessionStorage.setItem('nd-look',q)}catch(e){}}else{var s=sessionStorage.getItem('nd-look');if(L.indexOf(s)>=0)k=s}}catch(e){}d.setAttribute('data-look',k);try{if(location.pathname==='/'&&!sessionStorage.getItem('nd-intro')&&window.WebGL2RenderingContext&&!matchMedia('(prefers-reduced-motion: reduce)').matches)d.setAttribute('data-nd-intro','')}catch(e){}})()`

// The look switcher is a review tool: shown on preview deployments and in
// development, never on the live site.
const SHOW_LOOK_SWITCHER = process.env.VERCEL_ENV === 'preview' || process.env.NODE_ENV === 'development'

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${fraunces.variable} ${alegreyaSans.variable}`}
      suppressHydrationWarning
    >
      <body className="antialiased min-h-screen">
        <script dangerouslySetInnerHTML={{ __html: GATE }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(musicGroupJsonLd) }}
        />
        <div className="grain-overlay"></div>
        <SiteBackdrop />
        <main className="relative z-10">
          <MotionProvider>
            <RouteTransition>
              <Navbar />
              <PageStage>
                {children}
                <Footer />
              </PageStage>
            </RouteTransition>
          </MotionProvider>
          <Analytics />
          <SpeedInsights />
        </main>
        {SHOW_LOOK_SWITCHER && <LookSwitcher />}
      </body>
    </html>
  )
}

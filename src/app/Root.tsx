import { Outlet, ScrollRestoration, useLocation } from 'react-router'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Header, Footer, MatchingFunnelModal } from '../components'
import { SITE_ROBOTS_BASELINE } from '../lib/articleSeo'
import { corePageMetadata } from '../lib/corePageSeo'

const HELLO_BAR_SESSION_KEY = 'ring-society:hello-bar-seen'

function RouteMeta() {
  const location = useLocation()

  useEffect(() => {
    const path = location.pathname === '/' ? '/' : location.pathname.replace(/\/$/, '')
    // Guide routes own their metadata in Article so their per-guide CMS share
    // title, description, image, and permalink cannot be overwritten here.
    if (path.startsWith('/guides/')) return
    const pageMeta = corePageMetadata(path)
    const meta = pageMeta ?? corePageMetadata('/')!
    const canonical = pageMeta?.canonical ?? `https://ringsociety.com${path}`

    document.title = meta.title
    const upsert = (selector: string, attribute: 'name' | 'property', value: string) => {
      let element = document.querySelector<HTMLMetaElement>(selector)
      if (!element) {
        element = document.createElement('meta')
        element.setAttribute(attribute, selector.match(/="([^"]+)"/)?.[1] ?? '')
        document.head.appendChild(element)
      }
      element.content = value
    }

    upsert('meta[name="description"]', 'name', meta.description)
    upsert('meta[name="robots"]', 'name', pageMeta ? 'index, follow' : SITE_ROBOTS_BASELINE)
    upsert('meta[property="og:type"]', 'property', 'website')
    upsert('meta[property="og:site_name"]', 'property', 'Ring Society')
    upsert('meta[property="og:title"]', 'property', meta.title)
    upsert('meta[property="og:description"]', 'property', meta.description)
    upsert('meta[property="og:url"]', 'property', canonical)
    upsert('meta[property="og:image"]', 'property', meta.image)
    upsert('meta[property="og:image:alt"]', 'property', meta.imageAlt)
    upsert('meta[name="twitter:card"]', 'name', 'summary_large_image')
    upsert('meta[name="twitter:title"]', 'name', meta.title)
    upsert('meta[name="twitter:description"]', 'name', meta.description)
    upsert('meta[name="twitter:image"]', 'name', meta.image)
    upsert('meta[name="twitter:image:alt"]', 'name', meta.imageAlt)

    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!canonicalLink) {
      canonicalLink = document.createElement('link')
      canonicalLink.rel = 'canonical'
      document.head.appendChild(canonicalLink)
    }
    canonicalLink.href = canonical
  }, [location.pathname])

  return null
}
/** Shared app shell: header + routed page + footer. */
export default function Root() {
  const { pathname } = useLocation()
  const isArticleRoute = pathname.startsWith('/guides/')
  const initialPathname = useRef(pathname)
  const [showHelloBar, setShowHelloBar] = useState(() => {
    try {
      if (sessionStorage.getItem(HELLO_BAR_SESSION_KEY)) return false
      sessionStorage.setItem(HELLO_BAR_SESSION_KEY, 'true')
      return true
    } catch {
      return true
    }
  })

  useLayoutEffect(() => {
    if (pathname !== initialPathname.current && showHelloBar) {
      setShowHelloBar(false)
    }
  }, [pathname, showHelloBar])

  return (
    <div className="flex w-full flex-col items-center bg-white">
      <RouteMeta />
      <Header showHelloBar={showHelloBar} />
      <main
        className="w-full"
        style={isArticleRoute ? undefined : { viewTransitionName: 'core-page-shell' }}
      >
        <Outlet />
      </main>
      <Footer />
      <MatchingFunnelModal />
      <ScrollRestoration />
    </div>
  )
}

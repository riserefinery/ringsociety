import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { existsSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { chromium, webkit, type Browser } from 'playwright'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { createServer, type ViteDevServer } from 'vite'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Card } from '../src/components/GuideCard'
import type { Article as ResourceArticle, ArticleDoc } from '../src/lib/content'

// Render the real page grids with deterministic, varied CMS content and no CMS requests.
const fixtureState = vi.hoisted(() => ({
  homeCards: null as Card[] | null,
  resourceCards: null as ResourceArticle[] | null,
  article: null as ArticleDoc | null,
}))
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useState: ((initial: unknown) => {
      if (fixtureState.homeCards !== null && Array.isArray(initial) && initial.length === 0) return [fixtureState.homeCards, () => {}]
      if (fixtureState.resourceCards !== null && Array.isArray(initial) && initial[0] && typeof initial[0] === 'object' && 'filters' in initial[0]) return [fixtureState.resourceCards, () => {}]
      return actual.useState(initial)
    }) as typeof actual.useState,
  }
})
vi.mock('../src/sanity/queries', () => ({
  getCmsArticleCards: async () => [],
  getCmsArticle: async () => null,
  getCmsPage: async () => null,
  getCachedCmsArticle: (slug: string | undefined) => slug === fixtureState.article?.slug ? fixtureState.article : null,
  prefetchCmsArticle: () => {},
}))

import GuideCard from '../src/components/GuideCard'
import { articleDocs, articlePathForTitle } from '../src/lib/content'
import Resources from '../src/pages/Resources'
import Home from '../src/pages/Home'
import Article from '../src/pages/Article'

const image = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
const cards: Card[] = [
  { category: 'Guide', title: 'A short title', cta: 'Read the guide', image, alt: 'First ring', to: '/guides/short' },
  { category: 'Guide', title: 'How to choose a setting that makes sense for your life and your budget', excerpt: 'A long subtitle about comparing different styles, materials, and practical considerations before choosing an engagement ring. This copy should remain fully visible on every screen, even when its neighbors have much shorter descriptions.', cta: 'View the guide', image, alt: 'Second ring', to: '/guides/long' },
  { category: 'Guide', title: 'A guide to extraordinary choices and one extraordinarilylongunbrokenwordthatislongerthananysinglecardcolumn', excerpt: 'A subtitle with an extraordinarilylongunbrokenwordthatislongerthananysinglecardcolumn and a closing sentence.', cta: 'Compare styles', image, alt: 'Third ring' },
  { category: 'Guide', title: 'Second row', excerpt: 'A brief subtitle.', cta: 'Read more', image, alt: 'Fourth ring', to: '/guides/fourth' },
  { category: 'Guide', title: 'A medium-length guide for your ring search', excerpt: '   ', cta: 'Read more', image, alt: 'Fifth ring', to: '/guides/fifth' },
  { category: 'Guide', title: 'Another guide', excerpt: 'Another short subtitle.', cta: 'Read more', image, alt: 'Sixth ring', to: '/guides/sixth' },
]

const homeTitles = [
  'The Most Popular & Trending Ring Styles and Diamonds in 2026',
  'Engagement Rings with Hidden Halos: The Subtle Sparkle Trend',
  'Engagement Ring Budgets: How Much Should You Spend?',
]
fixtureState.resourceCards = cards.map((card) => ({ ...card, filters: ['most-loved'] }))
fixtureState.homeCards = cards.slice(0, 3).map((card, index) => ({ ...card, to: articlePathForTitle(homeTitles[index]) }))
fixtureState.article = { ...articleDocs[0], slug: 'layout-test', related: cards.slice(0, 3) }

function renderPage(element: ReactElement, path: string) {
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, element))
}
const resourcesMarkup = renderPage(createElement(Resources), '/all-resources')
const homeMarkup = renderPage(createElement(Home), '/')
const articleMarkup = renderPage(createElement(Routes, null, createElement(Route, { path: '/guides/:slug', element: createElement(Article) })), '/guides/layout-test')
const standaloneMarkup = renderPage(createElement('div', { className: 'grid grid-cols-1 gap-5 md:grid-cols-3' }, cards.slice(0, 3).map((card) => createElement('div', { className: 'h-full', key: card.title }, createElement(GuideCard, { card })))), '/')

type Surface = 'resources' | 'home' | 'article' | 'standalone'
const markupFor: Record<Surface, string> = { resources: resourcesMarkup, home: homeMarkup, article: articleMarkup, standalone: standaloneMarkup }
const headings: Record<Exclude<Surface, 'standalone'>, string> = {
  resources: 'All engagement ring guides and articles',
  home: 'Discover the Guides',
  article: 'Explore More',
}

const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : chromium.executablePath())
const engines = [
  { name: 'Chromium', available: existsSync(chromiumPath), launch: () => chromium.launch({ executablePath: chromiumPath, headless: true, args: ['--no-sandbox'] }) },
  { name: 'WebKit', available: existsSync(webkit.executablePath()), launch: () => webkit.launch({ headless: true }) },
]
for (const engine of engines) describe.skipIf(!engine.available)(`guide card responsive layout in ${engine.name}`, () => {
  let server: ViteDevServer
  let browser: Browser
  let css: string
  let origin: string
  let browserFixtureHtml: string
  beforeAll(async () => {
    vi.stubEnv('VITE_SANITY_PROJECT_ID', 'cardtest')
    vi.stubEnv('VITE_SANITY_DATASET', 'production')
    server = await createServer({ configFile: false, root: resolve(import.meta.dirname, '..'), logLevel: 'silent', plugins: [react(), tailwindcss()], server: { host: '127.0.0.1', port: 0, hmr: false } })
    await server.listen()
    const address = server.httpServer!.address() as AddressInfo
    origin = `http://127.0.0.1:${address.port}`
    const response = await fetch(`${origin}/src/index.css?direct`)
    if (!response.ok) throw new Error(`Unable to load test CSS: ${response.status}`)
    css = (await response.text()).replace(/@import\s+url\([^)]*\);/g, '')
    browserFixtureHtml = await server.transformIndexHtml('/__card_fixture', '<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/server/fixtures/guide-card-browser.tsx"></script></body></html>')
    browser = await engine.launch()
  }, 30000)
  afterAll(async () => { await browser?.close(); await server?.close(); vi.unstubAllEnvs() })

  it.each([
    ['resources', 320], ['resources', 375], ['resources', 767], ['resources', 768], ['resources', 1024], ['resources', 1440], ['resources', 1920],
    ['home', 375], ['home', 768], ['home', 1440],
    ['article', 375], ['article', 768], ['article', 1440],
    ['standalone', 375], ['standalone', 768],
  ] as [Surface, number][])('keeps %s cards compact, complete and row-aligned at %ipx', async (surface, width) => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
    try {
      // SSR exposes actual page wrappers. Hide external font imports and disable motion so
      // the layout measurements do not depend on network, viewport entry or animation timing.
      await page.route('**/*', (route) => route.abort())
      await page.setContent(`<style>${css}\n* { transition: none !important; animation: none !important; }</style>${markupFor[surface]}`)
      const container = surface === 'standalone' ? page.locator('body') : page.locator('section').filter({ has: page.getByRole('heading', { name: headings[surface], exact: true }) })
      const locator = container.locator('article')
      expect(await locator.count()).toBe(surface === 'resources' ? 6 : 3)
      const result = await locator.evaluateAll((articles) => articles.map((article) => {
        const body = article.lastElementChild as HTMLElement
        const eyebrow = body.querySelector('p')!
        const title = body.querySelector('h3')!
        const excerpt = body.querySelector('.body-copy')
        const cta = body.querySelector('span.group')!
        const imageBox = article.firstElementChild!
        const rect = (el: Element) => {
          const r = el.getBoundingClientRect()
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }
        }
        // Range boxes catch long unbroken strings spilling past overflow-hidden cards.
        const textClipped = [eyebrow, title, ...(excerpt ? [excerpt] : []), cta].some((element) => {
          const range = document.createRange()
          range.selectNodeContents(element)
          const bounds = rect(article)
          return [...range.getClientRects()].some((r) => r.left < bounds.left - 1 || r.right > bounds.right + 1 || r.top < bounds.top - 1 || r.bottom > bounds.bottom + 1)
        })
        return {
          card: rect(article), image: rect(imageBox), eyebrow: rect(eyebrow), title: rect(title), excerpt: excerpt ? rect(excerpt) : null, cta: rect(cta),
          titleText: title.textContent, excerptText: excerpt?.textContent ?? null, ctaText: cta.textContent,
          textClipped,
          bodyOverflow: body.scrollWidth > body.clientWidth + 1 || body.scrollHeight > body.clientHeight + 1,
          excerptStyle: excerpt ? { display: getComputedStyle(excerpt).display, overflow: getComputedStyle(excerpt).overflow, lineClamp: getComputedStyle(excerpt).getPropertyValue('-webkit-line-clamp') } : null,
        }
      }))
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      for (const [index, card] of result.entries()) {
        expect(card.titleText).toBe(cards[index].title)
        expect(card.excerptText).toBe(cards[index].excerpt?.trim() ? cards[index].excerpt : null)
        expect(card.ctaText).toBe(cards[index].cta)
        expect(card.image.height).toBeCloseTo(288, 0)
        expect(card.title.top - card.eyebrow.bottom).toBeCloseTo(16, 0)
        if (card.excerpt) {
          expect(card.excerpt.top - card.title.bottom).toBeCloseTo(24, 0)
          expect(card.excerptStyle?.display).not.toBe('none')
          expect(card.excerptStyle?.overflow).toBe('visible')
          expect(card.excerptStyle?.lineClamp).toBe('none')
        }
        expect(card.cta.top - (card.excerpt ?? card.title).bottom).toBeGreaterThanOrEqual(23.5)
        expect(card.textClipped).toBe(false)
        expect(card.bodyOverflow).toBe(false)
      }
      if (width >= 768) {
        for (let offset = 0; offset < result.length; offset += 3) {
          const row = result.slice(offset, offset + 3)
          for (const card of row.slice(1)) {
            expect(card.card.top).toBeCloseTo(row[0].card.top, 0)
            expect(card.card.bottom).toBeCloseTo(row[0].card.bottom, 0)
            expect(card.cta.bottom).toBeCloseTo(row[0].cta.bottom, 0)
          }
        }
        // Rows are content-sized independently, not forced to the same global height.
        if (surface === 'resources') expect(result[0].card.height).toBeGreaterThan(result[3].card.height + 30)
      } else {
        expect(result[1].card.top).toBeGreaterThan(result[0].card.bottom)
        expect(result[1].card.height).toBeGreaterThan(result[0].card.height)
      }
    } finally {
      await page.close()
    }
  }, 30000)

  it.each([375, 768, 1440])('reflows after a delayed CMS refresh and filter change at %ipx', async (width) => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(8000)
    let releaseCms!: () => void
    const cmsGate = new Promise<void>((resolveGate) => { releaseCms = resolveGate })
    const slugs = ['how-to-buy-an-engagement-ring', 'how-to-choose-a-jeweler', 'engagement-ring-trends-2026']
    const posts = cards.slice(0, 3).map((card, index) => ({
      _id: `post-${slugs[index]}`, slug: slugs[index], title: card.title, excerpt: card.excerpt,
      contentType: 'Guide', categories: [{ title: 'Diamonds', filterKey: 'diamonds' }],
      heroImage: { mainImage: { asset: { _ref: 'image-0df3fc7b885df0685b0863614a7399bc620391f7-1600x2000-webp' } }, alt: card.alt },
    }))
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (url.hostname === 'cardtest.api.sanity.io') {
        const query = url.searchParams.get('query') ?? ''
        if (query.includes('defined(slug.current)')) await cmsGate
        return route.fulfill({ json: { result: query.includes('defined(slug.current)') ? posts : null }, headers: { 'access-control-allow-origin': '*' } })
      }
      if (url.origin === origin && url.pathname === '/__card_fixture') return route.fulfill({ contentType: 'text/html', body: browserFixtureHtml })
      if (url.origin === origin && route.request().resourceType() !== 'image') return route.continue()
      return route.abort()
    })
    try {
      await page.goto(`${origin}/__card_fixture`, { waitUntil: 'domcontentloaded' })
      // Staggered entry translates each grid cell independently; measure the
      // settled layout rather than sampling those animation frames.
      await page.addStyleTag({ content: 'section .grid > div { transform: none !important; }' })
      const resourceGrid = page.locator('section').filter({ has: page.getByRole('heading', { name: headings.resources, exact: true }) })
      await resourceGrid.getByRole('heading', { name: 'How to Buy an Engagement Ring', exact: true }).waitFor({ state: 'attached' })
      releaseCms()
      await resourceGrid.locator('h3').filter({ hasText: cards[1].title }).waitFor({ state: 'attached' })

      const checkFirstRow = async () => {
        const firstRow = resourceGrid.locator('article').filter({ has: page.locator('h3') })
        const layout = await firstRow.evaluateAll((articles) => articles.slice(0, 3).map((article) => {
          const body = article.lastElementChild!
          const eyebrow = body.querySelector('p')!.getBoundingClientRect()
          const title = body.querySelector('h3')!.getBoundingClientRect()
          const card = article.getBoundingClientRect()
          return { title: body.querySelector('h3')!.textContent, excerpt: body.querySelector('.body-copy')?.textContent ?? null, gap: title.top - eyebrow.bottom, top: card.top, bottom: card.bottom }
        }))
        expect(layout.map((card) => card.title)).toEqual(cards.slice(0, 3).map((card) => card.title))
        expect(layout.map((card) => card.excerpt)).toEqual(cards.slice(0, 3).map((card) => card.excerpt ?? null))
        for (const card of layout) expect(card.gap).toBeCloseTo(16, 0)
        if (width >= 768) for (const card of layout.slice(1)) {
          expect(card.top).toBeCloseTo(layout[0].top, 0)
          expect(card.bottom).toBeCloseTo(layout[0].bottom, 0)
        }
      }
      await checkFirstRow()
      await page.getByRole('button', { name: 'Diamonds', exact: true }).click()
      expect(await page.getByRole('button', { name: 'Diamonds', exact: true }).getAttribute('aria-pressed')).toBe('true')
      await checkFirstRow()
    } finally {
      releaseCms()
      await page.close()
    }
  }, 30000)
})

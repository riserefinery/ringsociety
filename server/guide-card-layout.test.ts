import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { existsSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { chromium, webkit, type Browser, type Locator } from 'playwright'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { createServer, type ViteDevServer } from 'vite'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Card } from '../src/components/GuideCard'
import type { Article as ResourceArticle, ArticleDoc } from '../src/lib/content'

// Render the real page grids with deterministic, varied CMS content and no CMS requests.
const fixtureState = vi.hoisted(() => ({
  cachedCards: null as ResourceArticle[] | null,
  article: null as ArticleDoc | null,
}))
vi.mock('../src/sanity/queries', () => ({
  getCmsArticleCards: async () => [],
  getCmsArticle: async () => null,
  getCmsPage: async () => null,
  getCachedCmsArticleCards: () => fixtureState.cachedCards,
  getCachedCmsPage: () => null,
  getCachedCmsArticle: (slug: string | undefined) => slug === fixtureState.article?.slug ? fixtureState.article : null,
  prefetchCmsArticle: () => {},
}))

import GuideCard from '../src/components/GuideCard'
import { allArticles, articleDocs, articlePathForTitle } from '../src/lib/content'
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

const homeTitleGroups = [
  [
    'The Most Popular & Trending Ring Styles and Diamonds in 2027',
    'Engagement Rings with Hidden Halos: The Subtle Sparkle Trend',
    'Engagement Ring Budgets: How Much Should You Spend?',
  ],
  [
    'How to Find Her Ring Size Without Ruining the Surprise',
    'Which Diamond Shape Looks the Biggest?',
    'The 4Cs of Diamonds Explained in Plain English',
  ],
  [
    'What Drives Diamond Pricing? Hear from Experts',
    'The Ultimate Guide to Diamond Clarity, and What it Means for Your Ring Choice & Budget',
    'The Ideal Diamond Cut: How to Choose the Right Diamond for Your Ring Setting and Budget',
  ],
]
// Match the first six fallback routes so the real resource merge overlays them
// while retaining the remaining local cards, just as a partial CMS cache does.
const resourceCards: ResourceArticle[] = cards.map((card, index) => ({ ...card, to: articlePathForTitle(allArticles[index].title), filters: ['most-loved'] }))
const homeCards: ResourceArticle[] = homeTitleGroups.flatMap((titles) => cards.slice(0, 3).map((card, index) => ({ ...card, to: articlePathForTitle(titles[index]), filters: ['most-loved'] })))
fixtureState.article = { ...articleDocs[0], slug: 'layout-test', related: cards.slice(0, 3) }

function renderPage(element: ReactElement, path: string) {
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, element))
}
fixtureState.cachedCards = resourceCards
const resourcesMarkup = renderPage(createElement(Resources), '/all-resources')
fixtureState.cachedCards = homeCards
const homeMarkup = renderPage(createElement(Home), '/')
fixtureState.cachedCards = null
const articleMarkup = renderPage(createElement(Routes, null, createElement(Route, { path: '/guides/:slug', element: createElement(Article) })), '/guides/layout-test')
const standaloneMarkup = renderPage(createElement('div', { className: 'grid grid-cols-1 gap-5 md:grid-cols-3' }, cards.slice(0, 3).map((card) => createElement('div', { className: 'h-full', key: card.title }, createElement(GuideCard, { card })))), '/')

type Surface = 'resources' | 'home-discover' | 'home-editorial' | 'home-more' | 'article' | 'standalone'
const markupFor: Record<Surface, string> = {
  resources: resourcesMarkup,
  'home-discover': homeMarkup,
  'home-editorial': homeMarkup,
  'home-more': homeMarkup,
  article: articleMarkup,
  standalone: standaloneMarkup,
}
const headings: Record<Exclude<Surface, 'standalone'>, string> = {
  resources: 'All engagement ring guides and articles',
  'home-discover': 'Discover the Guides',
  'home-editorial': 'More engagement ring guides and articles',
  'home-more': 'Diamond guides and expert perspectives',
  article: 'Explore More',
}

// The actual page grids use two tablet columns and equal implicit rows; the
// standalone component fixture intentionally retains its old three-column grid.
function columnsFor(surface: Surface, width: number) {
  if (width < 768) return 1
  return surface === 'standalone' || width >= 1024 ? 3 : 2
}

type LayoutCard = {
  card: { top: number; bottom: number; left: number; right: number; height: number }
  cta: { bottom: number }
}

async function expectColumnCount(articles: Locator, columns: number) {
  const actual = await articles.first().evaluate((article) => {
    for (let ancestor = article.parentElement; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor)
      if (style.display === 'grid') return { display: style.display, columns: style.gridTemplateColumns.trim().split(/\s+/).length }
    }
    return null
  })
  expect(actual).toEqual({ display: 'grid', columns })
}

function expectGridLayout(result: LayoutCard[], columns: number, uniformRows: boolean) {
  expect(result.length).toBeGreaterThanOrEqual(columns)
  for (const [index, item] of result.entries()) {
    const column = index % columns
    const rowStart = index - column
    expect(item.card.top).toBeCloseTo(result[rowStart].card.top, 0)
    expect(item.card.bottom).toBeCloseTo(result[rowStart].card.bottom, 0)
    // Mixed font fallback can shift inline CTA glyph boxes by around one pixel.
    expect(Math.abs(item.cta.bottom - result[rowStart].cta.bottom)).toBeLessThanOrEqual(2)
    if (column > 0) expect(item.card.left).toBeGreaterThan(result[index - 1].card.right)
    if (index >= columns) {
      expect(item.card.left).toBeCloseTo(result[column].card.left, 0)
      expect(item.card.top).toBeGreaterThan(result[index - columns].card.bottom)
    }
    if (uniformRows) expect(item.card.height).toBeCloseTo(result[0].card.height, 0)
  }
}

describe('GuideCard page fixtures', () => {
  it('renders the actual page sections with varied card content', () => {
    for (const [surface, heading] of Object.entries(headings) as [Exclude<Surface, 'standalone'>, string][]) {
      expect(markupFor[surface]).toContain(heading)
    }
    expect(resourcesMarkup.match(/<article\b/g)).toHaveLength(allArticles.length)
    expect(homeMarkup.match(/<article\b/g)).toHaveLength(9)
    expect(articleMarkup.match(/<article\b/g)).toHaveLength(3)
    for (const card of cards) expect(resourcesMarkup).toContain(card.title)
    for (const card of cards.slice(0, 3)) expect(homeMarkup.split(card.title)).toHaveLength(7)
  })

  it('uses the correct breakpoint contract without applying page-grid rules to the standalone fixture', () => {
    for (const surface of ['resources', 'home-discover', 'home-editorial', 'home-more', 'article'] as Surface[]) {
      expect([767, 768, 1023, 1024].map((width) => columnsFor(surface, width))).toEqual([1, 2, 2, 3])
    }
    expect([767, 768, 1023, 1024].map((width) => columnsFor('standalone', width))).toEqual([1, 3, 3, 3])
  })

  it('detects unequal heights across rows while allowing independent phone and standalone rows', () => {
    const item = (left: number, top: number, height: number): LayoutCard => ({
      card: { left, right: left + 100, top, bottom: top + height, height },
      cta: { bottom: top + height - 20 },
    })
    const uniform = [item(0, 0, 200), item(120, 0, 200), item(0, 220, 200)]
    const uneven = [item(0, 0, 200), item(120, 0, 200), item(0, 220, 100)]
    expectGridLayout(uniform, 2, true)
    expectGridLayout(uneven, 2, false)
    expect(() => expectGridLayout(uneven, 2, true)).toThrow()
    expectGridLayout([item(0, 0, 100), item(0, 120, 200)], 1, false)
    const standaloneRows = [item(0, 0, 200), item(120, 0, 200), item(240, 0, 200), item(0, 220, 100)]
    expectGridLayout(standaloneRows, 3, false)
    expect(() => expectGridLayout(standaloneRows, 3, true)).toThrow()
  })
})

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
    ...(['resources', 'home-discover', 'home-editorial', 'home-more', 'article'] as Surface[])
      .flatMap((surface) => [375, 767, 768, 1023, 1024, 1440].map((width): [Surface, number] => [surface, width])),
    ['resources', 320], ['resources', 1920],
    ['standalone', 375], ['standalone', 767], ['standalone', 768], ['standalone', 1023], ['standalone', 1024],
  ] as [Surface, number][])('keeps %s cards complete and correctly aligned at %ipx', async (surface, width) => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
    try {
      // SSR exposes actual page wrappers. Hide external font imports and disable motion so
      // the layout measurements do not depend on network, viewport entry or animation timing.
      await page.route('**/*', (route) => route.abort())
      await page.setContent(`<style>${css}\n* { transition: none !important; animation: none !important; }</style>${markupFor[surface]}`)
      const container = surface === 'standalone' ? page.locator('body') : page.locator('section').filter({ has: page.getByRole('heading', { name: headings[surface], exact: true }) })
      const locator = container.locator('article')
      expect(await locator.count()).toBe(surface === 'resources' ? allArticles.length : 3)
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
        if (index < cards.length) {
          expect(card.titleText).toBe(cards[index].title)
          expect(card.excerptText).toBe(cards[index].excerpt?.trim() ? cards[index].excerpt : null)
          expect(card.ctaText).toBe(cards[index].cta)
        }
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
      const columns = columnsFor(surface, width)
      await expectColumnCount(locator, columns)
      expectGridLayout(result, columns, surface !== 'standalone' && columns > 1)
      // On phones, unlike tablet/desktop page grids, each row keeps its natural height.
      if (columns === 1) expect(result[1].card.height).toBeGreaterThan(result[0].card.height + 30)
    } finally {
      await page.close()
    }
  }, 30000)

  it.each([375, 767, 768, 1023, 1024, 1440])('reflows after a delayed CMS refresh and filter change at %ipx', async (width) => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(8000)
    let releaseCms!: () => void
    const cmsGate = new Promise<void>((resolveGate) => { releaseCms = resolveGate })
    const slugs = ['how-to-buy-an-engagement-ring', 'how-to-choose-a-jeweler', 'engagement-ring-trends-2027']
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

      const checkGrid = async () => {
        const layout = await resourceGrid.locator('article').evaluateAll((articles) => articles.map((article) => {
          const body = article.lastElementChild!
          const eyebrow = body.querySelector('p')!.getBoundingClientRect()
          const title = body.querySelector('h3')!.getBoundingClientRect()
          const card = article.getBoundingClientRect()
          const cta = body.querySelector('span.group')!.getBoundingClientRect()
          return {
            title: body.querySelector('h3')!.textContent, excerpt: body.querySelector('.body-copy')?.textContent ?? null,
            gap: title.top - eyebrow.bottom,
            card: { top: card.top, bottom: card.bottom, left: card.left, right: card.right, height: card.height },
            cta: { bottom: cta.bottom },
          }
        }))
        expect(layout.slice(0, 3).map((card) => card.title)).toEqual(cards.slice(0, 3).map((card) => card.title))
        expect(layout.slice(0, 3).map((card) => card.excerpt)).toEqual(cards.slice(0, 3).map((card) => card.excerpt ?? null))
        for (const card of layout) expect(card.gap).toBeCloseTo(16, 0)
        const columns = columnsFor('resources', width)
        await expectColumnCount(resourceGrid.locator('article'), columns)
        expectGridLayout(layout, columns, columns > 1)
        if (columns === 1) expect(layout[1].card.height).toBeGreaterThan(layout[0].card.height + 30)
      }
      await checkGrid()
      await page.getByRole('button', { name: 'Diamonds', exact: true }).click()
      expect(await page.getByRole('button', { name: 'Diamonds', exact: true }).getAttribute('aria-pressed')).toBe('true')
      await checkGrid()
    } finally {
      releaseCms()
      await page.close()
    }
  }, 30000)
})

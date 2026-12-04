import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { matchRoutes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { articleSlugForTitle, mergePublishedArticleCards, pillarGuides } from '../src/lib/content'
import { LEGACY_TRENDS_SLUGS, TRENDS_2027_PATH } from '../src/lib/guidePaths'
import { legacyTrendsRoutes } from '../src/app/legacyTrends'
import { SEARCH_INDEX, runSearch } from '../src/lib/search'
import { isArticleIndexable } from '../src/lib/articleSeo'

const routes = JSON.parse(readFileSync(resolve(import.meta.dirname, '../vercel.json'), 'utf8')).routes as any[]
const matches = (route: any, path: string, host: string) => route.src && new RegExp(`^(?:${route.src})`).test(path)
  && (!route.has || route.has.every((condition: any) => condition.type !== 'host' || new RegExp(condition.value).test(host)))

describe('new trends canonical route and legacy aliases', () => {
  it('points fallback cards and search to approved paths while retaining the old title as a search term', () => {
    for (const title of [
      'The Most Popular & Trending Ring Styles and Diamonds in 2026',
      'The Most Popular & Trending Ring Styles and Diamond Shapes in 2026',
      'The Most Popular & Trending Ring Styles and Diamond Shapes in 2027',
    ]) expect(articleSlugForTitle(title)).toBe('engagement-ring-trends-2027')
    expect(pillarGuides.find((guide) => guide.title.startsWith('Go Big or Shop Small'))?.slug).toBe('big-box-vs-local-vs-online-jewelers')
    expect(mergePublishedArticleCards([]).filter((card) => card.to === TRENDS_2027_PATH)).toHaveLength(1)
    expect(SEARCH_INDEX.find((entry) => entry.canonicalPath === TRENDS_2027_PATH)?.to).toBe(TRENDS_2027_PATH)
    expect(runSearch('ring styles and diamond shapes in 2026').some((entry) => entry.to === TRENDS_2027_PATH)).toBe(true)
    expect(SEARCH_INDEX.find((entry) => entry.canonicalPath === '/guides/ideal-diamond-cut')?.to).toBe('/guides/ideal-diamond-cut')
  })
  it.each(LEGACY_TRENDS_SLUGS)('redirects the exact old %s URL and its variants before the guide renderer for every host', (slug) => {
    const clean = `/guides/${slug}`
    const renderer = routes.findIndex((route) => route.dest === '/api/render-guide')
    expect(renderer).toBeGreaterThanOrEqual(0)
    for (const path of [clean, `${clean}/`, `${clean}/index`, `${clean}/index/`, `${clean}/index.html`, `${clean}/index.html/`]) {
      for (const host of ['ringsociety.com', 'www.ringsociety.com', 'preview.vercel.app']) {
        const index = routes.findIndex((route) => route.status === 308 && matches(route, path, host))
        expect(index).toBeGreaterThanOrEqual(0)
        expect(index).toBeLessThan(renderer)
        expect(routes[index].headers.Location).toBe(`https://ringsociety.com${TRENDS_2027_PATH}`)
        expect(routes.some((route) => route.headers?.['X-Robots-Tag'] === 'index, follow' && matches(route, path, host))).toBe(false)
      }
      expect(matchRoutes([{ path: '/', children: [...legacyTrendsRoutes, { path: 'guides/:slug' }] }], path)?.at(-1)?.route.element).toBeTruthy()
    }
    for (const path of [`${clean}-extra`, `${clean}/index.php`, `${clean}/nested`]) {
      expect(routes.some((route) => route.status === 308 && matches(route, path, 'ringsociety.com'))).toBe(false)
    }
  })
  it('does not treat the redirected old slug as a canonical indexable guide', () => {
    expect(isArticleIndexable({ slug: 'engagement-ring-trends-2026', noIndex: false, canonicalPath: '/guides/engagement-ring-trends-2026' } as any)).toBe(false)
    expect(isArticleIndexable({ slug: 'engagement-ring-trends-2027', noIndex: true, canonicalPath: TRENDS_2027_PATH } as any)).toBe(true)
    expect(routes.some((route) => route.dest === '/approved-articles/engagement-ring-trends-2026.html')).toBe(false)
  })
})

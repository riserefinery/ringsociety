import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveConfig } from 'vite'
import { articleMetadata, articleStructuredData, isArticleIndexable, SITE_ROBOTS_BASELINE } from '../src/lib/articleSeo'
import type { ArticleDoc } from '../src/lib/content'
import { LEGACY_TRENDS_SLUGS } from '../src/lib/guidePaths'

const root = resolve(import.meta.dirname, '..')
const read = (path: string) => readFileSync(resolve(root, path), 'utf8')
const routes: any[] = JSON.parse(read('vercel.json')).routes
const matches = (route: any, path: string, host: string) => {
  const ruleMatches = (rule: any) => rule.type !== 'host' || new RegExp(rule.value).test(host)
  return Boolean(route.src && new RegExp(`^(?:${route.src})`).test(path)
    && (!route.has || route.has.every(ruleMatches))
    && (!route.missing || route.missing.every((rule: any) => !ruleMatches(rule))))
}
const docFor = (slug: string, noIndex?: boolean) => ({
  slug, title: `Title ${slug}`, subtitle: `Excerpt ${slug}`, hero: `https://cdn.sanity.io/${slug}.jpg`,
  noIndex, canonicalPath: `/guides/${slug}`,
} as ArticleDoc)
const validSlugs = ['how-to-buy-an-engagement-ring', 'engagement-ring-trends-2027', 'new-published-guide', 'guide-42', 'a']

describe('production-wide published guide indexing', () => {
  it.each(validSlugs)('indexes canonical published guide %s regardless of an old CMS noIndex value', (slug) => {
    for (const flag of [true, false, undefined]) {
      const doc = docFor(slug, flag)
      const canonical = `https://ringsociety.com/guides/${slug}`
      expect(isArticleIndexable(doc)).toBe(true)
      expect(articleMetadata(doc)).toMatchObject({ title: doc.title, description: doc.subtitle, image: doc.hero, canonical, noIndex: false })
      expect(articleStructuredData(doc)).toMatchObject({ headline: doc.title, description: doc.subtitle, image: doc.hero, mainEntityOfPage: canonical })
      expect(isArticleIndexable({ ...doc, canonicalPath: undefined })).toBe(true)
      for (const host of ['preview.vercel.app', 'www.ringsociety.com', 'ringsocietyXcom', 'notringsociety.com']) {
        expect(isArticleIndexable(doc, host)).toBe(false)
        expect(articleMetadata(doc, host).noIndex).toBe(true)
      }
    }
  })

  it.each(['', '-start', 'end-', 'two--hyphens', 'Uppercase', '../admin', 'hello/world', 'a b', ...LEGACY_TRENDS_SLUGS])
    ('does not index malformed or legacy slug %s', (slug) => {
      expect(isArticleIndexable(docFor(slug, false))).toBe(false)
    })

  it('rejects canonical overrides that do not match the exact guide path', () => {
    const doc = docFor('new-published-guide', false)
    for (const canonicalPath of ['', '/guides/another-guide', '/guides/new-published-guide/', 'https://ringsociety.com/guides/new-published-guide', '//evil.test/path']) {
      expect(isArticleIndexable({ ...doc, canonicalPath })).toBe(false)
      expect(articleMetadata({ ...doc, canonicalPath }).noIndex).toBe(true)
    }
  })

  it.each(validSlugs)('routes canonical %s to the published renderer and redirects aliases', (slug) => {
    const path = `/guides/${slug}`
    const routeIndex = routes.findIndex((route) => route.dest === '/api/render-guide')
    expect(routeIndex).toBeGreaterThanOrEqual(0)
    const route = routes[routeIndex]
    expect(route.status).toBeUndefined()
    expect(route.headers?.['X-Robots-Tag']).toBeUndefined()
    expect(matchRoutesBeforeFilesystem(path, 'ringsociety.com')).toBe(route)
    expect(matches(route, path, 'preview.vercel.app')).toBe(true)
    expect(matches(route, `${path}/nested`, 'ringsociety.com')).toBe(false)
    for (const alias of [`${path}/`, `${path}/index`, `${path}/index/`, `${path}/index.html`, `${path}/index.html/`]) {
      const redirect = matchRoutesBeforeFilesystem(alias, 'ringsociety.com')
      expect(redirect?.status).toBe(308)
      expect(redirect?.headers?.Location).toBe('https://ringsociety.com/guides/$1')
    }
    const artifact = matchRoutesBeforeFilesystem(`/approved-articles/${slug}.html`, 'ringsociety.com')
    expect(artifact?.status).toBe(308)
    expect(artifact?.headers?.Location).toBe('https://ringsociety.com/guides/$1')
  })

  it('keeps noncanonical hosts noindex before any page or redirect route', () => {
    const guard = routes[0]
    expect(guard.continue).toBe(true)
    expect(guard.headers['X-Robots-Tag']).toBe('noindex, nofollow')
    for (const path of ['/', '/guides/new-published-guide', '/guides/new-published-guide/', '/privacy-policy', '/sitemap.xml']) {
      expect(matches(guard, path, 'ringsociety.com')).toBe(false)
      for (const host of ['preview.vercel.app', 'www.ringsociety.com', 'ringsocietyXcom', 'notringsociety.com']) {
        expect(matches(guard, path, host)).toBe(true)
      }
    }
    const productionRobots = routes.find((route) => route.dest === '/robots-production.txt')
    expect(matches(productionRobots, '/robots.txt', 'ringsociety.com')).toBe(true)
    for (const host of ['preview.vercel.app', 'www.ringsociety.com', 'ringsocietyXcom']) expect(matches(productionRobots, '/robots.txt', host)).toBe(false)
  })

  it('emits crawlable robots files so crawlers can see preview noindex headers', async () => {
    const config = await resolveConfig({ root, configFile: resolve(root, 'vite.config.ts') }, 'build', 'production')
    const hook = config.plugins.find((plugin) => plugin.name === 'figma-site-configuration')?.generateBundle
    const generate = typeof hook === 'function' ? hook : hook?.handler
    expect(generate).toBeTypeOf('function')
    const emitted = new Map<string, string>()
    await generate!.call({ emitFile: (asset: { fileName: string, source: string }) => emitted.set(asset.fileName, asset.source) } as any, {} as any, {} as any, false)
    expect(emitted.get('robots.txt')).toBe('User-agent: *\nAllow: /\n')
    expect(emitted.get('robots-production.txt')).toBe('User-agent: *\nAllow: /\nSitemap: https://ringsociety.com/sitemap.xml\n')
    expect(JSON.parse(read('.figma/make/site.json')).robots.index).toBe(true)
    expect(routes.find((route) => matches(route, '/sitemap.xml', 'ringsociety.com'))?.dest).toBe('/api/sitemap')
  })

  it('uses an indexable SPA baseline while leaving article metadata host-aware', () => {
    expect(SITE_ROBOTS_BASELINE).toBe('index, follow')
    expect(read('src/pages/Article.tsx')).toContain("metadata.noIndex ? 'noindex, follow' : 'index, follow'")
    expect(read('src/main.tsx')).toContain('bootstrapApprovedArticleSnapshot()')
  })
})

function matchRoutesBeforeFilesystem(path: string, host: string) {
  return routes.find((route) => !route.handle && !route.continue && matches(route, path, host))
}

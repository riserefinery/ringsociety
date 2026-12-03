import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveConfig } from 'vite'
import { APPROVED_ARTICLE_PATHS, APPROVED_ARTICLE_SLUGS, articleMetadata, articleStructuredData, isArticleIndexable, SITE_ROBOTS_BASELINE } from '../src/lib/articleSeo'
import type { ArticleDoc } from '../src/lib/content'
import { approvedSlugs } from '../scripts/prerender-approved-article.mjs'

const root = resolve(import.meta.dirname, '..')
const read = (relativePath: string) => readFileSync(resolve(root, relativePath), 'utf8')
const expected = [
  'how-to-buy-an-engagement-ring', 'engagement-ring-settings-and-styles', 'how-to-choose-a-jeweler',
  'engagement-rings-with-hidden-halos', 'natural-vs-lab-grown-diamonds',
  'which-diamond-shape-looks-biggest', 'ultimate-guide-to-diamond-clarity',
  'big-box-vs-local-vs-online-jewelers', 'how-to-find-her-ring-size', 'what-drives-diamond-pricing',
  '4cs-of-diamonds',
  'engagement-ring-budgets',
  'ideal-diamond-cut', 'engagement-ring-trends-2027',
]
const held = ['unapproved-guide']
const documentFor = (slug: string) => ({
  slug, title: `Title ${slug}`, subtitle: `Excerpt ${slug}`, hero: `https://cdn.sanity.io/${slug}.jpg`, noIndex: false,
  canonicalPath: `/guides/${slug}`,
} as ArticleDoc)
const config = JSON.parse(read('vercel.json'))
const routes: any[] = config.routes
const hostMatches = (route: any, host: string) => !route.has || route.has.every((rule: any) => rule.type !== 'host' || new RegExp(rule.value).test(host))
const match = (route: any, path: string, host: string) => route.src && new RegExp(`^(?:${route.src})`).test(path) && hostMatches(route, host)

describe('fourteen-guide indexing policy', () => {
  it('has exactly the explicitly authorized slugs in every build allowlist', () => {
    expect([...APPROVED_ARTICLE_SLUGS]).toEqual(expected)
    expect(approvedSlugs).toEqual(expected)
    expect(APPROVED_ARTICLE_PATHS).toEqual(expected.map((slug) => `/guides/${slug}`))
    expect(routes.filter((route) => route.headers?.['X-Robots-Tag'] === 'index, follow').map((route) => route.src))
      .toEqual(expected.map((slug) => `/guides/${slug}$`))
  })
  it.each(expected)('allows only the exact canonical %s with an explicit CMS flag', (slug) => {
    const doc = documentFor(slug)
    const canonical = `https://ringsociety.com/guides/${slug}`
    expect(isArticleIndexable(doc)).toBe(true)
    expect(articleMetadata(doc)).toMatchObject({ title: doc.title, description: doc.subtitle, image: doc.hero, canonical, noIndex: false })
    expect(articleStructuredData(doc)).toMatchObject({ headline: doc.title, description: doc.subtitle, image: doc.hero, mainEntityOfPage: canonical })
    expect(isArticleIndexable({ ...doc, noIndex: true })).toBe(false)
    expect(isArticleIndexable({ ...doc, noIndex: undefined })).toBe(false)
    expect(isArticleIndexable({ ...doc, canonicalPath: '/guides/some-other-guide' })).toBe(false)
    expect(isArticleIndexable({ ...doc, canonicalPath: 'https://ringsociety.com/guides/' + slug })).toBe(false)
    expect(isArticleIndexable({ ...doc, canonicalPath: undefined })).toBe(true)
    for (const host of ['ringsociety-web.vercel.app', 'www.ringsociety.com', 'ringsocietyXcom', 'notringsociety.com']) {
      expect(isArticleIndexable(doc, host)).toBe(false)
      expect(articleMetadata(doc, host).noIndex).toBe(true)
    }
  })
  it.each([...held, 'another-guide', '4cs-of-diamonds-extra', '4cs-of-diamond', 'engagement-ring-budgets-extra', 'engagement-ring-budget', 'ideal-diamond-cut-extra', 'engagement-ring-trends-2027-extra'])('protects unapproved %s even if CMS noIndex is false', (slug) => {
    const path = `/guides/${slug}`
    const doc = documentFor(slug)
    expect(isArticleIndexable(doc)).toBe(false)
    expect(articleMetadata(doc).noIndex).toBe(true)
    expect(APPROVED_ARTICLE_SLUGS).not.toContain(slug)
    expect(approvedSlugs).not.toContain(slug)
    expect(APPROVED_ARTICLE_PATHS).not.toContain(path)
    expect(routes.some((route) => route.dest === `/approved-articles/${slug}.html`)).toBe(false)
    for (const host of ['ringsociety.com', 'www.ringsociety.com', 'preview.vercel.app']) {
      for (const candidate of [path, `${path}/`, `${path}/index`, `${path}/index.html`]) {
        expect(routes.some((route) => route.headers?.['X-Robots-Tag'] === 'index, follow' && match(route, candidate, host))).toBe(false)
        expect(routes.some((route) => route.status === 308 && match(route, candidate, host))).toBe(false)
        expect(match(routes.find((route) => route.src === '/guides/(.*)'), candidate, host)).toBe(true)
      }
    }
  })
  it.each(expected)('routes %s ahead of blanket and social locks, and redirects its aliases', (slug) => {
    const path = `/guides/${slug}`
    const routeIndex = routes.findIndex((route) => route.src === `${path}$`)
    const lockIndex = routes.findIndex((route) => route.src === '/guides/(.*)')
    const socialIndex = routes.findIndex((route) => route.dest === '/api/guide-share?slug=$1')
    const route = routes[routeIndex]
    expect(routeIndex).toBeGreaterThanOrEqual(0)
    expect(routeIndex).toBeLessThan(lockIndex)
    expect(routeIndex).toBeLessThan(socialIndex)
    expect(route.headers['X-Robots-Tag']).toBe('index, follow')
    expect(route.continue).not.toBe(true)
    // The canonical route rewrites to an existing generated file with the default 200 status.
    expect(route.status).toBeUndefined()
    expect(route.dest).toBe(`/approved-articles/${slug}.html`)
    expect(match(route, path, 'ringsociety.com')).toBe(true)
    for (const host of ['www.ringsociety.com', 'ringsociety-web.vercel.app', 'ringsocietyXcom', 'notringsociety.com']) {
      expect(match(route, path, host)).toBe(false)
      expect(match(routes[lockIndex], path, host)).toBe(true)
    }
    for (const alias of [`${path}/`, `${path}/index`, `${path}/index/`, `${path}/index.html`, `${path}/index.html/`]) {
      const redirect = routes.find((candidate) => candidate.status === 308 && match(candidate, alias, 'ringsociety.com'))
      expect(redirect?.headers).toEqual({ Location: `https://ringsociety.com${path}`, 'X-Robots-Tag': 'noindex, follow' })
    }
    expect(match(route, `${path}-extra`, 'ringsociety.com')).toBe(false)
  })
  it('retains blanket guide, artifact, API, home, legal and host robots protections', () => {
    const guideLock = routes.find((route) => route.src === '/guides/(.*)')
    expect(guideLock.headers['X-Robots-Tag']).toBe('noindex, follow')
    const alias = routes.find((route) => route.src === '/approved-articles/(.*)')
    expect(alias.headers['X-Robots-Tag']).toBe('noindex, follow')
    expect(routes.find((route) => route.src === '/diamond-card-terms-and-eligibility').headers['X-Robots-Tag']).toBe('noindex, follow')
    expect(routes.find((route) => route.src?.startsWith('/text-us')).headers['X-Robots-Tag']).toBe('noindex, nofollow')
    const robots = routes.find((route) => route.dest === '/robots-production.txt')
    expect(match(robots, '/robots.txt', 'ringsociety.com')).toBe(true)
    expect(match(robots, '/robots.txt', 'ringsocietyXcom')).toBe(false)
    expect(match(robots, '/robots.txt', 'preview.vercel.app')).toBe(false)
    expect(JSON.parse(read('.figma/make/site.json')).robots.index).toBe(false)
    expect(read('vite.config.ts')).toContain('APPROVED_ARTICLE_PATHS.map')
    expect(read('vite.config.ts')).toContain('Disallow: /\\n')
    expect(read('vite.config.ts')).toContain('Allow: /assets/\\n')
    expect(read('docs/article-indexing-rollout.md')).toContain('Do not submit an XML sitemap at this stage.')
    expect(read('api/guide-share.mjs')).toContain("res.setHeader('X-Robots-Tag', 'noindex, follow')")
    expect(read('api/guide-share.mjs')).toContain('shareDocument({ ...meta, noIndex: true })')
  })
  it('emits a blocked default robots file and only the fourteen exact production guide allowances', async () => {
    const config = await resolveConfig({ root, configFile: resolve(root, 'vite.config.ts') }, 'build', 'production')
    const hook = config.plugins.find((plugin) => plugin.name === 'figma-site-configuration')?.generateBundle
    const generate = typeof hook === 'function' ? hook : hook?.handler
    expect(generate).toBeTypeOf('function')
    const emitted = new Map<string, string>()
    await generate!.call({ emitFile: (asset: { fileName: string, source: string }) => emitted.set(asset.fileName, asset.source) } as any, {} as any, {} as any, false)
    expect(emitted.get('robots.txt')).toBe('User-agent: *\nDisallow: /\n')
    expect(emitted.get('robots-production.txt')).toBe('User-agent: *\nDisallow: /\n'
      + expected.map((slug) => `Allow: /guides/${slug}$\n`).join('') + 'Allow: /assets/\n')
    for (const slug of [...held, 'engagement-ring-trends-2026']) expect(emitted.get('robots-production.txt')).not.toContain(`/guides/${slug}`)
  })
  it('keeps CMS defaults fail-closed and restores the site baseline on SPA navigation', () => {
    expect(SITE_ROBOTS_BASELINE).toBe('noindex, nofollow')
    expect(read('studio/schemas/documents.ts')).toContain('initialValue: { noIndex: true }')
    expect(read('src/sanity/mappers.ts')).toContain('noIndex: post.seo?.noIndex !== false')
    expect(read('src/pages/Article.tsx')).toContain("metadata.noIndex ? 'noindex, follow' : 'index, follow'")
    expect(read('src/pages/Article.tsx')).toContain("upsert('meta[name=\"robots\"]', 'name', SITE_ROBOTS_BASELINE)")
    expect(read('src/app/Root.tsx')).toContain("upsert('meta[name=\"robots\"]', 'name', SITE_ROBOTS_BASELINE)")
    expect(read('src/main.tsx')).toContain('bootstrapApprovedArticleSnapshot()')
  })
})

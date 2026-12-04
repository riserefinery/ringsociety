import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LEGACY_TRENDS_SLUGS } from '../src/lib/guidePaths'

const state = vi.hoisted(() => ({
  inventory: [] as unknown,
  popular: [] as unknown,
  inventoryError: null as Error | null,
  popularError: null as Error | null,
  cache: new Map<string, any>(),
  fetch: vi.fn(),
}))
vi.mock('../src/sanity/client', () => ({ sanityClient: { fetch: state.fetch }, isSanityConfigured: true }))
vi.mock('../src/sanity/image', () => ({
  imageUrl: (image: any, width: number) => image?.asset?._ref ? `https://cdn.example/${image.asset._ref}?w=${width}` : undefined,
}))
vi.mock('../src/sanity/queries', () => ({
  seedCmsArticle: (doc: any) => state.cache.set(doc.slug, doc),
  unseedCmsArticle: (slug: string) => state.cache.delete(slug),
  getCachedCmsArticle: (slug: string) => state.cache.get(slug) ?? null,
  getCmsArticle: vi.fn(), prefetchCmsArticle: vi.fn(), getCmsSiteSettings: vi.fn(),
  getCachedCmsSiteSettings: vi.fn(() => null),
}))
import { listIndexablePublishedArticleSlugs, listPublishedArticleSlugs, renderApprovedArticle } from '../src/entry-article-prerender'

function post(slug: string) {
  return {
    _id: `post-${slug}`, slug, title: `Title ${slug}`, excerpt: `Excerpt ${slug}`,
    heroImage: { mainImage: { asset: { _ref: `image-${slug}` } }, alt: `Hero ${slug}` },
    body: [{ _type: 'block', children: [{ text: `Readable body ${slug}` }] }],
    seo: { canonicalPath: `/guides/${slug}` },
  }
}

beforeEach(() => {
  state.inventory = []; state.popular = []; state.inventoryError = null; state.popularError = null
  state.cache.clear(); state.fetch.mockReset()
  state.fetch.mockImplementation(async (query: string, params?: { slug: string }) => {
    if (query.includes('isMostLoved == true')) {
      if (state.popularError) throw state.popularError
      return state.popular
    }
    if (state.inventoryError) throw state.inventoryError
    if (params && Array.isArray(state.inventory)) return state.inventory.filter((item: any) => item?.slug === params.slug)
    return state.inventory
  })
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('guide SSR and sitemap record isolation', () => {
  it('keeps healthy guides when the inventory mixes broken records, nullable references, duplicates and redirect aliases', async () => {
    const healthy = post('healthy-guide')
    const nullable = { ...post('nullable-categories'), categories: [null, { title: 'Diamonds', filterKey: 'diamonds' }, null] }
    const duplicate = post('duplicate-guide')
    state.inventory = [
      null, false, 'not a post', { slug: undefined }, { slug: 42 },
      healthy, nullable,
      duplicate, { ...duplicate, title: null },
      { ...post('bad-id'), _id: { sensitive: 'never logged' } },
      { ...post('blank-id'), _id: ' ' },
      { ...post('bad-title'), title: { text: 'not JSX text' } },
      { ...post('bad-seo'), seo: { title: { text: 'bad' } } },
      { ...post('bad-seo-container'), seo: 'unexpected' },
      { ...post('bad-body'), body: { malformed: true } },
      { ...post('bad-callout'), body: [{ _type: 'callout', text: { unexpected: 'object' } }] },
      { ...post('bad-category'), categories: [{ title: { unexpected: 'object' } }] },
      { ...post('bad-categories-container'), categories: 'unexpected' },
      { ...post('bad-category-reference'), categories: [42] },
      { ...post('bad-focal-point'), heroImage: { ...healthy.heroImage, focalPoint: { unexpected: 'object' } } },
      { ...post('no-hero'), heroImage: {} },
      { ...post('wrong-canonical'), seo: { canonicalPath: '/guides/other' } },
      { ...post('draft'), _id: 'drafts.private' },
      { ...post('version'), _id: 'versions.release.private' },
      ...[...LEGACY_TRENDS_SLUGS, 'go-big-or-shop-small'].map(post),
    ]
    expect(await listIndexablePublishedArticleSlugs()).toEqual(['healthy-guide', 'nullable-categories'])
    expect(await listPublishedArticleSlugs()).toEqual(['healthy-guide', 'nullable-categories'])
    const result = await renderApprovedArticle('nullable-categories')
    expect(result.doc.categories).toEqual(['Diamonds'])
    expect(result.html).toContain('Readable body nullable-categories')
    await expect(renderApprovedArticle('duplicate-guide')).rejects.toThrow(/unavailable or slug mismatch/)
    await expect(renderApprovedArticle('bad-callout')).rejects.toThrow(/malformed article content/)
  })

  it.each([...LEGACY_TRENDS_SLUGS, 'go-big-or-shop-small'])('rejects reserved redirect slug %s before querying', async (slug) => {
    await expect(renderApprovedArticle(slug)).rejects.toThrow(/invalid slug/)
    expect(state.fetch).not.toHaveBeenCalled()
  })

  it('filters individual broken optional popular and selected cards without losing good cards or the host guide', async () => {
    const host = post('host-guide')
    const good = { ...post('good-card'), categories: [null, { title: 'Diamonds', filterKey: 'diamonds' }] }
    const duplicate = post('duplicate-card')
    const invalid = [
      null, 17, { slug: 'no-id' }, { ...post('no-image'), heroImage: {} },
      duplicate, { ...duplicate, title: null },
      { ...post('bad-card-title'), title: { pii: 'not renderable' } },
      { ...post('bad-excerpt'), excerpt: { unexpected: 'object' } },
      { ...post('bad-alt'), heroImage: { ...host.heroImage, alt: { bad: true } } },
      { ...post('bad-category'), categories: [{ title: { bad: true } }] },
      { ...post('bad-reference'), categories: { bad: true } },
      ...[...LEGACY_TRENDS_SLUGS, 'go-big-or-shop-small'].map(post),
    ]
    state.inventory = [{ ...host, relatedPosts: [...invalid, good] }]
    state.popular = [...invalid, good]
    expect(await listIndexablePublishedArticleSlugs()).toEqual(['host-guide'])
    const { doc, html } = await renderApprovedArticle('host-guide')
    expect(doc.related?.map((card) => card.to)).toEqual(['/guides/good-card'])
    expect(doc.popularRelated?.map((card) => card.to)).toEqual(['/guides/good-card'])
    expect(html).toContain('Readable body host-guide')
    expect(html).toContain('Title good-card')
    expect(state.cache.size).toBe(0)
  })

  it('keeps a healthy guide when the optional popular response is malformed or unavailable', async () => {
    state.inventory = [post('healthy-guide')]
    state.popular = { unexpected: true }
    expect((await renderApprovedArticle('healthy-guide')).doc.popularRelated).toEqual([])
    state.popularError = new Error('private provider details')
    expect((await renderApprovedArticle('healthy-guide')).html).toContain('Readable body healthy-guide')
  })

  it('distinguishes successful empty inventories from malformed responses and failed CMS queries', async () => {
    expect(await listIndexablePublishedArticleSlugs()).toEqual([])
    for (const response of [null, undefined, {}, 'broken']) {
      state.inventory = response
      await expect(listIndexablePublishedArticleSlugs()).rejects.toThrow(/invalid published CMS inventory/)
    }
    state.inventoryError = new Error('private provider details')
    await expect(listIndexablePublishedArticleSlugs()).rejects.toThrow('Sitemap refused: published CMS unavailable')
    await expect(renderApprovedArticle('healthy-guide')).rejects.toThrow('published CMS unavailable')
  })

  it('returns 503 and no-store from the actual sitemap handler on inventory failure', async () => {
    // Bind the handler's sole dependency to the real test inventory, without
    // relying on an untracked build cache being present in a clean checkout.
    const apiSource = readFileSync(new URL('../api/sitemap.mjs', import.meta.url), 'utf8')
    const source = apiSource.replace(/^import \{ listIndexablePublishedArticleSlugs \} from [^\n]+\n/,
      'const listIndexablePublishedArticleSlugs = (...args) => globalThis.__testGuideInventory(...args)\n')
    expect(source).not.toBe(apiSource)
    vi.stubGlobal('__testGuideInventory', listIndexablePublishedArticleSlugs)
    const handler = (await import(/* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)).default
    const response = () => ({
      statusCode: 0, headers: {} as Record<string, string>, body: '',
      setHeader(key: string, value: string) { this.headers[key] = value },
      status(code: number) { this.statusCode = code; return this },
      send(body: string) { this.body = body; return this },
    })
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    state.inventoryError = new Error('sensitive provider details')
    const failed = response()
    await handler({ method: 'GET', url: '/sitemap.xml' }, failed)
    expect(failed).toMatchObject({ statusCode: 503, body: 'Sitemap temporarily unavailable', headers: { 'Cache-Control': 'no-store' } })
    expect(log.mock.calls.flat().map(String).join(' ')).not.toContain('sensitive provider details')
    state.inventoryError = null
    state.inventory = [post('healthy-guide'), { ...post('broken'), body: {} }]
    const success = response()
    await handler({ method: 'GET', url: '/sitemap.xml' }, success)
    expect(success.statusCode).toBe(200)
    expect(success.body).toContain('/guides/healthy-guide')
    expect(success.body).not.toContain('/guides/broken')
  })
})

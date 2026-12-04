import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArticleDoc } from '../src/lib/content'
import { APPROVED_ARTICLE_SLUGS, articleMetadata, isArticleIndexable } from '../src/lib/articleSeo'
import { composeApprovedArticleHtml } from '../scripts/prerender-approved-article.mjs'

const state = vi.hoisted(() => ({
  posts: [] as any[], cache: new Map<string, any>(), fetch: vi.fn(), seed: vi.fn(),
}))
vi.mock('../src/sanity/client', () => ({ sanityClient: { fetch: state.fetch }, isSanityConfigured: true }))
vi.mock('../src/sanity/image', () => ({
  imageUrl: (image: any, width: number) => image?.asset?._ref ? `https://cdn.example/${image.asset._ref}?w=${width}` : undefined,
}))
vi.mock('../src/sanity/queries', () => ({
  seedCmsArticle: (doc: any) => { state.seed(doc); state.cache.set(doc.slug, doc) },
  unseedCmsArticle: (slug: string) => { state.cache.delete(slug) },
  getCachedCmsArticle: (slug: string) => state.cache.get(slug) ?? null,
  getCmsArticle: async (slug: string) => state.cache.get(slug) ?? null,
  prefetchCmsArticle: vi.fn(),
  getCmsSiteSettings: vi.fn(),
  getCachedCmsSiteSettings: vi.fn(() => null),
}))
import { listIndexablePublishedArticleSlugs, listPublishedArticleSlugs, renderApprovedArticle } from '../src/entry-article-prerender'
import { bootstrapApprovedArticleSnapshot } from '../src/lib/approvedArticleSnapshot'

const shell = '<html><head><title>Site</title><meta name="robots" content="noindex, nofollow"></head><body><div id="root"></div></body></html>'
const publishedSlugs = [...APPROVED_ARTICLE_SLUGS, 'new-published-guide']
function cmsPost(slug: string) {
  return {
    _id: `post-${slug}`, slug, title: `Published title ${slug}`, excerpt: `Published excerpt ${slug}`,
    heroImage: { mainImage: { asset: { _ref: `hero-${slug}` } }, alt: `Hero ${slug}` },
    intro: [{ _type: 'block', children: [{ text: `Introduction for ${slug}` }] }],
    body: [{ _type: 'block', style: 'h2', children: [{ text: `Section ${slug}` }] },
      { _type: 'block', children: [{ text: `Published body uniquely for ${slug}` }] }],
    seo: { noIndex: false, title: `SEO title ${slug}`, description: `SEO description ${slug}`, canonicalPath: `/guides/${slug}` },
  }
}
function snapshot(slug: string): ArticleDoc {
  return { slug, title: `Title ${slug}`, subtitle: `Excerpt ${slug}`, hero: 'https://cdn.example/hero.jpg', noIndex: false,
    canonicalPath: `/guides/${slug}`, category: 'Guide', readTime: '', categories: [], keywordTags: [],
    intro: [], body: [{ type: 'p', text: `Body ${slug}` }] }
}
function browser(pathname: string, hostname: string, value: unknown) {
  vi.stubGlobal('window', { location: { pathname, hostname } })
  vi.stubGlobal('document', { getElementById: (id: string) => id === 'ring-society-approved-article' ? { textContent: typeof value === 'string' ? value : JSON.stringify(value) } : null })
}
beforeEach(() => {
  state.cache.clear(); state.seed.mockClear(); state.fetch.mockReset(); state.posts = []
  state.fetch.mockImplementation(async (query: string) => query.includes('isMostLoved == true') ? [] : state.posts)
})
afterEach(() => vi.unstubAllGlobals())

describe('published CMS to real article prerender', () => {
  it.each(publishedSlugs)('renders the matched published content and exact metadata for %s', async (slug) => {
    state.posts = [cmsPost(slug)]
    const result = await renderApprovedArticle(slug)
    expect(state.fetch).toHaveBeenCalledWith(expect.stringContaining('slug.current == $slug'), { slug })
    expect(result.doc.slug).toBe(slug)
    expect(result.doc.body).toContainEqual(expect.objectContaining({ text: `Published body uniquely for ${slug}` }))
    expect(result.html).toContain(`Published body uniquely for ${slug}`)
    expect(result.html).toContain(`Published title ${slug}`)
    expect(result.html).not.toContain('Lorem ipsum')
    const html = composeApprovedArticleHtml(shell, result, slug)
    expect(html).toContain(`<title>SEO title ${slug}</title>`)
    expect(html).toContain(`content="SEO description ${slug}"`)
    expect(html).toContain(`href="https://ringsociety.com/guides/${slug}"`)
    expect(JSON.parse(html.match(/id="ring-society-approved-article" type="application\/json">(.*?)<\/script>/)![1])).toEqual(result.doc)
    expect(JSON.parse(html.match(/id="ring-society-article-schema" type="application\/ld\+json">(.*?)<\/script>/)![1]).mainEntityOfPage).toBe(`https://ringsociety.com/guides/${slug}`)
  })
  it.each(['4cs-of-diamonds', 'engagement-ring-budgets', 'new-published-guide'])('indexes published %s despite legacy CMS flags', async (slug) => {
    const post = cmsPost(slug)
    for (const noIndex of [true, false, undefined]) {
      state.posts = [{ ...post, seo: { ...post.seo, noIndex } }]
      const result = await renderApprovedArticle(slug)
      expect(result.meta.noIndex).toBe(false)
      expect(result.meta.canonical).toBe(`https://ringsociety.com/guides/${slug}`)
      expect(composeApprovedArticleHtml(shell, result, slug)).toContain('<meta name="robots" content="index, follow" />')
      expect(state.cache.has(slug)).toBe(false)
    }
  })
  it('uses the retained trends ID only when the published 2027 slug and canonical match', async () => {
    const post = { ...cmsPost('engagement-ring-trends-2027'), _id: 'post-most-popular-trending-ring-styles-2026' }
    state.posts = [{ ...post, slug: 'engagement-ring-trends-2026' }]
    await expect(renderApprovedArticle('engagement-ring-trends-2027')).rejects.toThrow(/slug mismatch/)
    state.posts = [{ ...post, seo: { ...post.seo, canonicalPath: '/guides/engagement-ring-trends-2026' } }]
    await expect(renderApprovedArticle(post.slug)).rejects.toThrow(/canonical path mismatch/)
    state.posts = [{ ...post, seo: { ...post.seo, noIndex: true } }]
    expect((await renderApprovedArticle(post.slug)).meta.noIndex).toBe(false)
    state.posts = [post]
    expect((await renderApprovedArticle(post.slug)).meta.canonical).toBe('https://ringsociety.com/guides/engagement-ring-trends-2027')
  })
  it('renders CMS portable and related-guide links to the new URL in SSR and the hydration snapshot', async () => {
    const post = cmsPost('engagement-ring-settings-and-styles')
    const old = 'https://ringsociety.com/guides/engagement-ring-trends-2026'
    state.posts = [{ ...post,
      body: [...post.body, { _type: 'block', children: [{ text: 'Trends link', marks: ['l'] }], markDefs: [{ _key: 'l', _type: 'link', href: old }] }],
      articleRelatedGuides: [{ title: 'Trends', url: old }],
    }]
    const result = await renderApprovedArticle(post.slug)
    const html = composeApprovedArticleHtml(shell, result, post.slug)
    expect(html).toContain('https://ringsociety.com/guides/engagement-ring-trends-2027')
    expect(html).not.toContain(old)
    expect(result.doc.articleRelatedGuides?.[0].url).toBe('https://ringsociety.com/guides/engagement-ring-trends-2027')
  })
  it.each(APPROVED_ARTICLE_SLUGS.slice(7))('preserves photos, responsive diagrams, mobile table markup and form in %s', async (slug) => {
    const post = cmsPost(slug)
    const cell = (text: string, isHeader = false) => ({
      _type: 'articleTableCell', isHeader,
      content: [{ _type: 'block', children: [{ _type: 'span', text }] }],
    })
    state.posts = [{ ...post, body: [
      ...post.body,
      { _type: 'image', asset: { _ref: 'editorial-photo' }, alt: 'Editorial photo', displayStyle: 'editorial' },
      { _type: 'image', asset: { _ref: 'desktop-graphic' }, mobileImage: { asset: { _ref: 'mobile-graphic' } }, alt: 'Instructional graphic', caption: 'Graphic caption' },
      { _type: 'articleTable', rows: [
        { _type: 'articleTableRow', cells: [cell('Feature', true), cell('Comparison', true)] },
        { _type: 'articleTableRow', cells: [cell('Label', true), cell('Value')] },
      ] },
    ] }]
    const result = await renderApprovedArticle(slug)
    const html = composeApprovedArticleHtml(shell, result, slug)
    expect(html).toContain(`hero-${slug}`)
    expect(html).toContain('alt="Editorial photo"')
    expect(html).toContain('editorial-photo')
    expect(html).toContain('desktop-graphic')
    expect(html).toContain('mobile-graphic')
    expect(html).toContain('Graphic caption')
    expect(html).toContain('role="region"')
    expect(html).toContain('max-md:sticky')
    expect(html).toContain('scope="row"')
    expect(html).toContain('action="/api/lead-capture"')
  })
  it.each(publishedSlugs)('refuses missing, mismatched, unpublished, empty, and malformed CMS data for %s', async (slug) => {
    const post = cmsPost(slug)
    const variants = [
      [], [post, post], [{ ...post, slug: 'another-guide' }], [{ ...post, _id: 'drafts.example' }],
      [{ ...post, _id: 'versions.release.example' }],
      [{ ...post, seo: { ...post.seo, canonicalPath: '/guides/another-guide' } }],
      [{ ...post, seo: { ...post.seo, canonicalPath: 'https://ringsociety.com/guides/' + slug } }],
      [{ ...post, seo: { ...post.seo, canonicalPath: '' } }],
      [{ ...post, seo: { ...post.seo, title: ' ' } }],
      [{ ...post, seo: { ...post.seo, description: '' } }],
      [{ ...post, title: ' ' }], [{ ...post, excerpt: '' }], [{ ...post, heroImage: {} }],
      [{ ...post, body: [] }], [{ ...post, body: [{ _type: 'block', children: [{ text: ' ' }] }] }],
      [{ ...post, body: [{ _type: 'block', style: 'h2', children: [{ text: 'Only a heading' }] }] }],
    ]
    for (const variant of variants) { state.posts = variant; await expect(renderApprovedArticle(slug)).rejects.toThrow() }
  })
  it.each(['../other', 'Uppercase', 'two--hyphens'])('refuses unsafe slug %s before any CMS request', async (slug) => {
    await expect(renderApprovedArticle(slug)).rejects.toThrow(/invalid slug/)
    expect(state.fetch).not.toHaveBeenCalled()
  })
  it('allows an absent CMS canonical override but never normalizes a supplied wrong value', async () => {
    const slug = APPROVED_ARTICLE_SLUGS[0]
    const post = cmsPost(slug)
    state.posts = [{ ...post, seo: { ...post.seo, canonicalPath: undefined } }]
    expect((await renderApprovedArticle(slug)).meta.canonical).toBe(`https://ringsociety.com/guides/${slug}`)
  })

  it('enumerates valid published guides without an allowlist, excluding duplicate and unsafe records', async () => {
    const duplicate = cmsPost('duplicate-guide')
    state.posts = [cmsPost('new-published-guide'), cmsPost('previously-approved-guide'), duplicate, duplicate,
      cmsPost('../bad'), cmsPost('engagement-ring-trends-2026'), cmsPost('go-big-or-shop-small')]
    expect(await listPublishedArticleSlugs()).toEqual(['new-published-guide', 'previously-approved-guide'])
  })

  it('includes only unique, valid, substantive published records in the sitemap inventory', async () => {
    const fresh = cmsPost('new-published-guide')
    const flagged = cmsPost('old-flagged-guide')
    const duplicate = cmsPost('duplicate-guide')
    state.posts = [fresh, { ...flagged, seo: { ...flagged.seo, noIndex: true } }, duplicate, duplicate,
      { ...cmsPost('draft-guide'), _id: 'drafts.secret' },
      { ...cmsPost('version-guide'), _id: 'versions.release.secret' },
      { ...cmsPost('empty-guide'), body: [] },
      { ...cmsPost('bad-canonical'), seo: { canonicalPath: '/guides/other' } },
      cmsPost('engagement-ring-trends-2026'), cmsPost('bad--slug')]
    expect(await listIndexablePublishedArticleSlugs()).toEqual(['new-published-guide', 'old-flagged-guide'])
  })
})

describe('first browser render snapshot', () => {
  it.each(['ringsociety.com', 'preview.vercel.app', 'www.ringsociety.com'])('does not seed a legacy redirect snapshot on %s', (host) => {
    browser('/guides/engagement-ring-trends-2026', host, snapshot('engagement-ring-trends-2026'))
    bootstrapApprovedArticleSnapshot()
    expect(state.seed).not.toHaveBeenCalled()
  })
  it.each(publishedSlugs)('seeds matching published route snapshots on production and preview hosts for %s', (slug) => {
    const doc = snapshot(slug)
    for (const host of ['ringsociety.com', 'preview.vercel.app', 'branch-team.vercel.app', 'www.ringsociety.com', 'localhost']) {
      state.seed.mockClear(); state.cache.clear()
      browser(`/guides/${slug}`, host, doc)
      bootstrapApprovedArticleSnapshot()
      expect(state.seed).toHaveBeenCalledTimes(1)
      expect(state.seed).toHaveBeenCalledWith(doc)
      expect(state.cache.get(slug)).toEqual(doc)
      expect(isArticleIndexable(doc, host)).toBe(host === 'ringsociety.com')
      expect(articleMetadata(doc, host)).toMatchObject({
        canonical: `https://ringsociety.com/guides/${slug}`, noIndex: host !== 'ringsociety.com',
      })
    }
  })
  it.each(publishedSlugs)('does not seed an alias, mismatched route, or invalid snapshot for %s', (slug) => {
    const doc = snapshot(slug)
    const other = APPROVED_ARTICLE_SLUGS.find((s) => s !== slug)!
    for (const host of ['ringsociety.com', 'preview.vercel.app']) {
      for (const [path, value] of [
        [`/guides/${slug}/`, doc], [`/guides/${slug}/index.html`, doc], [`/approved-articles/${slug}.html`, doc],
        [`/guides/${other}`, doc], ['/guides/unapproved', doc],
        [`/guides/${slug}`, { ...doc, canonicalPath: `/guides/${other}` }],
        [`/guides/${slug}`, { ...doc, canonicalPath: `/guides/${slug}/` }],
        [`/guides/${slug}`, { ...doc, canonicalPath: `https://ringsociety.com/guides/${slug}` }],
        [`/guides/${slug}`, { ...doc, canonicalPath: '' }],
        [`/guides/${slug}`, { ...doc, body: [] }],
        [`/guides/${slug}`, { ...doc, subtitle: ' ' }],
        [`/guides/${slug}`, '{bad json'],
      ] as [string, unknown][]) {
        browser(path, host, value); bootstrapApprovedArticleSnapshot()
        expect(state.seed).not.toHaveBeenCalled()
        expect(state.cache.size).toBe(0)
      }
    }
  })
  it.each(['ringsociety.com', 'preview.vercel.app'])('refuses malformed data without poisoning the cache on %s', (host) => {
    const slug = 'new-published-guide'
    const doc = snapshot(slug)
    const invalid: unknown[] = [
      null, false, 42, [], {},
      { ...doc, slug: ['new-published-guide'] },
      { ...doc, title: null }, { ...doc, hero: {} }, { ...doc, category: {} },
      { ...doc, categories: [null] }, { ...doc, keywordTags: 'diamonds' },
      { ...doc, intro: [null] }, { ...doc, intro: [{ type: 'p', text: 42 }] },
      { ...doc, body: [{ type: 'h2', text: 'Heading', toc: 'heading' }] },
      { ...doc, body: [{ type: 'p', text: 'Valid' }, null] },
      { ...doc, body: [{ type: 'p', text: 'Valid', inline: [null] }] },
      { ...doc, body: [{ type: 'p', text: 'Valid' }, { type: 'h2', text: 'Missing toc' }] },
      { ...doc, body: [{ type: 'list', ordered: false, items: [{ text: 'Valid' }, null] }] },
      { ...doc, body: [{ type: 'p', text: 'Valid' }, { type: 'table', rows: [{ cells: [{ isHeader: true, paragraphs: null }] }] }] },
      { ...doc, sources: [null] }, { ...doc, articleRelatedGuides: [{}] },
      { ...doc, related: [{}] }, { ...doc, popularRelated: 'bad' },
      { ...doc, cta: {} }, { ...doc, heroImage: { focalPoint: {} } },
      { ...doc, shareTitle: ' ' }, { ...doc, shareDescription: '' }, { ...doc, shareImage: '  ' },
    ]
    for (const value of invalid) {
      browser(`/guides/${slug}`, host, value); bootstrapApprovedArticleSnapshot()
      expect(state.seed).not.toHaveBeenCalled()
      expect(state.cache.size).toBe(0)
    }
    vi.stubGlobal('document', { getElementById: () => null })
    bootstrapApprovedArticleSnapshot()
    expect(state.seed).not.toHaveBeenCalled()
  })
  it.each([undefined, null])('accepts an absent or null canonical override on a preview host (%s)', (canonicalPath) => {
    const doc = { ...snapshot('new-published-guide'), canonicalPath }
    browser('/guides/new-published-guide', 'preview.vercel.app', doc)
    bootstrapApprovedArticleSnapshot()
    expect(state.seed).toHaveBeenCalledOnce()
  })
  it.each(['/guides/New-guide', '/guides/two--hyphens', '/guides/new%2Dguide', '/guides/../admin', '/guides/new-guide/'])
    ('rejects malformed or noncanonical request pathname %s before looking up a snapshot', (path) => {
      const lookup = vi.fn()
      vi.stubGlobal('window', { location: { pathname: path, hostname: 'preview.vercel.app' } })
      vi.stubGlobal('document', { getElementById: lookup })
      bootstrapApprovedArticleSnapshot()
      expect(lookup).not.toHaveBeenCalled()
      expect(state.seed).not.toHaveBeenCalled()
    })
  it('accepts valid rich blocks and nullable optional CMS image fields', () => {
    const slug = 'new-published-guide'
    const doc = { ...snapshot(slug),
      heroImage: { mainImage: { asset: { _ref: 'hero' } }, mobileImage: null, focalPoint: null },
      intro: [{ type: 'p', text: 'Intro', inline: [{ text: 'Intro', strong: true, href: '/guides/other' }] }],
      body: [
        { type: 'h2', text: 'Heading', toc: 'Heading' }, { type: 'h3', text: 'Subheading' },
        { type: 'h4', text: 'Smaller heading' }, { type: 'blockquote', text: 'Quote' },
        { type: 'p', text: 'Paragraph', muted: true }, { type: 'note', label: 'Note', text: 'Advice' },
        { type: 'list', ordered: true, items: [{ text: 'Item', inline: [{ text: 'Item', code: true }] }] },
        { type: 'deflist', items: [{ term: 'Term', def: 'Definition' }] },
        { type: 'image', src: 'https://cdn.example/image.jpg', alt: '', mobileSrc: null, caption: null, note: null },
        { type: 'table', rows: [{ cells: [{ isHeader: true, colSpan: 2, rowSpan: 1, paragraphs: [{ text: 'Cell', inline: [{ text: 'Cell' }] }] }] }] },
      ],
    }
    browser(`/guides/${slug}`, 'preview.vercel.app', doc)
    bootstrapApprovedArticleSnapshot()
    expect(state.seed).toHaveBeenCalledExactlyOnceWith(doc)
  })
  it('seeds the exact published SSR snapshot on a preview host, including rich content', async () => {
    const post = cmsPost('new-published-guide')
    state.posts = [{ ...post, body: [
      ...post.body,
      { _type: 'block', listItem: 'bullet', children: [{ text: 'A list item' }] },
      { _type: 'image', asset: { _ref: 'body-image' }, alt: 'Body image' },
      { _type: 'articleTable', rows: [{ cells: [{ isHeader: true, content: [{ _type: 'block', children: [{ text: 'Table text' }] }] }] }] },
    ] }]
    const result = await renderApprovedArticle(post.slug)
    const html = composeApprovedArticleHtml(shell, result, post.slug)
    const serialized = html.match(/id="ring-society-approved-article" type="application\/json">(.*?)<\/script>/)![1]
    state.seed.mockClear(); state.cache.clear()
    browser(`/guides/${post.slug}`, 'preview.vercel.app', serialized)
    bootstrapApprovedArticleSnapshot()
    expect(state.seed).toHaveBeenCalledOnce()
    expect(state.cache.get(post.slug)).toEqual(result.doc)
    expect(articleMetadata(result.doc, 'preview.vercel.app').noIndex).toBe(true)
    expect(articleMetadata(result.doc, 'ringsociety.com').noIndex).toBe(false)
  })
  it.each(['ringsociety.com', 'preview.vercel.app'])('seeds an otherwise valid published snapshot despite a stale CMS noindex flag on %s', (host) => {
    const doc = { ...snapshot('new-published-guide'), noIndex: true }
    browser('/guides/new-published-guide', host, doc)
    bootstrapApprovedArticleSnapshot()
    expect(state.seed).toHaveBeenCalledWith(doc)
  })
})

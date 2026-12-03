import { describe, expect, it, vi } from 'vitest'
vi.mock('../src/sanity/image', () => ({ imageUrl: (image: any) => image?.asset?._ref ? 'https://cdn.example/image.jpg' : undefined }))
import { canonicalGuideLink, canonicalGuideSlug, LEGACY_TRENDS_SLUGS } from '../src/lib/guidePaths'
import { mergePublishedArticleCards } from '../src/lib/content'
import { toArticleDoc, toCmsCard, toTopGuideRows } from '../src/sanity/mappers'

const old = '/guides/engagement-ring-trends-2026'
const next = '/guides/engagement-ring-trends-2027'
const block = (href: string) => ({ _type: 'block', children: [{ _type: 'span', text: 'Read guide', marks: ['link'] }], markDefs: [{ _key: 'link', _type: 'link', href }] })

describe('legacy links from CMS and site fallbacks', () => {
  it.each(LEGACY_TRENDS_SLUGS)('normalizes only exact legacy %s links on site-owned hosts', (slug) => {
    const path = `/guides/${slug}`
    for (const suffix of ['', '/', '/index', '/index/', '/index.html', '/index.html/']) {
      expect(canonicalGuideLink(`${path}${suffix}?ref=menu#look`)).toBe(`${next}?ref=menu#look`)
      expect(canonicalGuideLink(`https://www.ringsociety.com${path}${suffix}?x=1#part`)).toBe(`https://ringsociety.com${next}?x=1#part`)
    }
    expect(canonicalGuideLink(`//ringsociety.com${path}`)).toBe(`https://ringsociety.com${next}`)
    expect(canonicalGuideSlug(slug)).toBe('engagement-ring-trends-2027')
    for (const other of [`${path}-extra`, `${path}/more`, `https://example.org${path}`, `https://ringsociety.com.evil.test${path}`, `//example.org${path}`, `mailto:test@example.org`]) {
      expect(canonicalGuideLink(other)).toBe(other)
    }
  })
  it('normalizes cards, top-guide links, sidebar, portable body, table and related-guide links without changing source citations', () => {
    const image = { asset: { _ref: 'test' } }
    const trends = { slug: 'engagement-ring-trends-2026', title: 'Trends', excerpt: 'Excerpt', heroImage: { mainImage: image } } as any
    const card = toCmsCard(trends)
    expect(card.to).toBe(next)
    expect(mergePublishedArticleCards([card]).filter((entry) => entry.to === next)).toHaveLength(1)
    expect(toTopGuideRows([{ post: trends }] as any)[0].slug).toBe('engagement-ring-trends-2027')
    const post = {
      slug: 'engagement-ring-settings-and-styles', title: 'Settings', excerpt: 'Excerpt', heroImage: { mainImage: image },
      intro: [block(`${old}#intro`)],
      body: [block(`https://ringsociety.com${old}`), { _type: 'articleTable', rows: [{ cells: [{ content: [block(`${old}/index.html?table=1`)] }] }] }],
      sidebarCta: { title: 'CTA', label: 'Read', image: { mainImage: image }, to: old },
      articleRelatedGuides: [{ title: 'Trends', url: `https://ringsociety.com${old}` }],
      sources: [{ citation: 'External source', url: `https://example.org${old}` }],
    } as any
    const doc = toArticleDoc(post)!
    expect((doc.intro[0] as any).inline[0].href).toBe(`${next}#intro`)
    expect((doc.body[0] as any).inline[0].href).toBe(`https://ringsociety.com${next}`)
    expect((doc.body[1] as any).rows[0].cells[0].paragraphs[0].inline[0].href).toBe(`${next}?table=1`)
    expect(doc.cta?.to).toBe(next)
    expect(doc.articleRelatedGuides?.[0].url).toBe(`https://ringsociety.com${next}`)
    expect(doc.sources?.[0].url).toBe(`https://example.org${old}`)
  })
})

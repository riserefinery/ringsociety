import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { composeCorePageHtml, corePages } from '../scripts/prerender-core-pages.mjs'
import { approvedSlugs, composeApprovedArticleHtml } from '../scripts/prerender-approved-article.mjs'

const root = resolve(import.meta.dirname, '..')
const read = (file: string) => readFileSync(resolve(root, file), 'utf8')
const pixelId = '1068016529031448'
const bootstrapUrl = 'https://connect.facebook.net/en_US/fbevents.js'
const fallbackUrl = `https://www.facebook.com/tr?id=${pixelId}&ev=PageView&noscript=1`
const customerShells = [
  'index.html',
  'client/index.html',
  'public/404.html',
  'public/text-us-949-630-3642.html',
  'public/text-us-949-630-3642/index.html',
]

function assertPixel(html: string) {
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? ''
  const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? ''
  expect(html.match(/<head\b/gi)).toHaveLength(1)
  expect(html.match(/<body\b/gi)).toHaveLength(1)
  expect(html.split(bootstrapUrl)).toHaveLength(2)
  const scripts = [...head.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter((match) => match[2].includes(bootstrapUrl))
  expect(scripts).toHaveLength(1)
  expect(scripts[0][1]).not.toMatch(/\b(?:src|type)\s*=/i)
  const script = scripts[0][2]
  expect(script).toContain(`fbq('init', '${pixelId}');`)
  expect(script).toContain("fbq('track', 'PageView');")
  expect(html.match(/fbq\('init',/g)).toHaveLength(1)
  expect(html.match(/fbq\('track',/g)).toHaveLength(1)
  expect(html).not.toMatch(/fbq\('(?:trackCustom|trackSingle|trackSingleCustom)',/)
  expect(head).not.toMatch(/<img\b/i)
  expect(body).not.toContain(bootstrapUrl)
  const fallback = [...body.matchAll(/<noscript\b[^>]*>([\s\S]*?)<\/noscript>/gi)]
    .filter((match) => match[1].includes('www.facebook.com/tr'))
  expect(fallback).toHaveLength(1)
  const image = fallback[0][1]
  expect(image).toContain('height="1"')
  expect(image).toContain('width="1"')
  expect(image).toContain('style="display:none"')
  expect(image.replaceAll('&amp;', '&')).toContain(`src="${fallbackUrl}"`)
  expect(html.match(/www\.facebook\.com\/tr/g)).toHaveLength(1)
  return script
}

function articleResult(slug: string) {
  const doc = {
    slug, title: `Guide ${slug}`, subtitle: `Excerpt ${slug}`, hero: 'https://cdn.example/hero.jpg',
    canonicalPath: `/guides/${slug}`, intro: [], body: [{ type: 'p', text: `Published body ${slug}` }],
  }
  const meta = {
    title: doc.title, description: doc.subtitle, canonical: `https://ringsociety.com/guides/${slug}`,
    image: doc.hero, imageAlt: doc.title, noIndex: false,
  }
  const structuredData = {
    '@context': 'https://schema.org', '@type': 'Article', headline: meta.title, description: meta.description,
    image: meta.image, mainEntityOfPage: meta.canonical, author: { '@type': 'Organization', name: 'Ring Society' },
    publisher: { '@type': 'Organization', name: 'Ring Society', url: 'https://ringsociety.com/' },
  }
  return { doc, meta, structuredData, html: `<main><h1>${doc.title}</h1><p>Published content</p></main><footer>Footer</footer>` }
}

describe('sitewide Meta Pixel', () => {
  it.each(customerShells)('keeps one executable bootstrap in the head and one fallback in the body: %s', (file) => {
    const script = assertPixel(read(file))
    const inserted: Array<{ async?: boolean; src?: string }> = []
    const anchor = { parentNode: { insertBefore: (tag: { async?: boolean; src?: string }, before: unknown) => {
      expect(before).toBe(anchor)
      inserted.push(tag)
    } } }
    const context: Record<string, any> = {
      document: {
        createElement: (tag: string) => { expect(tag).toBe('script'); return {} },
        getElementsByTagName: (tag: string) => { expect(tag).toBe('script'); return [anchor] },
      },
    }
    context.window = context
    // Exercise the exact inline code without loading Meta or sending real events.
    runInNewContext(script, context)
    expect(inserted).toEqual([{ async: true, src: bootstrapUrl }])
    expect(context.fbq).toBe(context._fbq)
    expect(context.fbq.loaded).toBe(true)
    expect(context.fbq.version).toBe('2.0')
    expect(Array.from(context.fbq.queue, (args: ArrayLike<string>) => Array.from(args)))
      .toEqual([['init', pixelId], ['track', 'PageView']])
  })

  it.each(Object.keys(corePages))('preserves the pixel through core-page composition: %s', (route) => {
    const result = {
      html: '<main><h1>Core page</h1></main><footer>Footer</footer>',
      meta: { path: route, canonical: `https://ringsociety.com${route}`, title: 'Core page', description: 'Core description', image: 'https://cdn.example/hero.jpg', imageAlt: 'Ring' },
      snapshot: { cards: [], pages: {} },
    }
    const html = composeCorePageHtml(read('index.html'), result, route)
    assertPixel(html)
    expect(html).toContain(`<link rel="canonical" href="https://ringsociety.com${route}" />`)
    expect(html).toContain('data-core-page-prerender')
  })

  it.each([...approvedSlugs, 'new-published-guide'])('preserves the pixel through published-guide composition: %s', (slug) => {
    const html = composeApprovedArticleHtml(read('index.html'), articleResult(slug), slug)
    assertPixel(html)
    expect(html).toContain(`<link rel="canonical" href="https://ringsociety.com/guides/${slug}" />`)
    expect(html).toContain('data-approved-article-prerender')
  })

  it('retains the shared production shell for both renderers and identical SMS launcher pages', () => {
    const build = read('scripts/build-approved-article.mjs')
    expect(JSON.parse(read('package.json')).scripts.build).toBe('node scripts/build-approved-article.mjs')
    expect(build).toContain("const shell = await readFile(path.join(root, 'dist', 'index.html'), 'utf8')")
    expect(build).toContain('await prerenderApprovedArticle(shell)')
    expect(build).toContain('await prerenderCorePages(shell, coreEntry, snapshotDir)')
    expect(read('api/render-guide.mjs')).toContain("import { shell } from '../.cache/article-prerender/site-shell.mjs'")
    expect(read('public/text-us-949-630-3642.html')).toBe(read('public/text-us-949-630-3642/index.html'))
  })
})

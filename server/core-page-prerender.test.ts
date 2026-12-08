import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { composeCorePageHtml, corePages, prerenderCorePages, serializePublicSnapshot } from '../scripts/prerender-core-pages.mjs'

vi.stubEnv('VITE_SANITY_PROJECT_ID', 'p1o8iwkt')
vi.stubEnv('VITE_SANITY_DATASET', 'production')
let entry: typeof import('../src/entry-core-page-prerender')

const image = { mainImage: { asset: { _ref: 'image-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-1200x800-jpg' } }, alt: 'A ring' }
const posts = [
  { _id: 'post-hero', slug: 'how-to-buy-an-engagement-ring', title: 'Published hero title', excerpt: 'Published hero excerpt', heroImage: image },
  { _id: 'post-jeweler', slug: 'how-to-choose-a-jeweler', title: 'Published jeweler title', excerpt: 'Published jeweler excerpt', heroImage: image },
  { _id: 'post-big-box', slug: 'big-box-vs-local-vs-online-jewelers', title: 'Published big box title', excerpt: 'Published big box excerpt', heroImage: image },
]
const cms = (overrides: Record<string, unknown> = {}) => async (query: string) => {
  if (query.includes('_type == "post"')) return overrides.posts ?? posts
  if (query.includes('_type == "blogLanding"')) return overrides.blog ?? { _id: 'blog', headline: 'Published resources heading', introduction: 'Published resources intro' }
  if (query.includes('_type == "missionPage"')) return overrides.mission ?? { _id: 'mission', headline: 'Published mission heading', introduction: 'Published mission intro' }
  if (query.includes('_type == "contactPage"')) return overrides.contact ?? { _id: 'contact', headline: 'Published contact heading', introduction: 'Published contact intro', supportEmail: 'help@example.org' }
  if (query.includes('_type == "topGuidesLanding"')) return overrides.top ?? { _id: 'top', headline: 'Published guides heading', selectedPosts: [{ _key: 'one', postId: 'post-jeweler', post: posts[1] }] }
  if (query.includes('_type == "siteSettings"')) return overrides.settings ?? { _id: 'settings', helloBarText: 'Published hello bar', secret: 'must not leak' }
  throw new Error(`Unexpected query: ${query}`)
}
const shell = '<!doctype html><html><head><title>Old</title><meta name="description" content="old"><meta name="robots" content="noindex, nofollow"><meta name="robots" content="noindex"><meta property="og:title" content="old"><link rel="canonical" href="https://old.example/"><script type="module" src="/assets/app.js"></script><link rel="stylesheet" href="/assets/app.css"></head><body><div id="root"></div></body></html>'

beforeAll(async () => { entry = await import('../src/entry-core-page-prerender') })
afterAll(() => vi.unstubAllEnvs())

describe('public core page prerender', () => {
  it('loads a projected public snapshot and renders actual CMS data through the real components', async () => {
    const snapshot = await entry.loadCorePageSnapshot(cms())
    expect(JSON.stringify(snapshot)).not.toContain('must not leak')
    const home = entry.renderCorePage('/', snapshot).html
    expect(home).toContain('Published hero title')
    expect(home).toContain('Published hero excerpt')
    expect(home).toContain('Published big box title')
    expect(home).toContain('Published big box excerpt')
    expect(home).toContain('Published jeweler title') // including the shared footer
    expect(home).toContain('Published hello bar')
    const top = entry.renderCorePage('/top-guides', snapshot).html
    expect(top).toContain('Published guides heading')
    expect(top).toContain('Published jeweler title')
    expect(top).toContain('Published jeweler excerpt')
    expect(top).not.toContain('aria-busy="true"')
    const resources = entry.renderCorePage('/all-resources', snapshot).html
    expect(resources).toContain('Published resources heading')
    expect(resources).toContain('Published jeweler title')
    expect(entry.renderCorePage('/our-mission', snapshot).html).toContain('Published mission heading')
    const contact = entry.renderCorePage('/contact', snapshot).html
    expect(contact).toContain('Published contact heading')
    expect(contact).toContain('help@example.org')
    expect(contact).toContain('<form')
    expect(entry.renderCorePage('/privacy-policy', snapshot).html).toContain('Privacy Policy')
    expect(entry.renderCorePage('/diamond-card-terms-and-eligibility', snapshot).html).toContain('Diamond Card Terms &amp; Eligibility')
    expect(() => entry.renderCorePage('/not-public', snapshot)).toThrow('unsupported route')
  })

  it.each([
    { name: 'CMS', posts, title: 'Published big box title' },
    { name: 'fallback', posts: posts.filter((post) => post._id !== 'post-big-box'), title: 'Go Big or Shop Small?' },
  ])('links the homepage big-box feature directly to its canonical guide ($name)', async ({ posts: cmsPosts, title }) => {
    const snapshot = await entry.loadCorePageSnapshot(cms({ posts: cmsPosts }))
    const home = entry.renderCorePage('/', snapshot).html
    const titleIndex = home.indexOf(title)
    expect(titleIndex).toBeGreaterThan(-1)
    const sectionStart = home.lastIndexOf('<section', titleIndex)
    const sectionEnd = home.indexOf('</section>', titleIndex)
    expect(sectionStart).toBeGreaterThan(-1)
    expect(sectionEnd).toBeGreaterThan(titleIndex)
    const featureSection = home.slice(sectionStart, sectionEnd)
    expect(featureSection.match(/href="\/guides\/big-box-vs-local-vs-online-jewelers"/g) ?? []).toHaveLength(3)
    expect(featureSection).not.toContain('href="/guides/go-big-or-shop-small"')
  })

  it('isolates overlapping request snapshots from one another and the browser cache', async () => {
    const { seedCorePageSnapshot, getCachedCmsArticleCards } = await import('../src/sanity/queries')
    const browserSnapshot = await entry.loadCorePageSnapshot(cms())
    seedCorePageSnapshot(browserSnapshot)
    const request = async (headline: string) => {
      const snapshot = await entry.loadCorePageSnapshot(cms({ contact: { _id: 'contact', headline } }))
      await Promise.resolve()
      return entry.renderCorePage('/contact', snapshot).html
    }
    try {
      const [first, second] = await Promise.all([request('Request Alpha Heading'), request('Request Beta Heading')])
      expect(first).toContain('Request Alpha Heading')
      expect(first).not.toContain('Request Beta Heading')
      expect(second).toContain('Request Beta Heading')
      expect(second).not.toContain('Request Alpha Heading')
      expect(getCachedCmsArticleCards()).toBe(browserSnapshot.cards)
    } finally {
      seedCorePageSnapshot(null)
    }
  })

  it('refuses drafts, unresolved selected posts, invalid cards, duplicate slugs, and CMS errors', async () => {
    await expect(entry.loadCorePageSnapshot(cms({ posts: [{ ...posts[0], _id: 'drafts.post-hero' }] }))).rejects.toThrow('non-published')
    await expect(entry.loadCorePageSnapshot(cms({ posts: [{ ...posts[0], _id: 'versions.release.post' }] }))).rejects.toThrow('non-published')
    await expect(entry.loadCorePageSnapshot(cms({ posts: [{ ...posts[0], excerpt: '' }] }))).rejects.toThrow('missing slug')
    await expect(entry.loadCorePageSnapshot(cms({ posts: [posts[0], { ...posts[0], _id: 'other' }] }))).rejects.toThrow('duplicate')
    await expect(entry.loadCorePageSnapshot(cms({ top: { _id: 'top', selectedPosts: [{ _key: 'one', postId: 'draft', post: null }] } }))).rejects.toThrow('unresolved')
    await expect(entry.loadCorePageSnapshot(async () => { throw new Error('offline') })).rejects.toThrow('offline')
  })

  it('emits one route-specific metadata set and visible motion content for each route', async () => {
    const snapshot = await entry.loadCorePageSnapshot(cms())
    const titles = new Set<string>()
    const descriptions = new Set<string>()
    for (const route of Object.keys(corePages)) {
      const result = entry.renderCorePage(route, snapshot)
      const html = composeCorePageHtml(shell, result, route)
      titles.add(result.meta.title)
      descriptions.add(result.meta.description)
      expect(html.match(/<title>/g)).toHaveLength(1)
      expect(html.match(/name="description"/g)).toHaveLength(1)
      expect(html.match(/name="robots"/g)).toHaveLength(1)
      expect(html.match(/rel="canonical"/g)).toHaveLength(1)
      expect(html).toContain('<meta name="robots" content="index, follow" />')
      expect(html).toContain(`<link rel="canonical" href="https://ringsociety.com${route}" />`)
      expect(html).toContain(`<meta property="og:url" content="https://ringsociety.com${route}" />`)
      expect(html).toContain('<meta property="og:type" content="website" />')
      expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />')
      expect(html).toContain('<meta property="og:image" content="https://')
      expect(html).toContain('<meta name="twitter:image" content="https://')
      expect(html).toContain('<noscript><style>')
      expect(html).toContain('opacity: 1 !important')
      expect(html).not.toContain('form {')
      expect(html).toContain('/assets/app.js')
      expect(html).toContain('/assets/app.css')
      expect(html).toContain('<footer')
      expect(html).not.toContain('noindex')
      const embedded = JSON.parse(html.match(/<script id="ring-society-core-page-snapshot" type="application\/json">(.*?)<\/script>/)![1])
      if (route === '/privacy-choices' || route === '/privacy-request') {
        expect(embedded.cards).toEqual(JSON.parse(JSON.stringify(snapshot.cards)))
        expect(embedded.pages.contactPage.supportEmail).toBeUndefined()
      } else {
        expect(embedded).toEqual(JSON.parse(JSON.stringify(snapshot)))
      }
    }
    expect(titles.size).toBe(11)
    expect(descriptions.size).toBe(11)
  })

  it('preserves the Pinterest verification tag in the homepage head', async () => {
    const sourceShell = await readFile(new URL('../index.html', import.meta.url), 'utf8')
    const snapshot = await entry.loadCorePageSnapshot(cms())
    const html = composeCorePageHtml(sourceShell, entry.renderCorePage('/', snapshot), '/')
    const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? ''
    expect(head.match(/<meta name="p:domain_verify" content="3b80388aa02bacfc938fc10ebde9fa14"\s*\/>/g)).toHaveLength(1)
  })

  it('renders a no-JavaScript alternative and excludes unrelated contact email from privacy-page HTML', async () => {
    const snapshot = await entry.loadCorePageSnapshot(cms())
    const choices = composeCorePageHtml(shell, entry.renderCorePage('/privacy-choices', snapshot), '/privacy-choices')
    const request = composeCorePageHtml(shell, entry.renderCorePage('/privacy-request', snapshot), '/privacy-request')
    const contact = composeCorePageHtml(shell, entry.renderCorePage('/contact', snapshot), '/contact')
    expect(choices).toContain('href="/privacy-request"')
    expect(choices).toContain('+1 (949) 630-3642')
    expect(choices).toContain('1180 North Coast Highway')
    expect(choices).not.toMatch(/hello@ringsociety\.com|help@example\.org|mailto:/i)
    expect(request).toContain('Submit a Privacy Request')
    expect(request).toContain('action="/api/privacy-request"')
    expect(request).toContain('This form is available once JavaScript loads.')
    expect(request).toContain('href="/privacy-choices"')
    expect(request).toMatch(/<fieldset\b[^>]*disabled=""/)
    expect(request).not.toContain('help@example.org')
    expect(contact).toContain('help@example.org')
    expect(snapshot.pages.contactPage?.supportEmail).toBe('help@example.org')
  })

  it('escapes CMS strings for inline JSON and metadata and rejects malformed shells', async () => {
    const snapshot = await entry.loadCorePageSnapshot(cms())
    snapshot.pages.contactPage = { headline: '</script><script>alert(1)</script>' }
    const encoded = serializePublicSnapshot(snapshot)
    expect(encoded).not.toContain('</script>')
    expect(JSON.parse(encoded)).toEqual(JSON.parse(JSON.stringify(snapshot)))
    const result = entry.renderCorePage('/contact', snapshot)
    const maliciousMeta = { ...result, meta: { ...result.meta, title: '<Bad & title>' } }
    const html = composeCorePageHtml(shell, maliciousMeta, '/contact')
    expect(html).toContain('<title>&lt;Bad &amp; title&gt;</title>')
    expect(() => composeCorePageHtml('<html></html>', result, '/contact')).toThrow()
    expect(() => composeCorePageHtml(shell, result, '/privacy-policy')).toThrow()
  })

  it('loads once, writes all eleven artifacts, and removes partial/stale outputs on failure', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'core-pages-'))
    try {
      const snapshot = await entry.loadCorePageSnapshot(cms())
      const load = vi.fn(async () => snapshot)
      const outputs = await prerenderCorePages(shell, { ...entry, loadCorePageSnapshot: load }, directory)
      expect(load).toHaveBeenCalledTimes(1)
      expect(outputs).toHaveLength(11)
      expect((await readdir(directory)).sort()).toEqual(Object.values(corePages).map((name) => `${name}.html`).sort())
      expect(await readFile(path.join(directory, 'home.html'), 'utf8')).toContain('Published hero title')
      expect(await readFile(path.join(directory, 'privacy-request.html'), 'utf8')).toContain('Submit a Privacy Request')
      await expect(prerenderCorePages(shell, { ...entry, loadCorePageSnapshot: async () => { throw new Error('offline') } }, directory)).rejects.toThrow('offline')
      await expect(readdir(directory)).rejects.toMatchObject({ code: 'ENOENT' })
    } finally { await rm(directory, { recursive: true, force: true }) }
  })

  it('matches Vercel public rewrites and redirects direct artifact URLs to their canonicals', async () => {
    const config = JSON.parse(await readFile(path.resolve(import.meta.dirname, '../vercel.json'), 'utf8')) as {
      routes: Array<{ src?: string; dest?: string; status?: number; handle?: string; headers?: Record<string, string>; transforms?: unknown[] }>
    }
    const rewrites = config.routes.filter((route) => route.dest === '/api/render-core-page')
    expect(rewrites).toHaveLength(Object.keys(corePages).length)
    const filesystem = config.routes.findIndex((route) => route.handle === 'filesystem')
    expect(filesystem).toBeGreaterThanOrEqual(0)
    for (const [publicPath, name] of Object.entries(corePages)) {
      const artifact = `/site-pages/${name}.html`
      const rewrite = rewrites.find((route) => route.src === `${publicPath}$`)
      expect(rewrite?.transforms).toEqual([{ type: 'request.path', op: 'set', args: publicPath }])
      expect(config.routes.indexOf(rewrite!)).toBeLessThan(filesystem)
      const redirect = config.routes.find((route) => route.status === 308
        && route.headers?.Location === `https://ringsociety.com${publicPath}`
        && route.src && new RegExp(`^${route.src}`).test(artifact))
      expect(redirect).toBeDefined()
    }
    const aliases = config.routes.find((route) => route.status === 308 && route.headers?.Location === 'https://ringsociety.com/$1')
    expect(aliases?.src).toBeDefined()
    for (const alias of ['/privacy-request/', '/privacy-request/index', '/privacy-request/index/', '/privacy-request/index.html', '/privacy-request/index.html/']) {
      const match = new RegExp(`^${aliases!.src}`).exec(alias)
      expect(match?.[1]).toBe('privacy-request')
    }
    expect(config.routes.find((route) => route.dest === '/api/render-guide')?.transforms).toEqual([
      { type: 'request.path', op: 'set', args: '/guides/$1' },
    ])
    expect(config.routes.find((route) => route.dest === '/api/sitemap')?.transforms).toEqual([
      { type: 'request.path', op: 'set', args: '/sitemap.xml' },
    ])
  })

  it('lists the public request URL once while preserving sitemap path guarding and guide inventory', async () => {
    const source = await readFile(path.resolve(import.meta.dirname, '../api/sitemap.mjs'), 'utf8')
    const testSource = source.replace(/^import \{ listIndexablePublishedArticleSlugs \} from [^\n]+\n/,
      "const listIndexablePublishedArticleSlugs = async () => ['published-guide']\n")
    expect(testSource).not.toBe(source)
    const { default: handler } = await import(/* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(testSource).toString('base64')}`)
    const response = () => ({
      statusCode: 0, headers: {} as Record<string, string>, body: '',
      setHeader(key: string, value: string) { this.headers[key] = value },
      status(code: number) { this.statusCode = code; return this },
      send(body: string) { this.body = body; return this },
    })
    const publicResponse = response()
    await handler({ method: 'GET', url: '/sitemap.xml?source=test' }, publicResponse)
    expect(publicResponse.statusCode).toBe(200)
    expect(publicResponse.body.match(/<loc>https:\/\/ringsociety\.com\/privacy-request<\/loc>/g)).toHaveLength(1)
    expect(publicResponse.body).toContain('<loc>https://ringsociety.com/guides/published-guide</loc>')
    const directApi = response()
    await handler({ method: 'GET', url: '/api/sitemap' }, directApi)
    expect(directApi.statusCode).toBe(404)
    expect(directApi.headers['Cache-Control']).toBe('no-store')
  })
})

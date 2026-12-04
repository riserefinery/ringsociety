import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import guideShare from '../api/guide-share.mjs'

const root = resolve(import.meta.dirname, '..')
const read = (path: string) => readFileSync(resolve(root, path), 'utf8')

function response() {
  const res: any = { headers: {}, statusCode: 0, body: undefined }
  res.setHeader = (name: string, value: string) => { res.headers[name] = value }
  res.status = (status: number) => { res.statusCode = status; return res }
  res.send = (body: string) => { res.body = body; return res }
  return res
}

describe('legacy guide share endpoint', () => {
  it.each(['GET', 'HEAD'])('redirects %s to the full canonical guide', async (method) => {
    const res = response()
    await guideShare({ method, query: { slug: 'new-guide' } }, res)
    expect(res.statusCode).toBe(308)
    expect(res.headers.Location).toBe('https://ringsociety.com/guides/new-guide')
    expect(res.body).toBe('')
  })

  it.each(['../secret', '//evil.test', 'CAPITALIZED', 'two--hyphens', '', ['one', 'two']])('rejects unsafe slug %j', async (slug) => {
    const res = response()
    await guideShare({ method: 'GET', query: { slug } }, res)
    expect(res.statusCode).toBe(404)
    expect(res.headers['Cache-Control']).toBe('no-store')
    expect(res.headers.Location).toBeUndefined()
  })

  it('rejects other methods without an external request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    try {
      const res = response()
      await guideShare({ method: 'POST', query: { slug: 'new-guide' } }, res)
      expect(res.statusCode).toBe(405)
      expect(fetchMock).not.toHaveBeenCalled()
    } finally { vi.unstubAllGlobals() }
  })

  it('keeps editor controls and full-guide share metadata aligned', () => {
    const schema = read('studio/schemas/common.ts')
    const documents = read('studio/schemas/documents.ts')
    const article = read('src/pages/Article.tsx')
    const rootShell = read('src/app/Root.tsx')
    const routes = JSON.parse(read('vercel.json')).routes as any[]
    expect(schema).toContain("title: 'Share Title Override'")
    expect(schema).toContain("title: 'Share Description Override'")
    expect(schema).toContain("title: 'Share Image Override'")
    expect(documents).toContain("title: 'Permalink'")
    expect(article).toContain('const shareImage = doc.shareImage ?? doc.hero')
    expect(article).toContain("upsert('meta[property=\"og:image\"]', 'property', shareImage)")
    expect(rootShell).toContain("if (path.startsWith('/guides/')) return")
    const guideRoute = routes.find((route) => route.dest === '/api/render-guide')
    expect(guideRoute).toBeTruthy()
    expect(guideRoute.has?.some((rule: any) => rule.type === 'header' && rule.key === 'user-agent')).not.toBe(true)
  })
})

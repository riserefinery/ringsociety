import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createCorePageHandler } from '../scripts/core-page-response.mjs'
import { protectPublicOutput } from '../scripts/protect-public-output.mjs'
import { corePages } from '../scripts/prerender-core-pages.mjs'

function response() {
  return {
    statusCode: 0, headers: {} as Record<string, string>, body: '',
    setHeader(key: string, value: string) { this.headers[key] = value },
    status(code: number) { this.statusCode = code; return this },
    send(body: string) { this.body = body; return this },
    end() { return this },
  }
}

describe('snapshot exposure protection', () => {
  it('removes the Vite shell and both snapshot directories even if public/ copied stale files', async () => {
    const dist = await mkdtemp(path.join(tmpdir(), 'safe-dist-'))
    try {
      await mkdir(path.join(dist, 'approved-articles'))
      await mkdir(path.join(dist, 'site-pages'))
      await mkdir(path.join(dist, 'assets'))
      await writeFile(path.join(dist, 'approved-articles', 'old.html'), 'stale published article')
      await writeFile(path.join(dist, 'site-pages', 'home.html'), 'stale core page')
      await writeFile(path.join(dist, 'index.html'), 'indexable shell')
      await writeFile(path.join(dist, 'assets', 'app.js'), 'assets remain')
      await writeFile(path.join(dist, '404.html'), '404 remains')
      await protectPublicOutput(dist)
      await protectPublicOutput(dist) // idempotent
      expect((await readdir(dist)).sort()).toEqual(['404.html', 'assets'])
      expect(await readFile(path.join(dist, 'assets', 'app.js'), 'utf8')).toBe('assets remain')
      expect(await readFile(path.join(dist, '404.html'), 'utf8')).toBe('404 remains')
    } finally { await rm(dist, { recursive: true, force: true }) }
  })

  it('only serves the exact rewritten canonical paths, never APIs, aliases, or query-selected pages', async () => {
    const pages = Object.fromEntries(Object.keys(corePages).map((route) => [route, `<main>page ${route}</main>`]))
    const handler = createCorePageHandler(pages)
    for (const route of Object.keys(corePages)) {
      for (const query of ['', '?path=/contact', '?slug=secret', '?path=/contact&path=/']) {
        const res = response()
        await handler({ method: 'GET', url: route + query }, res)
        expect(res.statusCode).toBe(200)
        expect(res.body).toBe(pages[route])
        expect(res.headers['Content-Type']).toMatch(/text\/html/)
      }
      const res = response()
      await handler({ method: 'HEAD', url: route }, res)
      expect(res.statusCode).toBe(200)
      expect(res.body).toBe('')
      expect(res.headers['Cache-Control']).toMatch(/s-maxage/)
      expect(res.headers['Content-Length']).toBeUndefined()
    }
    for (const alias of ['/api/render-core-page', '/api/render-core-page?path=/', '/site-pages/home.html', '/site-pages/home.html/', '/site-pages/home%2Ehtml', '/site-pages%2Fhome.html', '/index.html', '/index%2Ehtml', '/top-guides/', '/top-guides/index.html', '/__proto__']) {
      const res = response()
      await handler({ method: 'GET', url: alias }, res)
      expect(res.statusCode, alias).toBe(404)
      expect(res.headers['Cache-Control']).toBe('no-store')
      expect(res.body).not.toContain('<main>')
    }
    const post = response()
    await handler({ method: 'POST', url: '/' }, post)
    expect(post.statusCode).toBe(405)
    expect(post.headers.Allow).toBe('GET, HEAD')
  })

  it('builds private snapshots and applies removal before a successful build exits', async () => {
    const source = await readFile(path.resolve(import.meta.dirname, '../scripts/build-approved-article.mjs'), 'utf8')
    const renderer = await readFile(path.resolve(import.meta.dirname, '../scripts/prerender-approved-article.mjs'), 'utf8')
    expect(source).toContain("path.join(root, '.cache', 'core-page-prerender', 'site-pages')")
    expect(source).toContain("await protectPublicOutput(path.join(root, 'dist'))")
    expect(renderer).not.toContain("path.join(root, 'dist', 'approved-articles')")
    expect(renderer).not.toContain('writeFile(')
  })
})

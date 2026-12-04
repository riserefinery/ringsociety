import { readFile } from 'node:fs/promises'
import { createServer, type Server, type ServerResponse } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

type ApiResponse = ServerResponse & {
  status: (code: number) => ApiResponse
  send: (body: string) => ApiResponse
}
type Handler = (req: { method?: string; url?: string }, res: ApiResponse) => Promise<unknown>

async function mockHandler(file: string, definitions: string): Promise<Handler> {
  const source = await readFile(new URL(`../api/${file}`, import.meta.url), 'utf8')
  // Only replace the external dependencies: exercise the real handler and real Node HTTP headers.
  const isolated = `${definitions}\n${source.replace(/^import [^\n]+\n/gm, '')}`
  return (await import(/* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(isolated).toString('base64')}`)).default
}

describe('serverless public HTTP methods', () => {
  let server: Server
  let origin: string

  beforeAll(async () => {
    const guide = await mockHandler('render-guide.mjs', `
      class PublishedArticleNotFound extends Error {}
      const shell = 'shell';
      async function renderApprovedArticle(slug) { return { slug }; }
      function composeApprovedArticleHtml(_shell, result) { return '<html>Guide ' + result.slug + '</html>'; }
    `)
    const sitemap = await mockHandler('sitemap.mjs', `
      async function listIndexablePublishedArticleSlugs() { return ['example-guide']; }
    `)
    server = createServer((req, rawRes) => {
      const res = rawRes as ApiResponse
      res.status = (code) => { res.statusCode = code; return res }
      res.send = (body) => { res.end(body); return res }
      const handler = req.url?.startsWith('/guides/') ? guide : sitemap
      void handler(req, res)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Expected a TCP test server')
    origin = `http://127.0.0.1:${address.port}`
  })

  afterAll(async () => {
    if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  })

  it.each(['/guides/example-guide', '/sitemap.xml'])('responds to HEAD for %s without claiming a zero-byte GET representation', async (path) => {
    const get = await fetch(`${origin}${path}`, { headers: { 'accept-encoding': 'identity' } })
    const getBody = await get.text()
    const head = await fetch(`${origin}${path}`, { method: 'HEAD', headers: { 'accept-encoding': 'identity' } })
    expect(get.status).toBe(200)
    expect(getBody.length).toBeGreaterThan(0)
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
    expect(head.headers.get('content-type')).toBe(get.headers.get('content-type'))
    expect(head.headers.get('cache-control')).toBe(get.headers.get('cache-control'))
    const length = head.headers.get('content-length')
    expect(length === null || Number(length) === Buffer.byteLength(getBody)).toBe(true)
  })

  it.each(['/guides/example-guide', '/sitemap.xml'])('returns the supported methods for POST %s', async (path) => {
    const response = await fetch(`${origin}${path}`, { method: 'POST' })
    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET, HEAD')
  })
})

import { existsSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { chromium, type Browser } from 'playwright'
import react from '@vitejs/plugin-react'
import { createServer, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : chromium.executablePath())
const approved = '2027 Engagement Ring Trends & Diamond Shapes | Ring Society'
const fixtureHtml = '<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/server/fixtures/article-title-browser.tsx"></script></body></html>'

describe.skipIf(!existsSync(executablePath))('article title in the browser', () => {
  let server: ViteDevServer
  let browser: Browser
  let port: number
  beforeAll(async () => {
    server = await createServer({ configFile: false, root: resolve(import.meta.dirname, '..'), logLevel: 'silent', plugins: [react()], server: { host: '127.0.0.1', port: 0, hmr: false } })
    await server.listen()
    port = (server.httpServer!.address() as AddressInfo).port
    browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] })
  }, 30000)
  afterAll(async () => { await browser?.close(); await server?.close() })

  it.each([
    { name: 'actual approved title on preview host', host: '127.0.0.1', shareTitle: approved, noIndex: true, expected: approved, robots: 'noindex, follow' },
    { name: 'approved title with indexable flag on preview host', host: '127.0.0.1', shareTitle: approved, noIndex: false, expected: approved, robots: 'noindex, follow' },
    { name: 'legacy unbranded noindex title', host: '127.0.0.1', shareTitle: 'An older guide', noIndex: true, expected: 'An older guide | Ring Society', robots: 'noindex, follow' },
    { name: 'terminal brand with a different separator and case', host: '127.0.0.1', shareTitle: 'A guide - ring society', noIndex: true, expected: 'A guide - ring society', robots: 'noindex, follow' },
    { name: 'indexed approved title', host: 'ringsociety.com', shareTitle: approved, noIndex: false, expected: approved, robots: 'index, follow' },
    { name: 'indexed unbranded title', host: 'ringsociety.com', shareTitle: 'An older guide', noIndex: false, expected: 'An older guide', robots: 'index, follow' },
    { name: 'old noindex flag does not change the production title or indexing', host: 'ringsociety.com', shareTitle: 'An older guide', noIndex: true, expected: 'An older guide', robots: 'index, follow' },
  ])('$name', async ({ host, shareTitle, noIndex, expected, robots }) => {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    const errors: string[] = []
    const nonGet: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    try {
      // All non-GETs and form submissions are blocked; fake production-host
      // requests are served only by the local Vite server, never the network.
      await page.route('**/*', async (route) => {
        const request = route.request()
        const url = new URL(request.url())
        if (request.method() !== 'GET') { nonGet.push(request.method()); return route.abort() }
        if (!['127.0.0.1', 'ringsociety.com'].includes(url.hostname) || Number(url.port) !== port || request.resourceType() === 'image') return route.abort()
        if (url.pathname === '/fixture') return route.fulfill({ contentType: 'text/html', body: fixtureHtml })
        if (url.hostname === 'ringsociety.com') {
          url.hostname = '127.0.0.1'
          return route.fulfill({ response: await route.fetch({ url: url.href }) })
        }
        return route.continue()
      })
      await page.addInitScript(() => {
        document.addEventListener('submit', (event) => { event.preventDefault(); event.stopImmediatePropagation() }, true)
        HTMLFormElement.prototype.submit = function () {}
        HTMLFormElement.prototype.requestSubmit = function () {}
      })
      const query = new URLSearchParams({ shareTitle, noIndex: String(noIndex) })
      await page.goto(`http://${host}:${port}/fixture?${query}`, { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('[data-testid="article-reading-end"]', { state: 'attached' })
      await page.waitForFunction((title) => document.title === title, expected)
      expect(await page.title()).toBe(expected)
      expect(await page.locator('meta[property="og:title"]').getAttribute('content')).toBe(shareTitle)
      expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe(robots)
      expect(errors).toEqual([])
      expect(nonGet).toEqual([])
    } finally { await page.close() }
  }, 30000)
})

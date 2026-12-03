import { existsSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { chromium, type Browser } from 'playwright'
import react from '@vitejs/plugin-react'
import { createServer, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LEGACY_TRENDS_SLUGS } from '../src/lib/guidePaths'

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : chromium.executablePath())
describe.skipIf(!existsSync(executablePath))('legacy trends in-app navigation', () => {
  let server: ViteDevServer
  let browser: Browser
  let origin: string
  beforeAll(async () => {
    server = await createServer({ configFile: false, root: resolve(import.meta.dirname, '..'), logLevel: 'silent', plugins: [react()], server: { host: '127.0.0.1', port: 0, hmr: false } })
    await server.listen()
    origin = `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}`
    browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] })
  }, 30000)
  afterAll(async () => { await browser?.close(); await server?.close() })
  it('replaces old and index-variant routes while preserving search and fragment', async () => {
    const page = await browser.newPage()
    try {
      await page.route(`${origin}/fixture`, (route) => route.fulfill({ contentType: 'text/html', body: '<html><head></head><body><div id="root"></div><script type="module" src="/server/fixtures/legacy-trends-browser.tsx"></script></body></html>' }))
      await page.goto(`${origin}/fixture`)
      await page.waitForFunction(() => Boolean((window as any).__testRouter))
      for (const slug of LEGACY_TRENDS_SLUGS) for (const suffix of ['', '/', '/index', '/index/', '/index.html', '/index.html/']) {
        await page.evaluate((path) => (window as any).__testRouter.navigate(path), `/guides/${slug}${suffix}?ref=one#details`)
        await page.waitForFunction(() => (window as any).__testRouter.state.location.pathname === '/guides/engagement-ring-trends-2027')
        const location = await page.evaluate(() => (window as any).__testRouter.state.location)
        expect([location.pathname, location.search, location.hash]).toEqual(['/guides/engagement-ring-trends-2027', '?ref=one', '#details'])
        expect(await page.evaluate(() => (window as any).__testRouter.state.historyAction)).toBe('REPLACE')
      }
    } finally { await page.close() }
  }, 30000)
})

import { existsSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { chromium, type Browser } from 'playwright'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { createServer, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : chromium.executablePath())
const targetSlug = 'engagement-ring-trends-2027'
const targetAsset = 'image-f442c53197b0e0d50d2fcc2171e20dc24343ff39-1649x2048-webp'
const otherAsset = 'image-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-1649x2048-webp'
const widths = [320, 375, 390, 767, 768, 1024, 1440, 1920]
const fixtureHtml = '<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/server/fixtures/article-hero-focal-browser.tsx"></script></body></html>'
// A dimension-matched solid placeholder, never the user-supplied image.
const portrait = '<svg xmlns="http://www.w3.org/2000/svg" width="1649" height="2048"><rect width="1649" height="2048" fill="#789"/></svg>'

describe.skipIf(!existsSync(executablePath))('article hero focal-point override in Chromium', () => {
  let server: ViteDevServer
  let browser: Browser
  let origin: string

  beforeAll(async () => {
    server = await createServer({
      configFile: false, root: resolve(import.meta.dirname, '..'), logLevel: 'silent',
      plugins: [react(), tailwindcss()],
      define: { 'import.meta.env.VITE_SANITY_PROJECT_ID': JSON.stringify('fixturetest'), 'import.meta.env.VITE_SANITY_DATASET': JSON.stringify('production') },
      server: { host: '127.0.0.1', port: 0, hmr: false },
    })
    await server.listen()
    origin = `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}`
    browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] })
  }, 30000)
  afterAll(async () => { await browser?.close(); await server?.close() })

  it.each([
    { name: 'matching slug and asset', slug: targetSlug, asset: targetAsset, focal: 'center center', expected: '50% 64%' },
    { name: 'matching asset with another CMS focal point', slug: targetSlug, asset: targetAsset, focal: 'left top', expected: '50% 64%' },
    { name: 'matching asset without CMS focal point', slug: targetSlug, asset: targetAsset, focal: 'unset', expected: '50% 64%' },
    { name: 'replacement asset retains CMS focal point', slug: targetSlug, asset: otherAsset, focal: 'right bottom', expected: '100% 100%' },
    { name: 'near-match asset dimensions do not trigger the override', slug: targetSlug, asset: targetAsset.replace('1649x2048', '1649x2047'), focal: 'left top', expected: '0% 0%' },
    { name: 'replacement asset without focal point uses default', slug: targetSlug, asset: otherAsset, focal: 'unset', expected: '50% 50%' },
    { name: 'other guide with the same asset retains CMS focal point', slug: 'how-to-buy-an-engagement-ring', asset: targetAsset, focal: 'left top', expected: '0% 0%' },
    { name: 'similar but different slug retains CMS focal point', slug: `${targetSlug}-other`, asset: targetAsset, focal: 'right bottom', expected: '100% 100%' },
    { name: 'missing hero image uses the fallback', slug: targetSlug, asset: targetAsset, focal: 'center center', mode: 'missing', expected: '50% 50%' },
    { name: 'missing main image retains CMS focal point', slug: targetSlug, asset: targetAsset, focal: 'left top', mode: 'no-main', expected: '0% 0%' },
    { name: 'missing asset ref retains CMS focal point', slug: targetSlug, asset: targetAsset, focal: 'right bottom', mode: 'no-ref', expected: '100% 100%' },
  ])('$name at all relevant viewport widths', async ({ slug, asset, focal, mode, expected }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
    const page = await context.newPage()
    const nonGet: string[] = []
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (request.method() !== 'GET') { nonGet.push(request.method()); return route.abort() }
      if (url.pathname === '/__fixture/portrait.svg' || (url.hostname === 'cdn.sanity.io' && request.resourceType() === 'image')) {
        return route.fulfill({ contentType: 'image/svg+xml', body: portrait })
      }
      if (url.origin !== origin || request.resourceType() === 'image') return route.abort()
      if (url.pathname === '/fixture') return route.fulfill({ contentType: 'text/html', body: fixtureHtml })
      return route.continue()
    })
    await page.addInitScript(() => {
      document.addEventListener('submit', (event) => { event.preventDefault(); event.stopImmediatePropagation() }, true)
      HTMLFormElement.prototype.submit = function () {}
      HTMLFormElement.prototype.requestSubmit = function () {}
    })
    try {
      const query = new URLSearchParams({ slug, asset, focal, ...(mode ? { mode } : {}) })
      await page.goto(`${origin}/fixture?${query}`, { waitUntil: 'domcontentloaded' })
      const image = page.locator('section').first().locator('picture img')
      await image.waitFor()
      await page.waitForFunction(() => {
        const img = document.querySelector<HTMLImageElement>('section picture img')
        return img?.complete && img.naturalWidth > 0
      })
      const originalHero = await page.evaluate(() => JSON.stringify((window as unknown as { __fixtureDoc: { heroImage?: unknown } }).__fixtureDoc.heroImage))
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 })
        const layout = await image.evaluate((img: HTMLImageElement) => {
          const rect = img.getBoundingClientRect()
          return {
            width: rect.width, height: rect.height, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight,
            position: getComputedStyle(img).objectPosition, fit: getComputedStyle(img).objectFit,
          }
        })
        expect(layout.position, `${width}px`).toBe(expected)
        expect(layout.fit).toBe('cover')
        expect(layout.naturalWidth).toBe(1649)
        expect(layout.naturalHeight).toBe(2048)
        expect(layout.height).toBe(width < 768 ? 316 : 551)
        if (expected === '50% 64%') {
          // CSS object-position places the image at (box - scaled image) * 0.64.
          const scaledHeight = Math.max(layout.width / layout.naturalWidth, layout.height / layout.naturalHeight) * layout.naturalHeight
          const visibleStart = (scaledHeight - layout.height) * 0.64 / scaledHeight
          const visibleEnd = visibleStart + layout.height / scaledHeight
          expect(visibleStart, `start at ${width}px`).toBeLessThanOrEqual(0.4285)
          expect(visibleEnd, `end at ${width}px`).toBeGreaterThanOrEqual(0.7585)
          if (width === 767) {
            expect(layout.width).toBe(767)
            expect(visibleStart).toBeCloseTo(0.428, 3)
            expect(visibleEnd).toBeCloseTo(0.759, 3)
          }
        }
      }
      const afterHero = await page.evaluate(() => JSON.stringify((window as unknown as { __fixtureDoc: { heroImage?: unknown } }).__fixtureDoc.heroImage))
      expect(afterHero).toBe(originalHero)
      if (mode !== 'missing') expect(JSON.parse(afterHero!).focalPoint).toBe(focal === 'unset' ? undefined : focal)
      const src = new URL(await image.getAttribute('src')!, origin)
      expect(await image.getAttribute('alt')).toBe(mode === 'missing' ? '' : 'Synthetic portrait')
      if (mode === 'missing' || mode === 'no-main' || mode === 'no-ref') expect(src.pathname).toBe('/__fixture/portrait.svg')
      else {
        expect(src.hostname).toBe('cdn.sanity.io')
        expect(src.pathname).toContain(asset.replace(/^image-/, '').replace(/-([^-]+)$/, '.$1'))
      }
      expect(errors).toEqual([])
      expect(nonGet).toEqual([])
    } finally {
      await context.close()
    }
  }, 30000)
})

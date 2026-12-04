import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { existsSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { chromium, webkit, type Browser } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ArticleBody } from '../src/pages/Article'
import type { ArticleBlock } from '../src/lib/content'

// Generated shapes only; no real article or user-provided images are accessed.
const image = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="600" height="300"%3E%3Crect width="600" height="300" fill="gray"/%3E%3C/svg%3E'
const heroSources = [
  { name: 'landscape', width: 1600, height: 600 },
  { name: 'portrait', width: 600, height: 1600 },
]
const photo = (alt: string): ArticleBlock => ({ type: 'image', src: image, alt, displayStyle: 'editorial' })
const diagram = (alt: string): ArticleBlock => ({ type: 'image', src: image, mobileSrc: image, alt, caption: `${alt} caption`, note: `${alt} note` })
const h2 = (text: string): ArticleBlock => ({ type: 'h2', text, toc: text })
const p = (text: string): ArticleBlock => ({ type: 'p', text })
const bodies: Record<string, ArticleBlock[]> = {
  'leading editorial, adjacent figures, and section-edge figures': [
    photo('Leading editorial'), h2('First section'), p('First paragraph'), p('Second paragraph'),
    diagram('Inline infographic'), photo('Adjacent editorial'), p('After adjacent images'),
    photo('End of section'), h2('Second section'), p('Second section text'),
    diagram('Final section image'), h2('Third section'), p('Final paragraph'),
  ],
  'leading standard infographic and multiple neighboring images': [
    diagram('Leading infographic'), photo('Adjacent photo'), h2('Next section'),
    p('First normal paragraph'), diagram('Middle infographic'), p('Second normal paragraph'),
    h2('Last section'), p('Last text'),
  ],
}
const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : chromium.executablePath())
const engines = [
  { name: 'Chromium', available: existsSync(chromiumPath), launch: () => chromium.launch({ executablePath: chromiumPath, headless: true, args: ['--no-sandbox'] }) },
  { name: 'WebKit', available: existsSync(webkit.executablePath()), launch: () => webkit.launch({ headless: true }) },
]
const widths = [320, 375, 767, 768, 1023, 1024, 1440, 1920]
const root = resolve(import.meta.dirname, '..')

for (const engine of engines) {
  describe.skipIf(!engine.available)(`${engine.name}: article image layout`, () => {
    let server: ViteDevServer
    let browser: Browser
    let origin: string
    let css: string
    beforeAll(async () => {
      server = await createServer({
        configFile: false, root, logLevel: 'silent', plugins: [react(), tailwindcss()],
        define: { 'import.meta.env.VITE_SANITY_PROJECT_ID': JSON.stringify('fixturetest'), 'import.meta.env.VITE_SANITY_DATASET': JSON.stringify('production') },
        server: { host: '127.0.0.1', port: 0, hmr: false },
      })
      await server.listen()
      origin = `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}`
      css = (await (await fetch(`${origin}/src/index.css?direct`)).text()).replace(/@import\s+url\([^)]*\)\s*;/g, '')
      browser = await engine.launch()
    }, 30000)
    afterAll(async () => { await browser?.close(); await server?.close() })

    for (const [name, body] of Object.entries(bodies)) {
      it(`${name}: unchanged ordinary gaps and 1.5x image-adjacent gaps`, async () => {
        const markup = renderToStaticMarkup(createElement(ArticleBody, {
          intro: [p('Fixture introduction')], body, onZoom: () => {}, galleryIndexOf: () => 0,
        }))
        const context = await browser.newContext({ viewport: { width: 320, height: 900 }, javaScriptEnabled: false })
        await context.route('**/*', (route) => route.abort())
        const page = await context.newPage()
        try {
          await page.setContent(`<!doctype html><html><head><style>${css}</style></head><body><div class="w-full"><div class="mx-auto flex w-full max-w-[1440px] justify-center gap-16 px-6 md:px-10 xl:gap-[115px]"><div id="reading" class="w-full min-w-0 max-w-[710px]">${markup}</div><aside class="hidden w-[344px] shrink-0 lg:flex"></aside></div></div></body></html>`)
          for (const width of widths) {
            await page.setViewportSize({ width, height: 900 })
            const result = await page.evaluate(() => {
              const reading = document.querySelector('#reading')!
              const body = document.querySelector('.article-body')!
              const children = [...body.children].flatMap((section) => [...section.children])
              const figures = [...body.querySelectorAll<HTMLElement>('figure')]
              const box = (element: Element) => {
                const rect = element.getBoundingClientRect()
                return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height }
              }
              const measure = () => children.slice(1).map((element, index) => ({
                before: children[index].tagName, after: element.tagName,
                gap: box(element).top - box(children[index]).bottom,
              }))
              const actual = measure()
              const sizing = figures.map((figure) => {
                const img = figure.querySelector<HTMLImageElement>('img')!
                return { figure: box(figure), img: box(img), naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight }
              })
              const readingBox = box(reading)
              const overflow = document.documentElement.scrollWidth > innerWidth
              figures.forEach((figure) => { figure.style.marginBlock = '0' })
              const baseline = measure()
              figures.forEach((figure) => { figure.style.removeProperty('margin-block') })
              return { actual, baseline, sizing, readingBox, overflow }
            })
            expect(result.overflow, `${width}px`).toBe(false)
            for (const item of result.sizing) {
              expect(item.figure.width, `${width}px figure`).toBeCloseTo(result.readingBox.width, 1)
              expect(item.img.width, `${width}px image`).toBeCloseTo(result.readingBox.width, 1)
              expect(item.figure.left, `${width}px left`).toBeCloseTo(result.readingBox.left, 1)
              expect(item.figure.right, `${width}px right`).toBeCloseTo(result.readingBox.right, 1)
              expect(item.img.height / item.img.width, `${width}px aspect ratio`).toBeCloseTo(item.naturalHeight / item.naturalWidth, 2)
            }
            for (const [index, pair] of result.actual.entries()) {
              const baseline = result.baseline[index]
              const factor = pair.before === 'FIGURE' || pair.after === 'FIGURE' ? 1.5 : 1
              expect(pair.gap, `${width}px ${pair.before} -> ${pair.after}; original ${baseline.gap}`).toBeCloseTo(baseline.gap * factor, 1)
            }
          }
        } finally { await context.close() }
      }, 30000)
    }

    for (const { tall, source } of [false, true].flatMap((tall) =>
      heroSources.map((source) => ({ tall, source })),
    )) {
      it(`${tall ? 'tall' : 'short'} hero with a ${source.name} source fills the split card while keeping the phone layout`, async () => {
        const context = await browser.newContext({ viewport: { width: 320, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
        await context.addInitScript(() => {
          document.addEventListener('submit', (event) => { event.preventDefault(); event.stopImmediatePropagation() }, true)
          HTMLFormElement.prototype.submit = function () {}
          HTMLFormElement.prototype.requestSubmit = function () {}
        })
        const page = await context.newPage()
        const nonGet: string[] = []
        const errors: string[] = []
        page.on('pageerror', (error) => errors.push(error.message))
        await page.route('**/*', async (route) => {
          const request = route.request()
          const url = new URL(request.url())
          if (request.method() !== 'GET') { nonGet.push(request.method()); return route.abort() }
          if (url.hostname === 'cdn.sanity.io' && request.resourceType() === 'image') {
            return route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="${source.width}" height="${source.height}"><rect width="${source.width}" height="${source.height}" fill="gray"/></svg>` })
          }
          if (url.origin !== origin || request.resourceType() === 'image') return route.abort()
          if (url.pathname === '/fixture') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/server/fixtures/article-hero-focal-browser.tsx"></script></body></html>' })
          return route.continue()
        })
        try {
          await page.goto(`${origin}/fixture?slug=another-guide&focal=right%20bottom${tall ? '&long=1' : ''}`, { waitUntil: 'domcontentloaded' })
          const hero = page.locator('section').first().locator('picture img')
          await hero.waitFor()
          await page.waitForFunction(() => {
            const img = document.querySelector<HTMLImageElement>('section picture img')
            return img?.complete && img.naturalWidth > 0
          })
          const measurements = []
          for (const width of widths) {
            await page.setViewportSize({ width, height: 900 })
            const result = await hero.evaluate((img: HTMLImageElement) => {
              const imageColumn = img.closest<HTMLElement>('div.relative')!
              const row = imageColumn.parentElement!
              const title = row.querySelector<HTMLElement>('h1')!
              const textColumn = title.parentElement!.parentElement!
              const rect = (el: Element) => {
                const r = el.getBoundingClientRect()
                return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }
              }
              const textStyle = getComputedStyle(textColumn)
              const titleStyle = getComputedStyle(title)
              return { image: rect(img), column: rect(imageColumn), row: rect(row), text: rect(textColumn), title: rect(title),
                titleText: title.textContent, titleScrollWidth: title.scrollWidth, titleClientWidth: title.clientWidth,
                paddingLeft: parseFloat(textStyle.paddingLeft), paddingRight: parseFloat(textStyle.paddingRight),
                paddingTop: parseFloat(textStyle.paddingTop), paddingBottom: parseFloat(textStyle.paddingBottom),
                gap: parseFloat(textStyle.rowGap), fontSize: parseFloat(titleStyle.fontSize),
                fit: getComputedStyle(img).objectFit, position: getComputedStyle(img).objectPosition,
                naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight,
                overflow: document.documentElement.scrollWidth > innerWidth }
            })
            measurements.push({ width, ...result })
          }
          if (process.env.HERO_LAYOUT_MEASUREMENTS) console.log(`${engine.name} ${tall ? 'tall' : 'short'} ${source.name} hero`, JSON.stringify(measurements))
          for (const result of measurements) {
            const { width } = result
            expect(result.fit).toBe('cover')
            expect(result.position).toBe('100% 100%')
            expect(result.naturalWidth / result.naturalHeight).toBeCloseTo(source.width / source.height, 4)
            expect(result.titleText).toBe(tall
              ? 'A deliberately long article title for testing how the right hero column fills beside many lines of editorial copy on every desktop size'
              : 'Synthetic fixture')
            expect(result.overflow, `${width}px document overflow`).toBe(false)
            // Desktop typography is deliberately unchanged, including its existing long-word wrapping behavior.
            if (width < 1024) expect(result.titleScrollWidth, `${width}px title overflow`).toBeLessThanOrEqual(result.titleClientWidth + 1)
            const padding = width < 768 ? 24 : width < 1024 ? 32 : 96
            expect(result.paddingLeft, `${width}px text left padding`).toBe(padding)
            expect(result.paddingRight, `${width}px text right padding`).toBe(padding)
            expect(result.paddingTop, `${width}px text top padding`).toBe(width < 1024 ? 48 : 52)
            expect(result.paddingBottom, `${width}px text bottom padding`).toBe(width < 1024 ? 48 : 52)
            expect(result.fontSize, `${width}px title size`).toBe(width < 768 ? 38 : width < 1024 ? 42 : 58)
            expect(result.gap, `${width}px text gap`).toBe(width < 768 ? 24 : width < 1024 ? 40 : 66)
            if (width < 768) {
              expect(result.image.height, `${width}px phone photo`).toBe(316)
              expect(result.column.height, `${width}px phone photo column`).toBe(316)
              expect(result.text.top, `${width}px stacked text`).toBeCloseTo(result.column.bottom, 1)
            } else {
              expect(result.column.height, `${width}px minimum height`).toBeGreaterThanOrEqual(551)
              if (tall) expect(result.row.height, `${width}px tall content`).toBeGreaterThan(551)
              expect(result.text.width, `${width}px split text width`).toBeCloseTo(result.row.width / 2, 1)
              expect(result.column.width, `${width}px split photo width`).toBeCloseTo(result.row.width / 2, 1)
              expect(result.title.width, `${width}px usable title width`).toBeCloseTo(result.text.width - 2 * padding, 1)
              for (const key of ['top', 'bottom', 'left', 'right', 'width', 'height'] as const) {
                expect(result.image[key], `${width}px image ${key}`).toBeCloseTo(result.column[key], 1)
              }
              expect(result.column.top, `${width}px row top`).toBeCloseTo(result.row.top, 1)
              expect(result.column.bottom, `${width}px row bottom`).toBeCloseTo(result.row.bottom, 1)
              // A single scale preserves the source aspect ratio while covering the box.
              const scale = Math.max(result.image.width / result.naturalWidth, result.image.height / result.naturalHeight)
              expect(result.naturalWidth * scale + 0.001, `${width}px covered width`).toBeGreaterThanOrEqual(result.image.width)
              expect(result.naturalHeight * scale + 0.001, `${width}px covered height`).toBeGreaterThanOrEqual(result.image.height)
              if (source.name === 'landscape') expect(result.naturalWidth * scale, `${width}px horizontal crop`).toBeGreaterThan(result.image.width)
            }
          }
          expect(errors).toEqual([])
          expect(nonGet).toEqual([])
        } finally { await context.close() }
      }, 30000)
    }
  })
}

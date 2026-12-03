import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { existsSync } from "node:fs"
import type { AddressInfo } from "node:net"
import { resolve } from "node:path"
import { chromium, webkit, type Browser } from "playwright"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { createServer, type ViteDevServer } from "vite"
import { MemoryRouter } from "react-router"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import GuideFeature from "../src/components/GuideFeature"
import TopGuides from "../src/pages/TopGuides"
import { pillarGuides } from "../src/lib/content"

const longGuide = {
  ...pillarGuides[0],
  title:
    "A detailed guide to choosing the right engagement ring with an exceptionallylongunbrokenwordthatexceedsanarrowcolumn for every occasion",
  excerpt:
    "An extended guide to finding the right style and selecting a trusted jeweler. ".repeat(
      7,
    ) +
    "Averylongunbrokenwordthatshouldwrapwithoutforcingthecardwiderthantheviewport.",
  feature:
    "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
  guideFeature:
    "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
}
const render = (child: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, child))
const markup = `<div id="real-page">${render(createElement(TopGuides))}</div><div id="stress"><div class="flex w-full flex-col items-center"><div class="w-full">${render(createElement(GuideFeature, { guide: longGuide }))}</div></div></div>`

const chromiumPath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ??
  (existsSync("/usr/bin/chromium")
    ? "/usr/bin/chromium"
    : chromium.executablePath())
const engines = [
  {
    name: "Chromium",
    available: existsSync(chromiumPath),
    launch: () =>
      chromium.launch({
        executablePath: chromiumPath,
        headless: true,
        args: ["--no-sandbox"],
      }),
  },
  {
    name: "WebKit",
    available: existsSync(webkit.executablePath()),
    launch: () => webkit.launch({ headless: true }),
  },
]
const viewports = [
  [375, 812],
  [767, 1024],
  [768, 1024],
  [820, 1180],
  [1023, 1366],
  [1024, 1366],
  [1440, 1800],
  [375, 300],
  [767, 500],
  [768, 512],
  [820, 600],
  [1023, 768],
  [1024, 768],
  [1440, 900],
]

for (const engine of engines)
  describe.skipIf(!engine.available)(
    `Top Guides responsive layout in ${engine.name}`,
    () => {
      let server: ViteDevServer
      let browser: Browser
      let css: string
      let origin: string
      beforeAll(async () => {
        vi.stubEnv("VITE_SANITY_PROJECT_ID", "cardtest")
        vi.stubEnv("VITE_SANITY_DATASET", "production")
        server = await createServer({
          configFile: false,
          root: resolve(import.meta.dirname, ".."),
          logLevel: "silent",
          plugins: [react(), tailwindcss()],
          server: { host: "127.0.0.1", port: 0, hmr: false },
        })
        await server.listen()
        const address = server.httpServer!.address() as AddressInfo
        origin = `http://127.0.0.1:${address.port}`
        const response = await fetch(`${origin}/src/index.css?direct`)
        if (!response.ok)
          throw new Error(`Unable to load test CSS: ${response.status}`)
        css = (await response.text()).replace(/@import\s+url\([^)]*\);/g, "")
        browser = await engine.launch()
      }, 30000)
      afterAll(async () => {
        await browser?.close()
        await server?.close()
        vi.unstubAllEnvs()
      })

      it.each(viewports)(
        "keeps real guide cards and long copy in bounds at %i x %i",
        async (width, height) => {
          const page = await browser.newPage({
            viewport: { width, height },
            reducedMotion: "reduce",
          })
          try {
            await page.route("**/*", (route) => route.abort())
            await page.setContent(
              `<style>${css}\n* { transition: none !important; animation: none !important; } [style*="opacity"] { opacity: 1 !important; transform: none !important; }</style>${markup}`,
            )
            const result = await page.evaluate(() => {
              const sections = [
                ...document.querySelectorAll(
                  "#real-page [aria-busy] > div > section, #stress section",
                ),
              ].filter(
                (section) => getComputedStyle(section).display !== "none",
              )
              const rect = (element: Element) => {
                const r = element.getBoundingClientRect()
                return {
                  left: r.left,
                  right: r.right,
                  top: r.top,
                  bottom: r.bottom,
                  width: r.width,
                  height: r.height,
                }
              }
              return {
                viewportWidth: document.documentElement.clientWidth,
                documentWidth: document.documentElement.scrollWidth,
                bodyWidth: document.body.scrollWidth,
                cards: sections.map((section) => {
                  const card = section.firstElementChild!
                  const bounds = rect(card)
                  const text = [
                    ...section.querySelectorAll("h2, p, span, a"),
                  ].filter((el) => el.textContent?.trim())
                  const clipped = text.some((element) => {
                    const range = document.createRange()
                    range.selectNodeContents(element)
                    return [...range.getClientRects()].some(
                      (r) =>
                        r.left < bounds.left - 1 ||
                        r.right > bounds.right + 1 ||
                        r.top < bounds.top - 1 ||
                        r.bottom > bounds.bottom + 1,
                    )
                  })
                  const image = section.querySelector("img")
                  return {
                    bounds,
                    clipped,
                    title: section.querySelector("h2")?.textContent,
                    cta: [...section.querySelectorAll("a")]
                      .at(-1)
                      ?.textContent?.trim(),
                    image: image ? rect(image) : null,
                  }
                }),
              }
            })
            expect(result.documentWidth).toBeLessThanOrEqual(
              result.viewportWidth,
            )
            expect(result.bodyWidth).toBeLessThanOrEqual(result.viewportWidth)
            expect(result.cards).toHaveLength(pillarGuides.length + 1)
            for (const card of result.cards) {
              expect(card.bounds.left).toBeGreaterThanOrEqual(-1)
              expect(card.bounds.right).toBeLessThanOrEqual(width + 1)
              expect(card.clipped, `Text clipped in ${card.title}`).toBe(false)
              expect(card.cta?.toLowerCase()).toBe("view the guide")
              if (width >= 768) {
                expect(card.bounds.width).toBeCloseTo(
                  Math.min(width, 1440) - 80,
                  0,
                )
                expect(card.bounds.height).toBeGreaterThanOrEqual(560)
              }
            }
            const stress = result.cards.at(-1)!
            expect(stress.title).toBe(longGuide.title)
            expect(stress.image).not.toBeNull()
            if (width < 768) {
              expect(stress.image!.height).toBeCloseTo(228, 0)
              expect(stress.image!.width).toBeCloseTo(width - 40, 0)
            } else {
              expect(stress.image!.width).toBeCloseTo(stress.bounds.width, 0)
              expect(stress.image!.height).toBeCloseTo(stress.bounds.height, 0)
            }
            if (width === 1440) {
              // The established desktop aspect ratio still determines ordinary-card height.
              expect(result.cards[0].bounds.height).toBeCloseTo(
                (1360 * 633) / 1344,
                0,
              )
            }
          } finally {
            await page.close()
          }
        },
        30000,
      )

      it.each(viewports)(
        "keeps the full routed page usable at %i x %i",
        async (width, height) => {
          const page = await browser.newPage({
            viewport: { width, height },
            reducedMotion: "reduce",
          })
          try {
            await page.route("**/*", (route) => {
              const request = route.request()
              const url = new URL(request.url())
              if (url.origin === origin) return route.continue()
              if (url.hostname.endsWith(".sanity.io"))
                return route.fulfill({
                  json: { result: null },
                  headers: { "access-control-allow-origin": "*" },
                })
              if (request.resourceType() === "image")
                return route.fulfill({
                  contentType: "image/gif",
                  body: Buffer.from(
                    "R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
                    "base64",
                  ),
                })
              return route.abort()
            })
            await page.goto(`${origin}/top-guides`, {
              waitUntil: "domcontentloaded",
            })
            await page
              .locator('main [aria-busy="false"]')
              .waitFor({ state: "attached", timeout: 15000 })
            await page.addStyleTag({
              content:
                '* { transition: none !important; animation: none !important; } [style*="opacity"] { opacity: 1 !important; transform: none !important; }',
            })
            const sections = page.locator(
              "main [aria-busy] > div > section:visible",
            )
            expect(await sections.count()).toBe(pillarGuides.length)
            const result = await page.evaluate(() => ({
              documentWidth: document.documentElement.scrollWidth,
              bodyWidth: document.body.scrollWidth,
              viewportWidth: document.documentElement.clientWidth,
            }))
            expect(result.documentWidth).toBeLessThanOrEqual(
              result.viewportWidth,
            )
            expect(result.bodyWidth).toBeLessThanOrEqual(result.viewportWidth)
            const cards = await sections.evaluateAll((elements) =>
              elements.map((section) => {
                const card = section.firstElementChild!
                const bounds = card.getBoundingClientRect()
                const text = [
                  ...section.querySelectorAll("h2, p, span, a"),
                ].filter((el) => el.textContent?.trim())
                const clipped = text.some((element) => {
                  const range = document.createRange()
                  range.selectNodeContents(element)
                  return [...range.getClientRects()].some(
                    (r) =>
                      r.left < bounds.left - 1 ||
                      r.right > bounds.right + 1 ||
                      r.top < bounds.top - 1 ||
                      r.bottom > bounds.bottom + 1,
                  )
                })
                const image = section.querySelector("img")
                return {
                  left: bounds.left,
                  right: bounds.right,
                  width: bounds.width,
                  height: bounds.height,
                  clipped,
                  imageLoaded:
                    image?.complete && (image?.naturalWidth ?? 0) > 0,
                }
              }),
            )
            for (const card of cards) {
              expect(card.left).toBeGreaterThanOrEqual(-1)
              expect(card.right).toBeLessThanOrEqual(width + 1)
              expect(card.clipped).toBe(false)
              expect(card.imageLoaded).toBe(true)
              if (width >= 768)
                expect(card.width).toBeCloseTo(Math.min(width, 1440) - 80, 0)
            }
            if (width >= 768) {
              const first = sections.first()
              await first.scrollIntoViewIfNeeded()
              const imageLinkClickable = await first.evaluate((section) => {
                const card = section.firstElementChild!.getBoundingClientRect()
                const target = document.elementFromPoint(
                  card.right - 20,
                  card.top + card.height / 2,
                )
                return (
                  target
                    ?.closest("a")
                    ?.getAttribute("aria-label")
                    ?.startsWith("Read ") ?? false
                )
              })
              expect(imageLinkClickable).toBe(true)
            }
          } finally {
            await page.close()
          }
        },
        30000,
      )
    },
  )

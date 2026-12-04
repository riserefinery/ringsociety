import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')

describe('launch configuration', () => {
  it('keeps guide and sitemap routing ahead of filesystem and a real 404 fallback', () => {
    const config = JSON.parse(readFileSync(resolve(root, 'vercel.json'), 'utf8'))
    const filesystemIndex = config.routes.findIndex((route: { handle?: string }) => route.handle === 'filesystem')
    const fallbackIndex = config.routes.findIndex((route: { src?: string; dest?: string }) => route.src === '/(.*)' && route.dest === '/404.html')
    const guideIndex = config.routes.findIndex((route: { dest?: string }) => route.dest === '/api/render-guide')
    const sitemapIndex = config.routes.findIndex((route: { dest?: string }) => route.dest === '/api/sitemap')

    expect(filesystemIndex).toBeGreaterThanOrEqual(0)
    expect(guideIndex).toBeGreaterThanOrEqual(0)
    expect(sitemapIndex).toBeGreaterThanOrEqual(0)
    expect(guideIndex).toBeLessThan(filesystemIndex)
    expect(sitemapIndex).toBeLessThan(filesystemIndex)
    expect(config.routes[guideIndex].transforms).toContainEqual({ type: 'request.path', op: 'set', args: '/guides/$1' })
    expect(config.routes[sitemapIndex].transforms).toContainEqual({ type: 'request.path', op: 'set', args: '/sitemap.xml' })
    expect(fallbackIndex).toBeGreaterThan(filesystemIndex)
    expect(config.routes[fallbackIndex].status).toBe(404)
    expect(readFileSync(resolve(root, 'public/404.html'), 'utf8')).toContain('Page not found')
  })

  it('keeps both text-message launcher files functional without blocking production indexing', () => {
    const launcher = readFileSync(resolve(root, 'public/text-us-949-630-3642/index.html'), 'utf8')
    const flatLauncher = readFileSync(resolve(root, 'public/text-us-949-630-3642.html'), 'utf8')

    expect(flatLauncher).toBe(launcher)
    expect(launcher).not.toMatch(/noindex/i)
    expect(launcher).toContain('<link rel="canonical" href="https://ringsociety.com/contact" />')
    expect(launcher).toContain('Just a moment please')
    expect(launcher).toContain("font-family: 'Instrument Serif', Georgia, serif")
    expect(launcher).toContain('background: #F8F6F2')
    expect(launcher).toContain('VbpMddvjRvEyVZEb.svg')
    expect(launcher).toContain("let phone = params.get('phone')")
    expect(launcher).toContain("const smsUrl = 'sms:' + phone")
  })

  it('references the verified public CDN social image', () => {
    const html = readFileSync(resolve(root, 'index.html'), 'utf8')
    expect(html).toContain('https://files.manuscdn.com/user_upload_by_module/session_file/310519663235760234/vbmFUlAVJjZnPXSl.webp')
  })

  it('defines page-specific metadata for every legal placeholder route', () => {
    const source = readFileSync(resolve(root, 'src/lib/corePageSeo.ts'), 'utf8')
    for (const path of ['/privacy-policy', '/terms-and-conditions', '/accessibility', '/privacy-choices']) {
      expect(source).toContain(`'${path}':`)
    }
  })
})

import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
export const corePages = Object.freeze({
  '/': 'home',
  '/top-guides': 'top-guides',
  '/all-resources': 'all-resources',
  '/our-mission': 'our-mission',
  '/contact': 'contact',
  '/privacy-policy': 'privacy-policy',
  '/terms-and-conditions': 'terms-and-conditions',
  '/diamond-card-terms-and-eligibility': 'diamond-card-terms-and-eligibility',
  '/accessibility': 'accessibility',
  '/privacy-choices': 'privacy-choices',
  '/privacy-request': 'privacy-request',
})

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c])
export function serializePublicSnapshot(value) {
  const json = JSON.stringify(value)
  if (json === undefined) throw new Error('Cannot serialize an empty core page snapshot')
  return json.replace(/[<>&\u2028\u2029]/g, (c) => ({
    '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', '\u2028': '\\u2028', '\u2029': '\\u2029',
  })[c])
}
function attribute(tag, name) {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? '').toLowerCase()
}
function stripMetadata(shell) {
  return shell
    .replace(/<title\b[^>]*>[\s\S]*?<\/title\s*>/gi, '')
    .replace(/<meta\b[^>]*>/gi, (tag) => {
      const keys = [attribute(tag, 'name'), attribute(tag, 'property')]
      return keys.some((key) => ['description', 'robots', 'googlebot', 'bingbot'].includes(key)
        || key.startsWith('og:') || key.startsWith('twitter:')) ? '' : tag
    })
    .replace(/<link\b[^>]*>/gi, (tag) => attribute(tag, 'rel').split(/\s+/).includes('canonical') ? '' : tag)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, (tag) => {
      const opening = tag.slice(0, tag.indexOf('>') + 1)
      const id = attribute(opening, 'id')
      return attribute(opening, 'type') === 'application/ld+json'
        || id === 'ring-society-core-page-snapshot' || id === 'ring-society-approved-article' ? '' : tag
    })
}

// Motion renders initial opacity inline; without JavaScript nothing starts the animation.
// Limit overrides to elements that are actually motion-hidden, without hiding forms.
const noScriptStyle = `<noscript><style>
#root[data-core-page-prerender] [style*="opacity:0;"],
#root[data-core-page-prerender] [style$="opacity:0"],
#root[data-core-page-prerender] [style*="opacity: 0;"],
#root[data-core-page-prerender] [style$="opacity: 0"] {
  opacity: 1 !important;
  transform: none !important;
}
</style></noscript>`

// Contact remains unchanged on its own page, but its CMS email is irrelevant to
// the privacy pages and should not be exposed in their embedded cache either.
function snapshotForPage(snapshot, pagePath) {
  if (pagePath !== '/privacy-choices' && pagePath !== '/privacy-request') return snapshot
  const withoutSupportEmail = (page) => {
    if (!page) return page
    const { supportEmail, ...rest } = page
    return rest
  }
  return {
    ...snapshot,
    pages: Object.fromEntries(Object.entries(snapshot.pages ?? {}).map(([key, value]) => [key, withoutSupportEmail(value)])),
    topGuides: withoutSupportEmail(snapshot.topGuides),
  }
}

/** Pure composition, suitable for focused tests with no live CMS. */
export function composeCorePageHtml(shell, result, expectedPath) {
  const { html, meta, snapshot } = result ?? {}
  const canonical = `https://ringsociety.com${expectedPath}`
  if (!(expectedPath in corePages) || !meta || meta.path !== expectedPath || meta.canonical !== canonical
    || !meta.title?.trim() || !meta.description?.trim() || !/^https:\/\//.test(meta.image ?? '')
    || !meta.imageAlt?.trim() || !snapshot || !Array.isArray(snapshot.cards)
    || typeof html !== 'string' || !/<h1(?:\s|>)/.test(html) || !html.includes('<main') || !html.includes('<footer')) {
    throw new Error(`Refusing incomplete core page or metadata: ${expectedPath}`)
  }
  const tag = (key, value, property = false) =>
    `<meta ${property ? 'property' : 'name'}="${key}" content="${escapeHtml(value)}" />`
  const tags = [
    `<title>${escapeHtml(meta.title)}</title>`,
    tag('description', meta.description), tag('robots', 'index, follow'),
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    tag('og:type', 'website', true), tag('og:site_name', 'Ring Society', true),
    tag('og:title', meta.title, true), tag('og:description', meta.description, true),
    tag('og:url', canonical, true), tag('og:image', meta.image, true), tag('og:image:alt', meta.imageAlt, true),
    tag('twitter:card', 'summary_large_image'), tag('twitter:title', meta.title),
    tag('twitter:description', meta.description), tag('twitter:image', meta.image), tag('twitter:image:alt', meta.imageAlt),
    noScriptStyle,
  ].join('\n    ')
  let heads = 0
  let output = stripMetadata(shell).replace(/<head\b[^>]*>([\s\S]*?)<\/head\s*>/gi, (_match, head) => {
    heads += 1
    return `<head>${head}\n    ${tags}\n  </head>`
  })
  if (heads !== 1) throw new Error('Built HTML must have exactly one head')
  let roots = 0
  output = output.replace(/<div\b[^>]*>\s*<\/div\s*>/gi, (element) => {
    if (attribute(element, 'id') !== 'root') return element
    roots += 1
    const opening = element.slice(0, element.indexOf('>')).replace(/\s*$/, '')
    return `${opening} data-core-page-prerender>${html}</div>\n`
      + `<script id="ring-society-core-page-snapshot" type="application/json">${serializePublicSnapshot(snapshotForPage(snapshot, expectedPath))}</script>`
  })
  if (roots !== 1) throw new Error('Built HTML must have exactly one empty #root')
  return output
}

/** Call with the built client shell string and imported Vite SSR bundle; writes all artifacts or none. */
export async function prerenderCorePages(shell, entry, directory = path.join(root, '.cache', 'core-page-prerender', 'site-pages')) {
  await rm(directory, { recursive: true, force: true })
  try {
    if (JSON.stringify(entry.CORE_PAGE_PATHS) !== JSON.stringify(Object.keys(corePages))
      || typeof entry.loadCorePageSnapshot !== 'function' || typeof entry.renderCorePage !== 'function') {
      throw new Error('Core SSR routes or exports do not match the artifact allowlist')
    }
    const snapshot = await entry.loadCorePageSnapshot()
    const generated = Object.entries(corePages).map(([route, name]) => ({
      route, name, html: composeCorePageHtml(shell, entry.renderCorePage(route, snapshot), route),
    }))
    await mkdir(directory, { recursive: true })
    for (const page of generated) await writeFile(path.join(directory, `${page.name}.html`), page.html, 'utf8')
    return generated.map(({ name }) => path.join(directory, `${name}.html`))
  } catch (error) {
    await rm(directory, { recursive: true, force: true })
    throw error
  }
}

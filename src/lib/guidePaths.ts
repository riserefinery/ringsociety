export const TRENDS_2027_SLUG = 'engagement-ring-trends-2027'
export const TRENDS_2027_PATH = `/guides/${TRENDS_2027_SLUG}`

// The first is the previously published URL; the others are established SPA/search aliases.
export const LEGACY_TRENDS_SLUGS = [
  'engagement-ring-trends-2026',
  'most-popular-trending-ring-styles-2026',
  'the-most-popular-and-trending-ring-styles-and-diamond-shapes-in-2026',
] as const

export function canonicalGuideSlug(slug: string): string {
  return (LEGACY_TRENDS_SLUGS as readonly string[]).includes(slug) ? TRENDS_2027_SLUG : slug
}

/** Rewrite only known site-owned legacy links, retaining their query and fragment. */
export function canonicalGuideLink(href: string): string {
  const relative = href.startsWith('/') && !href.startsWith('//')
  if (!relative && !href.startsWith('//') && !/^https?:\/\//i.test(href)) return href
  try {
    const url = new URL(href, 'https://ringsociety.com')
    if (!['ringsociety.com', 'www.ringsociety.com'].includes(url.hostname)) return href
    const match = url.pathname.match(/^\/guides\/([^/]+)(?:\/(?:index(?:\.html)?\/?)?)?$/)
    if (!match || !(LEGACY_TRENDS_SLUGS as readonly string[]).includes(match[1])) return href
    return `${relative ? '' : 'https://ringsociety.com'}${TRENDS_2027_PATH}${url.search}${url.hash}`
  } catch {
    return href
  }
}

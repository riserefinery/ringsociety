import { listIndexablePublishedArticleSlugs } from '../.cache/article-prerender/entry-article-prerender.js'

const base = 'https://ringsociety.com'
const pages = [
  '/', '/top-guides', '/all-resources', '/our-mission', '/contact', '/privacy-policy',
  '/terms-and-conditions', '/diamond-card-terms-and-eligibility', '/accessibility', '/privacy-choices',
  '/privacy-request',
]

export function sitemapXml(slugs) {
  const urls = [...pages, ...slugs.map((slug) => `/guides/${slug}`)]
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((url) => `  <url><loc>${base}${url}</loc></url>`).join('\n')}\n</urlset>\n`
}

export default async function sitemap(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return res.status(405).send('Method not allowed')
  }
  // The Vercel route transform supplies the public path, preventing a duplicate API URL.
  if (typeof req.url !== 'string' || req.url.split('?')[0] !== '/sitemap.xml') {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(404).send('Not found')
  }
  try {
    const slugs = await listIndexablePublishedArticleSlugs()
    res.setHeader('Content-Type', 'application/xml; charset=utf-8')
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60')
    // End HEAD without using send(''), which incorrectly implies a zero-byte GET representation.
    if (req.method === 'HEAD') return res.status(200).end()
    return res.status(200).send(sitemapXml(slugs))
  } catch (error) {
    console.error('[sitemap] Published article inventory unavailable', error)
    res.setHeader('Cache-Control', 'no-store')
    return res.status(503).send('Sitemap temporarily unavailable')
  }
}

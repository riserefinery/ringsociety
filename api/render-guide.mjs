import { renderApprovedArticle, PublishedArticleNotFound } from '../.cache/article-prerender/entry-article-prerender.js'
import { composeApprovedArticleHtml } from '../scripts/prerender-approved-article.mjs'
import { shell } from '../.cache/article-prerender/site-shell.mjs'

/** Render a public, published Sanity article at its canonical URL. */
export default async function renderGuide(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return res.status(405).send('Method not allowed')
  }
  // Vercel's request.path transform supplies the matched canonical guide path.
  // Query strings are untrusted and never select the article to render.
  const path = typeof req.url === 'string' ? req.url.split('?')[0] : ''
  const slug = /^\/guides\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path)?.[1]
  if (!slug) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(404).send('Not found')
  }

  try {
    const result = await renderApprovedArticle(slug)
    const html = composeApprovedArticleHtml(shell, result, slug)
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60')
    // End HEAD without using send(''), which incorrectly implies a zero-byte GET representation.
    if (req.method === 'HEAD') return res.status(200).end()
    return res.status(200).send(html)
  } catch (error) {
    if (error instanceof PublishedArticleNotFound) {
      res.setHeader('Cache-Control', 'no-store')
      return res.status(404).send('Not found')
    }
    console.error('[render-guide] Published article rendering failed', error)
    res.setHeader('Cache-Control', 'no-store')
    return res.status(503).send('Article temporarily unavailable')
  }
}

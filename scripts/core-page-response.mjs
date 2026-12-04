/** Serve only exact canonical paths supplied by the Vercel rewrite. */
export function createCorePageHandler(pages) {
  return async function renderCorePage(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD')
      return res.status(405).send('Method not allowed')
    }
    // The request.path transform replaces the path, not the query. Never use
    // query parameters to select content, and never trust direct API paths.
    const path = typeof req.url === 'string' ? req.url.split('?')[0] : ''
    if (!Object.hasOwn(pages, path)) {
      res.setHeader('Cache-Control', 'no-store')
      return res.status(404).send('Not found')
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60')
    if (req.method === 'HEAD') return res.status(200).end()
    return res.status(200).send(pages[path])
  }
}

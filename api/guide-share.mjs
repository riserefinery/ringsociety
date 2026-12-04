/** Legacy share links now resolve to the full, crawler-visible canonical guide. */
export default async function guideShare(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).send('Method not allowed')
  const slug = req.query?.slug
  if (typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(404).send('Not found')
  }
  res.setHeader('Location', `https://ringsociety.com/guides/${slug}`)
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300')
  return res.status(308).send('')
}

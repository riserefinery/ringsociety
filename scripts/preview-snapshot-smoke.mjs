import assert from 'node:assert/strict'

const origin = process.argv[2]?.replace(/\/$/, '')
if (!origin || !/^https:\/\/[a-z0-9.-]+\.vercel\.app$/i.test(origin)) {
  throw new Error('Supply an HTTPS Vercel preview origin')
}
const production = 'https://ringsociety.com'
const slug = 'engagement-ring-trends-2027'
const aliases = [
  [`/approved-articles/${slug}.html`, `/guides/${slug}`, true],
  [`/approved-articles/${slug}.html/`, `/guides/${slug}`],
  [`/approved-articles/${slug}%2Ehtml`, `/guides/${slug}`],
  [`/approved-articles/${slug}%2ehtml%2F`, `/guides/${slug}`],
  [`/approved-articles/${slug}%252Ehtml`, `/guides/${slug}`],
  [`/approved%2Darticles/${slug}.html`, `/guides/${slug}`],
  [`/approved-articles%2F${slug}.html`, `/guides/${slug}`],
  ['/site-pages/home.html', '/', true],
  ['/site-pages/home.html/', '/'],
  ['/site-pages/home%2Ehtml', '/'],
  ['/site-pages/home%2ehtml%2F', '/'],
  ['/site-pages/home%252Ehtml', '/'],
  ['/site%2Dpages/home.html', '/'],
  ['/site-pages%2Fhome.html', '/'],
  ['/site-pages/top-guides%2Ehtml', '/top-guides'],
  ['/index.html', '/', true],
  ['/index%2Ehtml', '/'],
  ['/%69ndex%2ehtml', '/'],
]
const failures = []
async function check(name, task) {
  try { await task(); console.log('PASS', name) }
  catch (error) { failures.push(`${name}: ${error.message}`); console.error('FAIL', name, error.message) }
}
async function request(path, method = 'GET') {
  return fetch(`${origin}${path}`, { method, redirect: 'manual', headers: { 'user-agent': 'RingSociety-SnapshotSmoke/1.0' } })
}
for (const [path, canonical, mustRedirect] of aliases) {
  for (const method of ['GET', 'HEAD']) await check(`${method} ${path}`, async () => {
    const res = await request(path, method)
    assert.match(res.headers.get('x-robots-tag') ?? '', /noindex/i)
    if (res.status >= 300 && res.status < 400) {
      assert.equal(res.status, 308)
      assert.equal(res.headers.get('location'), `${production}${canonical}`)
    } else {
      assert.equal(res.status, 404, 'snapshot alias must never serve a public 200')
      assert.equal(mustRedirect, undefined, 'legacy literal alias must continue to redirect')
    }
  })
}
for (const path of ['/api/render-core-page?path=/', '/does-not-exist-829364']) await check(`GET ${path}`, async () => {
  const res = await request(path)
  assert.equal(res.status, 404)
  assert.match(res.headers.get('x-robots-tag') ?? '', /noindex/i)
})
for (const path of ['/', '/top-guides', '/privacy-request', `/guides/${slug}`]) await check(`canonical GET ${path}`, async () => {
  const res = await request(path)
  assert.equal(res.status, 200)
  assert.match(res.headers.get('x-robots-tag') ?? '', /noindex/i)
  const html = await res.text()
  assert.match(html, /<main(?:\s|>)/i)
  assert.match(html, /<h1(?:\s|>)/i)
  assert.ok(html.includes(`href="${production}${path}"`), 'canonical metadata missing')
})
await check('legacy guide redirect', async () => {
  const res = await request('/guides/engagement-ring-trends-2026')
  assert.equal(res.status, 308)
  assert.equal(res.headers.get('location'), `${production}/guides/${slug}`)
})
if (failures.length) {
  console.error(`${failures.length} snapshot smoke checks failed`)
  process.exitCode = 1
} else console.log('All snapshot smoke checks passed')

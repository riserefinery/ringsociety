import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import Article from '../../src/pages/Article'
import type { ArticleDoc } from '../../src/lib/content'
import type { CmsResponsiveImage } from '../../src/sanity/types'
import { seedCmsArticle } from '../../src/sanity/queries'
import '../../src/index.css'

const params = new URLSearchParams(window.location.search)
const slug = params.get('slug') || 'engagement-ring-trends-2027'
const asset = params.get('asset') || 'image-f442c53197b0e0d50d2fcc2171e20dc24343ff39-1649x2048-webp'
const focalPoint = params.get('focal') === 'unset' ? undefined : params.get('focal') || 'center center'
const mode = params.get('mode') || 'image'
const heroImage: CmsResponsiveImage | undefined = mode === 'missing' ? undefined : Object.freeze({
  ...(mode === 'no-main' ? {} : { mainImage: { asset: mode === 'no-ref' ? {} : { _ref: asset } } }),
  alt: 'Synthetic portrait',
  focalPoint,
})
const doc: ArticleDoc = {
  slug, category: 'Guide',
  title: params.has('long') ? 'A deliberately long article title for testing how the right hero column fills beside many lines of editorial copy on every desktop size' : 'Synthetic fixture',
  subtitle: params.has('long') ? 'A longer synthetic introduction that exercises a tall hero. '.repeat(8) : 'Fixture excerpt',
  readTime: '1 minute read', hero: '/__fixture/portrait.svg', heroImage,
  categories: [], keywordTags: [], intro: [], body: [], related: [], popularRelated: [],
}

// Keep the source object accessible to assert that the article never mutates it.
Object.assign(window, { __fixtureDoc: doc })
seedCmsArticle(doc)
createRoot(document.getElementById('root')!).render(
  <MemoryRouter initialEntries={[`/guides/${slug}`]}>
    <Routes><Route path="/guides/:slug" element={<Article />} /></Routes>
  </MemoryRouter>,
)

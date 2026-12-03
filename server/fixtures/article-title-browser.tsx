import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import Article from '../../src/pages/Article'
import type { ArticleDoc } from '../../src/lib/content'
import { seedCmsArticle } from '../../src/sanity/queries'

const params = new URLSearchParams(window.location.search)
const slug = 'engagement-ring-trends-2027'
const doc: ArticleDoc = {
  slug,
  category: 'Guide',
  title: params.get('fallback') ?? 'Article heading',
  subtitle: 'Article description',
  readTime: '1 minute read',
  hero: '/blocked-test-image.jpg',
  shareTitle: params.get('shareTitle') ?? undefined,
  canonicalPath: `/guides/${slug}`,
  categories: [],
  keywordTags: [],
  noIndex: params.get('noIndex') === 'true',
  intro: [{ type: 'p', text: 'An introduction.' }],
  body: [{ type: 'p', text: 'Article body.' }],
}
seedCmsArticle(doc)
createRoot(document.getElementById('root')!).render(
  <MemoryRouter initialEntries={[`/guides/${slug}`]}>
    <Routes><Route path="/guides/:slug" element={<Article />} /></Routes>
  </MemoryRouter>,
)

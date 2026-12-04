import { renderToStaticMarkup, renderToString } from 'react-dom/server'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { z } from 'zod'
import Root from './app/Root'
import Article from './pages/Article'
import type { ArticleDoc } from './lib/content'
import type { CmsPost } from './sanity/types'
import {
  APPROVED_ARTICLE_SLUG, APPROVED_ARTICLE_PATH, APPROVED_ARTICLE_SLUGS, CANONICAL_ORIGIN,
  isArticleIndexable, hasArticleBodyContent, articleMetadata, articleStructuredData,
} from './lib/articleSeo'
import { sanityClient } from './sanity/client'
import { LEGACY_TRENDS_SLUGS } from './lib/guidePaths'
import { toArticleDoc, toCmsCard } from './sanity/mappers'
import { seedCmsArticle, unseedCmsArticle } from './sanity/queries'

export { APPROVED_ARTICLE_SLUG, APPROVED_ARTICLE_PATH, APPROVED_ARTICLE_SLUGS, CANONICAL_ORIGIN }

export class PublishedArticleNotFound extends Error {}

// The ordinary article mapper intentionally normalizes invalid canonical values. For
// this security boundary inspect the raw, published post before applying that mapper.
// Keep this projection aligned with the reader's CMS article query.
const postProjection = `{
  _id, title, "slug": slug.current, excerpt, contentType, isMostLoved, heroImage,
  bigFeatureImage, "articleLabel": articleLabel->{_id, name}, topGuidesBadge, topGuidesTextTone,
  intro, body, articleRelatedGuides, sources, keywordTags, sidebarCta,
  "seo": seo{title, description, canonicalPath, openGraphImage, noIndex},
  "categories": categories[]->{title, filterKey},
  "relatedPosts": relatedPosts[]->{_id, title, "slug": slug.current, excerpt, contentType,
    isMostLoved, heroImage, "articleLabel": articleLabel->{_id, name},
    "categories": categories[]->{title, filterKey}}
}`

function requireNonempty(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Approved article prerender refused: missing ${label}`)
  }
}

// These are redirect sources, not published canonical destinations. Keep in sync
// with the redirects in vercel.json, including aliases not covered by guidePaths.
const reservedSlugs = new Set<string>([...LEGACY_TRENDS_SLUGS, 'go-big-or-shop-small'])
function validSlug(slug: unknown): slug is string {
  return typeof slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && !reservedSlugs.has(slug)
}

const responsiveImageSchema = z.object({
  alt: z.string().nullish(), focalPoint: z.string().nullish(),
}).nullish()
const cardSchema = z.object({
  category: z.string(), title: z.string(), excerpt: z.string().nullish(), cta: z.string(),
  image: z.string().min(1), alt: z.string(), to: z.string().min(1),
  badge: z.string().nullish(), responsiveImage: responsiveImageSchema,
})
const inlineSchema = z.object({ text: z.string(), href: z.string().optional() })
const textBlockSchema = z.object({ text: z.string(), inline: z.array(inlineSchema).optional() })
const blockSchema = z.discriminatedUnion('type', [
  textBlockSchema.extend({ type: z.literal('p') }),
  textBlockSchema.extend({ type: z.literal('h2'), toc: z.string() }),
  textBlockSchema.extend({ type: z.literal('h3') }),
  textBlockSchema.extend({ type: z.literal('h4') }),
  textBlockSchema.extend({ type: z.literal('blockquote') }),
  z.object({ type: z.literal('list'), ordered: z.boolean(), items: z.array(textBlockSchema) }),
  z.object({ type: z.literal('note'), label: z.string(), text: z.string() }),
  z.object({ type: z.literal('deflist'), items: z.array(z.object({ term: z.string(), def: z.string() })) }),
  z.object({ type: z.literal('image'), src: z.string(), mobileSrc: z.string().optional(), alt: z.string(), caption: z.string().nullish(), note: z.string().nullish() }),
  z.object({ type: z.literal('table'), rows: z.array(z.object({ cells: z.array(z.object({
    isHeader: z.boolean(), paragraphs: z.array(z.object({ text: z.string(), inline: z.array(inlineSchema) })),
  })) })) }),
])
// Check the complete mapped shape consumed by React, not just the metadata. A
// record that maps without throwing can still contain an object where JSX needs
// a string, or a malformed body block that would fail the request-time renderer.
const articleSchema = z.object({
  slug: z.string(), category: z.string(), badge: z.string().nullish(), title: z.string(), subtitle: z.string(),
  hero: z.string(), heroImage: responsiveImageSchema, shareTitle: z.string().nullish(),
  shareDescription: z.string().nullish(), shareImage: z.string().nullish(), shareImageAlt: z.string().nullish(),
  canonicalPath: z.string().nullish(), categories: z.array(z.string()), keywordTags: z.array(z.string()),
  cta: z.object({ title: z.string(), label: z.string(), image: z.string(), background: z.string().nullish(), to: z.string().nullish() }).nullish(),
  intro: z.array(blockSchema), body: z.array(blockSchema),
  articleRelatedGuides: z.array(z.object({ title: z.string(), url: z.string() })).optional(),
  sources: z.array(z.object({ citation: z.string(), url: z.string() })).optional(),
  related: z.array(cardSchema).optional(),
})

/** Cards are optional. A broken or deleted reference must not poison its host guide. */
function safeCards(posts: unknown, currentSlug: string) {
  if (!Array.isArray(posts)) return []
  const counts = new Map<string, number>()
  for (const post of posts) {
    if (post && typeof post === 'object' && typeof post.slug === 'string') {
      counts.set(post.slug, (counts.get(post.slug) ?? 0) + 1)
    }
  }
  return posts.flatMap((post) => {
    try {
      if (!post || typeof post !== 'object' || !validSlug(post.slug) || post.slug === currentSlug
        || counts.get(post.slug) !== 1 || typeof post._id !== 'string' || !post._id.trim()
        || post._id.startsWith('drafts.') || post._id.startsWith('versions.')) return []
      if (post.categories != null && !Array.isArray(post.categories)) return []
      const card = toCmsCard(post as CmsPost)
      return cardSchema.safeParse(card).success && card.title.trim() ? [card] : []
    } catch {
      return []
    }
  })
}

/** Validate one raw published record identically for sitemap and renderer. */
function preparePublishedArticle(value: unknown, expectedSlug: string) {
  if (!value || typeof value !== 'object') throw new Error('Approved article prerender refused: invalid published article')
  const post = value as CmsPost
  if (!validSlug(post.slug) || post.slug !== expectedSlug || typeof post._id !== 'string' || !post._id.trim()
    || post._id.startsWith('drafts.') || post._id.startsWith('versions.')) {
    throw new Error('Approved article prerender refused: unpublished article or slug mismatch')
  }
  if ((post.categories != null && (!Array.isArray(post.categories)
      || post.categories.some((category) => category != null && (typeof category !== 'object' || Array.isArray(category)))))
    || (post.intro != null && !Array.isArray(post.intro))
    || (post.body != null && !Array.isArray(post.body))
    || (post.seo != null && (typeof post.seo !== 'object' || Array.isArray(post.seo)))) {
    throw new Error('Approved article prerender refused: malformed article content')
  }
  if (post.seo?.canonicalPath != null && post.seo.canonicalPath !== `/guides/${expectedSlug}`) {
    throw new Error('Approved article prerender refused: canonical path mismatch')
  }
  requireNonempty(post.title, 'title')
  requireNonempty(post.excerpt, 'excerpt')
  // Related references are optional and independently validated; isolate them
  // before mapping so one malformed referenced post cannot reject this article.
  let mapped: ArticleDoc | null
  try {
    mapped = toArticleDoc({ ...post, relatedPosts: [] })
  } catch {
    throw new Error('Approved article prerender refused: malformed article content')
  }
  if (!mapped) throw new Error('Approved article prerender refused: missing hero image or article')
  const related = safeCards(post.relatedPosts, expectedSlug)
  let doc: ArticleDoc
  try {
    doc = publicSnapshot({ ...mapped, related: related.length ? related : undefined })
  } catch {
    throw new Error('Approved article prerender refused: malformed article content')
  }
  if (!articleSchema.safeParse(doc).success) throw new Error('Approved article prerender refused: malformed article content')
  requireNonempty(doc.hero, 'hero image')
  if (!hasArticleBodyContent(doc.body)) throw new Error('Approved article prerender refused: empty article body')
  const meta = articleMetadata(doc)
  if (!isArticleIndexable(doc) || meta.noIndex !== false || meta.canonical !== `${CANONICAL_ORIGIN}/guides/${expectedSlug}`) {
    throw new Error('Approved article prerender refused: metadata is not approved for the exact canonical URL')
  }
  requireNonempty(meta.title, 'metadata title')
  requireNonempty(meta.description, 'metadata description')
  requireNonempty(meta.image, 'share image')
  return { doc, meta }
}

function hasRenderedBodyText(doc: ArticleDoc, html: string) {
  // Inline spans may split text with markup. Look for at least one nonblank
  // reader-visible body segment, escaped exactly as React emits it.
  const pieces: string[] = []
  for (const block of doc.body) {
    if (block.type === 'p' || block.type === 'blockquote') {
      pieces.push(...(block.inline?.length ? block.inline.map((part) => part.text) : [block.text]))
    } else if (block.type === 'note') {
      pieces.push(block.text)
    } else if (block.type === 'list') {
      for (const item of block.items) pieces.push(...(item.inline?.length ? item.inline.map((part) => part.text) : [item.text]))
    } else if (block.type === 'deflist') {
      for (const item of block.items) pieces.push(item.term, item.def)
    }
  }
  return pieces.some((piece) => piece.trim() && html.includes(renderToStaticMarkup(<>{piece.trim()}</>)))
}

/** Only mapped, reader-visible article fields cross the server/client boundary. */
function publicSnapshot(article: ArticleDoc): ArticleDoc {
  return JSON.parse(JSON.stringify({
    slug: article.slug, category: article.category, badge: article.badge, title: article.title,
    subtitle: article.subtitle, readTime: article.readTime, hero: article.hero, heroImage: article.heroImage,
    shareTitle: article.shareTitle, shareDescription: article.shareDescription, shareImage: article.shareImage,
    shareImageAlt: article.shareImageAlt, canonicalPath: article.canonicalPath,
    categories: article.categories, keywordTags: article.keywordTags, noIndex: article.noIndex,
    cta: article.cta, intro: article.intro, body: article.body, articleRelatedGuides: article.articleRelatedGuides,
    sources: article.sources, related: article.related, popularRelated: article.popularRelated,
  })) as ArticleDoc
}

/** The build and sitemap consume the same validated canonical inventory. */
export async function listPublishedArticleSlugs() {
  return listIndexablePublishedArticleSlugs()
}

/** A sitemap entry must meet the same public-content guards as the article renderer. */
export async function listIndexablePublishedArticleSlugs() {
  if (!sanityClient) throw new Error('Sitemap refused: published CMS unavailable')
  let posts: unknown
  try {
    posts = await sanityClient.fetch<unknown>(
      `*[_type == "post" && defined(slug.current)] | order(slug.current asc) ${postProjection}`,
    )
  } catch {
    // The API logs this error; do not forward provider details or CMS content.
    throw new Error('Sitemap refused: published CMS unavailable')
  }
  // A failed fetch or an invalid top-level CMS response is an outage, not an
  // empty, successful sitemap. An actual empty array is a valid inventory.
  if (!Array.isArray(posts)) throw new Error('Sitemap refused: invalid published CMS inventory')
  const counts = new Map<string, number>()
  for (const post of posts) {
    if (post && typeof post === 'object' && typeof post.slug === 'string') {
      counts.set(post.slug, (counts.get(post.slug) ?? 0) + 1)
    }
  }
  return posts.flatMap((post) => {
    const slug = post && typeof post === 'object' ? post.slug : undefined
    if (!validSlug(slug) || counts.get(slug) !== 1) return []
    try {
      preparePublishedArticle(post, slug)
      return [slug]
    } catch {
      // Do not log malformed CMS content or let one record hide healthy guides.
      return []
    }
  })
}

/** Accept a real published CMS record only, never a fallback or draft. */
export async function renderApprovedArticle(slug: string = APPROVED_ARTICLE_SLUG) {
  if (!validSlug(slug)) throw new Error('Article prerender refused: invalid slug')
  if (!sanityClient) throw new Error('Approved article prerender refused: published CMS unavailable')
  // The configured client uses perspective: published, useCdn: false and no credentials.
  const [posts, popularPosts] = await Promise.all([
    sanityClient.fetch<CmsPost[]>(`*[_type == "post" && slug.current == $slug] ${postProjection}`, { slug })
      .catch(() => { throw new Error('Approved article prerender refused: published CMS unavailable') }),
    sanityClient.fetch<CmsPost[]>(`*[_type == "post" && isMostLoved == true && defined(slug.current) && slug.current != $slug] | order(_updatedAt desc)[0...6] ${postProjection}`, { slug }).catch(() => []),
  ])
  if (Array.isArray(posts) && posts.length === 0) throw new PublishedArticleNotFound(`Published article not found: ${slug}`)
  if (!Array.isArray(posts) || posts.length !== 1) {
    throw new Error(`Approved article prerender refused: published article unavailable or slug mismatch: ${slug}`)
  }
  let prepared: ReturnType<typeof preparePublishedArticle>
  try {
    prepared = preparePublishedArticle(posts[0], slug)
  } catch (error) {
    // Validation errors contain only fixed labels; mapper errors may contain CMS
    // values, so do not pass arbitrary exceptions to the API's error logger.
    if (error instanceof Error && error.message.startsWith('Approved article prerender refused:')) throw error
    throw new Error('Approved article prerender refused: malformed article content')
  }
  const doc = publicSnapshot({ ...prepared.doc, popularRelated: safeCards(popularPosts, slug) })
  const meta = prepared.meta

  // Article reads this per-slug cache synchronously; no browser effect is needed for SSR.
  seedCmsArticle(doc)
  let router: ReturnType<typeof createMemoryRouter> | undefined
  try {
    router = createMemoryRouter([
      { element: <Root />, children: [{ path: '/guides/:slug', element: <Article /> }] },
    ], { initialEntries: [`/guides/${slug}`] })
    const html = renderToString(<RouterProvider router={router} />)
    if ((html.match(/<h1(?:\s|>)/g) ?? []).length !== 1 || !html.includes('<footer') || !hasRenderedBodyText(doc, html)) {
      throw new Error(`Approved article prerender refused: article or shared shell failed to render: ${slug}`)
    }
    return { html, doc, meta, structuredData: articleStructuredData(doc) }
  } finally {
    router?.dispose()
    unseedCmsArticle(doc.slug)
  }
}

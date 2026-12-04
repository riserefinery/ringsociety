import { sanityClient } from './client'
import { setCachedCoreNavigationTitles } from './coreNavigationCache'
import { toArticleDoc, toCmsCards } from './mappers'
import type { CmsPageDocument, CmsPost, CmsSiteSettings, CmsTopGuidesDocument } from './types'
import type { Article, ArticleDoc } from '../lib/content'

export type CmsCorePageType = 'blogLanding' | 'missionPage' | 'contactPage'
export type CorePageSnapshot = {
  cards: Article[]
  pages: Partial<Record<CmsCorePageType, CmsPageDocument | null>>
  topGuides: CmsTopGuidesDocument | null
  siteSettings: CmsSiteSettings | null
}

// A render-local/public build snapshot supplies the initial paint, never a token or draft.
// Normal effects still request fresh CMS data after the client mounts.
let coreSnapshot: CorePageSnapshot | null = null
export function seedCorePageSnapshot(snapshot: CorePageSnapshot | null) {
  coreSnapshot = snapshot
  setCachedCoreNavigationTitles((snapshot?.cards ?? []).flatMap((card) =>
    card.to && card.title ? [[card.to, card.title] as [string, string]] : []))
}
export function getCachedCmsArticleCards() { return coreSnapshot?.cards ?? null }
export function getCachedCmsPage(type: CmsCorePageType) { return coreSnapshot?.pages[type] ?? null }
export function getCachedCmsTopGuidesPage() { return coreSnapshot?.topGuides ?? null }
export function getCachedCmsSiteSettings() { return coreSnapshot?.siteSettings ?? null }

const articleRequestCache = new Map<string, Promise<ReturnType<typeof toArticleDoc> | null>>()
const articleResultCache = new Map<string, ReturnType<typeof toArticleDoc> | null>()
let topGuidesRequestCache: Promise<CmsTopGuidesDocument | null> | null = null

const postProjection = `{
  _id,
  title,
  "slug": slug.current,
  excerpt,
  contentType,
  isMostLoved,
  heroImage,
  bigFeatureImage,
  "articleLabel": articleLabel->{_id, name},
  topGuidesBadge,
  topGuidesTextTone,
  intro,
  body,
  articleRelatedGuides,
  sources,
  keywordTags,
  sidebarCta,
  "seo": seo{title, description, canonicalPath, openGraphImage, noIndex},
  "categories": categories[]->{title, filterKey},
  "relatedPosts": relatedPosts[]->{
    _id,
    title,
    "slug": slug.current,
    excerpt,
    contentType,
    isMostLoved,
    heroImage,
    "articleLabel": articleLabel->{_id, name},
    "categories": categories[]->{title, filterKey}
  }
}`

export async function getCmsArticleCards() {
  if (!sanityClient) return getCachedCmsArticleCards() ?? []

  try {
    const posts = await sanityClient.fetch<CmsPost[]>(
      `*[_type == "post" && defined(slug.current)] | order(_updatedAt desc) ${postProjection}`,
    )
    return toCmsCards(posts)
  } catch {
    return getCachedCmsArticleCards() ?? []
  }
}

export async function getCmsArticle(slug: string | undefined) {
  if (!sanityClient || !slug) return null

  const cached = articleRequestCache.get(slug)
  if (cached) return cached

  const request = (async () => {
    try {
    const [post, popularPosts] = await Promise.all([
      sanityClient.fetch<CmsPost | null>(
        `*[_type == "post" && slug.current == $slug][0] ${postProjection}`,
        { slug },
      ),
      sanityClient.fetch<CmsPost[]>(
        `*[_type == "post" && isMostLoved == true && defined(slug.current) && slug.current != $slug] | order(_updatedAt desc)[0...6] ${postProjection}`,
        { slug },
      ),
    ])
    const article = post ? toArticleDoc(post) : null
      return article ? { ...article, popularRelated: toCmsCards(popularPosts) } : null
    } catch {
      return null
    }
  })()
  const trackedRequest = request.then((article) => {
    articleResultCache.set(slug, article)
    return article
  })
  articleRequestCache.set(slug, trackedRequest)
  return trackedRequest
}

/** Return a prewarmed post synchronously when a prior card interaction completed its CMS request. */
export function getCachedCmsArticle(slug: string | undefined) {
  return slug ? articleResultCache.get(slug) ?? null : null
}

/** Keep the approved static page and its first browser render on the same public CMS snapshot. */
export function seedCmsArticle(article: ArticleDoc) {
  articleResultCache.set(article.slug, article)
  articleRequestCache.set(article.slug, Promise.resolve(article))
}

/** Release a temporary server-render seed after the synchronous render has finished. */
export function unseedCmsArticle(slug: string) {
  articleResultCache.delete(slug)
  articleRequestCache.delete(slug)
}

/** Prewarm the CMS record before a card navigation without blocking the interaction. */
export function prefetchCmsArticle(slug: string | undefined) {
  if (slug) void getCmsArticle(slug)
}

const pageProjection = `{headline, introduction, eyebrow, heroImage, supportEmail, responseTime}`

const topGuidesProjection = `{
  headline,
  introduction,
  eyebrow,
  heroImage,
  supportEmail,
  responseTime,
  "selectedPosts": selectedPosts[]{
    _key,
    "postId": @._ref,
    "post": @->{
      _id,
      title,
      "slug": slug.current,
      excerpt,
      contentType,
      isMostLoved,
      heroImage,
      bigFeatureImage,
      "articleLabel": articleLabel->{_id, name},
      topGuidesBadge,
      topGuidesTextTone,
      "categories": categories[]->{title, filterKey}
    }
  }
}`

export async function getCmsPage(documentType: CmsCorePageType | 'topGuidesLanding') {
  if (!sanityClient) return documentType === 'topGuidesLanding' ? getCachedCmsTopGuidesPage() : getCachedCmsPage(documentType)

  try {
    return await sanityClient.fetch<CmsPageDocument | null>(`*[_type == $documentType][0] ${pageProjection}`, { documentType })
  } catch {
    return documentType === 'topGuidesLanding' ? getCachedCmsTopGuidesPage() : getCachedCmsPage(documentType)
  }
}

export async function getCmsTopGuidesPage() {
  if (!sanityClient) return getCachedCmsTopGuidesPage()

  if (topGuidesRequestCache) return topGuidesRequestCache

  topGuidesRequestCache = sanityClient
    .fetch<CmsTopGuidesDocument | null>(`*[_type == "topGuidesLanding"][0] ${topGuidesProjection}`)
    .then((page) => page?.selectedPosts?.length ? page : getCachedCmsTopGuidesPage() ?? page)
    .catch(() => getCachedCmsTopGuidesPage())

  return topGuidesRequestCache
}

export async function getCmsSiteSettings() {
  if (!sanityClient) return getCachedCmsSiteSettings()

  try {
    return await sanityClient.fetch<CmsSiteSettings | null>(' *[_type == "siteSettings"][0]{helloBarText}')
  } catch {
    return getCachedCmsSiteSettings()
  }
}

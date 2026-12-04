import { renderToString } from 'react-dom/server'
import { createMemoryRouter, RouterProvider } from 'react-router'
import Root from './app/Root'
import { corePageRoutes } from './app/corePageRoutes'
import { corePageMetadata, routeMeta } from './lib/corePageSeo'
import { pillarGuides } from './lib/content'
import { sanityClient } from './sanity/client'
import { toCmsCards, toTopGuideRows } from './sanity/mappers'
import type { CorePageSnapshot } from './sanity/queries'
import { CorePageSnapshotContext } from './sanity/corePageContext'
import type { CmsPageDocument, CmsPost, CmsResponsiveImage, CmsTopGuidesDocument } from './sanity/types'

export const CORE_PAGE_PATHS = Object.keys(routeMeta)

// Deliberately limited to fields displayed on these pages. Never fetch article bodies,
// private fields, credentials, or drafts/versions. The configured client is published-only.
const cardProjection = `{
  _id, title, "slug": slug.current, excerpt, contentType, isMostLoved,
  heroImage, bigFeatureImage, "articleLabel": articleLabel->{_id, name},
  topGuidesBadge, topGuidesTextTone, "categories": categories[]->{title, filterKey}
}`
const pageProjection = '{_id, headline, introduction, eyebrow, heroImage, supportEmail, responseTime}'
const topProjection = `{
  _id, headline, introduction, eyebrow, heroImage, supportEmail, responseTime,
  "selectedPosts": selectedPosts[]{_key, "postId": @._ref, "post": @->${cardProjection}}
}`
type Fetcher = (query: string, params?: Record<string, unknown>) => Promise<unknown>
type WithId = { _id?: string }

function requirePublished(value: WithId | null | undefined, label: string) {
  if (!value || typeof value._id !== 'string' || !value._id || /^(drafts|versions)\./.test(value._id)) {
    throw new Error(`Core prerender refused: invalid or non-published ${label}`)
  }
}

// Sanitize even if a test/mock or future query returns extra properties.
function publicImage(image: CmsResponsiveImage | undefined): CmsResponsiveImage | undefined {
  if (!image) return undefined
  const asset = (value?: { asset?: { _ref?: string } }) => value?.asset?._ref
    ? { asset: { _ref: value.asset._ref } } : undefined
  return { mainImage: asset(image.mainImage), mobileImage: asset(image.mobileImage),
    tabletImage: asset(image.tabletImage), xlImage: asset(image.xlImage), alt: image.alt, focalPoint: image.focalPoint }
}
function publicPage(page: (CmsPageDocument & WithId) | null, label: string): CmsPageDocument | null {
  if (!page) return null
  requirePublished(page, label)
  return { headline: page.headline, introduction: page.introduction, eyebrow: page.eyebrow,
    heroImage: publicImage(page.heroImage), supportEmail: page.supportEmail, responseTime: page.responseTime }
}
function publicPost(post: CmsPost): CmsPost {
  requirePublished(post, 'post')
  if (!post.slug || /[/?#\s]/.test(post.slug) || post.slug === '.' || post.slug === '..'
    || !post.title?.trim() || !post.excerpt?.trim() || !post.heroImage?.mainImage?.asset?._ref) {
    throw new Error('Core prerender refused: published post missing slug, title, excerpt, or hero')
  }
  if (post.articleLabel?._id) requirePublished(post.articleLabel, 'article label')
  return { _id: post._id, slug: post.slug, title: post.title, excerpt: post.excerpt,
    contentType: post.contentType, isMostLoved: post.isMostLoved, heroImage: publicImage(post.heroImage),
    bigFeatureImage: publicImage(post.bigFeatureImage), topGuidesBadge: post.topGuidesBadge,
    topGuidesTextTone: post.topGuidesTextTone,
    articleLabel: post.articleLabel ? { name: post.articleLabel.name } : undefined,
    categories: post.categories?.map(({ title, filterKey }) => ({ title, filterKey })) }
}

/** Fetch once before any rendering; an unavailable CMS is a build failure, not stale output. */
export async function loadCorePageSnapshot(fetcher?: Fetcher): Promise<CorePageSnapshot> {
  if (!fetcher && !sanityClient) throw new Error('Core prerender refused: published CMS unavailable')
  if (!fetcher && (import.meta.env.VITE_SANITY_PROJECT_ID !== 'p1o8iwkt' || import.meta.env.VITE_SANITY_DATASET !== 'production')) {
    throw new Error('Core prerender requires the Ring Society production CMS dataset')
  }
  const fetchPublic: Fetcher = fetcher ?? ((query, params) => sanityClient!.fetch(query, params))
  const [rawPosts, rawBlog, rawMission, rawContact, rawTop, rawSettings] = await Promise.all([
    fetchPublic(`*[_type == "post" && defined(slug.current)] | order(_updatedAt desc) ${cardProjection}`),
    fetchPublic(`*[_type == "blogLanding"][0] ${pageProjection}`),
    fetchPublic(`*[_type == "missionPage"][0] ${pageProjection}`),
    fetchPublic(`*[_type == "contactPage"][0] ${pageProjection}`),
    fetchPublic(`*[_type == "topGuidesLanding"][0] ${topProjection}`),
    fetchPublic('*[_type == "siteSettings"][0]{_id, helloBarText}'),
  ])
  if (!Array.isArray(rawPosts) || !rawPosts.length) throw new Error('Core prerender refused: no published CMS posts')
  const posts = (rawPosts as CmsPost[]).map(publicPost)
  if (new Set(posts.map((post) => post.slug)).size !== posts.length) throw new Error('Core prerender refused: duplicate published slugs')
  const cards = toCmsCards(posts)
  if (cards.length !== posts.length) throw new Error('Core prerender refused: incomplete published cards')
  const top = rawTop as (CmsTopGuidesDocument & WithId) | null
  const topPage = publicPage(top, 'top guides page')
  let selected = top?.selectedPosts
  // A missing/empty Top Guides document uses the established order, but never stale
  // local copy for a published post. Only include posts found in the public dataset.
  if (!selected?.length) {
    selected = pillarGuides.flatMap((guide, index) => {
      const post = posts.find((candidate) => candidate.slug === guide.slug)
      return post ? [{ _key: `fallback-${index}`, postId: post._id, post }] : []
    })
  }
  const selectedPosts = selected.map((item) => {
    if (!item?.post) throw new Error('Core prerender refused: unresolved Top Guides reference')
    const post = publicPost(item.post)
    if (!posts.some((candidate) => candidate._id === post._id && candidate.slug === post.slug)) {
      throw new Error('Core prerender refused: Top Guides post not in published results')
    }
    return { _key: item._key, postId: post._id, post }
  })
  if (!selectedPosts.length || toTopGuideRows(selectedPosts).length !== selectedPosts.length) {
    throw new Error('Core prerender refused: invalid Top Guides selection')
  }
  const settings = rawSettings as ({ helloBarText?: string } & WithId) | null
  if (settings) requirePublished(settings, 'site settings')
  return {
    cards,
    pages: {
      blogLanding: publicPage(rawBlog as (CmsPageDocument & WithId) | null, 'resources page'),
      missionPage: publicPage(rawMission as (CmsPageDocument & WithId) | null, 'mission page'),
      contactPage: publicPage(rawContact as (CmsPageDocument & WithId) | null, 'contact page'),
    },
    topGuides: { ...topPage, selectedPosts },
    siteSettings: settings ? { helloBarText: settings.helloBarText } : null,
  }
}

/** Render the real shared route and components using a previously loaded public snapshot. */
export function renderCorePage(path: string, snapshot: CorePageSnapshot) {
  const meta = corePageMetadata(path)
  if (!meta || meta.path !== path) throw new Error(`Core prerender refused: unsupported route ${path}`)
  const router = createMemoryRouter([{ path: '/', Component: Root, children: corePageRoutes }], { initialEntries: [path] })
  try {
    const html = renderToString(<CorePageSnapshotContext.Provider value={snapshot}><RouterProvider router={router} /></CorePageSnapshotContext.Provider>)
    if (!/<h1(?:\s|>)/.test(html) || !html.includes('<footer') || !html.includes('<main')) {
      throw new Error(`Core prerender refused: missing page or shared shell: ${path}`)
    }
    return { html, meta, snapshot }
  } finally {
    router.dispose()
  }
}

import type { ArticleDoc } from './content'
import { articleMetadata, hasArticleBodyContent, isArticleIndexable } from './articleSeo'
import { seedCmsArticle } from '../sanity/queries'

export const APPROVED_ARTICLE_SNAPSHOT_ID = 'ring-society-approved-article'

type RecordValue = Record<string, unknown>
const isRecord = (value: unknown): value is RecordValue =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const isString = (value: unknown): value is string => typeof value === 'string'
const nonempty = (value: unknown): value is string => isString(value) && Boolean(value.trim())
// Optional CMS fields can be absent or null in a serialized published snapshot.
const optional = (value: unknown, check: (value: unknown) => boolean) => value == null || check(value)
const arrayOf = (value: unknown, check: (value: unknown) => boolean) => Array.isArray(value) && value.every(check)
const isBoolean = (value: unknown) => typeof value === 'boolean'

function isResponsiveImage(value: unknown): boolean {
  if (!isRecord(value)) return false
  const image = (value: unknown) => isRecord(value) && optional(value.asset, (asset) =>
    isRecord(asset) && optional(asset._ref, isString) && optional(asset._type, isString))
  return optional(value.alt, isString) && optional(value.focalPoint, isString)
    && ['mainImage', 'mobileImage', 'tabletImage', 'xlImage'].every((key) => optional(value[key], image))
}

function isInline(value: unknown): boolean {
  return isRecord(value) && isString(value.text)
    && optional(value.strong, isBoolean) && optional(value.em, isBoolean)
    && optional(value.code, isBoolean) && optional(value.href, isString)
}

function isArticleBlock(value: unknown): boolean {
  if (!isRecord(value)) return false
  const inline = () => optional(value.inline, (parts) => arrayOf(parts, isInline))
  switch (value.type) {
    case 'p': return isString(value.text) && inline() && optional(value.muted, isBoolean)
    case 'h2': return isString(value.text) && isString(value.toc) && inline()
    case 'h3': case 'h4': case 'blockquote': return isString(value.text) && inline()
    case 'note': return isString(value.label) && isString(value.text)
    case 'image': return nonempty(value.src) && isString(value.alt) && optional(value.mobileSrc, isString)
      && optional(value.caption, isString) && optional(value.note, isString)
      && optional(value.displayStyle, (style) => style === 'editorial')
    case 'list': return isBoolean(value.ordered) && arrayOf(value.items, (item) =>
      isRecord(item) && isString(item.text) && optional(item.inline, (parts) => arrayOf(parts, isInline)))
    case 'deflist': return arrayOf(value.items, (item) => isRecord(item) && isString(item.term) && isString(item.def))
    case 'table': {
      const span = (max: number) => (value: unknown) =>
        typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max
      return arrayOf(value.rows, (row) => isRecord(row) && arrayOf(row.cells, (cell) =>
        isRecord(cell) && isBoolean(cell.isHeader) && optional(cell.colSpan, span(1000))
        && optional(cell.rowSpan, span(65534)) && arrayOf(cell.paragraphs, (paragraph) =>
          isRecord(paragraph) && isString(paragraph.text) && arrayOf(paragraph.inline, isInline))))
    }
    default: return false
  }
}

function isCard(value: unknown): boolean {
  return isRecord(value) && isString(value.category) && isString(value.title) && isString(value.cta)
    && isString(value.image) && isString(value.alt) && optional(value.excerpt, isString)
    && optional(value.to, isString) && optional(value.badge, isString) && optional(value.dark, isBoolean)
    && optional(value.responsiveImage, isResponsiveImage)
}

function isArticleSnapshot(value: unknown): value is ArticleDoc {
  if (!isRecord(value)) return false
  return nonempty(value.slug) && nonempty(value.title) && nonempty(value.subtitle) && nonempty(value.hero)
    && isString(value.category) && isString(value.readTime)
    && arrayOf(value.categories, isString) && arrayOf(value.keywordTags, isString)
    && arrayOf(value.intro, isArticleBlock) && arrayOf(value.body, isArticleBlock)
    && optional(value.badge, isString) && optional(value.heroImage, isResponsiveImage)
    && optional(value.shareTitle, isString) && optional(value.shareDescription, isString)
    && optional(value.shareImage, isString) && optional(value.shareImageAlt, isString)
    && optional(value.canonicalPath, isString) && optional(value.noIndex, isBoolean)
    && optional(value.cta, (cta) => isRecord(cta) && isString(cta.title) && isString(cta.label)
      && isString(cta.image) && optional(cta.background, isString) && optional(cta.to, isString))
    && optional(value.articleRelatedGuides, (guides) => arrayOf(guides, (guide) =>
      isRecord(guide) && isString(guide.title) && isString(guide.url)))
    && optional(value.sources, (sources) => arrayOf(sources, (source) =>
      isRecord(source) && isString(source.citation) && isString(source.url)))
    && optional(value.related, (cards) => arrayOf(cards, isCard))
    && optional(value.popularRelated, (cards) => arrayOf(cards, isCard))
}

export function bootstrapApprovedArticleSnapshot() {
  const pathname = window.location.pathname
  if (!/^\/guides\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pathname)) return
  const element = document.getElementById(APPROVED_ARTICLE_SNAPSHOT_ID)
  if (!element?.textContent) return
  try {
    const article: unknown = JSON.parse(element.textContent)
    if (!isArticleSnapshot(article) || `/guides/${article.slug}` !== pathname) return
    // Validate the production canonical path and excluded slugs, not the current
    // host's SEO status. Preview indexing remains controlled by SEO and headers.
    if (!isArticleIndexable(article) || !hasArticleBodyContent(article.body)) return
    const meta = articleMetadata(article, window.location.hostname)
    if (!nonempty(meta.title) || !nonempty(meta.description) || !nonempty(meta.image)) return
    seedCmsArticle(article)
  } catch {
    // Invalid or missing snapshots retain the existing published-CMS lookup.
  }
}

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { motion, useReducedMotion } from 'motion/react'
import {
  getRelated,
  filterKeyForCategory,
  readingTimeFor,
  defaultArticleCta,
  type ArticleBlock,
  type ArticleCta,
  type ArticleInline,
  type ArticleDoc,
  type ArticleRelatedGuide,
  type ArticleSource,
} from '../lib/content'
import { shareArrow } from '../lib/assets'
import { ArticleLabel, GuideCard, Newsletter, Reveal, Stagger, RevealItem, serif } from '../components'
import ResponsiveImage from '../components/ResponsiveImage'
import ArticleCallout from '../components/ArticleCallout'
import { getCachedCmsArticle, getCmsArticle, prefetchCmsArticle } from '../sanity/queries'
import { fadeUp, staggerContainer } from '../lib/motion'
import { articleDocumentTitle, articleMetadata, articleStructuredData, SITE_ROBOTS_BASELINE } from '../lib/articleSeo'

/* ---------- icons ---------- */

/** Blurred-glass circle with a magnifier — the in-article image zoom control. */
function ZoomIcon({ className = '' }: { className?: string }) {
  return (
    <span
      className={`grid h-[33px] w-[33px] place-items-center rounded-full border border-[#e7e6e6] ${className}`}
      style={{ background: 'rgba(252,246,242,0.8)', backdropFilter: 'blur(3px)' }}
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
        <circle cx="7" cy="6.5" r="4.6" stroke="black" strokeWidth="1.4" />
        <line x1="10.4" y1="10" x2="14.4" y2="14" stroke="black" strokeWidth="1.4" strokeLinecap="round" />
        <line x1="5" y1="6.5" x2="9" y2="6.5" stroke="black" strokeWidth="1.2" strokeLinecap="round" />
        <line x1="7" y1="4.5" x2="7" y2="8.5" stroke="black" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    </span>
  )
}

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

/* ---------- shared building blocks ---------- */

/* ---------- lightbox gallery ---------- */

type GalleryImage = { src: string; mobileSrc?: string; alt: string; caption?: string }

function Lightbox({
  images,
  index,
  onClose,
  onIndex,
}: {
  images: GalleryImage[]
  index: number
  onClose: () => void
  onIndex: (i: number) => void
}) {
  const current = images[index]
  const [loadedSource, setLoadedSource] = useState<{ asset: string; src: string } | null>(null)
  const visibleSrc = loadedSource?.asset === current.src ? loadedSource.src : current.src
  const prev = () => onIndex((index - 1 + images.length) % images.length)
  const next = () => onIndex((index + 1) % images.length)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft') prev()
      if (e.key === 'ArrowRight') next()
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  })

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: current.alt, url: visibleSrc })
      } catch {
        /* dismissed */
      }
    }
  }

  const ctrl =
    'grid h-11 w-11 place-items-center rounded-full border border-white/25 text-white transition-colors hover:bg-white/10'

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-black/[0.94]"
      onClick={onClose}
    >
      {/* top bar */}
      <div className="flex items-center justify-between px-5 py-5 md:px-8" onClick={(e) => e.stopPropagation()}>
        <span className="text-[11px] font-semibold uppercase tracking-[2px] text-white/70">
          {index + 1} / {images.length}
        </span>
        <div className="flex items-center gap-3">
          <a href={visibleSrc} download className={ctrl} aria-label="Save image">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="M9 2v9m0 0 3.5-3.5M9 11 5.5 7.5M3 15h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
          {typeof navigator !== 'undefined' && 'share' in navigator && (
            <button className={ctrl} onClick={share} aria-label="Share image">
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <path d="M13 6a2 2 0 1 0-1.9-2.6L6.8 5.6a2 2 0 1 0 0 3.4l4.3 2.2A2 2 0 1 0 12 9.4L7.7 7.2a2 2 0 0 0 0-.4L12 4.6A2 2 0 0 0 13 6Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
              </svg>
            </button>
          )}
          <button className={ctrl} onClick={onClose} aria-label="Close">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="M4 4l10 10M14 4 4 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      {/* stage — clicking the backdrop around the image closes the lightbox */}
      <div className="relative flex flex-1 items-center justify-center px-5 pb-10 md:px-20">
        {images.length > 1 && (
          <button className={`${ctrl} absolute left-4 md:left-6`} onClick={(e) => { e.stopPropagation(); prev() }} aria-label="Previous image">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="M11 3 5 9l6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        <figure className="flex max-h-full flex-col items-center gap-4" onClick={(e) => e.stopPropagation()}>
          <ResponsiveImage
            key={current.src}
            fallbackSrc={current.src}
            mobileSrc={current.mobileSrc}
            alt={current.alt}
            className="max-h-[72vh] w-auto max-w-full rounded-[8px] object-contain"
            onLoad={(event) => setLoadedSource({ asset: current.src, src: event.currentTarget.currentSrc || current.src })}
          />
          {current.caption && (
            <figcaption className="max-w-[560px] text-center text-[12px] leading-[1.5] text-white/60">
              {current.caption}
            </figcaption>
          )}
        </figure>
        {images.length > 1 && (
          <button className={`${ctrl} absolute right-4 md:right-6`} onClick={(e) => { e.stopPropagation(); next() }} aria-label="Next image">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="M7 3l6 6-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </div>
    </div>
  )
}

/* ---------- body renderer ---------- */

// Only these guides have requested full-column editorial photos; retain the
// established capped presentation for editorial images in other guides.
const fullWidthEditorialGuideSlugs = new Set([
  'big-box-vs-local-vs-online-jewelers',
  'how-to-find-her-ring-size',
  'what-drives-diamond-pricing',
  'engagement-ring-trends-2027',
])

export function ArticleBody({
  intro,
  body,
  onZoom,
  galleryIndexOf,
  fullWidthEditorialImages = false,
}: {
  intro: ArticleBlock[]
  body: ArticleBlock[]
  onZoom: (i: number) => void
  galleryIndexOf: (src: string) => number
  fullWidthEditorialImages?: boolean
}) {
  const Divider = () => <div className="h-px w-full bg-[#abb7b1]/20" />

  const renderInline = (inline: ArticleInline[] | undefined, fallback: string) => {
    const segments = inline?.length ? inline : [{ text: fallback }]
    return segments.map((segment, index) => {
      let content: React.ReactNode = segment.text
      if (segment.code) content = <code className="rounded bg-[#f3f0ec] px-1.5 py-0.5 text-[0.9em]">{content}</code>
      if (segment.strong) content = <strong>{content}</strong>
      if (segment.em) content = <em>{content}</em>
      if (segment.href) {
        const external = /^https?:\/\//i.test(segment.href)
        content = (
          <a
            href={segment.href}
            className="underline decoration-[#244737]/50 underline-offset-4 transition-colors hover:text-[#244737] hover:decoration-[#244737]"
            {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
          >
            {content}
          </a>
        )
      }
      return <span key={`${key}-${index}`}>{content}</span>
    })
  }

  const renderBlock = (block: ArticleBlock, key: number) => {
    switch (block.type) {
      case 'h2':
        return (
          <h2
            key={key}
            id={slugify(block.toc)}
            className="scroll-mt-[120px] text-[28px] leading-[1.18] tracking-[-0.3px] text-black md:text-[42px] md:leading-[1.2] md:tracking-normal"
            style={{ fontFamily: serif }}
          >
            {renderInline(block.inline, block.text)}
          </h2>
        )
      case 'h3':
        return (
          <h3 key={key} className="scroll-mt-[120px] text-[24px] font-medium leading-[1.3] text-black">
            {renderInline(block.inline, block.text)}
          </h3>
        )
      case 'h4':
        return (
          <h4 key={key} className="scroll-mt-[120px] text-[16px] font-semibold leading-[1.4] tracking-[0.1px] text-black md:text-[18px]">
            {renderInline(block.inline, block.text)}
          </h4>
        )
      case 'p':
        return (
          <p
            key={key}
            className={`body-copy tracking-[0.1px] md:tracking-normal ${
              block.muted ? 'text-[#7b7b7b]' : 'text-black'
            }`}
          >
            {renderInline(block.inline, block.text)}
          </p>
        )
      case 'blockquote':
        return (
          <blockquote
            key={key}
            className="border-l border-black py-1 pl-5 text-[32px] leading-[1.3] tracking-[-0.2px] text-black md:pl-7"
            style={{ fontFamily: serif }}
          >
            {renderInline(block.inline, block.text)}
          </blockquote>
        )
      case 'list': {
        const List = block.ordered ? 'ol' : 'ul'
        return (
          <List
            key={key}
            className={`body-copy flex flex-col gap-3 pl-6 text-black ${block.ordered ? 'list-decimal' : 'list-disc'}`}
          >
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{renderInline(item.inline, item.text)}</li>
            ))}
          </List>
        )
      }
      case 'note':
        return <ArticleCallout key={key} text={block.text} />
      case 'deflist':
        return (
          <dl key={key} className="flex flex-col gap-6 pl-2 md:pl-4">
            {block.items.map((it, i) => (
              <div key={i} className="flex flex-col gap-1">
                <dt className="text-[12px] font-semibold uppercase tracking-[1px] text-black">
                  {it.term}
                </dt>
                <dd className="body-copy text-[#7b7b7b]">{it.def}</dd>
              </div>
            ))}
          </dl>
        )
      case 'table': {
        // A first-row spanning header defines a real column group. Emit matching
        // colgroups so scope="colgroup" has a meaningful HTML table structure.
        const firstRow = block.rows[0]
        const hasColumnGroups = firstRow?.cells.some((cell) => (cell.colSpan ?? 1) > 1 && cell.isHeader) ?? false
        // Track physical columns, not cell indexes: a previous row's rowspan can
        // move a row's first source cell away from column zero.
        const occupied: number[] = []
        const rows = block.rows.map((row, rowIndex) => {
          const hasActiveRowSpans = occupied.some((span) => span > 0)
          let column = 0
          const cells = row.cells.map((cell, cellIndex) => {
            while (occupied[column] > 0) column++
            const startColumn = column
            const colSpan = cell.colSpan ?? 1
            for (let offset = 0; offset < colSpan; offset++) {
              occupied[column + offset] = Math.max(occupied[column + offset] ?? 0, cell.rowSpan ?? 1)
            }
            column += colSpan
            return { cell, cellIndex, startColumn, colSpan }
          })
          for (let index = 0; index < occupied.length; index++) occupied[index] = Math.max(0, (occupied[index] ?? 0) - 1)
          return { rowIndex, cells, hasActiveRowSpans }
        })
        const columnCount = rows[0]?.cells.reduce((end, cell) => Math.max(end, cell.startColumn + cell.colSpan), 0) ?? 0
        const hasMultipleColumns = rows.some((row) => row.cells.some((cell) => cell.startColumn > 0))
        const isFullWidthHeader = (row: typeof rows[number]) => row.cells.length === 1
          && row.cells[0].cell.isHeader && row.cells[0].colSpan === columnCount && columnCount > 1
          && row.cells[0].cell.paragraphs.some((paragraph) => paragraph.text.trim())
        // Only infer row labels for a table with an actual column-heading band.
        // A blank corner is fine, but each data column needs a non-empty heading.
        const firstRowIsHeadings = (rows[0]?.cells.length ?? 0) > 1 && rows[0].cells.every(({ cell }) => cell.isHeader)
        let headingEnd = firstRowIsHeadings ? 1 : 0
        while (headingEnd < rows.length && rows[headingEnd].cells.length > 0
          && rows[headingEnd].cells.every(({ cell }) => cell.isHeader) && !isFullWidthHeader(rows[headingEnd])) headingEnd++
        const hasColumnHeadings = firstRowIsHeadings && columnCount > 1
          && Array.from({ length: columnCount - 1 }, (_, index) => index + 1).every((column) =>
            rows.slice(0, headingEnd).some((row) => row.cells.some(({ cell, startColumn, colSpan }) =>
              startColumn <= column && column < startColumn + colSpan && cell.paragraphs.some((paragraph) => paragraph.text.trim()),
            )),
          )
        const groupCandidates = hasColumnHeadings ? rows.filter((row) => row.rowIndex >= headingEnd && isFullWidthHeader(row)) : []
        // Splitting a rowspan across tbody elements changes its layout. In that
        // ambiguous case, retain the legacy single tbody instead of regrouping.
        const canGroup = groupCandidates.every((row) => !row.hasActiveRowSpans
          && row.cells[0].startColumn === 0 && (row.cells[0].cell.rowSpan ?? 1) === 1)
        const groups: (typeof rows)[] = [[]]
        for (const row of rows) {
          if (canGroup && groupCandidates.includes(row)) groups.push([])
          groups[groups.length - 1].push(row)
        }
        return (
          <div
            key={key}
            role="region"
            aria-label="Scrollable comparison table"
            tabIndex={0}
            className="w-full min-w-0 max-w-full overflow-x-auto rounded-[8px] border border-[#abb7b1]/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#244737] max-md:[container-type:inline-size]"
          >
            <table className="body-copy w-full min-w-[42rem] table-auto border-collapse text-left text-black max-md:w-max max-md:min-w-full">
              {hasColumnGroups && firstRow.cells.map((cell, index) => (
                <colgroup key={index} span={cell.colSpan ?? 1} />
              ))}
              {groups.map((group, groupIndex) => <tbody key={groupIndex}>
                {group.map((row) => {
                  const cells = row.cells.map(({ cell, cellIndex, startColumn, colSpan }) => {
                    const isGroupHeader = canGroup && groupCandidates.includes(row)
                    const hasDataToRight = row.cells.some((item) => item.startColumn >= startColumn + colSpan && !item.cell.isHeader)
                    const inferredRowHeader = hasColumnHeadings && row.rowIndex >= headingEnd && startColumn === 0
                      && hasDataToRight && cell.paragraphs.some((paragraph) => paragraph.text.trim())
                    const Cell = cell.isHeader || inferredRowHeader ? 'th' : 'td'
                    const scope = isGroupHeader ? 'rowgroup'
                      : inferredRowHeader || (cell.isHeader && row.rowIndex > 0 && startColumn === 0 && hasDataToRight) ? 'row'
                      : !cell.isHeader ? undefined
                      : row.rowIndex === 0 && colSpan > 1 && hasColumnGroups ? 'colgroup'
                      : 'col'
                    // Pin only the first physical column on phones. Spanning section
                    // headers must scroll normally rather than covering other columns.
                    const stickyLabel = hasMultipleColumns && startColumn === 0 && colSpan === 1
                    // Keep each value column narrow enough to fit alongside the
                    // pinned label, rather than hiding its first words underneath it.
                    const mobileValueColumn = hasMultipleColumns && startColumn > 0 && colSpan === 1
                    return (
                      <Cell
                        key={cellIndex}
                        scope={scope}
                        colSpan={cell.colSpan}
                        rowSpan={cell.rowSpan}
                        className={`min-w-[10rem] border-b border-r border-[#abb7b1]/50 px-4 py-4 align-top [overflow-wrap:anywhere] last:border-r-0 ${cell.isHeader ? 'bg-[#f3f7f1] font-semibold' : 'bg-white font-normal'} ${stickyLabel ? 'max-md:sticky max-md:left-0 max-md:z-10 max-md:w-[clamp(7rem,36vw,9rem)] max-md:min-w-[clamp(7rem,36vw,9rem)] max-md:max-w-[clamp(7rem,36vw,9rem)] max-md:shadow-[1px_0_0_0_rgba(171,183,177,0.5)]' : ''} ${mobileValueColumn ? 'max-md:w-[min(13rem,max(8rem,calc(100cqw-clamp(7rem,36vw,9rem))))] max-md:min-w-[min(13rem,max(8rem,calc(100cqw-clamp(7rem,36vw,9rem))))] max-md:max-w-[min(13rem,max(8rem,calc(100cqw-clamp(7rem,36vw,9rem))))]' : ''}`}
                      >
                        {cell.paragraphs.map((paragraph, paragraphIndex) => (
                          <p key={paragraphIndex} className={paragraphIndex > 0 ? 'mt-3' : undefined}>
                            {renderInline(paragraph.inline, paragraph.text)}
                          </p>
                        ))}
                      </Cell>
                    )
                  })
                  return <tr key={row.rowIndex}>{cells}</tr>
                })}
              </tbody>)}
            </table>
          </div>
        )
      }
      case 'image': {
        const gi = galleryIndexOf(block.src)
        const isEditorial = block.displayStyle === 'editorial'
        return (
          <figure key={key} className={isEditorial ? `flex w-full flex-col gap-3 self-center${fullWidthEditorialImages ? '' : ' md:max-w-[640px]'}` : 'flex flex-col gap-3'}>
            <div className="group relative overflow-hidden rounded-[8px]">
              <ResponsiveImage
                fallbackSrc={block.src}
                mobileSrc={isEditorial ? undefined : block.mobileSrc}
                alt={block.alt}
                onClick={() => onZoom(gi)}
                className="h-auto w-full cursor-zoom-in object-cover"
              />
              <button
                onClick={() => onZoom(gi)}
                aria-label="Zoom image"
                className="absolute right-4 top-4 transition-transform duration-300 hover:scale-110"
              >
                <ZoomIcon />
              </button>
            </div>
            {!isEditorial && block.caption && (
              <figcaption className="text-[11px] leading-[1.5] tracking-[0.2px] text-[#7b7b7b]">
                {block.caption}
              </figcaption>
            )}
            {!isEditorial && block.note && (
              <p className="body-copy italic text-black">{block.note}</p>
            )}
          </figure>
        )
      }
    }
  }

  // group body into sections that each begin with an h2, so we can insert dividers
  const sections: ArticleBlock[][] = []
  body.forEach((b) => {
    if (b.type === 'h2') sections.push([b])
    else if (sections.length) sections[sections.length - 1].push(b)
    else sections.push([b])
  })

  let key = 0
  return (
    <div className="flex w-full flex-col gap-8 md:gap-12">
      <div className="body-copy flex flex-col gap-4 text-black md:gap-5">
        {intro.map((b) => (
          <p key={key++}>{b.type === 'p' ? renderInline(b.inline, b.text) : ''}</p>
        ))}
      </div>
      {sections.map((section, si) => (
        <div key={si} className="flex flex-col gap-6 md:gap-6">
          {/* An editorial image between the intro and the first H2 is not a
              separate section; keep the existing divider before that H2. */}
          {!(si === 0 && section.length === 1 && section[0].type === 'image'
            && section[0].displayStyle === 'editorial' && sections[1]?.[0].type === 'h2') && <Divider />}
          {section.map((b) => renderBlock(b, key++))}
        </div>
      ))}
    </div>
  )
}

/* ---------- article end matter ---------- */

function EndMatterAccordion({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group border-t border-black/15 last:border-b">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-[16px] font-medium text-black marker:hidden">
        <span>{title}</span>
        <span aria-hidden className="text-[24px] font-normal leading-none transition-transform duration-200 group-open:rotate-45">
          +
        </span>
      </summary>
      <div className="pb-6">{children}</div>
    </details>
  )
}

function ArticleEndMatter({
  relatedGuides,
  sources,
  bulletedSources = false,
}: {
  relatedGuides: ArticleRelatedGuide[]
  sources: ArticleSource[]
  bulletedSources?: boolean
}) {
  if (!relatedGuides.length && !sources.length) return null

  const SourceList = bulletedSources ? 'ul' : 'div'
  const SourceEntry = bulletedSources ? 'li' : 'p'

  return (
    <section aria-label="Article resources" className="mt-14 md:mt-20">
      {relatedGuides.length > 0 && (
        <EndMatterAccordion title="Related Guides">
          <ul className="flex list-disc flex-col gap-3 pl-5 text-[15px] leading-[1.55] text-black">
            {relatedGuides.map((guide) => (
              <li key={`${guide.title}-${guide.url}`}>
                <a
                  href={guide.url}
                  className="underline decoration-[#244737]/50 underline-offset-4 transition-colors hover:text-[#244737] hover:decoration-[#244737]"
                >
                  {guide.title}
                </a>
              </li>
            ))}
          </ul>
        </EndMatterAccordion>
      )}
      {sources.length > 0 && (
        <EndMatterAccordion title="Sources">
          <SourceList
            className={bulletedSources
              ? 'flex list-disc flex-col gap-3 pl-5 text-[14px] leading-[1.55] text-[#4d4d4d]'
              : 'flex flex-col gap-3 text-[14px] leading-[1.55] text-[#4d4d4d]'}
          >
            {sources.map((source) => (
              <SourceEntry key={`${source.citation}-${source.url}`}>
                {source.citation}{' '}
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="break-words underline decoration-[#244737]/50 underline-offset-4 transition-colors hover:text-[#244737] hover:decoration-[#244737]"
                >
                  {source.url}
                </a>
              </SourceEntry>
            ))}
          </SourceList>
        </EndMatterAccordion>
      )}
    </section>
  )
}

/* ---------- sticky right sidebar ---------- */

function Sidebar({
  toc,
  activeId,
  categories,
  cta,
}: {
  toc: { id: string; label: string }[]
  activeId: string
  categories: string[]
  cta: ArticleCta
}) {
  const heading = 'text-[12px] font-semibold uppercase tracking-[1px] text-black'
  return (
    <aside className="sticky top-[66px] hidden w-[344px] shrink-0 flex-col gap-8 self-start py-24 lg:flex">
      {/* table of contents */}
      <nav className="flex flex-col gap-3">
        <p className={heading}>Table of contents</p>
        {toc.map((t, i) => (
          <a
            key={t.id}
            href={`#${t.id}`}
            onClick={(e) => {
              e.preventDefault()
              document.getElementById(t.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              history.replaceState(null, '', `#${t.id}`)
            }}
            className={`text-[13px] leading-[1.5] transition-colors ${
              activeId === t.id ? 'text-black' : 'text-[#7b7b7b] hover:text-black'
            }`}
          >
            {String(i + 1).padStart(2, '0')}. {t.label}
          </a>
        ))}
      </nav>

      {/* categories */}
      <div className="flex flex-col gap-4">
        <p className={heading}>Categories</p>
        <div className="flex flex-col gap-3">
          {categories.map((c) => {
            const key = filterKeyForCategory(c)
            return (
              <Link
                key={c}
                to={key ? `/all-resources?filter=${key}` : '/all-resources'}
                className="cursor-pointer text-[14px] leading-[1.6] text-[#7b7b7b] transition-colors hover:text-black"
              >
                {c}
              </Link>
            )
          })}
        </div>
      </div>

      <CtaCard cta={cta} />
    </aside>
  )
}

function CtaCard({ cta }: { cta: ArticleCta }) {
  const inner = (
    <div
      className="group relative h-[408px] w-full overflow-hidden rounded-[8px]"
      style={{ background: cta.background ?? '#000' }}
    >
      <img
        src={cta.image}
        alt=""
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
      />
      <p
        className="absolute left-1/2 top-[30px] w-[280px] -translate-x-1/2 text-center text-[31px] italic leading-[1.2] text-white"
        style={{ fontFamily: serif }}
      >
        {cta.title}
      </p>
      <span className="absolute bottom-[39px] left-1/2 flex h-[45px] w-[264px] max-w-[calc(100%-48px)] -translate-x-1/2 items-center justify-center gap-3 rounded-[8px] border border-[#707070] bg-black/20 backdrop-blur-[2px]">
        <span className="text-[13px] font-semibold uppercase tracking-[2px] text-white">{cta.label}</span>
        <span className="grid place-items-center transition-transform duration-300 group-hover:translate-x-1">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <circle cx="8" cy="8" r="7.5" stroke="white" />
            <path d="M6 5l3 3-3 3" stroke="white" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </span>
    </div>
  )
  return cta.to ? (
    <Link to={cta.to} className="block w-full">
      {inner}
    </Link>
  ) : (
    inner
  )
}

/* ---------- page ---------- */

export default function Article() {
  const { slug } = useParams()
  const [cmsDoc, setCmsDoc] = useState<ArticleDoc | null>(null)
  const [cmsResolved, setCmsResolved] = useState(false)
  // The route component is reused when readers move between guides. Ignore the
  // prior guide's CMS record until the matching record finishes loading so the
  // destination hero receives the correct shared-image transition identity.
  const cmsDocForSlug = cmsDoc?.slug === slug ? cmsDoc : null
  const prewarmedCmsDoc = getCachedCmsArticle(slug)
  // CMS content is the sole source of truth for article routes. Do not render
  // legacy placeholder content while the document request is in flight.
  const doc = prewarmedCmsDoc ?? cmsDocForSlug
  const cta = doc?.cta ?? defaultArticleCta
  const readTime = useMemo(() => (doc ? readingTimeFor(doc) : ''), [doc])

  useEffect(() => {
    let active = true
    setCmsDoc(null)
    setCmsResolved(false)

    getCmsArticle(slug)
      .then((nextDoc) => {
        if (!active) return
        setCmsDoc(nextDoc)
        setCmsResolved(true)
      })
      .catch(() => {
        if (!active) return
        setCmsDoc(null)
        setCmsResolved(true)
      })

    return () => {
      active = false
    }
  }, [slug])

  useEffect(() => {
    if (!doc) return
    const shareTitle = doc.shareTitle ?? doc.title
    const shareDescription = doc.shareDescription ?? doc.subtitle
    const shareImage = doc.shareImage ?? doc.hero
    const shareImageAlt = doc.shareImageAlt ?? doc.title
    const metadata = articleMetadata(doc, window.location.hostname)
    const canonical = metadata.canonical
    const upsert = (selector: string, attribute: 'name' | 'property', content: string) => {
      let element = document.querySelector<HTMLMetaElement>(selector)
      if (!element) {
        element = document.createElement('meta')
        element.setAttribute(attribute, selector.match(/="([^"]+)"/)?.[1] ?? '')
        document.head.appendChild(element)
      }
      element.content = content
      document.querySelectorAll(selector).forEach((duplicate, index) => {
        if (index > 0) duplicate.remove()
      })
    }
    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!canonicalLink) {
      canonicalLink = document.createElement('link')
      canonicalLink.rel = 'canonical'
      document.head.appendChild(canonicalLink)
    }

    document.title = articleDocumentTitle(shareTitle, metadata.noIndex)
    upsert('meta[name="description"]', 'name', shareDescription)
    upsert('meta[property="og:title"]', 'property', shareTitle)
    upsert('meta[property="og:description"]', 'property', shareDescription)
    upsert('meta[property="og:url"]', 'property', canonical)
    upsert('meta[property="og:type"]', 'property', 'article')
    upsert('meta[property="og:image"]', 'property', shareImage)
    upsert('meta[property="og:image:alt"]', 'property', shareImageAlt)
    upsert('meta[name="twitter:card"]', 'name', 'summary_large_image')
    upsert('meta[name="twitter:title"]', 'name', shareTitle)
    upsert('meta[name="twitter:description"]', 'name', shareDescription)
    upsert('meta[name="twitter:image"]', 'name', shareImage)
    canonicalLink.href = canonical
    upsert('meta[name="robots"]', 'name', metadata.noIndex ? 'noindex, follow' : 'index, follow')

    const schemaId = 'ring-society-article-schema'
    let schema = document.getElementById(schemaId) as HTMLScriptElement | null
    if (!schema) {
      schema = document.createElement('script')
      schema.id = schemaId
      schema.type = 'application/ld+json'
      document.head.appendChild(schema)
    }
    schema.textContent = JSON.stringify(articleStructuredData(doc))

    return () => {
      document.getElementById(schemaId)?.remove()
      upsert('meta[property="og:type"]', 'property', 'website')
      // Never restore the indexable artifact's tag when leaving for an unreviewed page.
      upsert('meta[name="robots"]', 'name', SITE_ROBOTS_BASELINE)
    }
  }, [doc])

  const gallery: GalleryImage[] = useMemo(
    () =>
      (doc?.body ?? [])
        .filter((b): b is Extract<ArticleBlock, { type: 'image' }> => b.type === 'image')
        .map((b) => ({ src: b.src, mobileSrc: b.displayStyle === 'editorial' ? undefined : b.mobileSrc, alt: b.alt, caption: b.displayStyle === 'editorial' ? undefined : b.caption })),
    [doc],
  )
  const galleryIndexOf = (src: string) => gallery.findIndex((g) => g.src === src)

  const toc = useMemo(
    () =>
      (doc?.body ?? [])
        .filter((b): b is Extract<ArticleBlock, { type: 'h2' }> => b.type === 'h2')
        .map((b) => ({ id: slugify(b.toc), label: b.toc })),
    [doc],
  )

  const related = doc ? getRelated(doc) : []
  const heroRef = useRef<HTMLElement>(null)
  const readingRef = useRef<HTMLDivElement>(null)
  const readingEndRef = useRef<HTMLDivElement>(null)
  const fadeRef = useRef<HTMLDivElement>(null)
  const fadeViewportAnchorRef = useRef<HTMLDivElement>(null)
  const [lightbox, setLightbox] = useState<number | null>(null)
  const [activeId, setActiveId] = useState(toc[0]?.id ?? '')
  const [progress, setProgress] = useState(0)
  const [barVisible, setBarVisible] = useState(false)
  const [heroReady, setHeroReady] = useState(false)
  const prefersReducedMotion = useReducedMotion()
  const heroReadySlug = useRef<string | null>(null)

  useLayoutEffect(() => {
    heroReadySlug.current = null
    setHeroReady(false)
  }, [slug])

  const revealHero = () => {
    if (!doc || heroReadySlug.current === doc.slug) return
    heroReadySlug.current = doc.slug
    setHeroReady(true)
  }

  useEffect(() => {
    const image = heroRef.current?.querySelector('img')
    if (image?.complete && image.naturalWidth > 0) revealHero()
  }, [doc?.slug, doc?.hero, doc?.heroImage])

  // scroll-spy + reading progress
  useEffect(() => {
    const headings = toc
      .map((t) => document.getElementById(t.id))
      .filter((el): el is HTMLElement => !!el)
    const onScroll = () => {
      // reading progress (0–1) — reaches 100% when the end of the article
      // content (not the page) reaches the bottom of the viewport
      const readingEndDoc =
        window.scrollY + (readingRef.current?.getBoundingClientRect().bottom ?? document.documentElement.scrollHeight)
      const max = readingEndDoc - window.innerHeight
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0)
      // show the progress bar only while reading: once the hero has scrolled
      // out of view, and until the end of the article content is reached
      const heroBottom = heroRef.current?.getBoundingClientRect().bottom ?? 0
      const readingBottom = readingRef.current?.getBoundingClientRect().bottom ?? Infinity
      setBarVisible(heroBottom <= 0 && readingBottom > window.innerHeight)
      // active section heading nearest the top of the viewport
      if (headings.length) {
        const offset = 160
        let current = headings[0].id
        for (const h of headings) {
          if (h.getBoundingClientRect().top - offset <= 0) current = h.id
        }
        setActiveId(current)
      }
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [toc])

  // The decorative reading fade follows the actual visible viewport, including
  // mobile browser chrome. Compare an untransformed fixed anchor with the visual
  // viewport so browsers that already reposition fixed elements aren't corrected twice.
  useLayoutEffect(() => {
    const reading = readingRef.current
    const readingEnd = readingEndRef.current
    const fade = fadeRef.current
    const anchor = fadeViewportAnchorRef.current
    if (!doc || !reading || !readingEnd || !fade || !anchor) return

    const viewport = window.visualViewport
    let frame = 0
    const update = () => {
      frame = 0
      const readingRect = reading.getBoundingClientRect()
      const visibleBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight
      const end = readingEnd.getBoundingClientRect().top
      const fixedBottom = anchor.getBoundingClientRect().bottom

      fade.style.left = `${readingRect.left}px`
      fade.style.width = `${readingRect.width}px`
      fade.style.transform = `translateY(${visibleBottom - fixedBottom}px)`
      // Don't cover the hero or the final lines when the article ends.
      const visible = readingRect.top < visibleBottom - 96 && end > visibleBottom + 8
      fade.style.opacity = visible ? '1' : '0'
    }
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    viewport?.addEventListener('scroll', schedule, { passive: true })
    viewport?.addEventListener('resize', schedule)
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule)
    observer?.observe(reading)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      viewport?.removeEventListener('scroll', schedule)
      viewport?.removeEventListener('resize', schedule)
      observer?.disconnect()
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [doc])

  if (!doc) {
    return (
      <main aria-busy={!cmsResolved} className="mx-auto flex min-h-[55vh] w-full max-w-[1440px] items-center justify-center px-6">
        <p className="text-[13px] font-medium uppercase tracking-[1.5px] text-[#7b7b7b]">
          {cmsResolved ? 'This guide is being prepared.' : 'Loading guide'}
        </p>
      </main>
    )
  }

  return (
    <>
      {/* ---------- reading-progress bar (article only; fades in once the hero leaves the viewport) ---------- */}
      <div
        className={`sticky top-[57px] z-50 h-1 w-full bg-white shadow-[0_6px_16px_-6px_rgba(0,0,0,0.18)] transition-opacity duration-[600ms] md:top-[66px] ${
          barVisible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div
          className="h-full bg-[#244737] transition-[width] duration-150 ease-out"
          style={{ width: `${progress * 100}%` }}
        />
      </div>

      {/* ---------- hero split card ---------- */}
      <section key={doc.slug} ref={heroRef} className="w-full">
        <div className="mx-auto w-full max-w-[1440px] px-0 md:px-10">
          <div className="overflow-hidden bg-[#fbf9f7] md:rounded-[8px]">
            <div className="flex flex-col md:flex-row">
              {/* text */}
              <motion.div
                className="order-2 flex flex-col gap-6 px-6 py-12 md:order-1 md:w-1/2 md:justify-center md:gap-[66px] md:px-[96px] md:py-[52px]"
                variants={staggerContainer}
                initial={prefersReducedMotion ? false : 'hidden'}
                animate={prefersReducedMotion || heroReady ? 'show' : 'hidden'}
              >
                <motion.p variants={fadeUp} className="text-[11px] font-semibold uppercase tracking-[2px] text-black">
                  {doc.category}
                </motion.p>
                <motion.div variants={fadeUp} className="flex flex-col gap-4 md:gap-6">
                  <motion.h1
                    className="text-[38px] leading-[1.1] tracking-[-0.5px] text-black md:text-[58px] md:tracking-[-1px]"
                    style={{ fontFamily: serif }}
                  >
                    {doc.title}
                  </motion.h1>
                  <motion.p className="body-copy tracking-[0.3px] text-black md:tracking-normal">
                    {doc.subtitle}
                  </motion.p>
                </motion.div>
                <motion.div variants={fadeUp} className="flex items-center gap-6">
                  <span className="text-[11px] font-semibold uppercase tracking-[2px] text-[#7b7b7b]">
                    {readTime}
                  </span>
                  <button aria-label="Share article" className="transition-opacity hover:opacity-60">
                    <img src={shareArrow} alt="" className="h-[16px] w-auto" />
                  </button>
                </motion.div>
              </motion.div>
              {/* photo */}
              <div
                className={`relative order-1 h-[316px] w-full md:order-2 md:h-[551px] md:w-1/2 ${heroReady ? 'article-hero-image-expand' : ''}`}
              >
                <ResponsiveImage
                  image={doc.slug === 'engagement-ring-trends-2027' && doc.heroImage?.mainImage?.asset?._ref === 'image-f442c53197b0e0d50d2fcc2171e20dc24343ff39-1649x2048-webp'
                    ? { ...doc.heroImage, focalPoint: '50% 64%' }
                    : doc.heroImage}
                  fallbackSrc={doc.hero}
                  alt=""
                  className="h-full w-full object-cover"
                  sizes="(min-width: 768px) 50vw, 100vw"
                  onLoad={revealHero}
                />
                {doc.badge && (
                  <div className="absolute bottom-4 left-6 md:bottom-[60px] md:left-auto md:right-[60px]">
                    <ArticleLabel label={doc.badge} background="rgba(155,155,155,0.25)" />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- reading body + sticky sidebar ---------- */}
      <section className="w-full">
        <div className="mx-auto flex w-full max-w-[1440px] justify-center gap-16 px-6 md:px-10 xl:gap-[115px]">
          <div ref={readingRef} className="w-full min-w-0 max-w-[710px] pt-16 md:pt-24">
            <ArticleBody
              intro={doc.intro}
              body={doc.body}
              onZoom={(i) => setLightbox(i)}
              galleryIndexOf={galleryIndexOf}
              fullWidthEditorialImages={fullWidthEditorialGuideSlugs.has(doc.slug)}
            />
            <ArticleEndMatter
              relatedGuides={doc.articleRelatedGuides ?? []}
              sources={doc.sources ?? []}
              bulletedSources={doc.slug === 'how-to-buy-an-engagement-ring'}
            />
            <div ref={readingEndRef} data-testid="article-reading-end" aria-hidden="true" className="h-0 w-0" />
            <div ref={fadeViewportAnchorRef} data-testid="article-fade-viewport-anchor" aria-hidden="true" className="pointer-events-none fixed bottom-0 h-0 w-0" />
            {/* Decorative fade remains aligned to the visible bottom while reading. */}
            <div
              ref={fadeRef}
              data-testid="article-reading-fade"
              aria-hidden="true"
              className="article-reading-fade pointer-events-none fixed bottom-0 z-20 h-24 bg-gradient-to-b from-transparent to-white opacity-0 transition-opacity duration-500 motion-reduce:transition-none"
            />
          </div>
          <Sidebar
            toc={toc}
            activeId={activeId}
            categories={doc.categories}
            cta={cta}
          />
        </div>
      </section>

      {/* ---------- sidebar CTA (mobile: sits above the newsletter, per the layout) ---------- */}
      <div className="w-full px-6 pt-12 lg:hidden">
        <div className="mx-auto max-w-[440px]">
          <CtaCard cta={cta} />
        </div>
      </div>

      {/* ---------- newsletter ---------- */}
      <div className="w-full pt-16 md:pt-24">
        <Newsletter />
      </div>

      {/* ---------- explore more ---------- */}
      <section className="w-full pb-20 pt-16 md:pb-28 md:pt-24">
        <div className="mx-auto w-full max-w-[1440px] px-6 md:px-10">
          <h2 className="text-[32px] leading-[1.2] tracking-[-0.5px] text-black md:text-[42px]">
            <span style={{ fontFamily: serif }}>Explore More</span>
          </h2>
          <div className="mt-9 grid grid-cols-1 gap-5 md:auto-rows-fr md:grid-cols-2 lg:grid-cols-3">
            {related.map((c) => (
              <div key={c.title} className="h-full">
                <GuideCard card={c} />
              </div>
            ))}
          </div>
        </div>
      </section>

      {lightbox !== null && (
        <Lightbox
          images={gallery}
          index={lightbox}
          onClose={() => setLightbox(null)}
          onIndex={setLightbox}
        />
      )}
    </>
  )
}

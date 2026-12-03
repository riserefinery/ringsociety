import { Eyebrow, CtaLine } from './ui'
import { Link } from 'react-router'
import ResponsiveImage from './ResponsiveImage'
import ArticleLabel from './ArticleLabel'
import type { CmsResponsiveImage } from '../sanity/types'
import { prefetchCmsArticle } from '../sanity/queries'

/**
 * Universal guide/blog card. The STRUCTURE is fixed across pages —
 * image, category eyebrow, title, optional excerpt, morphing CTA. Only the `card`
 * content changes depending on the post/guide being linked to.
 */
export type Card = {
  category: string
  title: string
  /** Published article subtitle, used by linked editorial surfaces. */
  excerpt?: string
  cta: string
  image: string
  alt: string
  dark?: boolean
  to?: string
  responsiveImage?: CmsResponsiveImage
  /** Optional post-level label selected in Sanity. */
  badge?: string
}

export default function GuideCard({ card }: { card: Card }) {
  const articleSlug = card.to?.match(/^\/guides\/([^/?#]+)/)?.[1]
  const prefetchArticle = () => prefetchCmsArticle(articleSlug)
  const cardContent = (
    <article
      className="group flex h-full flex-col overflow-hidden rounded-lg transition-transform duration-300 hover:-translate-y-1"
      style={{ background: 'var(--cream)' }}
    >
      <div
        className="relative h-[288px] shrink-0 overflow-hidden"
        style={{ background: card.dark ? '#000' : '#e7ded4' }}
      >
        <ResponsiveImage
          image={card.responsiveImage}
          fallbackSrc={card.image}
          alt={card.alt}
          className="h-full w-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-105"
          sizes="(min-width: 768px) 33vw, 100vw"
        />
        {card.badge && (
          <div className="absolute right-4 top-4 md:bottom-4 md:left-4 md:right-auto md:top-auto">
            <ArticleLabel label={card.badge} />
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col px-[30px] pb-7 pt-12 [overflow-wrap:anywhere]">
        <Eyebrow>{card.category}</Eyebrow>
        <div className="mt-4 flex flex-col gap-6">
          <h3 className="text-[24px] font-medium leading-[1.3] text-black">{card.title}</h3>
          {card.excerpt?.trim() && <p className="body-copy text-[#111]">{card.excerpt}</p>}
        </div>
        <div className="mt-auto pt-6">
          <CtaLine label={card.cta} />
        </div>
      </div>
    </article>
  )

  return card.to ? (
    <Link
      to={card.to}
      className="block h-full"
      aria-label={`${card.title}: ${card.cta}`}
      prefetch="intent"
      onPointerDown={prefetchArticle}
      onPointerEnter={prefetchArticle}
      onFocus={prefetchArticle}
    >
      {cardContent}
    </Link>
  ) : (
    cardContent
  )
}

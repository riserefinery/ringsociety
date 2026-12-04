import { useEffect, useMemo, useState } from 'react'
import { useCorePageSnapshot } from '../sanity/corePageContext'
import { useSearchParams } from 'react-router'
import { resourcesBg } from '../lib/assets'
import { FILTERS, allArticles, articlePathForTitle, mergePublishedArticleCards, type FilterKey } from '../lib/content'
import { PageHeader, GuideCard, Newsletter, Stagger, RevealItem } from '../components'
import { getCachedCmsArticleCards, getCachedCmsPage, getCmsArticleCards, getCmsPage } from '../sanity/queries'
import { resolvePageHero } from '../sanity/pageHero'
import type { CmsPageDocument } from '../sanity/types'

type Selected = FilterKey | 'all'

function FilterChips({ selected, onSelect }: { selected: Selected; onSelect: (key: Selected) => void }) {
  return (
    <div className="flex flex-wrap justify-center gap-3">
      {FILTERS.map((f) => {
        const active = f.key === selected
        return (
          <button
            key={f.key}
            type="button"
            onClick={() => onSelect(f.key)}
            aria-pressed={active}
            className={`rounded-[14px] px-[14px] py-[6px] text-[11px] font-semibold uppercase tracking-[1.5px] text-[#f9f6f2] transition-colors ${
              active ? 'bg-[rgba(249,246,242,0.6)] text-black' : 'bg-[rgba(249,246,242,0.2)] hover:bg-[rgba(249,246,242,0.35)]'
            }`}
          >
            {f.label}
          </button>
        )
      })}
    </div>
  )
}

const VALID_KEYS = new Set(FILTERS.map((f) => f.key))

export default function Resources() {
  const snapshot = useCorePageSnapshot()
  const [searchParams, setSearchParams] = useSearchParams()
  const paramFilter = searchParams.get('filter')
  const initial: Selected = paramFilter && VALID_KEYS.has(paramFilter as Selected) ? (paramFilter as Selected) : 'all'
  const [selected, setSelected] = useState<Selected>(initial)
  const [articles, setArticles] = useState(() => {
    const cards = snapshot ? snapshot.cards : getCachedCmsArticleCards()
    return cards ? mergePublishedArticleCards(cards) : allArticles
  })
  const [pageSettings, setPageSettings] = useState<CmsPageDocument | null>(() => snapshot ? snapshot.pages.blogLanding ?? null : getCachedCmsPage('blogLanding'))

  // keep the filter in sync when arriving via a pre-filtered link
  useEffect(() => {
    setSelected(initial)
  }, [initial])

  useEffect(() => {
    let active = true

    getCmsArticleCards().then((cmsArticles) => {
      if (active) setArticles(mergePublishedArticleCards(cmsArticles))
    })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    getCmsPage('blogLanding').then((page) => active && setPageSettings(page))
    return () => {
      active = false
    }
  }, [])

  const onSelect = (key: Selected) => {
    setSelected(key)
    setSearchParams(key === 'all' ? {} : { filter: key }, { replace: true })
  }

  const visible = useMemo(
    () => (selected === 'all' ? articles : articles.filter((a) => a.filters.includes(selected))),
    [articles, selected],
  )
  const hero = resolvePageHero(pageSettings?.heroImage, resourcesBg, 'Green marble texture')

  return (
    <>
      <PageHeader
        title={pageSettings?.headline ?? 'All Resources'}
        subtitle={pageSettings?.introduction ?? 'Browse our most-loved guides, trending engagement rings, and perspectives from industry insiders'}
        image={hero.image}
        imagePosition={hero.imagePosition}
        filters={<FilterChips selected={selected} onSelect={onSelect} />}
        fullBleedDesktop
        matchResourcesHeight
      />
      <section className="mx-auto w-full max-w-[1440px] px-5 pt-12 md:px-10 md:pt-16">
        <h2 className="sr-only">All engagement ring guides and articles</h2>
        <Stagger key={selected} className="grid grid-cols-1 gap-5 md:auto-rows-fr md:grid-cols-2 lg:grid-cols-3">
          {visible.map((a) => {
            // A published CMS card can refine its title after the fallback has rendered.
            // Keep the motion wrapper keyed to the canonical route so that refinement
            // updates the existing cell instead of remounting a hidden stagger child.
            const resourceKey = a.to ?? articlePathForTitle(a.title)

            return (
              <RevealItem key={resourceKey} className="h-full">
                <GuideCard card={a} />
              </RevealItem>
            )
          })}
        </Stagger>
      </section>
      <div className="w-full pt-16 md:pt-24">
        <Newsletter />
      </div>
    </>
  )
}

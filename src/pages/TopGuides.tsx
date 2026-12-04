import { useEffect, useState } from 'react'
import { useCorePageSnapshot } from '../sanity/corePageContext'
import { topGuidesBg } from '../lib/assets'
import { pillarGuides } from '../lib/content'
import { PageHeader, GuideFeature, Newsletter, Reveal } from '../components'
import { mergeTopGuideRows } from '../sanity/mappers'
import { getCachedCmsTopGuidesPage, getCmsTopGuidesPage } from '../sanity/queries'
import { resolvePageHero } from '../sanity/pageHero'
import type { CmsTopGuidesDocument } from '../sanity/types'

function preloadImage(source: string | undefined): Promise<void> {
  if (!source) return Promise.resolve()

  return new Promise((resolve) => {
    const image = new Image()
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      resolve()
    }
    const timeout = window.setTimeout(finish, 2_500)
    image.onload = () => {
      void image.decode().catch(() => undefined).finally(finish)
    }
    image.onerror = finish
    image.src = source
  })
}

export default function TopGuides() {
  const snapshot = useCorePageSnapshot()
  const initialPage = snapshot ? snapshot.topGuides : getCachedCmsTopGuidesPage()
  const [pageSettings, setPageSettings] = useState<CmsTopGuidesDocument | null>(() => initialPage)
  const [cmsResolved, setCmsResolved] = useState(() => Boolean(initialPage))
  const [firstFeatureReady, setFirstFeatureReady] = useState(() => Boolean(initialPage))
  useEffect(() => {
    let active = true
    getCmsTopGuidesPage().then(async (page) => {
      const firstGuide = mergeTopGuideRows(page?.selectedPosts, pillarGuides)[0]
      const firstGuideImages = Array.from(
        new Set([firstGuide?.feature, firstGuide?.guideFeature].filter((source): source is string => Boolean(source))),
      )
      await Promise.all(firstGuideImages.map(preloadImage))
      if (!active) return
      setPageSettings(page)
      setCmsResolved(true)
      setFirstFeatureReady(true)
    })
    return () => {
      active = false
    }
  }, [])

  const hero = resolvePageHero(pageSettings?.heroImage, topGuidesBg, 'Black marble texture')
  const guides = mergeTopGuideRows(pageSettings?.selectedPosts, pillarGuides)
  return (
    <>
      <PageHeader
        title={pageSettings?.headline ?? 'Top Guides'}
        subtitle={pageSettings?.introduction ?? 'Browse our most-loved guides, trending engagement rings, and perspectives from industry insiders'}
        image={hero.image}
        imagePosition={hero.imagePosition}
        fullBleedDesktop
        matchResourcesHeight
      />
      <div
        className="flex w-full flex-col items-center gap-12 pt-8 md:gap-6 md:pt-16"
        aria-busy={!cmsResolved}
      >
        {guides.map((guide, index) => (
          <Reveal key={guide.slug} className="w-full min-w-0" startWhenReady={index === 0 ? firstFeatureReady : undefined}>
            <GuideFeature guide={guide} imageReady={cmsResolved} />
          </Reveal>
        ))}
      </div>
      <div className="w-full pt-16 md:pt-24">
        <Newsletter />
      </div>
    </>
  )
}

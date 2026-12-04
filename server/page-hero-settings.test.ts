import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')
const read = (relativePath: string) => readFileSync(resolve(root, relativePath), 'utf8')

describe('CMS page hero settings and contact layout', () => {
  it('exposes focal alignment controls for the requested page heroes in Sanity', () => {
    const responsiveImage = read('studio/schemas/common.ts')
    const documents = read('studio/schemas/documents.ts')
    const structure = read('studio/structure.ts')

    expect(responsiveImage).toContain("name: 'focalPoint'")
    expect(responsiveImage).toContain("value: 'center center'")
    expect(responsiveImage).toContain("value: 'center bottom'")
    expect(documents).toContain("name: 'topGuidesLanding'")
    expect(documents).toContain("name: 'missionPage'")
    expect(documents).toContain("title: 'Hero Image and Alignment'")
    expect(structure).toContain("singleton(S, 'topGuidesLanding', 'Top Guides')")
    expect(structure).toContain("singleton(S, 'missionPage', 'Our Mission')")
  })

  it('maps page hero focal alignment into the public hero components', () => {
    const helper = read('src/sanity/pageHero.ts')
    const pageHeader = read('src/components/PageHeader.tsx')
    const mission = read('src/pages/OurMission.tsx')
    const resources = read('src/pages/Resources.tsx')
    const topGuides = read('src/pages/TopGuides.tsx')

    expect(helper).toContain('validObjectPositions')
    expect(helper).toContain("'center bottom'")
    expect(pageHeader).toContain('imagePosition = \'center center\'')
    expect(pageHeader).toContain('md:max-w-[640px]')
    expect(read('src/components/Hero.tsx')).toContain('hero-grid-copy')
    expect(read('src/index.css')).toContain('@media (min-width: 1800px)')
    expect(read('src/components/Hero.tsx')).toContain("boxSizing: 'content-box'")
    expect(mission).toContain('imagePosition={imagePosition}')
    expect(mission).toContain("const MISSION_INITIAL_IMAGE_POSITION = 'center bottom'")
    expect(mission).toContain('const imagePosition = pageSettings ? hero.imagePosition : MISSION_INITIAL_IMAGE_POSITION')
    expect(resources).toContain('matchResourcesHeight')
    expect(topGuides).toContain('matchResourcesHeight')
    expect(topGuides).toContain('md:pt-16')
  })

  it('centralizes Top Guides selection, order, copy, and feature backgrounds in Sanity posts', () => {
    const documents = read('studio/schemas/documents.ts')
    const queries = read('src/sanity/queries.ts')
    const mappers = read('src/sanity/mappers.ts')
    const topGuides = read('src/pages/TopGuides.tsx')

    expect(documents).toContain("name: 'bigFeatureImage'")
    expect(documents).toContain("name: 'articleLabel', title: 'Article Label'")
    expect(documents).toContain("to: [{ type: 'articleLabel' }]")
    expect(documents).toContain("name: 'topGuidesTextTone'")
    expect(documents).toContain("name: 'selectedPosts'")
    expect(documents).toContain("title: 'Top Guides Order'")
    expect(documents).toContain("to: [{ type: 'post' }], weak: true")
    expect(queries).toContain('getCmsTopGuidesPage')
    expect(queries).toContain('"selectedPosts": selectedPosts[]')
    expect(queries).toContain('"postId": @._ref')
    expect(queries).toContain('bigFeatureImage')
    expect(mappers).toContain('mergeTopGuideRows')
    expect(mappers).toContain('post.bigFeatureImage?.focalPoint')
    expect(topGuides).toContain('mergeTopGuideRows(pageSettings?.selectedPosts, pillarGuides)')
  })

  it('centralizes the shared hello-bar text in Site Settings', () => {
    const documents = read('studio/schemas/documents.ts')
    const queries = read('src/sanity/queries.ts')
    const header = read('src/components/Header.tsx')

    expect(documents).toContain("name: 'helloBarText'")
    expect(documents).toContain("title: 'Hello Bar Text'")
    expect(queries).toContain('getCmsSiteSettings')
    expect(queries).toContain('{helloBarText}')
    expect(header).toContain('getCmsSiteSettings')
    expect(header).toContain('useState<string | null>(() => (snapshot ? snapshot.siteSettings : getCachedCmsSiteSettings())?.helloBarText || null)')
    expect(header).toContain('settings?.helloBarText || DEFAULT_HELLO_BAR_TEXT')
    expect(header).toContain("{helloBarText ?? '\\u00a0'}")
  })

  it('does not require editors to maintain publishing dates on posts', () => {
    const documents = read('studio/schemas/documents.ts')
    const queries = read('src/sanity/queries.ts')

    expect(documents).not.toContain("name: 'publishedAt'")
    expect(documents).not.toContain("name: 'lastReviewed'")
    expect(documents).toContain("subtitle: 'contentType'")
    expect(queries).not.toContain('defined(publishedAt)')
    expect(queries).toContain('order(_updatedAt desc)')
  })

  it('keeps the Contact page within the approved Ring Society form and content system', () => {
    const contact = read('src/pages/Contact.tsx')
    const leadForm = read('src/components/LeadForm.tsx')

    expect(contact).toContain("title={pageSettings?.headline ?? \"We're Here to Help\"}")
    expect(contact).toContain('How can we help you?')
    expect(contact).toContain('General Inquiries')
    expect(contact).toContain('Response Time')
    expect(contact).toContain('source="contact" variant="contact"')
    expect(leadForm).toContain('name="firstName"')
    expect(leadForm).toContain('name="lastName"')
    expect(leadForm).toContain('name="email"')
    expect(leadForm).toContain('name="topic"')
    expect(leadForm).toContain('name="message"')
    expect(leadForm).toContain('General question about engagement rings')
    expect(leadForm).toContain('Jeweler partnership inquiry')
    expect(leadForm).toContain('Press or media inquiry')
    expect(leadForm).toContain('Feedback or suggestion')
    expect(leadForm).toContain("'Other'")
  })
})

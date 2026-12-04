/** Public metadata for the core pages, shared by navigation and prerendering. */
export const CORE_ORIGIN = 'https://ringsociety.com'
export const CORE_SOCIAL_IMAGE = 'https://files.manuscdn.com/user_upload_by_module/session_file/310519663235760234/vbmFUlAVJjZnPXSl.webp'
export const CORE_SOCIAL_IMAGE_ALT = 'Ring Society — the trusted guide to the perfect engagement ring'

export const routeMeta: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'Ring Society — Your Trusted Guide to the Perfect Engagement Ring',
    description: 'Expert, unbiased guides on diamonds, ring settings, budgets, and choosing the right jeweler before you buy an engagement ring.',
  },
  '/top-guides': {
    title: 'Top Engagement Ring Guides | Ring Society',
    description: 'Start with Ring Society’s most-loved expert guides for choosing an engagement ring with clarity and confidence.',
  },
  '/all-resources': {
    title: 'Engagement Ring Resources | Ring Society',
    description: 'Explore unbiased Ring Society resources on diamonds, ring settings, engagement ring budgets, and choosing a jeweler.',
  },
  '/our-mission': {
    title: 'Our Mission | Ring Society',
    description: 'Learn how Ring Society helps couples make clear, confident engagement ring decisions with unbiased education.',
  },
  '/contact': {
    title: 'Contact Ring Society',
    description: 'Contact Ring Society with questions about our engagement ring education and resources.',
  },
  '/privacy-policy': {
    title: 'Privacy Policy | Ring Society',
    description: 'Read the Ring Society Privacy Policy, including information practices, privacy choices, and consumer rights.',
  },
  '/terms-and-conditions': {
    title: 'Terms & Conditions | Ring Society',
    description: 'Read the terms governing access to Ring Society websites, quizzes, educational content, and matching services.',
  },
  '/diamond-card-terms-and-eligibility': {
    title: 'Diamond Card Terms & Eligibility | Ring Society',
    description: 'Read the Diamond Card promotion terms and eligibility requirements from Ring Society.',
  },
  '/accessibility': {
    title: 'Accessibility Statement | Ring Society',
    description: 'Learn about Ring Society’s accessibility commitment and how to request accessibility assistance.',
  },
  '/privacy-choices': {
    title: 'Your Privacy Choices | Ring Society',
    description: 'Learn how to exercise applicable privacy choices with Ring Society, including sale, sharing, and targeted-advertising opt-outs.',
  },
  '/privacy-request': {
    title: 'Submit a Privacy Request | Ring Society',
    description: 'Submit a privacy request to Ring Society or learn about other ways to exercise your applicable privacy choices.',
  },
}


export function corePageMetadata(path: string) {
  const normalized = path === '/' ? '/' : path.replace(/\/$/, '')
  const page = routeMeta[normalized]
  if (!page) return null
  return { ...page, path: normalized, canonical: `${CORE_ORIGIN}${normalized}`, image: CORE_SOCIAL_IMAGE, imageAlt: CORE_SOCIAL_IMAGE_ALT }
}

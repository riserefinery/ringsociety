import type { RouteObject } from 'react-router'
import Home from '../pages/Home'
import TopGuides from '../pages/TopGuides'
import Resources from '../pages/Resources'
import OurMission from '../pages/OurMission'
import Contact from '../pages/Contact'
import LegalPage from '../pages/LegalPage'
import PrivacyRequest from '../pages/PrivacyRequest'
import privacyPolicy from '../content/legal/privacy-policy.md?raw'
import termsAndConditions from '../content/legal/terms-and-conditions.md?raw'
import accessibilityStatement from '../content/legal/accessibility-statement.md?raw'
import privacyChoices from '../content/legal/privacy-choices.md?raw'
import diamondCardTermsAndEligibility from '../content/legal/diamond-card-terms-and-eligibility.md?raw'

/** Shared browser and SSR declarations for the public core routes. */
export const corePageRoutes: RouteObject[] = [
  { index: true, Component: Home },
  { path: 'top-guides', Component: TopGuides },
  { path: 'all-resources', Component: Resources },
  { path: 'our-mission', Component: OurMission },
  { path: 'contact', Component: Contact },
  { path: 'privacy-policy', Component: () => <LegalPage title="Privacy Policy" document={privacyPolicy} /> },
  { path: 'terms-and-conditions', Component: () => <LegalPage title="Terms & Conditions" document={termsAndConditions} /> },
  { path: 'diamond-card-terms-and-eligibility', Component: () => <LegalPage title="Diamond Card Terms & Eligibility" document={diamondCardTermsAndEligibility} /> },
  { path: 'accessibility', Component: () => <LegalPage title="Accessibility Statement" document={accessibilityStatement} /> },
  { path: 'privacy-choices', Component: () => <LegalPage title="Your Privacy Choices" document={privacyChoices} showPrivacyRequestNote /> },
  { path: 'privacy-request', Component: PrivacyRequest },
]

import { Navigate, useLocation } from 'react-router'
import { LEGACY_TRENDS_SLUGS, TRENDS_2027_PATH } from '../lib/guidePaths'

export function LegacyTrendsRedirect() {
  const { search, hash } = useLocation()
  return <Navigate replace to={{ pathname: TRENDS_2027_PATH, search, hash }} />
}

// React Router accepts trailing slashes; explicit index routes cover SPA links.
export const legacyTrendsRoutes = LEGACY_TRENDS_SLUGS.flatMap((slug) =>
  ['', '/index', '/index.html'].map((suffix) => ({
    path: `guides/${slug}${suffix}`,
    element: <LegacyTrendsRedirect />,
  })),
)

import { createBrowserRouter, Navigate } from 'react-router'
import Root from './Root'
import Article from '../pages/Article'
import { corePageRoutes } from './corePageRoutes'
import { legacyTrendsRoutes } from './legacyTrends'

export const router = createBrowserRouter([
  {
    path: '/',
    Component: Root,
    children: [
      ...corePageRoutes,
      { path: 'guides/go-big-or-shop-small', element: <Navigate replace to="/guides/big-box-vs-local-vs-online-jewelers" /> },
      ...legacyTrendsRoutes,
      { path: 'guides/:slug', Component: Article },
      { path: 'do-not-sell', element: <Navigate replace to="/privacy-choices" /> },
      { path: 'do-not-disclose-my-personal-information', element: <Navigate replace to="/privacy-choices" /> },
    ],
  },
])

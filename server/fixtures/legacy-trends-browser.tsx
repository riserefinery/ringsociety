import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { legacyTrendsRoutes } from '../../src/app/legacyTrends'

const router = createMemoryRouter([{
  path: '/', children: [
    { index: true, element: <p>Ready</p> },
    ...legacyTrendsRoutes,
    { path: 'guides/:slug', element: <p>Guide</p> },
  ],
}])
;(window as any).__testRouter = router
createRoot(document.getElementById('root')!).render(<RouterProvider router={router} />)

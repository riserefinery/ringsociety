import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import Resources from '../../src/pages/Resources'
import '../../src/index.css'

createRoot(document.getElementById('root')!).render(
  <MemoryRouter initialEntries={['/all-resources']}>
    <Resources />
  </MemoryRouter>,
)

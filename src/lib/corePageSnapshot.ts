import { seedCorePageSnapshot, type CorePageSnapshot } from '../sanity/queries'

/** Prime synchronous initial state before React mounts; normal CMS effects still run. */
export function bootstrapCorePageSnapshot() {
  const element = document.getElementById('ring-society-core-page-snapshot')
  if (!element?.textContent) return
  try {
    const value = JSON.parse(element.textContent) as CorePageSnapshot
    if (value && Array.isArray(value.cards) && value.pages && typeof value.pages === 'object') {
      seedCorePageSnapshot(value)
    }
  } catch {
    // An absent or invalid snapshot leaves the ordinary client-side behavior intact.
  }
}

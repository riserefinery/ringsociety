import { createContext, useContext } from 'react'
import type { CorePageSnapshot } from './queries'

/** SSR supplies data per render; the browser uses the separately seeded sync cache. */
export const CorePageSnapshotContext = createContext<CorePageSnapshot | null>(null)
export function useCorePageSnapshot() { return useContext(CorePageSnapshotContext) }

/** Small public title overlay shared by the CMS snapshot and the navigation store. */
let titles: ReadonlyMap<string, string> = new Map()
export function setCachedCoreNavigationTitles(entries: [string, string][]) { titles = new Map(entries) }
export function getCachedCoreNavigationTitles() { return titles }

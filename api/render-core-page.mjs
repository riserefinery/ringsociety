import { corePageHtml } from '../.cache/core-page-prerender/site-pages.mjs'
import { createCorePageHandler } from '../scripts/core-page-response.mjs'

export default createCorePageHandler(corePageHtml)

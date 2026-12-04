import { build, loadEnv } from 'vite'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { prerenderApprovedArticle } from './prerender-approved-article.mjs'
import { corePages, prerenderCorePages } from './prerender-core-pages.mjs'
import { protectPublicOutput } from './protect-public-output.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

async function main() {
  const env = loadEnv('production', root, 'VITE_')
  // Public CMS identifiers, never credentials. Reject alternate projects/datasets.
  process.env.VITE_SANITY_PROJECT_ID ||= env.VITE_SANITY_PROJECT_ID || 'p1o8iwkt'
  process.env.VITE_SANITY_DATASET ||= env.VITE_SANITY_DATASET || 'production'
  if (process.env.VITE_SANITY_PROJECT_ID !== 'p1o8iwkt' || process.env.VITE_SANITY_DATASET !== 'production') {
    throw new Error('Approved article build requires Sanity project p1o8iwkt, dataset production')
  }

  console.log('Building normal client assets and protected HTML shell…')
  await build({ root, mode: 'production', build: { outDir: path.join(root, 'dist'), emptyOutDir: true } })

  console.log('Building the published-guide SSR entry…')
  await build({
    root,
    mode: 'production',
    publicDir: false,
    build: {
      ssr: path.join(root, 'src', 'entry-article-prerender.tsx'),
      outDir: path.join(root, '.cache', 'article-prerender'),
      emptyOutDir: true,
      sourcemap: false,
    },
  })
  // The request-time renderer uses the same versioned client assets as this deployment.
  const shell = await readFile(path.join(root, 'dist', 'index.html'), 'utf8')
  await writeFile(path.join(root, '.cache', 'article-prerender', 'site-shell.mjs'), `export const shell = ${JSON.stringify(shell)}\n`)
  // Do not leave copied stale snapshots or the shell in dist if validation fails.
  await protectPublicOutput(path.join(root, 'dist'))
  // Fail the build if any published guide lacks valid, substantive public content.
  await prerenderApprovedArticle(shell)

  console.log('Building the public core-page SSR entry…')
  await build({
    root,
    mode: 'production',
    publicDir: false,
    build: {
      ssr: path.join(root, 'src', 'entry-core-page-prerender.tsx'),
      outDir: path.join(root, '.cache', 'core-page-prerender'),
      emptyOutDir: true,
      sourcemap: false,
    },
  })
  const coreEntry = await import(pathToFileURL(path.join(root, '.cache', 'core-page-prerender', 'entry-core-page-prerender.js')).href)
  // Keep the static snapshots in the function bundle, never in the public filesystem.
  const snapshotDir = path.join(root, '.cache', 'core-page-prerender', 'site-pages')
  const snapshots = await prerenderCorePages(shell, coreEntry, snapshotDir)
  const pageHtml = Object.fromEntries(await Promise.all(Object.entries(corePages).map(async ([route, name]) => [
    route, await readFile(path.join(snapshotDir, `${name}.html`), 'utf8'),
  ])))
  await writeFile(path.join(root, '.cache', 'core-page-prerender', 'site-pages.mjs'), `export const corePageHtml = ${JSON.stringify(pageHtml)}\n`)

  // Vite creates an index shell and copies public/. Neither should expose old aliases.
  // Fail the build if any cleanup fails; encoded paths cannot serve files that do not exist.
  await protectPublicOutput(path.join(root, 'dist'))
  console.log(`Prerendered ${snapshots.length} private core-page snapshots.`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

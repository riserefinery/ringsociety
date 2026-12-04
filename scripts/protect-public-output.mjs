import { rm } from 'node:fs/promises'
import path from 'node:path'

/** Remove aliases even if they were copied from public/ by Vite. */
export async function protectPublicOutput(dist) {
  for (const name of ['approved-articles', 'site-pages', 'index.html']) {
    await rm(path.join(dist, name), { recursive: true, force: true })
  }
}

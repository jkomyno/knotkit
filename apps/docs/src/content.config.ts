import { defineCollection } from 'astro:content'
import { docsLoader } from '@astrojs/starlight/loaders'
import { docsSchema } from '@astrojs/starlight/schema'

/**
 * Starlight's own collection. `starlight-llms-txt` reads it to build
 * `/llms-full.txt`, and `src/pages/[...slug].md.ts` reads it to serve each page
 * as Markdown, so a page outside this collection is a page agents cannot see.
 */
export const collections = {
  docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }),
}

import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { docsLoader } from '@astrojs/starlight/loaders'
import { docsSchema } from '@astrojs/starlight/schema'

/**
 * Starlight's own collection. `starlight-llms-txt` reads it to build
 * `/llms-full.txt`, and `src/pages/[...slug].md.ts` reads it to serve each page
 * as Markdown, so a page outside this collection is a page agents cannot see.
 */
export const collections = {
  snippets: defineCollection({
    loader: glob({ pattern: '*.md', base: './src/data/snippets', generateId: ({ entry }) => entry.slice(0, -3) }),
  }),
  docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }),
}

/**
 * The one place the deployed origin is written.
 *
 * `astro.config.ts` reads it for `site`, and `scripts/generate.ts` reads it to
 * build the absolute URLs an agent prompt needs. Change it here, then run
 * `bun run generate`.
 */
export const siteUrl = process.env['DOCS_SITE_URL'] ?? 'https://knotkit.jkomyno.dev'

export const repoUrl = 'https://github.com/jkomyno/knotkit'

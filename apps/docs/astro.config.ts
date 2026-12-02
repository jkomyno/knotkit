import { readFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import path from 'node:path'

import starlight from '@astrojs/starlight'
import type { StarlightPlugin } from '@astrojs/starlight/types'
import zbsearch from '@zbsearch/plugin-starlight'
import { defineConfig, fontProviders } from 'astro/config'
import starlightLlmsTxt from 'starlight-llms-txt'
import starlightSidebarTopics from 'starlight-sidebar-topics'
import starlightTypeDoc, { typeDocSidebarGroup } from 'starlight-typedoc'

import { guideGroups } from './src/guides/catalog'
import { twoslashPopupClass } from './src/lib/code-markup'

import { domains } from '../../scripts/module-domains'
import type { CatalogProblem } from './scripts/lib/repo'
import { sourceRevision } from './scripts/lib/source-revision'
import { repoUrl, siteUrl } from './scripts/lib/site'

/**
 * `bun run generate` writes both data files before Astro reads this config:
 * one stub per public entrypoint so TypeDoc names pages `knotkit/heap` instead
 * of `index`, and the catalog the islands import `knotkit/*` through.
 */
function readGenerated<T>(relativePath: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(path.resolve(process.cwd(), relativePath), 'utf8')) as T
  } catch {
    return fallback
  }
}

/**
 * The ZBSearch plugin logs on every run that it disabled Pagefind, a search
 * engine this site never shipped, and has no option to stay quiet.
 */
function withoutPagefindNotice(plugin: StarlightPlugin): StarlightPlugin {
  const setup = plugin.hooks['config:setup']

  return {
    ...plugin,
    hooks: {
      ...plugin.hooks,
      'config:setup': (options) =>
        setup?.({
          ...options,
          logger: new Proxy(options.logger, {
            get: (logger, key, receiver) =>
              key === 'info'
                ? (message: string) => {
                    if (!message.includes('Pagefind')) {
                      logger.info(message)
                    }
                  }
                : Reflect.get(logger, key, receiver),
          }),
        }),
    },
  }
}

const typeDocEntries = readGenerated<{ stub: string }[]>('typedoc.entries.json', [])
/**
 * Interactive islands import the real module source, not a copy of it, so a
 * demo cannot drift from the structure it demonstrates. The generated map is
 * read from the export map's `@knotkit/source` condition.
 */
const knotkitAliases = readGenerated<Record<string, string>>('src/data/aliases.json', {})
const catalog = readGenerated<{
  modules: { name: string; domain: string }[]
  problems: CatalogProblem[]
}>('src/data/catalog.json', { modules: [], problems: [] })
const catalogModules = catalog.modules

/** One sidebar entry per benchmarked problem, in the order the gallery lists them. */
const problemItems = catalog.problems.map((problem) => ({ label: problem.title, slug: `problems/${problem.name}` }))

const moduleGroups = domains.map((domain) => ({
  label: domain.label,
  collapsed: false,
  items: catalogModules
    .filter((module) => module.domain === domain.id)
    .map((module) => ({ label: module.name, slug: `modules/${module.name}` })),
}))

export default defineConfig({
  site: siteUrl,
  // Self-hosted, preloaded, and with metric-matched fallbacks, so text keeps its size while the face loads.
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Inter',
      cssVariable: '--font-inter',
      fallbacks: ['sans-serif'],
      options: {
        variants: [
          {
            src: ['@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'],
            weight: '100 900',
            style: 'normal',
          },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: 'JetBrains Mono',
      cssVariable: '--font-mono',
      fallbacks: ['monospace'],
      options: {
        variants: [
          {
            src: ['@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2'],
            weight: '100 800',
            style: 'normal',
          },
        ],
      },
    },
  ],
  output: 'static',
  experimental: { parallelPrerender: { workers: Math.min(4, availableParallelism()) } },
  trailingSlash: 'always',
  integrations: [
    // Starlight registers `@astrojs/mdx` and `astro-expressive-code` itself, in that
    // order; adding `mdx()` here would place it before expressive-code and break it.
    starlight({
      title: 'Knotkit',
      description:
        'Composable data structures, seeded probability distributions, and SciPy-checked statistical tests in zero-dependency TypeScript for browsers, Node.js, and Bun.',
      logo: {
        light: './src/assets/mark-light.svg',
        dark: './src/assets/mark-dark.svg',
        alt: 'Knotkit',
      },
      favicon: '/favicon.svg',
      social: [{ icon: 'github', label: 'GitHub', href: repoUrl }],
      editLink: { baseUrl: `${repoUrl}/edit/main/apps/docs/` },
      customCss: ['./src/styles/theme.css'],
      components: {
        Head: './src/components/overrides/Head.astro',
        Footer: './src/components/overrides/Footer.astro',
        PageSidebar: './src/components/overrides/PageSidebar.astro',
        PageTitle: './src/components/overrides/PageTitle.astro',
        SocialIcons: './src/components/overrides/SocialIcons.astro',
      },
      plugins: [
        withoutPagefindNotice(zbsearch()),
        starlightLlmsTxt({
          projectName: 'Knotkit',
          rawContent: ['reference/**'],
          customSelectors: { all: [`.${twoslashPopupClass}`] },
          description:
            'Knotkit is a zero-dependency ESM TypeScript library of data structures, algorithms, probability distributions, and SciPy-checked statistical tests. Import the module you need from `knotkit/<name>`. Structures come from factories, interchangeable layouts carry a serializable `kind`, and package errors carry documented codes. Constrained values are constructed once at the boundary, as `Probability.make(0.95)` does, and random sources, hashes, orderings, and clocks are arguments to the operations that require them.',
          details: `## How to read these docs

- \`/modules/<name>.md\` is one module's page: a usage example, what it solves and does not, each layout and the rule for choosing it, every export with its cost, its error codes, and how to save and load it.
- \`/choosing.md\` lists every task the modules solve, each linked to its module.
- \`/conventions.md\` covers what every module shares: factories, \`kind\`, error codes, injected randomness, and \`/wire\` serialization.
- \`/reference/\` holds every type and signature. \`llms-small.txt\` leaves it out.
- The installed package carries the same facts offline: \`node_modules/knotkit/capabilities.json\` and \`node_modules/knotkit/<name>/README.md\`.

## Package facts

- [Build and install from source](${siteUrl}/getting-started.md#install-from-source). Knotkit uses ESM and runs in browsers, Node.js 22.12+, and Bun. Use TypeScript 5.x or later with \`moduleResolution\` set to \`bundler\` or \`nodenext\`.
- Import one module at a time from \`knotkit/<name>\`. There is no root entrypoint.
- Create structures with factory functions, choose layouts by \`kind\`, branch on \`error.code\`, and pass seeds, hashes, and orderings explicitly.`,
          promote: [
            'getting-started*',
            'choosing*',
            'conventions*',
            'agents*',
            'guides/**',
            'modules/**',
            'problems/**',
          ],
          demote: ['reference/**'],
          exclude: ['reference/**'],
          customSets: domains.map((domain) => ({
            label: domain.label,
            description: `module pages for ${domain.modules.map((name) => 'knotkit/' + name).join(', ')}`,
            paths: domain.modules.map((name) => 'modules/' + name),
          })),
          optionalLinks: [
            {
              label: 'Capability index (JSON)',
              url: `${repoUrl}/blob/main/packages/capabilities.json`,
              description: 'what every module solves, its exports, and its layout rules',
            },
            {
              label: 'Recorded benchmark timings (JSON)',
              url: `${repoUrl}/blob/main/evidence/benchmarks/results.json`,
              description: 'the raw per-repeat timings behind every measured claim',
            },
            {
              label: 'knotkit-select skill',
              url: `${repoUrl}/tree/main/skills/knotkit-select`,
              description: 'a skill that picks the module and layout for a task',
            },
          ],
        }),
        starlightTypeDoc({
          entryPoints: typeDocEntries.map((entry) => entry.stub),
          tsconfig: './tsconfig.typedoc.json',
          output: 'reference',
          errorOnEmptyDocumentation: false,
          pagination: true,
          sidebar: { label: 'API reference', collapsed: true },
          typeDoc: {
            name: 'Knotkit API reference',
            ...(sourceRevision && { gitRevision: sourceRevision }),
            entryPointStrategy: 'resolve',
            // `index.md` gives each entrypoint the URL `/reference/<module>/`, which is
            // the address the module pages link to. The plugin default (`readme.md`)
            // would nest it one level deeper as `/reference/<module>/readme/`.
            entryFileName: 'index',
            excludeInternal: true,
            excludeExternals: true,
            githubPages: false,
            // Configuring a readme is what makes TypeDoc keep each entrypoint's
            // own index page; `readme: 'none'` (the plugin default) deletes them.
            readme: './reference-readme.md',
            sort: ['source-order'],
            useFirstParagraphOfCommentAsSummary: true,
          },
        }),
        // Three sections by reader intent, as Bun and Effect split theirs: learn, do a task, look something up.
        starlightSidebarTopics(
          [
            {
              id: 'docs',
              label: 'Docs',
              link: '/getting-started/',
              icon: 'open-book',
              items: [
                {
                  label: 'Start here',
                  items: [
                    { label: 'Getting started', slug: 'getting-started' },
                    { label: 'Conventions', slug: 'conventions' },
                    { label: 'Choose a module', slug: 'choosing' },
                    { label: 'Agents', slug: 'agents' },
                  ],
                },
                {
                  label: 'Performance',
                  items: [
                    { label: 'Measured results', slug: 'evidence' },
                    { label: 'Benchmarks', slug: 'benchmarks' },
                  ],
                },
                {
                  label: 'Explore',
                  items: [
                    { label: 'Guides', link: '/guides/' },
                    { label: 'Reference', link: '/modules/' },
                  ],
                },
              ],
            },
            {
              id: 'guides',
              label: 'Guides',
              link: '/guides/',
              icon: 'puzzle',
              items: [
                { label: 'All guides', slug: 'guides' },
                ...guideGroups.map((group) => ({
                  label: group.label,
                  items: group.guides.map((guide) => ({ label: guide.title, slug: `guides/${guide.slug}` })),
                })),
                {
                  label: 'Examples',
                  items: [
                    { label: 'All examples', slug: 'problems' },
                    { label: 'Algorithms', slug: 'algorithms' },
                    { label: 'Submodular selection', slug: 'algorithms/submodular-selection' },
                    ...problemItems,
                  ],
                },
              ],
            },
            {
              id: 'reference',
              label: 'Reference',
              link: '/modules/',
              icon: 'document',
              items: [{ label: 'All modules', slug: 'modules' }, ...moduleGroups, typeDocSidebarGroup],
            },
          ],
          {
            exclude: ['/', '/404'],
            // TypeDoc's paginated pages are reachable from the reference group without each being listed.
            topics: { reference: ['/reference', '/reference/**/*'] },
          },
        ),
      ],
    }),
  ],
  vite: {
    // ES workers can split: the demo worker loads one demo's module, not all of them.
    worker: { format: 'es' },
    // Exact matches: a prefix alias would rewrite `knotkit/trie/wire` to `trie/src/index.ts/wire`.
    resolve: {
      alias: Object.entries(knotkitAliases).map(([specifier, target]) => ({
        find: new RegExp(`^${specifier.replaceAll('/', '\\/')}$`),
        replacement: target,
      })),
    },
    server: { fs: { allow: [path.resolve(process.cwd(), '../..')] } },
  },
})

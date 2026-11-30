# Knotkit docs

The documentation site: [Astro](https://astro.build) + [Starlight](https://starlight.astro.build), static output,
deployed to Cloudflare Workers as static assets.

It is a **separate Bun project**, not a workspace of the repository root, because the root's `bun run test` and
`bun run typecheck` iterate every workspace and this app needs its own toolchain (TypeScript 5.x for TypeDoc, while the
library is built with TypeScript 7). It has its own `bun.lock`.

```bash
bun run demo:setup  # from the repository root, once: the pinned mpl renderer
cd apps/docs
bun install
bun run dev         # regenerate data, then serve
```

Search works in the dev server and in the built site. Press **⌘K** or **Ctrl+K** to search pages and API symbols with
ZBSearch.

## What is generated, and from what

Nothing on the site is typed twice. Three of the four content layers are derived:

| Layer                                         | Origin                                                                                           | Tool                                                    |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| API reference (`/reference`)                  | `packages/*/src` through the `@knotkit/source` export condition                                  | `starlight-typedoc` (TypeDoc + typedoc-plugin-markdown) |
| Module pages (`/modules/<name>`)              | `packages/<name>/knotkit.capability.json`, plus hand-written prose for `heap` and `sorted-merge` | `scripts/generate.ts`                                   |
| Problem pages (`/problems/<name>`)            | each problem's README and `problems/<name>/demo.ts`                                              | `scripts/generate.ts`                                   |
| Gallery, benchmark explorer                   | `problems/README.md`, each problem README, `evidence/benchmarks/results.json`                    | `scripts/generate.ts`                                   |
| Guide runner assets (`/run/**`)               | each guide snippet, and `packages/*/src` through `@knotkit/source`                               | `scripts/lib/runnable.ts`                               |
| `llms.txt`, `llms-full.txt`, `llms-small.txt` | the content collection                                                                           | `starlight-llms-txt`                                    |
| `<page>.md`                                   | TypeDoc Markdown or the rendered MDX page converted with remark                                  | `src/pages/[...slug].md.ts`                             |

`scripts/generate.ts` writes `src/data/catalog.json`, `src/data/aliases.json`, `typedoc.entries.json`, the `.typedoc/`
stubs, the generated `modules/*.mdx` and `problems/*.mdx` pages, the copied figures, `public/data/benchmarks.json`, the
guide runner's assets under `public/run/`, and the problem figures under `public/data/problem-figures/`. It runs before
every `dev` and `build`. Run `bun run check:generated` on a fresh checkout to check committed pages against their
sources. The generated catalog, TypeDoc stubs, and public assets are created during the build.

The Bun patch for `starlight-llms-txt` scopes its `rawContent` option to TypeDoc entries. The full LLM file can copy
their Markdown directly. MDX guides and module pages still render their examples and tables.

The `.typedoc/entries/*.ts` stubs exist for one reason: TypeDoc names a page after its entry file, and 36 files called
`index.ts` would all be called `index`. Each stub is a two-line `@module knotkit/<name>` re-export.

## Layout

```
apps/docs
├─ astro.config.ts          Starlight, TypeDoc, llms-txt, the `knotkit/*` → source aliases
├─ tsconfig.json            the app; `paths` mirror `@knotkit/source` for island imports
├─ tsconfig.typedoc.json    TypeDoc's program: the package sources and the stubs
├─ reference-readme.md      the intro page TypeDoc renders above the module index
├─ wrangler.jsonc           static-asset Worker
├─ scripts/
│  ├─ generate.ts           the only writer of data and generated pages
│  ├─ check-links.ts        fails on a dead internal link in `dist/`
│  └─ lib/{repo,site}.ts    records, timings, problems; the one place the site URL lives
│     lib/runnable.ts       the browser ESM behind each guide's Run button
├─ src/
│  ├─ components/           Complexity, ModuleReference, AgentPrompt, Gallery, islands
│  ├─ content/docs/         hand-written pages, generated `modules/*`, `problems/*`, `reference/**`
│  ├─ lib/                  the catalog loader, and the demo arithmetic + its tests
│  ├─ pages/[...slug].md.ts every page as Markdown
│  └─ styles/theme.css      one visual system for prose, reference, and islands
└─ public/                  favicon; generated figures, data, and `run/` assets (gitignored)
```

## Commands

| Command                   | What it does                                                             |
| ------------------------- | ------------------------------------------------------------------------ |
| `bun run dev`             | `generate`, then the dev server                                          |
| `bun run generate`        | rewrite the catalog, stubs, generated pages, figures, and benchmark JSON |
| `bun run check:generated` | check committed generated pages against their sources                    |
| `bun run check:unit`      | run guide, demo, contrast, and generated-file tests from source          |
| `bun run typecheck`       | run Astro's typecheck after generation                                   |
| `bun run build`           | `generate` + `astro build`                                               |
| `bun run check:artifacts` | compare built guide snippets, TypeDoc entries, and figures with source   |
| `bun run check:browser`   | exercise the built demos, guide runner, benchmarks, and WebMCP           |
| `bun run check:links`     | check internal links and repository paths in the built site              |
| `bun run deploy`          | deploy the site or publish a Workers Builds branch preview               |

Run `bun run playwright install --only-shell chromium` once to install the browser for `check:browser`. On CI, the same
installer also installs Chromium's system dependencies.

## Live figures and guides

- **Figures** on module pages come from `packages/<name>/demo.ts`, the same demo that draws the README PNG. The page
  renders the default figure at build time as interactive SVG (`scripts/demos/svg.ts`, hover and keyboard from
  `mpl/interactive`), and `src/scripts/demo-worker.ts` redraws it when a reader changes one of the demo's `inputs`.
  `bun run check:demos` (repository root) requires the defaults to reproduce the PNG and every input to change the
  figure.
- **Every figure ships in two widths**: wide for the page above 40rem, and a narrow one drawn at 4.4 inches for phones,
  so the CSS breakpoint picks a variant and nothing scrolls sideways. Both are in the HTML.
- **Figures on problem pages** come from `problems/<name>/demo.ts` and are drawn once by `scripts/generate.ts` into
  `public/data/problem-figures/`, because those demos read their fixtures with Node APIs and cannot run inside Astro's
  bundle. Their pages offer no inputs.
- **Guides** are listed once, in `src/guides/catalog.ts`; the sidebar, the index, and each page are generated from it.
  Each snippet is a file in `src/guides/`, and `bun test` turns every `expression // literal` line into an assertion.
- **A guide's Run button executes the same snippet in the reader's browser.** `scripts/lib/runnable.ts` bundles one
  self-contained browser module per `knotkit/*` specifier a guide imports (knotkit is not on npm, so esm.sh cannot serve
  it), strips the snippet's types at build time, and rewrites each stated result into a `__check` call that prints the
  value it read beside the literal the snippet claims. [esmwell](https://github.com/jkomyno/esmwell), pinned in
  `package.json`, runs those modules as a virtual project in a worker behind a scoped service worker with a 5 s hard
  timeout; it is imported on the first click, so nothing about the runner loads until a reader runs one. Both of its
  workers are bundled into `public/run/esmwell/`, a directory of its own, because the registration owns that scope and
  because the published `.mjs` files import the bare `acorn` package a browser cannot resolve.

## Editing rules

- **After changing `ec.config.mjs`, delete `node_modules/.astro`.** Astro caches each page's rendered HTML, including
  the hashed Expressive Code stylesheet, and TypeDoc rewrites its pages byte-identically, so the cache keeps pointing at
  an asset the new build no longer emits and `check-links` fails. The pinned `@expressive-code/core` and
  `expressive-code` devDependencies keep Starlight and the Twoslash plugin on one copy of the core; a second copy breaks
  the plugin's style-setting types.
- **Do not hand-edit `src/content/docs/modules/<name>.mdx`** unless the page is `heap` or `sorted-merge`, the two
  hand-written pages. Everything else is regenerated and `bun run check` will fail.
- **Do not restate a number the repository measures.** Pull it from the record (`catalog.json`), from `results.json`, or
  from the problem README, and link the address. If a number appears in prose, it also appears in
  [`evidence/benchmarks/README.md`](../../evidence/benchmarks/README.md) or a problem README.
- **A demo calls the real module.** Islands import `knotkit/<name>` through generated aliases, which resolve to
  `packages/<name>/src`. The pure arithmetic sits in `src/lib/demos.ts` so it can be tested outside a browser; a demo
  that cannot be tested that way is a demo that will drift.
- **Add a page** by writing MDX under `src/content/docs/` and adding it to `sidebar` in `astro.config.ts` (or a
  directory covered by `autogenerate`). It needs no other registration: `llms.txt`, `llms-full.txt`, and its `.md` twin
  are derived.
- **Add a module** by adding its capability record and listing it in a group in `scripts/module-domains.ts` at the
  repository root; the build fails until it belongs to one. `bun run generate` picks up the record, the export map, and
  the README figures; the page, the sidebar entry, the gallery filters, and the agent prompt follow.
- **After changing the deployed origin**, set `DOCS_SITE_URL` or edit `scripts/lib/site.ts`, then `bun run generate`;
  the absolute URLs inside every agent prompt come from there.

## Deploying

Static output in `dist/`. The Worker config is `wrangler.jsonc` (`assets.directory: ./dist`, no Worker script).

```bash
cd apps/docs
bun run build
bun run deploy
```

The workflow in [`.github/workflows/docs.yaml`](../../.github/workflows/docs.yaml) builds and checks on every change to
the inputs. Its deploy step runs only when the repository variable `DOCS_DEPLOY` is `true` and `CLOUDFLARE_API_TOKEN` /
`CLOUDFLARE_ACCOUNT_ID` are set; set the project's route or custom domain in the Cloudflare dashboard, or add a `routes`
entry to `wrangler.jsonc`.

For Workers Builds, set the root directory to `apps/docs` so Cloudflare detects Astro and restores
`node_modules/.astro`. Enable build caching. Workers installs the docs lockfile automatically. Use
`bun run build:workers` as the build command and `bun run deploy` as the deploy command. On Workers Builds, `main` runs
`wrangler deploy` and other branches run `wrangler preview`. Local deploys run `wrangler deploy`. The figure cache in
Astro's cache directory reuses module and problem figures when their solver, fixture, renderer and toolchain inputs
match. TypeDoc source links use the latest available commit that changed the published sources or manifest, so a docs
edit can reuse the existing API assets.

The Workers command also saves the completed site in the Astro cache. When the source inputs, toolchain and site
configuration match, it restores the archive before installing the renderer or generating assets. A changed page reuses
the pinned renderer and triggers an Astro build, including its Markdown twin, the LLM exports and the search index. Use
`bun run build` to time rendering with the completed-site cache bypassed.

Cloudflare Pages works too: build command `bun run build`, output directory `dist`, root directory `apps/docs`.

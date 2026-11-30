# Contributing to Knotkit

This guide expands the rules in [`AGENTS.md`](./AGENTS.md) into checklists. The release path lives in
[`RELEASING.md`](./RELEASING.md). When in doubt, open the closest existing package or problem and mirror it; every
convention below is already implemented somewhere in the tree.

## Setup

The repository uses Bun workspaces and `bun test`, tsdown, oxfmt, oxlint, knip, Changesets, and mise. Install
[mise](https://mise.jdx.dev/getting-started.html), then provision the pinned toolchain and dependencies:

```bash
mise trust
mise install
bun install --frozen-lockfile
```

Run the complete local verification suite with:

```bash
bun --bun run lint:ci
bun run check:unused
bun --bun run check:vocabulary
bun --bun run typecheck
bun --bun run test
bun --bun run build
bun --bun run check:capabilities
bun --bun run check:exports
bun --bun run check:packed
```

## Scripts

- `bun run ci:local` runs root `verify` alongside the full docs build, drift, unit, type, artifact, link, and browser
  checks. The docs check sets up the pinned figure renderer on first use. Install dependencies at the root and in
  `apps/docs`, then install Chromium once with `cd apps/docs && bun run playwright install --only-shell chromium`.
- `bun --bun run build`: build every package. `build:watch` rebuilds packages as their sources change.
- `bun --bun run typecheck`: typecheck every package.
- `bun --bun run lint:ci`: check formatting and lint rules without changing files. `lint` formats and applies fixes.
- `bun run check:unused`: run [knip](https://knip.dev) for unused files, exports, and dependencies. `apps/docs` has its
  own `check:unused` with its own `knip.jsonc`. When knip reports an export, remove the `export` or the code; widen
  `knip.jsonc` only for an entrypoint knip cannot see, such as a script run by path.
- `bun run check:relative-links`: run the Oxlint rule for repository links in Markdown and MDX. Targets must exist in
  the checkout and be included in Git. Stage a new target together with the document that links to it. The docs build
  checks site-root routes.
- `bun --bun run test`: run all package and problem tests with `bun test`. `test:unit` and `test:integration` run one
  suite each, workspace by workspace.
- `bun --bun run bench`: run package and problem benchmarks. Each `bench.compare` prints a table and a
  `knotkit-benchmark` JSON line; `KNOTKIT_BENCH_SAMPLES=1` adds the raw samples.
- `bun run bench:figures` runs the benchmark comparisons in the [benchmark gallery](./evidence/benchmarks/README.md) and
  regenerates their Matplotlib figures.
- `bun --bun run check:exports`: validate the packed export map of `knotkit`.
- `bun --bun run check:packed`: pack and install `knotkit`, then verify that it declares no dependencies, that every ESM
  subpath imports in Bun and Node.js and resolves its TypeScript declarations, and that the installed capability index
  has the expected schema and package version.
- `bun --bun run capabilities:build`: regenerate `packages/capabilities.json` and the selection skill's preinstall
  routing guide from the module capability records.
- `bun --bun run check:capabilities`: verify every record against its package's built entrypoint, and fail when the
  index or preinstall guide is stale. Runs inside `verify` and in CI, after `build`.
- `bun --bun run changeset`: record a consumer-visible package change.

The root `test` command runs the package suites in one `bun test` process alongside one pool for all problem tests. The
problem pool uses four isolated workers and reads each suite’s deadline from `scripts/problem-test-preload.ts`. Keep the
`src` paths local to each problem tsconfig so Bun resolves them from that problem. Node.js runs no test suite:
`check:packed` imports every packed subpath in Node.js, and `tsconfig.src.json` keeps library source to ES2024 with no
runtime globals.

## Terminal demos and figures

Demos are opt-in for modules and problems. A module or problem without a demo is fine. Every module README keeps a
short, copyable public-entrypoint example in its `Use` section. Keep that example current in review. Every unmarked
fence in that section is compiled by the docs build, and every self-contained one is executed by
`bun run check:examples`, so an example that stops running fails CI. A fence that leans on a binding an earlier snippet
declared carries the `continue` marker after its `ts` tag: it is prose, so the docs build renders it without
type-checking and the runner skips it. Mark one only when making it a whole program would misrepresent the workflow.

Put an opted-in demo in the owner's `demo.ts`, add its root script, and advertise the command in the README. Use the
normal entrypoint with a small local input. Write the terminal output so a screenshot stands on its own. Name the
problem in plain language, give the most informative result with its units, and label the axes. When curves agree, keep
the data points in place and explain the overlap in the result or caption. When methods trade solution quality for time
or work, pair those measurements on the same input. Show both values in a comparison figure and name the reference for
quality. Give measured time its benchmark command, runtime, and machine, or label work in the units actually counted.
Narrow and text terminals display the same values in a table. Name the data source and units in the README. Live demos
and static figures share the default scenario and [Matplotlib style](./scripts/demos/knotkit.mplstyle). Inline terminal
images use the [dark palette](./scripts/demos/terminal.mplstyle).

Figures follow Tufte's _The Visual Display of Quantitative Information_, and [the renderer](./scripts/demos/render.ts)
draws the frame so a spec describes only data. It draws range frames that span the data and label its extremes, names
each series beside its line instead of in a legend, and puts a white grid through bars. Compute the title from the
result so it states the finding. Draw a bound, budget, or crossover as a `references` entry, an envelope or interval as
a `bands` entry, and explain a datum in place with a `notes` entry. Use a log axis for doubling sweeps, a zero baseline
for bars, a comparison figure for 20 numbers or fewer, and grey (`colorIndex: 5`) for a baseline series.

```bash
bun run demo --no-input
bun run demo:frequency-table --no-input
bun run demo:figures demo:frequency-table
bun run check:demos --no-render
bun run demo:setup
bun run check:demos
```

Run `bun run check:demos --no-render` to verify catalog and script coverage, redirected CLI output, and the default
figure paths against README links and PNGs on disk, the figure data model, and each PNG header. Run it first in a
checkout without the renderer. For changes to demos, figures, or rendering, run `bun run demo:setup` with Node.js 24+
and npm, then `bun run check:demos` to also render every figure twice and verify the terminal plots. PNG bytes are not
compared, so renderer updates do not fail the check; run `bun run demo:figures` to refresh them. The checker never
installs the renderer.

`bun run demo:figures` regenerates every README image. Pass a demo command to regenerate only its images. Plain runs
skip prompts and use the default scenario. The npm tarball carries the module figures and READMEs.

To record the root README showcase, install [VHS](https://github.com/charmbracelet/vhs) and
[FFmpeg](https://ffmpeg.org/), then run from the repository root:

```bash
bun run demo:setup
vhs problems/near-duplicate-detection/media/near-duplicate-detection.tape
ffmpeg -y -sseof -0.4 -i problems/near-duplicate-detection/media/near-duplicate-detection.mp4 -frames:v 1 problems/near-duplicate-detection/media/near-duplicate-detection.png
```

## Repository layout

- `packages/` is the one published package, `knotkit`. `packages/<name>` holds a module of it, imported as
  `knotkit/<name>`; every module ships in the same release at the same version.
- `problems/<name>` holds a benchmarked solution to one algorithmic problem. Problem packages are private, never
  published, and never built; they exist to measure the shipped structures inside a real workload.
- Both import a module only through its public `knotkit/*` entrypoint, as a caller does.

## Adding a module

A module is a directory under `packages/` and two entries in `packages/package.json`. It has no manifest, build
configuration, or test configuration of its own: the package-level `tsdown.config.mts`, test and bench scripts, and
tsconfig files pick it up from the export map and from its directory layout. Model it on an existing module such as
`packages/prng`. A module must:

- keep source in `src/`, unit tests in `__tests__/unit`, integration tests in `__tests__/integration`, and benchmarks in
  `__tests__/bench` when the module ships a timed hot path. A module without one ships no suite and records
  `"bench": null` (`knotkit/errors` and `knotkit/testing` are the two).
- register `./<name>`, and `./<name>/wire` when it serializes, in the export map of `packages/package.json`, each with
  the `@knotkit/source`, `types`, `import`, and `default` conditions its siblings carry. The export map is the one list
  of modules.
- import a sibling module as `knotkit/<name>`, in its own layer or below, never by relative path. `check:capabilities`
  fails on an upward import or a cycle.
- add no runtime dependency. `knotkit` installs with none, and `check:packed` fails when the packed manifest declares
  one. A test-only dependency goes in the `devDependencies` of `packages/package.json`.
- list its directory in a group in `scripts/module-domains.ts`. `capabilities:build` writes its bullet, the `oneLiner`
  of its capability record, into the root README and `packages/README.md`, and the docs site uses the same group.
- write a README with the sibling packages' sections, in this order: title, one-paragraph pitch, Install, Use, Choose an
  implementation (only when the package ships more than one layout behind one contract), API, Save and restore (only
  when the package serializes), Errors, Performance, How it works, References, License. Use those headings verbatim —
  not `Failures` for `Errors`, not `Benchmarks` or `Complexity` for `Performance`. Omit a section only when the package
  has nothing to put under it, as `knotkit/errors` omits Errors and How it works. Open Install with
  `npm install knotkit`, then state that the package is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.
- export a frozen `*_KINDS` array and a frozen `__*_LAYOUTS` record beside every discriminated union it ships, so
  callers and sweeps can enumerate and construct every layout without naming one.
- carry a `knotkit.capability.json` at its root, following
  [`contributing/design/capability-records.md`](./contributing/design/capability-records.md). `solves` is written in the
  caller's vocabulary, every `notFor` entry routes somewhere, and every `chooseWhen` is a predicate over facts the
  caller has.
- be routed by its record. Run `capabilities:build` to add the record to the generated index, the README module lists,
  and the [preinstall routing guide](./skills/knotkit-select/references/routing.md).
- include a changeset naming `knotkit` for consumer-visible changes once it is published on npm, and not before. See
  [`RELEASING.md`](./RELEASING.md).

## Adding a problem

Model everything on an existing problem such as `problems/mst` or `problems/min-cut`. A problem package must:

- be `"private": true`, named `@knotkit/problem-<name>`, with no build step and no export map.
- declare `knotkit` as a `workspace:*` dependency and run `bun install`; never edit the lockfile by hand.
- keep algorithm bodies free of concrete structure names: `src/injection.ts` declares factory contracts and imports
  nothing concrete, `src/injectables.ts` is the only module naming knotkit structures, and a frozen preset table (for
  example `DISJOINT_SET_PRESETS`) enrolls each layout in tests and benchmarks at once.
- vendor fixtures under `fixtures/`, pin the inventory in a dataset test (counts, SHA-256 hashes, graph shapes), and
  keep conformance sweeps seeded and budget-bound rather than timeout-driven.
- expose fixtures to tests through a `loadFixtures()` helper in `__tests__/support/fixtures.ts` returning lazy `load()`
  objects, shaped like the sibling problems' helpers.
- add its dataset deadline, and a unit deadline when the default 5 seconds is too short, to
  `scripts/problem-test-preload.ts`, and copy a sibling's `test`, `test:unit`, `test:integration`, and `bench` scripts.
- link the root LICENSE from the README instead of duplicating the file.
- write a README with the sibling problems' sections, in this order: title, one-paragraph pitch, Origin, Usage, Injected
  layouts (or the problem's own axis name, such as `Policies and generations`), Correctness, Benchmarks, Layout,
  License. Problem-specific sections go between Usage and Correctness. Benchmarks state the machine, the seed, and the
  caveats, and open with the same historical-figures sentence the siblings use.

## Errors

- Every throwing `src/` module uses package-scoped subclasses of `knotkit/errors`: closed code lists and unions per
  category, a combined `*_ERROR_CODES` list and `<Name>ErrorCode` union, and a stable `moduleName`. See
  `packages/heap/src/errors.ts` for the shape.
- Name those constants and classes after the package, not after the structure: `knotkit/trie` throws `TrieParseError`
  with codes from `TRIE_ERROR_CODES`, even though the structure it ships is a `SegmentedTrie`. Declare the per-category
  list as the canonical `as const` array and derive the combined `*_ERROR_CODES` from it, never the reverse, even when
  the package has only one category.
- Never throw bare `Error`, `RangeError`, or `TypeError` from `src/`. If a throw would guard a state the invariants
  already exclude, restructure the code so the state cannot occur — replace a fallible lookup with a precomputed array,
  or seed an accumulator instead of using an `undefined` sentinel.
- Keep each validation rule in one module per package. A bound, constant, or message that two call sites need belongs in
  a shared internal assertion, not in two copies that can drift.
- Let errors surface from the package that owns the check; wrappers do not re-validate what a dependency already
  rejects.

## Testing

- Match thrown errors structurally: `expect(...).toThrowError(expect.objectContaining({ moduleName, _tag, code }))`,
  plus one test per package that the concrete class is exported.
- Property-test with `fast-check` under `bun test`; use seeded randomness so failures replay.
- Compare randomized or injected variants against an independent oracle that shares no machinery with them.
- Sweep layouts with `layoutRows` from `knotkit/testing` instead of mapping a `*_KINDS` array by hand, and take
  `captureError`, `throughJson`, `scriptedRandomSource`, `benchmarkSink`, and `benchmarkTest` from the same package
  rather than adding a package-local copy. Every module's tests and benchmarks may import `knotkit/testing`, including
  those of `knotkit/errors` and `knotkit/wire`; no module's `src` may, and `check:capabilities` fails when one does.
- Replace a global with `replaceGlobal` from `knotkit/testing` and run its restore in `afterEach` or `finally`.
- For a module with a binary format, sweep `wireConformanceRows` against its decoder and change artifacts with
  `editArtifact`, both from `knotkit/testing`. Never compute an offset from the envelope layout in a test.
- Read `.agents/skills/testing/SKILL.md` before adding or changing tests.

## Documentation

Three audiences read this tree, and each has one canonical answer site. Package READMEs serve a reader who has already
chosen the package. The capability records, and the routers generated from them, serve a reader who has not.
[`contributing/design/`](./contributing/design) serves whoever is about to change what either of those can promise. An
answer belongs in exactly one of the three: the router routes and does not explain, `Choose an implementation`
discriminates and does not re-teach the API, and `Performance` cites evidence rather than restating it.

- Document complexity, mutation, and failure behavior on public APIs, with a `@throws` entry naming the error class and
  codes wherever a function can throw.
- When a module deliberately diverges from a sibling's approach, say why in the doc comment — the divergence is
  otherwise indistinguishable from an oversight.
- Follow the naming rules in `AGENTS.md` for `kind` values, interface members, serialization verbs, and accessors, and
  the plane conventions in [`contributing/design/vocabulary.md`](./contributing/design/vocabulary.md) for modules,
  exports, discriminants, and test grammar. A new package that needs a name the tree has not used yet settles it in
  `vocabulary.md` in the same change, rather than locally and later.
- Record work a package knowingly leaves undone under Shipped modules in [`ROADMAP.md`](./ROADMAP.md), with the trigger
  that would justify doing it, rather than in a README or a code comment. Record a module the tree has not started under
  New modules, with the caller need it would answer; an entry belongs in one section, never both.
- Name tests so an agent can find them by grepping an export: `describe` takes the exported name verbatim, `it` states
  the behavior in the third person, and a benchmark test reads `name (axis = value, axis = value)`.

## Where documents go

- [`apps/docs`](./apps/docs) is the public documentation site. Its module pages, router, and catalog are generated from
  the capability records; see its [README](./apps/docs/README.md).
- [`contributing/design/`](./contributing/design) holds the reasoning behind the rules in `AGENTS.md`.
- [`evidence/`](./evidence) holds recorded benchmark timings, figures, and evaluation reports. A claim in a README links
  here.
- Plans, research notes, and brainstorms go under `.notes/`, which Git ignores. Turn what is worth keeping into a design
  document, a roadmap entry, a test, or code.

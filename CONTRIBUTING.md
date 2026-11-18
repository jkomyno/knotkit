# Contributing to Knotkit

This guide expands the rules in [`AGENTS.md`](./AGENTS.md) into checklists. Setup lives in the [README](./README.md) and
the release path in [`RELEASING.md`](./RELEASING.md). When in doubt, open the closest existing package or problem and
mirror it; every convention below is already implemented somewhere in the tree.

## Scripts

- `bun --bun run build`: build every package. `build:watch` rebuilds packages as their sources change.
- `bun --bun run typecheck`: typecheck every package.
- `bun --bun run lint:ci`: check formatting and lint rules without changing files. `lint` formats and applies fixes.
- `bun --bun run test`: run all package tests. `test:unit` and `test:integration` run one project each.
- `bun run test:node`: run the test suite with the ambient Node.js runtime instead of Bun (CI runs it on the Node.js
  versions pinned in `.mise.toml`).
- `bun --bun run bench`: run package benchmarks.
- `bun --bun run check:exports`: validate each public package's packed exports.
- `bun --bun run check:packed`: pack and install all public packages together, then verify their ESM runtime under Bun
  and Node.js and their type resolution.
- `bun --bun run capabilities:build`: regenerate `docs/capabilities/index.json` from every package's capability record.
- `bun --bun run check:capabilities`: verify every record against its package's built entrypoint, and fail when the
  index is stale. Runs inside `verify` and in CI, after `build`.
- `bun --bun run changeset`: record a consumer-visible package change.

The root test commands run one workspace at a time. Vitest parallelizes test files within that workspace. Starting a
worker pool for every workspace at once made unrelated correctness tests hit their timeouts on shared CI runners.

## Repository layout

- `packages/<name>` holds a publishable module, released independently as `@knotkit/<name>`.
- `problems/<name>` holds a benchmarked solution to one algorithmic problem. Problem packages are private, never
  published, and never built; they exist to measure the shipped structures inside a real workload.
- Both consume other workspace packages only through public `@knotkit/*` entrypoints.

## Adding a package

Model the manifest and configuration on an existing package such as `packages/prng`. A publishable package must:

- keep source in `src/`, unit tests in `__tests__/unit`, integration tests in `__tests__/integration`, and benchmarks in
  `__tests__/bench`.
- extend the shared TypeScript configuration and register itself in the root project references.
- expose its public API through package exports, including the `@knotkit/source` condition used by workspace tests.
- ship ESM only, target ES2023, declare `"node": ">=22.12.0"` as its only `engines` entry, and set public npm access in
  its manifest. Do not pin a Bun version; `.mise.toml` owns the development toolchain.
- define the build, typecheck, test, and export-check scripts its siblings define.
- set `keywords`, `homepage`, and `bugs` in its manifest alongside `description`, which doubles as the package's bullet
  in the root README.
- carry its own copy of the root LICENSE, listed in `files`, so the npm tarball includes it.
- write a README with the sibling packages' sections, in this order: title, one-paragraph pitch, Install, Use, Choose an
  implementation (only when the package ships more than one layout behind one contract), API, Save and restore (only
  when the package serializes), Errors, Performance, How it works, References, License. Use those headings verbatim —
  not `Failures` for `Errors`, not `Benchmarks` or `Complexity` for `Performance`. Omit a section only when the package
  has nothing to put under it, as `@knotkit/errors` omits Errors, Performance, and How it works. Open Install with
  `npm install`, then state that the package is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.
- export a frozen `*_KINDS` array and a frozen `*_LAYOUTS` record beside every discriminated union it ships, so callers
  and sweeps can enumerate and construct every layout without naming one.
- carry a `knotkit.capability.json` beside its manifest, listed in `files`, following
  [`docs/design/capability-records.md`](./docs/design/capability-records.md). `solves` is written in the caller's
  vocabulary, every `notFor` entry routes somewhere, and every `chooseWhen` is a predicate over facts the caller has.
- appear in [`docs/CHOOSING.md`](./docs/CHOOSING.md) and in
  [`skills/knotkit-select/references/routing.md`](./skills/knotkit-select/references/routing.md); `check:capabilities`
  fails when either file does not mention the package's entrypoint.
- include a changeset for consumer-visible changes once the package is published on npm, and not before. See
  [`RELEASING.md`](./RELEASING.md).

## Adding a problem

Model everything on an existing problem such as `problems/mst` or `problems/min-cut`. A problem package must:

- be `"private": true`, named `@knotkit/problem-<name>`, with no build step and no export map.
- declare every `@knotkit/*` package it imports as a `workspace:*` dependency and run `bun install`; never edit the
  lockfile by hand.
- keep algorithm bodies free of concrete structure names: `src/injection.ts` declares factory contracts and imports
  nothing concrete, `src/injectables.ts` is the only module naming knotkit structures, and a frozen preset table (for
  example `DISJOINT_SET_PRESETS`) enrolls each layout in tests and benchmarks at once.
- vendor fixtures under `fixtures/`, pin the inventory in a dataset test (counts, SHA-256 hashes, graph shapes), and
  keep conformance sweeps seeded and budget-bound rather than timeout-driven.
- expose fixtures to tests through a `loadFixtures()` helper in `__tests__/support/fixtures.ts` returning lazy `load()`
  objects, shaped like the sibling problems' helpers.
- split Vitest projects into `unit`, `dataset`, and `bench`, following a sibling's `vitest.config.ts`.
- link the root LICENSE from the README instead of duplicating the file.
- write a README with the sibling problems' sections, in this order: title, one-paragraph pitch, Origin, Usage, Injected
  layouts (or the problem's own axis name, such as `Policies and generations`), Correctness, Benchmarks, Layout,
  License. Problem-specific sections go between Usage and Correctness. Benchmarks state the machine, the seed, and the
  caveats, and open with the same historical-figures sentence the siblings use.

## Errors

- Every throwing `src/` module uses package-scoped subclasses of `@knotkit/errors`: closed code lists and unions per
  category, a combined `*_ERROR_CODES` list and `<Name>ErrorCode` union, and a stable `packageName`. See
  `packages/heap/src/errors.ts` for the shape.
- Name those constants and classes after the package, not after the structure: `@knotkit/trie` throws `TrieParseError`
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

- Match thrown errors structurally: `expect(...).toThrowError(expect.objectContaining({ packageName, _tag, code }))`,
  plus one test per package that the concrete class is exported.
- Property-test with `fast-check` under Vitest; use seeded randomness so failures replay.
- Compare randomized or injected variants against an independent oracle that shares no machinery with them.
- Sweep layouts with `layoutRows` from `@knotkit/testing` instead of mapping a `*_KINDS` array by hand, and take
  `captureError`, `throughJson`, `scriptedRandomSource`, and `benchmarkSink` from the same package rather than adding a
  package-local copy. It is a `devDependency`; `@knotkit/errors` is the one package that keeps its own sink, because a
  dev dependency on the harness that depends on it would close a cycle.
- Read `.agents/skills/testing/SKILL.md` before adding or changing tests.

## Documentation

Three audiences read this tree, and each has one canonical answer site. Package READMEs serve a reader who has already
chosen the package. [`docs/CHOOSING.md`](./docs/CHOOSING.md) and the capability records serve an agent who has not.
[`docs/design/`](./docs/design) serves whoever is about to change what either of those can promise. An answer belongs in
exactly one of the three: the router routes and does not explain, `Choose an implementation` discriminates and does not
re-teach the API, and `Performance` cites evidence rather than restating it.

- Document complexity, mutation, and failure behavior on public APIs, with a `@throws` entry naming the error class and
  codes wherever a function can throw.
- When a module deliberately diverges from a sibling's approach, say why in the doc comment — the divergence is
  otherwise indistinguishable from an oversight.
- Follow the naming rules in `AGENTS.md` for `kind` values, interface members, serialization verbs, and accessors, and
  the plane conventions in [`docs/design/vocabulary.md`](./docs/design/vocabulary.md) for modules, exports,
  discriminants, and test grammar. A new package that needs a name the tree has not used yet settles it in
  `vocabulary.md` in the same change, rather than locally and later.
- Record work a package knowingly leaves undone in [`docs/deferred-work.md`](./docs/deferred-work.md), with the trigger
  that would justify doing it, rather than in a README or a code comment. Record a structure the tree has not started in
  [`FUTURE.md`](./FUTURE.md), with the caller need it would answer; the two files never hold the same entry.
- Name tests so an agent can find them by grepping an export: `describe` takes the exported name verbatim, `it` states
  the behavior in the third person, and a benchmark test reads `name (axis = value, axis = value)`.

## Routing artifacts

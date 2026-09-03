# Contributing to Knotkit

This guide expands the rules in [`AGENTS.md`](./AGENTS.md) into checklists. Setup and the command reference live in the
[README](./README.md). When in doubt, open the closest existing package or problem and mirror it; every convention below
is already implemented somewhere in the tree.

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
- ship ESM only, target ES2023, declare Bun 1.4 support, and set public npm access in its manifest.
- define the build, typecheck, test, and export-check scripts its siblings define.
- set `keywords`, `homepage`, and `bugs` in its manifest alongside `description`, which doubles as the package's bullet
  in the root README.
- carry its own copy of the root LICENSE, listed in `files`, so the npm tarball includes it.
- write a README with the sibling packages' sections, in this order: title, one-paragraph pitch, Install, Use, Choose an
  implementation (only when the package ships more than one layout behind one contract), API, Save and restore (only
  when the package serializes), Errors, Performance, How it works, Deferred work (only when something is knowingly left
  undone), References, License. Use those headings verbatim — not `Failures` for `Errors`, not `Benchmarks` or
  `Complexity` for `Performance`.
- export a frozen `*_KINDS` array and a frozen `*_LAYOUTS` record beside every discriminated union it ships, so callers
  and sweeps can enumerate and construct every layout without naming one.
- carry a `knotkit.capability.json` beside its manifest, listed in `files`, following
  [`docs/design/capability-records.md`](./docs/design/capability-records.md). `solves` is written in the caller's
  vocabulary, every `notFor` entry routes somewhere, and every `chooseWhen` is a predicate over facts the caller has.
- appear in [`docs/CHOOSING.md`](./docs/CHOOSING.md) through the generated router table, not through a hand-written row.
- include a changeset for consumer-visible changes once the package is published on npm, and not before.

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
- write a README with the sibling problems' sections: origin, usage, injected layouts, correctness oracles, benchmark
  results with machine details and explicit caveats, layout, license.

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
- Property-test with `fast-check` and `@fast-check/vitest`; use seeded randomness so failures replay.
- Compare randomized or injected variants against an independent oracle that shares no machinery with them.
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
- Name tests so an agent can find them by grepping an export: `describe` takes the exported name verbatim, `it` states
  the behavior in the third person, and a benchmark `describe` reads `name (axis = value, axis = value)`.

## Verification

Run the narrowest relevant check while iterating. Before handing off:

```bash
bun --bun run lint:ci
bun --bun run typecheck
bun --bun run test
bun --bun run build
bun --bun run check:exports
bun --bun run check:packed
```

`check:capabilities`, which verifies each package's capability record against its emitted exports and regenerates the
routing artifacts, joins this set with unit U3 of the
[agent interface layer plan](./docs/plans/2026-08-31-1520-feat-agent-interface-layer-plan.md). Until it lands, the
capability records and `docs/CHOOSING.md` are hand-maintained and must be updated in the same change as the exports they
describe. The `@knotkit/wire` rows in `README.md`, `docs/CHOOSING.md`, and `skills/knotkit-select/references/routing.md`
are covered by this routing-only interim exception. New packages still carry a capability record. Existing packages do
not yet carry capability records; when those records land, every serializing package's `serialization` block must list
both `binary` and `json` plus the unsuffixed canonical pair and the `Json`-suffixed projection pair.

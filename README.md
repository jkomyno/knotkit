# Knotkit

[![GitHub Actions](https://github.com/jkomyno/knotkit/actions/workflows/ci.yaml/badge.svg?branch=main)](https://github.com/jkomyno/knotkit/actions/workflows/ci.yaml)

Knotkit is a collection of data structures, algorithms, and utilities written in TypeScript for browsers and Node.js. It grew out of the interactive, animated explanations published on [jkomyno.dev](https://jkomyno.dev).

Each module lives in a focused package under the `@knotkit` npm scope. The package set is being rebuilt from the previous Knotkit codebase and will be documented here as modules are added.

## Modules

- [`@knotkit/disjoint-set`](./packages/disjoint-set) tracks which elements belong to the same set, with a dense numeric implementation and generic object or typed-array layouts.
- [`@knotkit/errors`](./packages/errors) provides the shared error base classes and code discriminants other knotkit packages throw.
- [`@knotkit/heap`](./packages/heap) provides binary and k-ary min/max heaps plus indexed priority queues, ordered by caller-supplied comparators.
- [`@knotkit/prng`](./packages/prng) provides seeded pseudorandom number generation and unbiased integer sampling for reproducible simulations, procedural content, and deterministic tests.
- [`@knotkit/set`](./packages/set) is a mutable set whose `snapshot()` calls stay readable for the lifetime of the structure, with O(1) mutation and snapshot cost.
- [`@knotkit/trie`](./packages/trie) resolves delimiter-separated token keys by longest prefix in a single walk, with one-node-per-segment and path-compressed layouts behind one contract.

## Problems

The `problems/` directory holds benchmarked solutions to concrete algorithmic problems. These packages consume `@knotkit/*` through its public entrypoints and are private, never published, and never built.

- [`problems/mst`](./problems/mst) solves the minimum spanning tree problem seven ways over the 68 graphs vendored from [`jkomyno/algorithms-hw1`](https://github.com/jkomyno/algorithms-hw1), injecting each `@knotkit/heap` priority-queue layout into Prim and each `@knotkit/disjoint-set` layout into Kruskal.
- [`problems/min-cut`](./problems/min-cut) solves global minimum cut with classic Karger and Karger–Stein over the 40 graphs vendored from a pinned [`jkomyno/algorithms-hw3`](https://github.com/jkomyno/algorithms-hw3/tree/80d1368442196017615f0824db4503d8c35d7606) revision, with reproducible randomness and interchangeable disjoint-set layouts.

## Development

The repository uses pnpm workspaces, Turborepo, Vitest, tsdown, oxfmt, oxlint, Changesets, and mise.

Install [mise](https://mise.jdx.dev/getting-started.html), then provision the pinned Node.js and pnpm versions:

```bash
mise trust
mise install
pnpm install
```

Run the complete local verification suite with:

```bash
pnpm lint:ci
pnpm typecheck
pnpm test
pnpm build
```

The most useful commands during development are:

- `pnpm build`: build every package.
- `pnpm build:watch`: rebuild packages as their sources change.
- `pnpm check:exports`: validate each public package's packed exports.
- `pnpm typecheck`: typecheck every package.
- `pnpm lint:ci`: check formatting and lint rules without changing files.
- `pnpm lint`: format files and apply available lint fixes.
- `pnpm test`: run all package tests.
- `pnpm test:unit`: run unit tests only.
- `pnpm test:integration`: run integration tests only.
- `pnpm bench`: run package benchmarks.
- `pnpm changeset`: record a user-facing package change.

## Adding a package

Create each module in `packages/<name>` and publish it as `@knotkit/<name>`. A publishable package should:

- keep source code in `src`.
- keep unit tests in `__tests__/unit` and integration tests in `__tests__/integration`.
- extend the shared TypeScript configuration.
- expose its public API through package exports, including the `@knotkit/source` condition used by workspace tests.
- define the relevant build, typecheck, test, and export-check scripts.
- include a changeset for changes that affect consumers.

Add each package to the root TypeScript project references. Import other workspace packages through their public `@knotkit/*` entrypoints.

## Releases

Changesets manages package versions and changelogs. The release workflow is currently disabled while the initial package set is rebuilt.

Before enabling publishing, create each package on npm and configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers) for `jkomyno/knotkit` and `.github/workflows/release.yaml`. The workflow can then open a version PR or publish merged changes without a long-lived npm token.

Pull requests publish installable previews through [pkg.pr.new](https://pkg.pr.new) when the repository contains package manifests under `packages/`.

## License

Knotkit is available under the [MIT License](./LICENSE).

# Knotkit

[![GitHub Actions](https://github.com/jkomyno/knotkit/actions/workflows/ci.yaml/badge.svg?branch=main)](https://github.com/jkomyno/knotkit/actions/workflows/ci.yaml)

Knotkit is a collection of data structures, algorithms, and utilities written in TypeScript for browsers and Bun 1.4. Packages target ES2023 and ship as ESM only. It grew out of the interactive, animated explanations published on [jkomyno.dev](https://jkomyno.dev).

Each module lives in a focused package under the `@knotkit` npm scope. The package set is being rebuilt from the previous Knotkit codebase and will be documented here as modules are added.

## Modules

- [`@knotkit/disjoint-set`](./packages/disjoint-set) tracks which elements belong to the same set, with a dense numeric implementation and generic object or typed-array layouts.
- [`@knotkit/errors`](./packages/errors) provides shared structural error contracts for package, category, and cause discrimination.
- [`@knotkit/evolution`](./packages/evolution) provides deterministic population evolution, index-based parent selection, and immutable permutation operators over caller-supplied randomness.
- [`@knotkit/hash`](./packages/hash) provides deterministic non-cryptographic hashing for compatible browser and Bun data processing.
- [`@knotkit/heap`](./packages/heap) provides binary and k-ary min/max heaps plus indexed priority queues, ordered by caller-supplied comparators.
- [`@knotkit/prng`](./packages/prng) provides seeded pseudorandom number generation and unbiased integer sampling for reproducible simulations, procedural content, and deterministic tests.
- [`@knotkit/sampling`](./packages/sampling) provides uniform subsets and pairs, immutable shuffling, weighted choice, weighted sampling without replacement from weights or log-weights, and stateful reservoir sampling over streams of unknown length, all over injected randomness.
- [`@knotkit/scalar-sketch`](./packages/scalar-sketch) provides deterministic, reducible split-block Bloom filters, HyperLogLog, Count-Min Sketch, and MinHash across four scalar domains, with canonical persistence and cross-runtime evidence.
- [`@knotkit/snapshot-set`](./packages/snapshot-set) is a mutable set whose `snapshot()` calls stay readable for the lifetime of the structure, with O(1) mutation and snapshot cost.
- [`@knotkit/trie`](./packages/trie) resolves delimiter-separated token keys by longest prefix in a single walk, with one-node-per-segment and path-compressed layouts behind one contract.

## Problems

The `problems/` directory holds benchmarked solutions to concrete algorithmic problems. These packages consume `@knotkit/*` through its public entrypoints and are private, never published, and never built.

- [`problems/mst`](./problems/mst) solves the minimum spanning tree problem seven ways over the 68 graphs vendored from [`jkomyno/algorithms-hw1`](https://github.com/jkomyno/algorithms-hw1), injecting each `@knotkit/heap` priority-queue layout into Prim and each `@knotkit/disjoint-set` layout into Kruskal.
- [`problems/min-cut`](./problems/min-cut) solves global minimum cut with classic Karger and Karger–Stein over the 40 graphs vendored from a pinned [`jkomyno/algorithms-hw3`](https://github.com/jkomyno/algorithms-hw3/tree/80d1368442196017615f0824db4503d8c35d7606) revision, with reproducible randomness and interchangeable disjoint-set layouts.
- [`problems/tsp`](./problems/tsp) evolves Euclidean traveling-salesperson tours over 20 synthetic fixtures from a pinned [`jkomyno/combinatorial-optimization-tsp`](https://github.com/jkomyno/combinatorial-optimization-tsp/tree/76c13d207cb52e7a3d2dfb1a90d490deb38856d5) revision, using deterministic farthest insertion, injected policies, and independent exact oracles.

## Development

The repository uses Bun workspaces, Turborepo, Vitest, tsdown, oxfmt, oxlint, Changesets, and mise.

Install [mise](https://mise.jdx.dev/getting-started.html), then provision the pinned Bun version:

```bash
mise trust
mise install
bun install --frozen-lockfile
```

Run the complete local verification suite with:

```bash
bun --bun run lint:ci
bun --bun run typecheck
bun --bun run test
bun --bun run build
bun --bun run check:exports
bun --bun run check:packed
```

The most useful commands during development are:

- `bun --bun run build`: build every package.
- `bun --bun run build:watch`: rebuild packages as their sources change.
- `bun --bun run check:exports`: validate each public package's packed exports.
- `bun --bun run check:packed`: pack and install all public packages together, then verify their ESM runtime and type resolution.
- `bun --bun run typecheck`: typecheck every package.
- `bun --bun run lint:ci`: check formatting and lint rules without changing files.
- `bun --bun run lint`: format files and apply available lint fixes.
- `bun --bun run test`: run all package tests.
- `bun --bun run test:unit`: run unit tests only.
- `bun --bun run test:integration`: run integration tests only.
- `bun --bun run bench`: run package benchmarks.
- `bun --bun run changeset`: record a user-facing package change.

## Contributing

[CONTRIBUTING.md](./CONTRIBUTING.md) holds the checklists for adding a package or a problem, plus the error, testing, and documentation conventions. [`AGENTS.md`](./AGENTS.md) compresses the same rules for coding agents.

## Releases

Changesets manages package versions and changelogs. The release workflow is currently disabled while the initial package set is rebuilt. Its configured publish path runs the complete repository checks, validates the installed tarballs together, and then lets Changesets publish public packages only.

The first publication is a one-time bootstrap because npm trusted publishers can only be configured for packages that already exist. From a clean `main` checkout, authenticate with `bun pm login`, run `bun --bun run release`, and confirm that all nine `@knotkit/*` packages report version `0.1.0` with `bun pm view <package> version`. Run `bun pm logout` after verification; local registry authentication is not part of the ongoing release path.

Then make this repository public, configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers) for each package using `jkomyno/knotkit` and `.github/workflows/release.yaml`, and remove only the workflow's disabled job guard. Subsequent changesets can open a version PR and publish its merged versions through OIDC without a long-lived npm token.

Pull requests publish installable previews through [pkg.pr.new](https://pkg.pr.new) when the repository contains package manifests under `packages/`.

## License

Knotkit is available under the [MIT License](./LICENSE).

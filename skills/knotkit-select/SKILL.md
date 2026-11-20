---
name: knotkit-select
description:
  Choose the right knotkit module, factory, and layout for a task, and write the call correctly the first time. Use when
  picking a data structure or a sampling utility, when a task mentions heaps, priority queues, union-find, disjoint
  sets, tries, longest-prefix routing, snapshots of a set, Bloom filters, HyperLogLog, Count-Min Sketch, MinHash,
  reservoir or weighted sampling, shuffles, seeded randomness, deterministic hashing, evolutionary search, Poisson CDF,
  beta quantile, chi-square p-value, or Stirling numbers, and when a Knotkit call throws or a layout choice needs
  justifying. Do not use for changing Knotkit itself.
---

# Selecting a Knotkit module

Knotkit ships one package, `knotkit`, with no dependencies and one focused module per subpath: `knotkit/<name>`. Every
one obeys the same five rules, so a call you can write for one you can write for all of them.

1. **A capability is a factory.** `minBinaryHeap(order)`, never `new BinaryHeap()`. Factories are `camelCase`; the
   interface they return is the same noun in `PascalCase`.
2. **A variant is a `kind`.** Interchangeable layouts carry a serializable kebab-case `kind`. Dispatch on `kind`, never
   on `instanceof`.
3. **A failure is a code.** Throws are `KnotkitError` subclasses with `moduleName`, `_tag`, and a `code` from a closed
   exported list.
4. **Nondeterminism is injected.** Randomness, hashing, ordering, and time are parameters. Nothing seeds itself or reads
   the system clock.
5. **A claim has an address.** Performance statements resolve to a named benchmark case.

## Workflow

1. **Route.** Match the task against the table in `references/routing.md`. Match on what the caller needs, not on the
   structure's name — the caller rarely knows the name.
2. **Check the boundary.** Read the `notFor` entries of the package you landed on. A near miss routes you somewhere
   else, sometimes outside Knotkit. Reaching for a sketch when an exact `Map` fits is the most common wrong turn.
3. **Discriminate.** Where a package ships more than one layout, evaluate its `chooseWhen` predicates against the
   caller's actual sizes, operation mix, and memory ceiling. If you cannot evaluate a predicate, say what number you are
   missing rather than guessing.
4. **Inject.** Supply the ordering, randomness, or hash the factory asks for. If the result must be reproducible, seed
   from `knotkit/prng` and record the seed with the result.
5. **Write the failure path.** Use the package's exported error codes, matched structurally.

## Routing, in one pass

- Repeatedly take the smallest or largest item → `knotkit/heap`.
- Same, but you must lower a key already in the queue → `knotkit/heap` priority queues.
- Track which elements are connected → `knotkit/disjoint-set`.
- Look up records by exact keys and enumerate the union in input order → `knotkit/inverted-index`.
- Resolve a delimiter-separated key by longest prefix → `knotkit/trie`.
- Read a set as it was earlier while it keeps changing → `knotkit/snapshot-set`.
- Membership, cardinality, frequency, or similarity in bounded memory → `knotkit/scalar-sketch`.
- Unbiased draws, shuffles, weighted or reservoir sampling → `knotkit/sampling`.
- Reproducible pseudorandom numbers → `knotkit/prng`.
- Poisson CDF, beta quantile, or a draw from a named or custom distribution → `knotkit/distribution`.
- Chi-square p-value, comparison of sample distributions, or an exact count test → `knotkit/hypothesis-test`.
- Factorials, binomial coefficients, Stirling numbers, or Bell numbers → `knotkit/combinatorics`.
- Cross-runtime non-cryptographic hashing → `knotkit/hash`.
- Search a combinatorial space with no exact method → `knotkit/evolution`.
- Build a bounded binary envelope inside a structure package → `knotkit/wire`.

`references/routing.md` holds the full table, the per-package layout predicates, and the sketch family-by-domain matrix.

## Choosing a persistence format

- If storage or transport accepts `Uint8Array` and compact canonical bytes matter, use the unsuffixed
  `serialize*`/`deserialize*` pair.
- `knotkit/snapshot-set` binary bytes are deterministic for the same history but are not canonical across equivalent
  current sets; do not use them for content addressing, deduplication, or equality.
- If a human, JSON-only system, or schema-free inspection step must read or edit the projection, use
  `serialize*Json`/`deserialize*Json`.
- If binary stores generic values, supply the same injective `ElementCodec<T>` on both sides. A non-injective codec
  voids the structure's round-trip contract.
- If a heap or priority queue is restored, re-supply the original semantic order and persist an application-level
  comparator identifier when more than one order can reach that restore site.

Treat bytes and projections as untrusted. Each owning package validates its format and throws a package-scoped
`ParseError`; passing one format to the other format's deserializer raises `WRONG_FORMAT`.

## Rules that prevent the common mistakes

- **Do not reach for a sketch to avoid a `Map` you can afford.** Sketches trade exactness for bounded memory. State the
  memory ceiling that justifies the trade, or use the exact structure.
- **Do not let a structure own its randomness.** Every sampling function takes a `RandomSource` first. Passing
  `Math.random` is fine when reproducibility does not matter; say so explicitly when you do.
- **Match the sampler to the generator's draw width.** `uniformInt` for 32-bit sources, `uniformInt64` for 64-bit ones.
- **Construct probabilities at input boundaries.** Call `Probability.make` with a number from zero through one. The
  probability values returned by distributions and hypothesis tests already carry that type.
- **Merge only compatible sketches.** Identity covers kind, scalar, dimensions, hash, and seed. A mismatch throws; do
  not work around it by re-encoding.
- **Treat every deserialized payload as untrusted.** `deserialize*` validates and throws a `ParseError` code; do not
  bypass it.
- **`size === 0` is the emptiness test.** No Knotkit container ships `isEmpty`.
- **Never reach into `knotkit/build` or a module's sources.** Import the module's subpath; there is no root `knotkit`
  entrypoint.

## Handling failures

```ts
import { isParseError } from 'knotkit/errors'

try {
  // …
} catch (error) {
  if (isParseError(error)) {
    // error.code is one of the owning package's *_PARSE_ERROR_CODES
    // error.moduleName identifies which package rejected the payload
  }
}
```

Match through the structural guards `isKnotkitError`, `isInvalidInputError`, and `isParseError`, then on `moduleName`
and `code`. Class identity does not survive serialization, realms, or duplicate bundle copies, which is why every error
carries those fields and why the guards check shape instead of `instanceof`.

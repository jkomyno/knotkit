# `@knotkit/scalar-sketch`

`@knotkit/scalar-sketch` provides deterministic, reducible probabilistic sketches for strings, byte arrays, unsigned
32-bit numbers, and unsigned 64-bit bigints. The runtime is browser-compatible TypeScript/JavaScript and uses the
public `@knotkit/hash` XXH64 implementations.

## Install

```bash
bun add @knotkit/scalar-sketch
```

## Factories

| Family                   | String                        | Bytes                        | Unsigned 32-bit               | Unsigned 64-bit               |
| ------------------------ | ----------------------------- | ---------------------------- | ----------------------------- | ----------------------------- |
| Split-block Bloom filter | `stringSplitBlockBloomFilter` | `bytesSplitBlockBloomFilter` | `uint32SplitBlockBloomFilter` | `uint64SplitBlockBloomFilter` |
| HyperLogLog              | `stringHyperLogLog`           | `bytesHyperLogLog`           | `uint32HyperLogLog`           | `uint64HyperLogLog`           |
| Count-Min Sketch         | `stringCountMinSketch`        | `bytesCountMinSketch`        | `uint32CountMinSketch`        | `uint64CountMinSketch`        |
| MinHash                  | `stringMinHash`               | `bytesMinHash`               | `uint32MinHash`               | `uint64MinHash`               |

Each factory returns a closure-backed interface with serializable `kind` and `scalarKind` discriminants. Factories do
not expose classes, encoders, hash adapters, or internal typed arrays.

```ts
import {
  restoreScalarSketchBinary,
  serializeScalarSketchBinary,
  stringSplitBlockBloomFilter,
} from '@knotkit/scalar-sketch'

const filter = stringSplitBlockBloomFilter({
  expectedEntries: 10_000,
  targetFalsePositiveProbability: 0.01,
  seed: 7n,
})

filter.update('alpha')
filter.mightContain('alpha') // true

const smaller = filter.reduce(filter.blockCount / 2)
const restored = restoreScalarSketchBinary(serializeScalarSketchBinary(smaller))
if (restored.kind === 'split-block-bloom-filter' && restored.scalarKind === 'string') {
  restored.mightContain('alpha') // true
}
```

## Guarantees and reduction

- Split-block Bloom filters have no false negatives for accepted updates. `reduce(targetBlockCount)` repeatedly folds
  adjacent blocks with word-wise OR; the effective false-positive model is recomputed for the smaller state.
- HyperLogLog uses precision `4..18`, defaults to `14`, and applies the improved raw estimator. Precision reduction
  reconstructs the exact lower-precision register state.
- Count-Min Sketch uses non-negative unsigned 32-bit weights. Updates and merges preflight all counters and the total,
  then reject atomically before any overflow. Width reduction sums congruent columns, and depth reduction keeps a row
  prefix.
- MinHash uses an ordered, prefix-stable XXH64 coordinate schedule. Reduction keeps a supported coordinate prefix;
  only signatures with the same full compatibility identity can merge or compare.

Count-Min confidence/error and MinHash similarity bounds use the classical independence model. Seeded, domain-separated
XXH64 instances are an empirical engineering choice, not a proof of independence; the checked-in evaluation admits the
documented configurations against fixed data and seeds.

## Persistence and compatibility

`serializeScalarSketchBinary` emits canonical binary v1. `projectScalarSketchJson` emits the stable JSON v1 logical
projection. Their restore functions recover exact integer state, compatibility identity, future update behavior, and
eligible merge/reduction behavior.

The binary format starts with `KKSK`, uses explicit little-endian integers, and records the wire version, producer
version, family, scalar kind, hash identity, seed schedule, dimensions, and state:

```text
  0                 4 5 6 7 8 9 10             12                  18
+-------------------+-+-+-+-+-+----------------+-------------------+
| ASCII magic "KKSK" |v|k|s|h|q|Q| flags (u16)  | producer SemVer   |
+-------------------+-+-+-+-+-+----------------+-------------------+
 24                 28                32                            40
+-------------------+-----------------+-----------------------------+
| header bytes (48) | payload bytes   | unsigned XXH64 seed (u64)   |
+-------------------+-----------------+-----------------------------+
 40       44       48
+---------+--------+
| meta 1  | meta 2 |
+---------+--------+

v=wire version, k=sketch kind, s=scalar kind, h=hash kind,
q=seed-schedule tag, Q=seed-schedule version
```

Producer and hash SemVer each use three little-endian `u16` values. Family metadata and payload then encode the
family-specific dimensions and state. The JSON projection uses canonical decimal strings for 64-bit values. Decoders
reject unknown versions, malformed records, accessors, inherited fields, sparse arrays, invalid state, trailing bytes,
and state above the 64 MiB limit before package-owned state allocation.

Compatibility includes the family and scalar discriminants, full hash identity and seed, the schedule identity where
applicable, and effective family parameters. It does not rely on `instanceof`, so restored structures and compatible
duplicate bundle copies remain interoperable.

Binary and JSON v1 currently restore only envelopes whose producer version is exactly `0.1.0`; later patch versions
are rejected by default. Before a later package version is admitted, the release must add reviewed transition-matrix
rows and immutable restore vectors for that producer version. This keeps persistence compatibility explicit instead of
inferring it from semantic-version ranges.

## Benchmarks and evaluation

Quick benchmarks and publication evaluation share the deterministic case registry in `evaluation/cases.ts`:

```bash
mise exec -- bun --bun run --filter @knotkit/scalar-sketch bench
mise exec -- bun --bun run --filter @knotkit/scalar-sketch evaluate
mise exec -- bun --bun run --filter @knotkit/scalar-sketch evaluate:verify
mise exec -- bun --bun run --filter @knotkit/scalar-sketch evaluate:repeat
```

`evaluate` writes local, ignored artifacts under `docs/evaluations/`. They record all 16 family/scalar cells in pinned
the Bun runtime and Bun.WebView, including raw samples, accuracy admission, exact state/serialized/bundle bytes,
environment metadata, digests, scoped claim records, competitor wins, and operation crossovers.

The report makes no universal or fastest claim. `bloom-filters@3.0.4` qualifies for its admitted Bloom and Count-Min
cases; its HyperLogLog configurations failed the fixed accuracy gate in this run, and its unseeded numeric-only MinHash
schedule is not a matched baseline. Heap deltas are marked unavailable for claims because per-case deltas were not
stable enough; logical state sizes remain exact.

## Runtime verification

The released-v1 vectors are immutable and run through the same public entrypoints in Bun and Bun.WebView:

```bash
mise exec -- bun --bun run --filter @knotkit/scalar-sketch test:runtimes
```

Integer state and persisted bytes must match exactly. HyperLogLog estimates use the fixture's declared floating-point
tolerance.

## License

`@knotkit/scalar-sketch` is available under the [MIT License](./LICENSE).

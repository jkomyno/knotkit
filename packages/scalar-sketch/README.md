# `knotkit/scalar-sketch`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/scalar-sketch&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fscalar-sketch)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/scalar-sketch/)

`knotkit/scalar-sketch` ships four probabilistic sketches — a split-block Bloom filter, HyperLogLog, Count-Min Sketch,
and MinHash — that answer membership, distinct-count, frequency, and set-similarity questions from a fixed-size summary
whose size is chosen at construction. Each is specialized for strings, bytes, unsigned 32-bit numbers, and unsigned
64-bit bigints.

Use it for stream deduplication, cardinality dashboards, heavy-hitter detection, and near-duplicate search where an
exact structure would have to keep everything. Digests come from seeded XXH64 in `knotkit/hash`, so the same values in
any order produce byte-identical state on any runtime, sketches built on separate partitions `merge` afterwards, and a
sketch can be `reduce`d to a smaller configuration without the original data.

## Install

```bash
npm install knotkit
```

`knotkit/scalar-sketch` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { stringSplitBlockBloomFilter } from 'knotkit/scalar-sketch'

const filter = stringSplitBlockBloomFilter({
  expectedEntries: 10_000,
  targetFalsePositiveProbability: 0.01,
  seed: 7n,
})

filter.update('alpha')
filter.mightContain('alpha') // true — no false negatives
filter.mightContain('omega') // almost always false
filter.blockCount // 512 — a power of two, chosen by the model
```

Sketches built with the same options merge, reduce, and round-trip through canonical binary:

```ts
import { stringSplitBlockBloomFilter } from 'knotkit/scalar-sketch'
import { deserializeScalarSketch, serializeScalarSketch } from 'knotkit/scalar-sketch/wire'

const options = { expectedEntries: 10_000, seed: 7n }
const shard = stringSplitBlockBloomFilter(options)
const other = stringSplitBlockBloomFilter(options)

shard.update('alpha')
other.update('beta')
shard.merge(other) // union in place; `other` is untouched

const smaller = shard.reduce(shard.blockCount / 2) // half the state, a higher error model
const restored = deserializeScalarSketch(serializeScalarSketch(smaller))
if (restored.kind === 'split-block-bloom-filter' && restored.scalarKind === 'string') {
  restored.mightContain('alpha') // true
}
```

### Demo

Choose a sketch to see how close its answer comes to the exact result.

Run `bun run demo:scalar-sketch` from the repository root to choose a sketch and compare against exact counts or sets.

![A split-block Bloom filter sized for 1,024 IDs at a 1% target runs at 0.14% false positives at that load and passes 1% at about 1.6 times the load; observed rates track the model.](./figures/bloom-filter.png)

The Bloom filter starts with a design load of 1,024 IDs and a 1% target. The observed rate probes the same 32,768 absent
IDs at every load, on a log scale. Use it for membership checks when a positive can tolerate further verification.

![Across 32 seeded runs, HyperLogLog with 256 registers keeps 78% of estimates within its ±6.5% standard error, and 4,096 registers keep 91% within ±1.6%.](./figures/hyperloglog.png)

HyperLogLog counts distinct IDs from a stream even when every ID arrives twice. Each dot is one of 32 seeded runs, and
the band is the ±1.04/√m standard error for 256 and 4,096 registers, drawn on one scale.

![As Count-Min state doubles, the worst overcount on a skewed stream halves and stays 2.3 to 3.6 times under the epsilon × N guarantee.](./figures/count-min.png)

Count-Min Sketch estimates frequencies on a skewed stream of 1,024 IDs. The plotted maximum belongs to this stream; the
grey line is the epsilon × N bound each `epsilon` advertises, which holds with the configured confidence.
[Metadata](#metadata)

![MinHash estimates miss the exact Jaccard similarity by at most 0.14 with 32 coordinates and 0.08 with 256; 54 and 53 of 56 estimates sit inside ±2 standard errors, where about 95% is expected.](./figures/minhash.png)

MinHash compares ordered signature coordinates when exact intersection is expensive. Each dot is the estimate minus the
exact similarity for one of 8 seeded runs, with 32 and 256 coordinates on one scale. The examples hash from seed 7.

## Choose an implementation

Pick the family by the question asked, then the factory by the value type.

| Situation                                                             | Choose                                           |
| --------------------------------------------------------------------- | ------------------------------------------------ |
| "Have I seen this value?" and a rare false positive is acceptable     | Bloom filter, `kind: 'split-block-bloom-filter'` |
| "How many distinct values?" within a reported relative standard error | HyperLogLog, `kind: 'hyperloglog'`               |
| "How often did this value occur?" and an overestimate is acceptable   | Count-Min Sketch, `kind: 'count-min-sketch'`     |
| "How much do these two sets overlap?" as an estimated Jaccard index   | MinHash, `kind: 'minhash'`                       |

| Values are                         | Factory prefix | `scalarKind` |
| ---------------------------------- | -------------- | ------------ |
| JavaScript strings                 | `string`       | `'string'`   |
| `Uint8Array` byte sequences        | `bytes`        | `'bytes'`    |
| Integers in `0..2^32 - 1`          | `uint32`       | `'uint32'`   |
| `bigint` values in `0n..2^64 - 1n` | `uint64`       | `'uint64'`   |

A domain's operations accept only that domain's values, so a `bytes` filter cannot be handed a string. `SKETCH_KINDS`
and `SCALAR_KINDS` are the frozen lists of both discriminants, with `SketchKind` and `ScalarKind` as their unions;
`ScalarSketch` is the union of all sixteen structures:

```ts
import { SCALAR_KINDS, SKETCH_KINDS } from 'knotkit/scalar-sketch'

for (const kind of SKETCH_KINDS) for (const scalarKind of SCALAR_KINDS) console.log(kind, scalarKind)
```

## API

### Factories

| Family                   | String                        | Bytes                        | Unsigned 32-bit               | Unsigned 64-bit               | Options                        |
| ------------------------ | ----------------------------- | ---------------------------- | ----------------------------- | ----------------------------- | ------------------------------ |
| Split-block Bloom filter | `stringSplitBlockBloomFilter` | `bytesSplitBlockBloomFilter` | `uint32SplitBlockBloomFilter` | `uint64SplitBlockBloomFilter` | `SplitBlockBloomFilterOptions` |
| HyperLogLog              | `stringHyperLogLog`           | `bytesHyperLogLog`           | `uint32HyperLogLog`           | `uint64HyperLogLog`           | `HyperLogLogOptions`           |
| Count-Min Sketch         | `stringCountMinSketch`        | `bytesCountMinSketch`        | `uint32CountMinSketch`        | `uint64CountMinSketch`        | `CountMinSketchOptions`        |
| MinHash                  | `stringMinHash`               | `bytesMinHash`               | `uint32MinHash`               | `uint64MinHash`               | `MinHashOptions`               |

Each cell returns its own frozen interface — `StringSplitBlockBloomFilter`, `BytesHyperLogLog`, `Uint32CountMinSketch`,
`Uint64MinHash`, and so on — extending the family's metadata interface (`SplitBlockBloomFilterMetadata`,
`HyperLogLogMetadata`, `CountMinSketchMetadata`, `MinHashMetadata`). Every Bloom factory requires an options object; the
other three default every field.

| Type                           | Field                            | Default | Accepted                         |
| ------------------------------ | -------------------------------- | ------- | -------------------------------- |
| `SplitBlockBloomFilterOptions` | `expectedEntries`                | —       | Positive safe integer, required  |
| `SplitBlockBloomFilterOptions` | `targetFalsePositiveProbability` | `0.01`  | Finite, strictly between 0 and 1 |
| `HyperLogLogOptions`           | `precision`                      | `14`    | Integer 4 through 18             |
| `CountMinSketchOptions`        | `epsilon`                        | `0.001` | Finite, strictly between 0 and 1 |
| `CountMinSketchOptions`        | `confidence`                     | `0.99`  | Finite, strictly between 0 and 1 |
| `MinHashOptions`               | `signatureSize`                  | `128`   | Power of two, 16 through 4096    |
| all four                       | `seed`                           | `0n`    | Unsigned 64-bit `bigint`         |

Requested accuracy is a request: each family rounds up to the nearest layout it can represent and reports what it built.
Construction rejects any configuration whose state would exceed the package's 64 MiB state cap.

### Metadata

Every sketch carries `kind`, `scalarKind`, `seed`, and `stateByteLength` (bytes of mutable state, excluding object
overhead). Beyond that:

| Family      | Field                               | Meaning                                                      |
| ----------- | ----------------------------------- | ------------------------------------------------------------ |
| Bloom       | `blockCount`                        | Effective 256-bit block count, always a power of two         |
| Bloom       | `updateCount`                       | Accepted update attempts as a `bigint`, repeats included     |
| Bloom       | `estimatedFalsePositiveProbability` | Live model estimate at the current load                      |
| HyperLogLog | `precision` / `registerCount`       | Effective precision, and `2 ** precision` one-byte registers |
| HyperLogLog | `estimator`                         | `'ertl-improved-raw'`                                        |
| HyperLogLog | `relativeStandardError`             | `1.04 / sqrt(registerCount)`                                 |
| Count-Min   | `width` / `depth`                   | Power-of-two columns, and rows from 1 through 32             |
| Count-Min   | `epsilon` / `confidence`            | Realized model bounds `e / width` and `1 - exp(-depth)`      |
| Count-Min   | `counterBits` / `totalWeight`       | Counter width, fixed at 32, and the accepted weight sum      |
| MinHash     | `signatureSize`                     | Number of ordered 64-bit coordinate minima                   |
| MinHash     | `maximumStandardError`              | `1 / (2 * sqrt(signatureSize))`                              |

Count-Min and MinHash also expose `seedSchedule`, a `SeedScheduleIdentity` naming the derivation that produced their
per-row or per-coordinate seeds. `SplitBlockBloomCompatibilityConfig`, `HyperLogLogCompatibilityConfig`,
`CountMinCompatibilityConfig`, `MinHashCompatibilityConfig`, `SketchCompatibilityConfigByKind`, and
`SketchCompatibilityIdentity` describe the fields that decide whether two sketches may merge: family, scalar kind, hash
identity and seed, seed schedule where applicable, and effective parameters.

### Operations

`n` is the input length for `string` and `bytes` and O(1) for the numeric domains; `d` is `depth`, `k` is
`signatureSize`.

| Family      | Operation                          | Description                                               | Complexity                                              |
| ----------- | ---------------------------------- | --------------------------------------------------------- | ------------------------------------------------------- |
| Bloom       | `update(value)`                    | Sets eight bits in one block; mutates                     | O(n)                                                    |
| Bloom       | `mightContain(value)`              | `false` is definite, `true` is probable                   | O(n)                                                    |
| Bloom       | `merge(other)`                     | Word-wise OR of a compatible filter; mutates the receiver | O(blockCount)                                           |
| Bloom       | `reduce(targetBlockCount)`         | New filter, adjacent blocks folded by OR                  | O(blockCount)                                           |
| HyperLogLog | `update(value)`                    | Raises one register to a leading-zero rank; mutates       | O(n)                                                    |
| HyperLogLog | `estimate()`                       | Distinct-count estimate; preserves registers              | O(registerCount) after a write; O(1) for repeated reads |
| HyperLogLog | `merge(other)`                     | Register-wise maximum; mutates the receiver               | O(registerCount)                                        |
| HyperLogLog | `reduce(targetPrecision)`          | New sketch at a lower precision, reconstructed exactly    | O(registerCount)                                        |
| Count-Min   | `update(value, weight?)`           | Adds `weight` (default 1) to one counter per row; mutates | O(d · n)                                                |
| Count-Min   | `estimate(value)`                  | Minimum selected counter; never underestimates            | O(d · n)                                                |
| Count-Min   | `merge(other)`                     | Counter-wise addition; mutates the receiver               | O(width · d)                                            |
| Count-Min   | `reduce(targetWidth, targetDepth)` | New sketch, congruent columns summed, row prefix kept     | O(width · d)                                            |
| MinHash     | `update(value)`                    | Lowers each coordinate minimum; idempotent; mutates       | O(k · n)                                                |
| MinHash     | `snapshot()`                       | Copies signature words, low word first per coordinate     | O(k)                                                    |
| MinHash     | `similarity(other)`                | Fraction of equal coordinates, the Jaccard estimate       | O(k)                                                    |
| MinHash     | `merge(other)`                     | Coordinate-wise minimum, summarizing the union; mutates   | O(k)                                                    |
| MinHash     | `reduce(targetSignatureSize)`      | New signature holding an ordered coordinate prefix        | O(k)                                                    |

Reduction targets are constrained per family: a power of two no larger than `blockCount`; a precision from 4 through the
current one; a width that divides the current width with a depth no larger than the current depth; a supported power of
two no larger than the current `signatureSize`. Every `reduce` returns a fresh sketch and leaves the receiver alone;
every `merge` mutates only the receiver, and self-merge is a no-op for Bloom and HyperLogLog, idempotent for MinHash,
and additive for Count-Min.

- A Bloom filter has no false negatives for accepted updates, before or after any merge or reduction.
- Count-Min weights are non-negative unsigned 32-bit integers, so `estimate` never underestimates an accepted stream.
  `update` and `merge` preflight every destination counter and the running total, then reject atomically: a rejected
  operation leaves the sketch exactly as it was. Weight zero is a hash-free no-op. The
  [Count-Min proof](../../verification/proofs/README.md#count-min-point-queries) covers the frequency bound and the hash
  assumptions behind the reported confidence.
- MinHash coordinates are ordered and prefix-stable, so a reduced signature is comparable with any signature reduced to
  the same size from the same seed. Two empty signatures compare as `1`; exactly one empty signature compares as `0`.
- Count-Min error/confidence and MinHash similarity bounds follow the classical independence model; seeded,
  domain-separated XXH64 instances are an engineering choice, not a proof of independence.

## Save and restore

Serialization lives in the `knotkit/scalar-sketch/wire` subpath, which parses untrusted input with
[zod/mini](https://zod.dev/packages/mini); the main entrypoint does not load it.

The unsuffixed pair is canonical binary: `serializeScalarSketch` emits a `Uint8Array`, and `deserializeScalarSketch`
validates and restores it. The `Json` pair — `serializeScalarSketchJson` and `deserializeScalarSketchJson` — produces
and accepts the inspectable projection, typed as `ScalarSketchJson` (a union of `SplitBlockBloomJson`,
`HyperLogLogJson`, `CountMinJson`, and `MinHashJson`, each embedding a `ScalarSketchJsonHashIdentity`). Both restore
exact integer state, compatibility identity, and future update, merge, and reduction behavior.

```ts
import { uint32HyperLogLog } from 'knotkit/scalar-sketch'
import {
  deserializeScalarSketch,
  deserializeScalarSketchJson,
  serializeScalarSketch,
  serializeScalarSketchJson,
} from 'knotkit/scalar-sketch/wire'

const sketch = uint32HyperLogLog({ precision: 12, seed: 7n })
sketch.update(42)

const binary = serializeScalarSketch(sketch, { integrity: true })
const restoredBinary = deserializeScalarSketch(binary)

const json = serializeScalarSketchJson(sketch)
json.kind // 'hyperloglog'
json.wireVersion // 1

const decoded: unknown = JSON.parse(JSON.stringify(json))
const restored = deserializeScalarSketchJson(decoded)
if (restored.kind === 'hyperloglog') {
  restored.estimate() // the original estimate, from identical registers
}
```

Binary starts with the package magic `KKSC` and payload version `SCALAR_SKETCH_WIRE_VERSION` inside the
[`knotkit/wire` envelope](https://github.com/jkomyno/knotkit/tree/main/packages/wire#binary-envelope);
`{ integrity: true }` (`SerializeScalarSketchOptions`) adds an optional CRC-32 section. JSON carries the same value in
`wireVersion` and uses canonical decimal strings for 64-bit values, so it survives `structuredClone` and
`JSON.stringify`. Treat decoded input as `unknown`; both decoders reject unknown versions, malformed data, invalid
state, and state above the 64 MiB cap before allocating. `KNOTKIT_PACKAGE_VERSION` is producer provenance, not an
acceptance predicate: changing that SemVer alone does not invalidate an artifact. Restored sketches interoperate with
live ones because compatibility never relies on `instanceof`.

The runtime conformance cases in `__tests__/runtime` compare these bytes under Bun and under `Bun.WebView`, against the
frozen `__tests__/runtime/expected.json`. After changing an encoding, a factory, or `SCALAR_SKETCH_WIRE_VERSION`,
regenerate that fixture with `bun run test:runtime:capture` from `packages/scalar-sketch`, then re-run
`bun run evaluate` so the committed evaluation report re-pins `runtimeFixtureSha256` to the new file. A release bump
changes only the producer version in both fixtures; `bun run version-packages` restamps them, and
`bun run test:fixtures:capture` refuses to restamp `__tests__/fixtures/sketch-vectors.json` if any decoded state
changed.

## Errors

`knotkit/scalar-sketch` throws `ScalarSketchInvalidInputError` for misusing a live structure or a factory and
`ScalarSketchParseError` for a rejected persistence envelope, both from
[`knotkit/errors`](https://www.npmjs.com/package/knotkit). Each carries `moduleName`, a category `_tag`, and a `code`
from `SCALAR_SKETCH_INVALID_INPUT_ERROR_CODES` or `SCALAR_SKETCH_PARSE_ERROR_CODES` (typed
`ScalarSketchInvalidInputErrorCode` and `ScalarSketchParseErrorCode`); `SCALAR_SKETCH_ERROR_CODES` and
`ScalarSketchErrorCode` combine the two. Scalar values themselves are validated by `knotkit/hash`: `update`,
`mightContain`, and `estimate` surface `HashInvalidInputError` for a value outside its domain, and
`deserializeScalarSketch` surfaces `HashParseError` for an invalid persisted hash identity.

```ts
import { isInvalidInputError } from 'knotkit/errors'
import { stringMinHash } from 'knotkit/scalar-sketch'

try {
  stringMinHash({ signatureSize: 100 })
} catch (error) {
  if (isInvalidInputError(error) && error.moduleName === 'knotkit/scalar-sketch') {
    error.code // 'INVALID_SIGNATURE_SIZE' — 100 is not a power of two
  }
}
```

| Class                           | Code                                                                           | Thrown when                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `ScalarSketchInvalidInputError` | `INVALID_PROBABILITY`                                                          | A target rate, `epsilon`, or `confidence` outside `(0, 1)`                     |
| `ScalarSketchInvalidInputError` | `INVALID_DIMENSION`                                                            | A non-object options value, a bad `expectedEntries`, or a depth over 32        |
| `ScalarSketchInvalidInputError` | `INVALID_PRECISION`, `INVALID_SIGNATURE_SIZE`                                  | A precision outside 4 through 18, or a size not a power of two in 16-4096      |
| `ScalarSketchInvalidInputError` | `STATE_TOO_LARGE`                                                              | A requested configuration exceeding the 64 MiB state cap                       |
| `ScalarSketchInvalidInputError` | `FOREIGN_STRUCTURE`, `WRONG_FAMILY`                                            | An argument this package did not make, or a sketch of another family           |
| `ScalarSketchInvalidInputError` | `INCOMPATIBLE_SKETCH`                                                          | Scalar kind, hash identity, seed schedule, or effective config differs         |
| `ScalarSketchInvalidInputError` | `INVALID_REDUCTION`                                                            | A `reduce` target the family cannot reconstruct                                |
| `ScalarSketchInvalidInputError` | `INVALID_WEIGHT`                                                               | A Count-Min weight outside the unsigned 32-bit integers                        |
| `ScalarSketchInvalidInputError` | `CAPACITY_EXCEEDED`, `COUNTER_OVERFLOW`                                        | A Bloom update count, Count-Min total, or counter that would overflow          |
| `ScalarSketchParseError`        | `INVALID_SHAPE`, `WRONG_FORMAT`                                                | A value is neither artifact nor projection, or reaches the wrong decoder       |
| `ScalarSketchParseError`        | `INVALID_MAGIC`, `UNSUPPORTED_ENVELOPE_VERSION`, `UNSUPPORTED_PAYLOAD_VERSION` | Binary bytes identify another package or an unknown format version             |
| `ScalarSketchParseError`        | `INVALID_SECTION_GEOMETRY`, `MISALIGNED_SECTION`, `TRUNCATED_PAYLOAD`          | Binary section counts, alignment, or declared length do not reconcile          |
| `ScalarSketchParseError`        | `NONZERO_PADDING`, `INVALID_PACKAGE_HEADER`                                    | A reserved byte is nonzero, or family metadata in the header is invalid        |
| `ScalarSketchParseError`        | `UNSTABLE_BUFFER`, `INTEGRITY_MISMATCH`                                        | Shared or resizable backing storage, or a CRC-32 mismatch                      |
| `ScalarSketchParseError`        | `INVALID_ENVELOPE`, `INVALID_CODEC_RESULT`, `DECODE_BUDGET_EXCEEDED`           | A remaining `knotkit/wire` envelope failure, mapped from that package's reason |
| `ScalarSketchParseError`        | `UNKNOWN_KIND`, `UNKNOWN_SCALAR_KIND`                                          | A family outside `SKETCH_KINDS` or a domain outside `SCALAR_KINDS`             |
| `ScalarSketchParseError`        | `UNSUPPORTED_WIRE_VERSION`, `UNSUPPORTED_PRODUCER_VERSION`                     | An unknown logical `wireVersion`, or producer provenance not a string          |
| `ScalarSketchParseError`        | `UNSUPPORTED_SCHEDULE`                                                         | The payload, hash, and schedule combination is not admitted                    |
| `ScalarSketchParseError`        | `INVALID_STATE`, `STATE_TOO_LARGE`                                             | A violated state invariant, or state above the 64 MiB decoded-state cap        |

## Performance

These timings cover the 14 core sketch workloads in `__tests__/bench/`, excluding the separate serialization suite.
Bloom uses string inputs. HyperLogLog, Count-Min, and MinHash use unsigned 32-bit integers. Update workloads batch 32
inputs, as do Bloom queries and Count-Min estimates. The other rows time one operation.

Measured on an Apple M1 Pro, macOS 14.4.1, arm64, Node.js 26.13.1. Each value is the median of the final-repeat p50
latencies from three fresh processes, with three repeats per process. Times are milliseconds per workload invocation.
These are standalone measurements, not comparisons with other libraries.

| Sketch      | Workload                              |   p50 ms |
| ----------- | ------------------------------------- | -------: |
| Bloom       | Update                                | 0.065687 |
| Bloom       | Membership query                      | 0.065313 |
| HyperLogLog | Update                                | 0.009667 |
| HyperLogLog | Repeated estimate                     | 0.000042 |
| HyperLogLog | Merge                                 | 0.001250 |
| HyperLogLog | Reduce precision 10 to 9              | 0.001667 |
| Count-Min   | Update weight 1                       | 0.055667 |
| Count-Min   | Estimate                              | 0.056062 |
| Count-Min   | Merge                                 | 0.006208 |
| Count-Min   | Reduce width 512 to 256, depth 5 to 4 | 0.004792 |
| MinHash     | Update                                | 1.200416 |
| MinHash     | Similarity                            | 0.000459 |
| MinHash     | Merge                                 | 0.000458 |
| MinHash     | Reduce 128 to 64 coordinates          | 0.000625 |

The repeated HyperLogLog estimate reads unchanged state and reuses its cached result. The first estimate after an update
or merge that changes a register must scan the registers. The roughly 42 ns cached timing is sensitive to timer
resolution.

Run the suite from `packages/scalar-sketch`:

```bash
bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/count-min-sketch.bench.ts \
  ./__tests__/bench/split-block-bloom-filter.bench.ts ./__tests__/bench/hyperloglog.bench.ts \
  ./__tests__/bench/minhash.bench.ts
```

Each `bench.compare` prints a table and a `knotkit-benchmark` JSON line; set `KNOTKIT_BENCH_SAMPLES=1` to include the
raw samples. Re-measure on your deployment hardware and keep generated reports local.

## How it works

Every family reduces a scalar to one 64-bit XXH64 digest, delivered as two 32-bit words into a reused `Uint32Array`, so
the hot path allocates nothing per update.

The Bloom filter stores `blockCount` blocks of eight 32-bit words — 256 bits, one cache line. The digest's high word
selects a block by multiply-shift and the low word sets exactly one bit in each of its eight words using the Parquet
salt constants, so an update touches one block and a query short-circuits on the first clear lane. `blockCount` is the
smallest power of two whose model estimate meets the target rate; `estimatedFalsePositiveProbability` averages the
eight-lane block probability over the binomially distributed block load, counting update attempts rather than distinct
values. Reduction ORs adjacent blocks together, sound because a set bit is never cleared.

At revision `6ab76f17031f`, Bun 1.4.4 (JavaScriptCore) and Bun.WebView (WebKit 605.1.15 from its user agent) on an Apple
M1 Pro agreed across all four scalar kinds using seed 7 and 32 disjoint 256-value windows per kind. The worst and median
results were 0.2686% (11 of 4,096) and 0.0977% false positives for Bloom (131,072 absent queries per kind, 3% target),
5.21% and 1.28% relative error for HyperLogLog (32 estimates per kind, 12% target), zero normalized overestimate for
Count-Min in both cases (1,024 queries per kind, 2% target), and 14.84 and 2.34 percentage points of absolute Jaccard
error for MinHash (19/128 and 3/128, 96 draws per kind at exact Jaccard ratios 0.25, 0.5, and 0.75, 18-point target),
all measured on this workload and environment without a correctness guarantee. `bun run evaluate` produced that capture
and writes to the gitignored `evidence/evaluations/`, so re-run it rather than reading a committed report.

HyperLogLog keeps one byte per register, `2 ** precision` of them; the digest's top `precision` bits index a register
that holds the maximum leading-zero rank of the remaining bits. Estimation applies Otmar Ertl's improved raw estimator
over the register multiplicity histogram, with no bias-correction tables or range-dependent branches, and returns
exactly zero for an untouched sketch. Repeated estimates reuse a private cached result. Updates and merges that change a
register invalidate it. The cache is not serialized and does not change the registers or reported state-buffer size.
Reduction to a lower precision is exact because the discarded index bits are a known prefix of the rank's leading zeros.
Count-Min stores a row-major `Uint32Array` of `width * depth` counters, with `depth` the smallest row count satisfying
`1 - exp(-depth) >= confidence` (capped at 32) and `width` the next power of two at or above `ceil(e / epsilon)`; each
row hashes with its own seeded XXH64 instance. Width reduction sums congruent columns and depth reduction keeps a row
prefix, sound because row seeds are derived in a prefix-stable order.

MinHash is the k-permutation construction, not bottom-k: `signatureSize` seeded XXH64 instances each keep a 64-bit
minimum over the set. Coordinate seeds derive from the base seed by SplitMix64 in order, so the first `k` seeds of a
larger signature are the seeds of a smaller one and a coordinate prefix is a legitimate reduction. `similarity` counts
equal coordinates, each an independent Bernoulli trial with success probability equal to the Jaccard index, and an
`observed` flag distinguishes a genuinely empty set from one whose minima sit at the sentinel.

## References

- [Cache-, Hash- and Space-Efficient Bloom Filters](https://doi.org/10.1145/1498698.1594230), the 2009 paper by Felix
  Putze, Peter Sanders, and Johannes Singler that introduced the blocked layout this family implements: confine a key's
  bits to one cache-line-sized block, trading a slightly worse false-positive rate for one memory access per query.
- [The Parquet split-block Bloom filter specification](https://github.com/apache/parquet-format/blob/master/BloomFilter.md),
  the source of the eight salt constants, the eight-word block, and the one-bit-per-word rule used here.
- [HyperLogLog: the analysis of a near-optimal cardinality estimation algorithm](https://dmtcs.episciences.org/3545),
  the 2007 paper by Philippe Flajolet, Éric Fusy, Olivier Gandouet, and Frédéric Meunier that defines the register,
  leading-zero rank, and harmonic-mean construction.
- [New cardinality estimation algorithms for HyperLogLog sketches](https://oertl.github.io/hyperloglog-sketch-estimation-paper/paper/paper.pdf),
  Otmar Ertl's paper whose improved raw estimator this package applies, removing the original algorithm's empirical
  correction tables and range-dependent branches.
- [An improved data stream summary: the count-min sketch and its applications](https://doi.org/10.1016/j.jalgor.2003.12.001),
  the 2005 paper by Graham Cormode and S. Muthukrishnan that gives the width/depth sizing from `epsilon` and
  `confidence` and the minimum-over-rows estimator.
- [Min-wise independent permutations](https://www.cs.princeton.edu/courses/archive/spring05/cos598E/bib/broder98minwise.pdf),
  Andrei Broder's work establishing that the probability of two sets sharing a minimum under a min-wise independent hash
  is their Jaccard index — the identity `similarity` samples.

## License

`knotkit/scalar-sketch` is available under the [MIT License](../LICENSE).

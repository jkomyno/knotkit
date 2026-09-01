# `@knotkit/scalar-sketch`

[![npm version](https://img.shields.io/npm/v/@knotkit/scalar-sketch?style=flat-square&color=blue)](https://www.npmjs.com/package/@knotkit/scalar-sketch)
[![bundle size](https://img.shields.io/bundlejs/size/@knotkit/scalar-sketch?style=flat-square)](https://bundlejs.com/?q=@knotkit%2Fscalar-sketch)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3D@knotkit%2Fscalar-sketch&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=@knotkit%2Fscalar-sketch)

`@knotkit/scalar-sketch` answers four questions that exact structures answer only by keeping everything: _have I seen
this value?_ (split-block Bloom filter), _how many distinct values were there?_ (HyperLogLog), _how often did this one
occur?_ (Count-Min Sketch), and _how much do these two sets overlap?_ (MinHash). Each family stores a fixed-size summary
whose size is chosen at construction, so memory is a decision rather than a consequence of the stream.

Every family is specialized for four scalar domains — `string`, `Uint8Array`, unsigned 32-bit `number`, and unsigned
64-bit `bigint` — giving sixteen factories that share one shape: an options object in, a frozen closure-backed interface
out, carrying serializable `kind` and `scalarKind` discriminants. Digests come from the public `@knotkit/hash` XXH64
implementations, so a sketch is a pure function of its seed and its update sequence: the same values in any order
produce byte-identical state on any runtime, and the runtime is browser-compatible TypeScript with no platform APIs.

Two operations distinguish this package from a plain sketch library. `merge` unions two sketches whose full
compatibility identity matches, so partitions can be summarized independently and combined afterwards. `reduce` returns
a _smaller_ sketch — fewer Bloom blocks, lower HyperLogLog precision, a narrower or shallower Count-Min grid, a shorter
MinHash prefix — reconstructing exactly the state the smaller configuration would have held, so a summary can be
downsized after the fact instead of being rebuilt from data that is already gone. Both binary and JSON persistence
restore integer state exactly, along with the identity that governs which later merges and reductions stay legal.

## Install

```bash
bun add @knotkit/scalar-sketch
```

## Use

Membership, with a filter sized from an expected entry count and a target false-positive rate:

```ts
import { stringSplitBlockBloomFilter } from '@knotkit/scalar-sketch'

const filter = stringSplitBlockBloomFilter({
  expectedEntries: 10_000,
  targetFalsePositiveProbability: 0.01,
  seed: 7n,
})

filter.update('alpha')
filter.mightContain('alpha') // true — no false negatives
filter.mightContain('omega') // almost always false
filter.blockCount // 512 — a power of two, chosen by the model
filter.estimatedFalsePositiveProbability // the live model estimate at the current load
```

Distinct counting, and frequency estimation over weighted updates:

```ts
import { stringCountMinSketch, uint64HyperLogLog } from '@knotkit/scalar-sketch'

const distinct = uint64HyperLogLog({ precision: 14 })
for (const id of [1n, 2n, 2n, 3n]) {
  distinct.update(id)
}
distinct.estimate() // ≈ 3
distinct.relativeStandardError // 1.04 / sqrt(16384) ≈ 0.0081

const frequencies = stringCountMinSketch({ epsilon: 0.001, confidence: 0.99 })
frequencies.update('alpha')
frequencies.update('alpha', 4)
frequencies.estimate('alpha') // 5 — never an underestimate
frequencies.estimate('omega') // 0 or a small overestimate
```

Set similarity, from two signatures built with the same size and seed:

```ts
import { stringMinHash } from '@knotkit/scalar-sketch'

const left = stringMinHash({ signatureSize: 256, seed: 7n })
const right = stringMinHash({ signatureSize: 256, seed: 7n })

for (const token of ['a', 'b', 'c', 'd']) left.update(token)
for (const token of ['c', 'd', 'e', 'f']) right.update(token)

left.similarity(right) // ≈ 1/3, the Jaccard index of the two sets
```

Merging and reduction, then a round trip through canonical binary:

```ts
import { deserializeScalarSketch, serializeScalarSketch, stringSplitBlockBloomFilter } from '@knotkit/scalar-sketch'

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

Factories do not expose classes, encoders, hash adapters, or internal typed arrays, and every returned structure is
frozen. Merge, similarity, and reduction dispatch on the serializable discriminants and on private state read through a
package-global symbol, never on `instanceof` — so a restored sketch, or one produced by a compatible duplicate copy of
the bundle, interoperates with a live one.

## API

### Factories

| Family                   | String                        | Bytes                        | Unsigned 32-bit               | Unsigned 64-bit               | Options                        |
| ------------------------ | ----------------------------- | ---------------------------- | ----------------------------- | ----------------------------- | ------------------------------ |
| Split-block Bloom filter | `stringSplitBlockBloomFilter` | `bytesSplitBlockBloomFilter` | `uint32SplitBlockBloomFilter` | `uint64SplitBlockBloomFilter` | `SplitBlockBloomFilterOptions` |
| HyperLogLog              | `stringHyperLogLog`           | `bytesHyperLogLog`           | `uint32HyperLogLog`           | `uint64HyperLogLog`           | `HyperLogLogOptions`           |
| Count-Min Sketch         | `stringCountMinSketch`        | `bytesCountMinSketch`        | `uint32CountMinSketch`        | `uint64CountMinSketch`        | `CountMinSketchOptions`        |
| MinHash                  | `stringMinHash`               | `bytesMinHash`               | `uint32MinHash`               | `uint64MinHash`               | `MinHashOptions`               |

Each cell returns its own interface — `StringSplitBlockBloomFilter`, `BytesHyperLogLog`, `Uint32CountMinSketch`,
`Uint64MinHash`, and so on — extending the family's metadata interface (`SplitBlockBloomFilterMetadata`,
`HyperLogLogMetadata`, `CountMinSketchMetadata`, `MinHashMetadata`) with operations typed for that scalar domain. A
domain's operations accept only that domain's values, so a `bytes` filter cannot be handed a string. `ScalarSketch` is
the union of all sixteen. `SKETCH_KINDS` and `SCALAR_KINDS` are the frozen discriminant lists, with `SketchKind` and
`ScalarKind` as their unions. Every Bloom factory requires an options object; the other three default every field.

### Options

| Type                           | Field                            | Default | Accepted                         |
| ------------------------------ | -------------------------------- | ------- | -------------------------------- |
| `SplitBlockBloomFilterOptions` | `expectedEntries`                | —       | Positive safe integer, required  |
| `SplitBlockBloomFilterOptions` | `targetFalsePositiveProbability` | `0.01`  | Finite, strictly between 0 and 1 |
| `HyperLogLogOptions`           | `precision`                      | `14`    | Integer 4 through 18             |
| `CountMinSketchOptions`        | `epsilon`                        | `0.001` | Finite, strictly between 0 and 1 |
| `CountMinSketchOptions`        | `confidence`                     | `0.99`  | Finite, strictly between 0 and 1 |
| `MinHashOptions`               | `signatureSize`                  | `128`   | Power of two, 16 through 4096    |
| all four                       | `seed`                           | `0n`    | Unsigned 64-bit `bigint`         |

Requested accuracy is a _request_: each family rounds up to the nearest layout it can represent and reports what it
actually built. Construction rejects any configuration whose state would exceed the package's 64 MiB state cap.

### Metadata

Every sketch carries `kind`, `scalarKind`, `seed`, and `stateByteLength` (bytes of mutable state, excluding object
overhead). Beyond that:

| Family      | Field                               | Meaning                                                       |
| ----------- | ----------------------------------- | ------------------------------------------------------------- |
| Bloom       | `blockCount`                        | Effective 256-bit block count, always a power of two          |
| Bloom       | `updateCount`                       | Accepted update attempts as a `bigint`, repeats included      |
| Bloom       | `estimatedFalsePositiveProbability` | Live model estimate at the current load                       |
| HyperLogLog | `precision` / `registerCount`       | Effective precision, and `2 ** precision` one-byte registers  |
| HyperLogLog | `estimator`                         | `'ertl-improved-raw'`                                         |
| HyperLogLog | `relativeStandardError`             | `1.04 / sqrt(registerCount)`                                  |
| Count-Min   | `width` / `depth`                   | Power-of-two columns, and rows from 1 through 32              |
| Count-Min   | `epsilon` / `confidence`            | Realized model bounds `e / width` and `1 - exp(-depth)`       |
| Count-Min   | `counterBits` / `totalWeight`       | Counter width, fixed at 32 in v1, and the accepted weight sum |
| MinHash     | `signatureSize`                     | Number of ordered 64-bit coordinate minima                    |
| MinHash     | `maximumStandardError`              | `1 / (2 * sqrt(signatureSize))`                               |

Count-Min and MinHash also expose `seedSchedule`, a `SeedScheduleIdentity` naming the derivation that produced their
per-row or per-coordinate seeds. `SplitBlockBloomCompatibilityConfig`, `HyperLogLogCompatibilityConfig`,
`CountMinCompatibilityConfig`, `MinHashCompatibilityConfig`, `SketchCompatibilityConfigByKind`, and
`SketchCompatibilityIdentity` describe the fields that decide whether two sketches may merge.

### Operations

`n` is the input length for `string` and `bytes` and O(1) for the numeric domains; `d` is `depth`, `k` is
`signatureSize`.

| Family      | Operation                          | Description                                               | Complexity       |
| ----------- | ---------------------------------- | --------------------------------------------------------- | ---------------- |
| Bloom       | `update(value)`                    | Sets eight bits in one block; mutates                     | O(n)             |
| Bloom       | `mightContain(value)`              | `false` is definite, `true` is probable                   | O(n)             |
| Bloom       | `merge(other)`                     | Word-wise OR of a compatible filter; mutates the receiver | O(blockCount)    |
| Bloom       | `reduce(targetBlockCount)`         | New filter, adjacent blocks folded by OR                  | O(blockCount)    |
| HyperLogLog | `update(value)`                    | Raises one register to a leading-zero rank; mutates       | O(n)             |
| HyperLogLog | `estimate()`                       | Distinct-count estimate; does not mutate                  | O(registerCount) |
| HyperLogLog | `merge(other)`                     | Register-wise maximum; mutates the receiver               | O(registerCount) |
| HyperLogLog | `reduce(targetPrecision)`          | New sketch at a lower precision, reconstructed exactly    | O(registerCount) |
| Count-Min   | `update(value, weight?)`           | Adds `weight` (default 1) to one counter per row; mutates | O(d · n)         |
| Count-Min   | `estimate(value)`                  | Minimum selected counter; never underestimates            | O(d · n)         |
| Count-Min   | `merge(other)`                     | Counter-wise addition; mutates the receiver               | O(width · d)     |
| Count-Min   | `reduce(targetWidth, targetDepth)` | New sketch, congruent columns summed, row prefix kept     | O(width · d)     |
| MinHash     | `update(value)`                    | Lowers each coordinate minimum; idempotent; mutates       | O(k · n)         |
| MinHash     | `similarity(other)`                | Fraction of equal coordinates, the Jaccard estimate       | O(k)             |
| MinHash     | `merge(other)`                     | Coordinate-wise minimum, summarizing the union; mutates   | O(k)             |
| MinHash     | `reduce(targetSignatureSize)`      | New signature holding an ordered coordinate prefix        | O(k)             |

Reduction targets are constrained per family: a power of two no larger than `blockCount`; a precision from 4 through the
current one; a width that divides the current width with a depth no larger than the current depth; a supported power of
two no larger than the current `signatureSize`. Every `reduce` returns a fresh sketch and leaves the receiver alone;
every `merge` mutates only the receiver, and self-merge is a no-op for Bloom and HyperLogLog, idempotent for MinHash,
and additive for Count-Min.

Guarantees worth stating plainly:

- A Bloom filter has **no false negatives** for accepted updates, before or after any merge or reduction.
- Count-Min weights are non-negative unsigned 32-bit integers, so `estimate` never underestimates an accepted stream.
  `update` and `merge` preflight every destination counter and the running total, then reject atomically: a rejected
  operation leaves the sketch exactly as it was. Weight zero is a hash-free no-op.
- MinHash coordinates are ordered and prefix-stable, so a reduced signature is comparable with any signature reduced to
  the same size from the same seed. Two empty signatures compare as `1`; exactly one empty signature compares as `0`.
- Count-Min error/confidence and MinHash similarity bounds are the **classical independence model**. Seeded,
  domain-separated XXH64 instances are an engineering choice, not a proof of independence; the checked-in evaluation
  admits the documented configurations against fixed data and seeds rather than claiming the model holds universally.

## Save and restore

The unsuffixed pair is canonical binary: `serializeScalarSketch` emits a `Uint8Array`, and `deserializeScalarSketch`
validates and restores it. The `Json` pair — `serializeScalarSketchJson` and `deserializeScalarSketchJson` — retains the
inspectable logical projection. Both restore exact integer state, compatibility identity, future update behavior, and
eligible merge and reduction behavior.

```ts
import {
  deserializeScalarSketch,
  deserializeScalarSketchJson,
  serializeScalarSketch,
  serializeScalarSketchJson,
  uint32HyperLogLog,
} from '@knotkit/scalar-sketch'

const sketch = uint32HyperLogLog({ precision: 12, seed: 7n })
sketch.update(42)

const binary = serializeScalarSketch(sketch, { integrity: true })
const restoredBinary = deserializeScalarSketch(binary)

const json = serializeScalarSketchJson(sketch)
json.kind // 'hyperloglog'
json.wireVersion // 1

const restored = deserializeScalarSketchJson(JSON.parse(JSON.stringify(json)))
if (restored.kind === 'hyperloglog') {
  restored.estimate() // the original estimate, from identical registers
}
```

Choose binary when the storage or transport accepts bytes and compact canonical output matters. Choose JSON when a
human, JSON-only system, or schema-free inspection step must read or edit the sketch identity and state. The JSON value
is a parsed object, not JSON text, typed as `ScalarSketchJson`; it survives `structuredClone` and `JSON.stringify`.

Binary starts with the package magic `KKSC` and payload version 2 inside the shared
[`@knotkit/wire` envelope](../wire#binary-envelope). Its package header records family, scalar kind, hash and schedule
identity, producer provenance, and dimensions; one state section holds the family state. `{ integrity: true }` adds the
optional CRC-32 section. JSON output remains logical version 1 and uses canonical decimal strings for 64-bit values.
Both decoders reject unknown versions, malformed data, invalid state, and state above the 64 MiB cap before allocating
package-owned mutable state.

Compatibility includes the family and scalar discriminants, full hash identity and seed, the schedule identity where
applicable, and effective family parameters. It does not rely on `instanceof`, so restored structures and compatible
duplicate bundle copies remain interoperable.

`SCALAR_SKETCH_WIRE_VERSION` is the current binary payload version, `2`. `SCALAR_SKETCH_PACKAGE_VERSION` is producer
provenance, not an acceptance predicate: changing that SemVer alone does not invalidate an artifact. Acceptance is
controlled by literal payload/hash/schedule rows in `SUPPORTED_VERSION_TRANSITIONS`. The released `KKSK` binary-v1
artifacts remain immutable negative fixtures and are rejected by the new magic; logical JSON version 1 remains
supported.

## Errors

Two error classes, both from [`@knotkit/errors`](https://www.npmjs.com/package/@knotkit/errors):
`ScalarSketchInvalidInputError` for misusing a live structure or a factory, and `ScalarSketchParseError` for a rejected
persistence envelope. Each carries `packageName: '@knotkit/scalar-sketch'`, a category `_tag`, and a `code` from its
exact category union — `ScalarSketchInvalidInputErrorCode` or `ScalarSketchParseErrorCode`, combined as
`ScalarSketchErrorCode`. The frozen code lists are `SCALAR_SKETCH_INVALID_INPUT_ERROR_CODES`,
`SCALAR_SKETCH_PARSE_ERROR_CODES`, and the combined `SCALAR_SKETCH_ERROR_CODES`.

```ts
import { ScalarSketchInvalidInputError, stringMinHash } from '@knotkit/scalar-sketch'

try {
  stringMinHash({ signatureSize: 100 })
} catch (error) {
  if (error instanceof ScalarSketchInvalidInputError) {
    error.code // 'INVALID_SIGNATURE_SIZE' — 100 is not a power of two
  }
}
```

| Class                           | Code                           | Thrown when                                                                |
| ------------------------------- | ------------------------------ | -------------------------------------------------------------------------- |
| `ScalarSketchInvalidInputError` | `INVALID_PROBABILITY`          | A target rate, `epsilon`, or `confidence` outside `(0, 1)`                 |
| `ScalarSketchInvalidInputError` | `INVALID_DIMENSION`            | A non-object options value, a bad `expectedEntries`, or a depth over 32    |
| `ScalarSketchInvalidInputError` | `INVALID_PRECISION`            | A HyperLogLog precision outside 4 through 18                               |
| `ScalarSketchInvalidInputError` | `INVALID_SIGNATURE_SIZE`       | A MinHash size that is not a power of two in 16 through 4096               |
| `ScalarSketchInvalidInputError` | `STATE_TOO_LARGE`              | A requested configuration exceeding the 64 MiB state cap                   |
| `ScalarSketchInvalidInputError` | `FOREIGN_STRUCTURE`            | A merge, comparison, or serialization argument this package did not make   |
| `ScalarSketchInvalidInputError` | `WRONG_FAMILY`                 | The argument is a sketch, but of another family                            |
| `ScalarSketchInvalidInputError` | `INCOMPATIBLE_SKETCH`          | Scalar kind, hash identity, seed schedule, or effective config differs     |
| `ScalarSketchInvalidInputError` | `INVALID_REDUCTION`            | A `reduce` target the family cannot reconstruct                            |
| `ScalarSketchInvalidInputError` | `INVALID_WEIGHT`               | A Count-Min weight outside the unsigned 32-bit integers                    |
| `ScalarSketchInvalidInputError` | `CAPACITY_EXCEEDED`            | A Bloom update count or Count-Min total that would overflow                |
| `ScalarSketchInvalidInputError` | `COUNTER_OVERFLOW`             | A Count-Min counter that would exceed 2^32 − 1                             |
| `ScalarSketchParseError`        | `INVALID_SHAPE`                | A value is neither the expected byte artifact nor JSON projection          |
| `ScalarSketchParseError`        | `WRONG_FORMAT`                 | A binary artifact reaches the JSON decoder, or a projection reaches binary |
| `ScalarSketchParseError`        | `INVALID_MAGIC`                | Binary bytes identify another package or the released binary-v1 format     |
| `ScalarSketchParseError`        | `UNSUPPORTED_ENVELOPE_VERSION` | The shared envelope version is unknown                                     |
| `ScalarSketchParseError`        | `UNSUPPORTED_PAYLOAD_VERSION`  | The scalar-sketch binary payload version is unknown                        |
| `ScalarSketchParseError`        | `INVALID_SECTION_GEOMETRY`     | Binary section counts, ranges, or lengths do not reconcile                 |
| `ScalarSketchParseError`        | `NONZERO_PADDING`              | A reserved or alignment byte is nonzero                                    |
| `ScalarSketchParseError`        | `MISALIGNED_SECTION`           | A binary section does not start on an eight-byte boundary                  |
| `ScalarSketchParseError`        | `TRUNCATED_PAYLOAD`            | Declared binary length differs from the supplied bytes                     |
| `ScalarSketchParseError`        | `UNSTABLE_BUFFER`              | Binary input uses shared or resizable backing storage                      |
| `ScalarSketchParseError`        | `INTEGRITY_MISMATCH`           | An artifact's optional CRC-32 does not match                               |
| `ScalarSketchParseError`        | `INVALID_PACKAGE_HEADER`       | Binary family metadata or reserved header fields are invalid               |
| `ScalarSketchParseError`        | `UNKNOWN_KIND`                 | The artifact names a family outside `SKETCH_KINDS`                         |
| `ScalarSketchParseError`        | `UNKNOWN_SCALAR_KIND`          | The artifact names a domain outside `SCALAR_KINDS`                         |
| `ScalarSketchParseError`        | `UNSUPPORTED_WIRE_VERSION`     | A logical payload version has no reviewed transition                       |
| `ScalarSketchParseError`        | `UNSUPPORTED_PRODUCER_VERSION` | Producer provenance is not a string                                        |
| `ScalarSketchParseError`        | `UNSUPPORTED_SCHEDULE`         | The payload, hash, and schedule combination is not admitted                |
| `ScalarSketchParseError`        | `INVALID_STATE`                | Non-canonical integers, bad dimensions, or a violated state invariant      |
| `ScalarSketchParseError`        | `STATE_TOO_LARGE`              | Declared state exceeds the 64 MiB decoded-state cap                        |

Scalar values themselves are validated by `@knotkit/hash`, which owns the domain checks: `update`, `mightContain`, and
`estimate` surface `HashInvalidInputError` for a value outside its declared domain, and `deserializeScalarSketch`
surfaces `HashParseError` for an invalid persisted hash identity. This package does not re-validate what its dependency
already rejects.

## Performance

### JSON serialization qualification (2026-09-01)

Against the immutable [pre-optimization baseline](../../docs/evaluations/serialization/baseline.json), positive deltas
mean faster. Each range covers all four sketch families at N = 1,000 and N = 10,000 and averages two retained
whole-package runs per engine.

| Runtime                                    | Serialize delta | Deserialize delta | Maximum RME |
| ------------------------------------------ | --------------- | ----------------- | ----------- |
| Bun 1.4.0 / JavaScriptCore `0f966e81`      | 25.2% to 42.8%  | 4.4% to 41.5%     | 1.22%       |
| Node.js 24.20.0 / V8 `13.6.233.17-node.53` | 23.5% to 52.9%  | 22.2% to 49.0%    | 0.67%       |

Fixed-shape projection literals and single-pass dense-array validation exceed the target except for JavaScriptCore
MinHash decoding. That case remains dominated by reconstructing its prefix-stable coordinate seed schedule, so its 4.4%
improvement is the recorded shortfall.

This package ships no historical figures. Quick benchmarks and the publication evaluation share the deterministic case
registry in `evaluation/cases.ts`; produce numbers on the hardware and runtime you deploy to:

```bash
mise exec -- bun --bun run --filter @knotkit/scalar-sketch bench
mise exec -- bun --bun run --filter @knotkit/scalar-sketch evaluate
mise exec -- bun --bun run --filter @knotkit/scalar-sketch evaluate:verify
mise exec -- bun --bun run --filter @knotkit/scalar-sketch evaluate:repeat
```

`evaluate` writes local, ignored artifacts under `docs/evaluations/`. They record all 16 family/scalar cells in the
pinned Bun runtime and Bun.WebView, including raw samples, accuracy admission, exact state/serialized/bundle bytes,
environment metadata, digests, scoped claim records, competitor wins, and operation crossovers.

The report makes no universal or fastest claim. `bloom-filters@3.0.4` qualifies for its admitted Bloom and Count-Min
cases; its HyperLogLog configurations failed the fixed accuracy gate in this run, and its unseeded numeric-only MinHash
schedule is not a matched baseline. Heap deltas are marked unavailable for claims because per-case deltas were not
stable enough; logical state sizes remain exact.

Two cost shapes matter when reading any of those numbers. Bloom and HyperLogLog updates hash once and touch one cache
line, so they are effectively constant per value. Count-Min hashes `depth` times per update and per query, and MinHash
hashes `signatureSize` times per update — a 128-coordinate signature pays 128 XXH64 passes over every value it ingests,
which makes `signatureSize` the dominant cost of a MinHash workload rather than a pure accuracy dial.

### Runtime verification

The released-v1 vectors are immutable and run through the same public entrypoints in Bun and Bun.WebView:

```bash
mise exec -- bun --bun run --filter @knotkit/scalar-sketch test:runtime
```

Integer state and persisted bytes must match exactly. HyperLogLog estimates use the fixture's declared floating-point
tolerance.

## How it works

Every family reduces a scalar to one 64-bit XXH64 digest, delivered as two 32-bit words into a reused `Uint32Array`, so
the hot path allocates nothing per update.

**Split-block Bloom filter.** State is a `Uint32Array` of `blockCount` blocks, each eight 32-bit words — 256 bits, sized
to fall inside a single cache line. The digest's high word selects one block by multiply-shift
(`high * blockCount / 2^32`), and the low word then sets _exactly one bit in each of the block's eight words_: word `i`
takes bit `(low * salt_i) >>> 27`, using the eight Parquet salt constants. An update therefore performs one memory
access to one block instead of eight scattered probes across the whole array, which is the entire point of the
split-block layout, and a query short-circuits on the first clear lane. `blockCount` is the smallest power of two whose
model estimate meets the target rate, found by doubling. The reported `estimatedFalsePositiveProbability` averages a
block's eight-lane probability `(1 - (31/32)^load)^8` over the binomially distributed block load, which
inclusion-exclusion collapses to nine constant-time terms summed with Kahan compensation. It counts update _attempts_
rather than distinct values, so it is conservative when callers repeat updates. Reduction ORs adjacent blocks together,
which is sound precisely because a set bit can never be cleared, and merging is the same word-wise OR across two
filters.

**HyperLogLog.** State is one byte per register, `2 ** precision` of them. The digest's top `precision` bits index a
register, and the register keeps the maximum leading-zero rank of the remaining `64 - precision` bits, computed with
`Math.clz32` over the remaining high bits and, when those are all zero, continuing into the low word. Estimation applies
Otmar Ertl's improved raw estimator (Algorithm 6) over the register multiplicity histogram, with the `sigma` and `tau`
series iterated to floating-point convergence — no empirical bias-correction tables, no small- or large-range special
cases, and no threshold discontinuities. The estimator is monotone and returns exactly zero for an untouched sketch.
Reduction to a lower precision is exact rather than approximate: the discarded index bits are a known prefix of the
rank's leading zeros, so a source register's rank maps to `rank + discardedBitCount` when the discarded bits are zero,
and to a rank derived from their leading-zero count otherwise; the target register takes the maximum. That is exactly
the state the lower precision would have reached from the same stream.

**Count-Min Sketch.** State is a row-major `Uint32Array` of `width * depth` counters. `depth` is the smallest row count
with `1 - exp(-depth) >= confidence`, capped at 32; `width` is the next power of two at or above `ceil(e / epsilon)`.
Each row has its own seeded XXH64 instance, and a value's column in row `r` is that row's digest low word modulo
`width`. `update` adds the weight to one counter per row after checking every destination and the running total, so an
overflow is rejected before any counter moves; `estimate` returns the minimum of the selected counters, which for
non-negative streams can only overcount. Width reduction sums congruent columns (`column % targetWidth`), preserving the
"minimum over rows" reading at coarser resolution, and depth reduction keeps a row prefix — which is sound only because
the row seeds are derived in a prefix-stable order.

**MinHash.** This is the **k-permutation** construction, not bottom-k: `signatureSize` independent seeded XXH64
instances, each keeping its own 64-bit minimum over the set, stored as paired low/high words. Coordinate seeds are
derived from the base seed by SplitMix64 under a MinHash-specific domain constant, in order, so the first `k` seeds of a
larger signature are the seeds of a smaller one — which is what makes a coordinate prefix a legitimate reduction rather
than a resampling. `update` is idempotent because a minimum never rises; `merge` takes coordinate-wise minima and so
summarizes the union; `similarity` counts equal coordinates, each of which is an independent Bernoulli trial with
success probability equal to the Jaccard index under the min-wise independence model. An `observed` flag distinguishes a
genuinely empty set from one whose minima happen to sit at the sentinel.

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
- [An improved data stream summary: the count-min sketch and its applications](https://dimacs.rutgers.edu/~graham/pubs/papers/cm-full.pdf),
  the 2005 paper by Graham Cormode and S. Muthukrishnan that gives the width/depth sizing from `epsilon` and
  `confidence` and the minimum-over-rows estimator.
- [Min-wise independent permutations](https://www.cs.princeton.edu/courses/archive/spring05/cos598E/bib/broder98minwise.pdf),
  Andrei Broder's work establishing that the probability of two sets sharing a minimum under a min-wise independent hash
  is their Jaccard index — the identity `similarity` samples.

## License

`@knotkit/scalar-sketch` is available under the [MIT License](./LICENSE).

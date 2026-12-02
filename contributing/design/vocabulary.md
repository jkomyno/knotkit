# Vocabulary

The closed set of words Knotkit uses, and the plane each word lives on. [`AGENTS.md`](../../AGENTS.md) states the rules
an agent must follow; this document explains what they add up to and is where a word the tree has not needed yet gets
settled before it is used.

The purpose is narrow and testable: **an agent that has read one knotkit package should be able to guess the names in
every other one.** Where that guess would fail, either the name is wrong or this document is missing a rule.

## The four planes

A name belongs to exactly one plane, and each plane has one spelling convention. Mixing planes is how a tree becomes
unguessable.

| Plane        | Examples                                           | Convention                           |
| ------------ | -------------------------------------------------- | ------------------------------------ |
| Module       | `binary-heap.ts`, `serialization.ts`, `errors.ts`  | kebab-case of the primary export     |
| Export       | `BinaryHeap`, `minBinaryHeap`, `serializeHeap`     | `PascalCase` type, `camelCase` value |
| Discriminant | `binary-priority-queue-min`, `struct-of-arrays`    | spelled-out kebab-case               |
| Verification | `binary-heap.test.ts`, `describe('minBinaryHeap')` | mirrors the export it proves         |

| Heap name                                                          | Means                                                                            | Never spelled                         |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------- | ------------------------------------- |
| `dense-integer-priority-queue-min`, `denseIntegerMinPriorityQueue` | Minimum priority queue whose position table indexes a fixed dense integer domain | `dense-id-pq`, `int-pq`, `denseMinPQ` |

### Module plane

- A module's **address** is `knotkit/<name>`, where `<name>` is its directory under `packages/`. The import specifier,
  the `moduleName` every error class declares, and the `module` key of the capability record are that one string.
  `package` names only `knotkit` itself, the unit that is installed and versioned.
- `src/index.ts` is the main public surface, and `src/wire.ts` is the second: it re-exports the package's serialization
  as the `./wire` subpath (`knotkit/<name>/wire`). Serialization parses untrusted input with `zod/mini`, and nothing
  `src/index.ts` reaches may load it, so a caller that never serializes never loads a parser. `src/internal/` is
  unreachable from either entrypoint except through re-exported types.
- `src/errors.ts`, `src/serialization.ts`, and `src/layouts.ts` are reserved names with fixed meaning, present in every
  package that needs them. `layouts.ts` holds the `__*_LAYOUTS` construction tables; the matching `*_KINDS` arrays stay
  beside the type they define, in the contract module, because the type is derived from the array and the table depends
  on both. A package with more than one serialized shape uses `src/serialization/` as a directory and keeps
  `src/serialization.ts` as its facade, so the import path is identical either way. In that directory, `binary.ts` and
  `json.ts` name the format modules; `families/` holds heap-family implementations; and `support.ts` holds the
  capture-and-restore bridge shared by formats.
- Every other module is named for the export it primarily defines. A module that defines no primary export is a sign the
  split is wrong.

### Export plane

The interface is a noun; the factory is that noun in `camelCase`. `BinaryHeap` / `minBinaryHeap`, `SnapshotSet` /
`snapshotSet`, `SegmentedTrie` / `uncompressedSegmentedTrie`.

Qualifiers prefix the noun, in a fixed order — **domain, then order, then arity, then structure**:

```
uint64CountMinSketch     domain(uint64) + structure(CountMinSketch)
minKPriorityQueue        order(min) + arity(K) + structure(PriorityQueue)
stringSplitBlockBloomFilter
```

A qualifier that appears in a name must also appear in the `kind`, and vice versa. The factory reporting
`kind: 'struct-of-arrays'` was once exported as `soaDisjointSet`, which broke the rule in both directions: the
abbreviation was unguessable from the discriminant, and the discriminant was unguessable from the export. It is
`structOfArraysDisjointSet`, in `struct-of-arrays-disjoint-set.ts`.

A caller-constructed opaque scalar has a PascalCase type and a same-named value with a checked `.make` constructor. For
example, `Budget.make(75)` returns a branded number representing a nonnegative safe integer.

### Verbs

The tree has one verb per operation. Adding a synonym is the most expensive kind of drift because it silently doubles
the search space for every future agent.

| Verb                                               | Means                                                                                        | Never spelled                                                                             |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `add` / `delete` / `has`                           | set membership                                                                               | `insert`, `remove`, `contains`                                                            |
| `addAll` / `retainAll` / `deleteAll`               | bulk membership over an operand iterable                                                     | `union`, `unionWith`, `setUnion`, `intersect`, `intersectWith`, `difference`, `removeAll` |
| `addRange` / `deleteRange`                         | bulk membership over a half-open range                                                       | `insertRange`, `setRange`, `fill`, `fillRange`                                            |
| `rank`                                             | count of stored ids at or below a value                                                      | `countBelow`, `countUpTo`, `rankInclusive`                                                |
| `ceiling`                                          | smallest stored id at or above a bound                                                       | `next`, `nextSetBit`, `successor`, `lowerBound`                                           |
| `floor`                                            | largest stored id at or below an id                                                          | `previous`, `prevSetBit`, `predecessor`, `upperBound`                                     |
| `countRange`                                       | count of stored ids in a half-open range                                                     | `rangeCardinality`, `cardinalityInRange`, `countBetween`                                  |
| `toggle`                                           | flip one id's membership (reserved, unshipped)                                               | `flip`                                                                                    |
| `set` / `get`                                      | keyed store write, keyed read                                                                | `put`, `getValue`, `lookup`, `fetch`                                                      |
| `push` / `pop` / `peek`                            | heap, queue, cache, deque (end-qualified)                                                    | `enqueue`, `dequeue`, `top`, `shift`, `unshift`                                           |
| `take`                                             | consume a rate limit's weight when the request is allowed, and change nothing when it is not | `admit`, `consume`, `acquire`, `tryAcquire`, `allow`                                      |
| `clear`                                            | remove every entry at once                                                                   | `reset`, `empty`, `flush`, `purge`                                                        |
| `deleteExpired`                                    | remove every expired entry now                                                               | `prune`, `purgeExpired`, `evictExpired`, `cleanup`                                        |
| `update`                                           | fold a value into a sketch                                                                   | `observe`, `record`, `offer`                                                              |
| `merge`                                            | combine two compatible instances                                                             | `union` (reserved for disjoint-set), `combine`                                            |
| `union` / `find`                                   | disjoint-set                                                                                 | `join`, `root`                                                                            |
| `unite` / `equivalent`                             | assert / query e-class equality                                                              | `join`, `equals`                                                                          |
| `extract`                                          | select a minimum-cost finite expression                                                      | `optimize`, `simplify`                                                                    |
| `serialize*` / `deserialize*`                      | wire round trip                                                                              | `parse`, `restore`, `project`, `toJSON`                                                   |
| `encode` / `decode`                                | one element to and from bytes                                                                | `toBytes`, `pack`, `unpack`, `marshal`, `read`, `write`                                   |
| `snapshot()` / `createSnapshot()`                  | read current state / mint a new identity                                                     | `takeSnapshot`, `fork`                                                                    |
| `size`                                             | element count, and the only emptiness test                                                   | `length`, `count`, `isEmpty`                                                              |
| `elements()` / `values()` / `keys()` / `entries()` | lazy iteration                                                                               | `toArray`, `list`, `all`                                                                  |

Where a domain has a settled verb of its own, that verb wins over the generic one. The table records those settlements
rather than flattening them.

`get` is a verb, not a prefix: `get(key)` is the read of a keyed store (`knotkit/cas` reads by address, a cache reads by
key), and an accessor still never carries `get` in front of its noun. On a cache, `get` counts as a use for the eviction
policy, while `peek` and `has` read without counting as one, so a caller can inspect a cache without changing what it
evicts next.

`replaceRoot(value)` returns the current extreme of a nonempty heap and installs the supplied value in its place.

### Discriminant plane

- `kind` values are lowercase kebab-case and spelled out. No abbreviations. A literature name keeps its published
  spelling, lowercased: `hyperloglog` and `minhash` stay unhyphenated, `sieve` is a plain word, and `s3-fifo` keeps the
  hyphen it was published with. The export spells such a name with acronym casing, as `s3FifoCache` beside `xxh64` and
  `uint64CountMinSketch`, and the README spells it out once.
- The value names the axis that actually discriminates the implementations. For two trie layouts that are both
  segmented, the axis is `uncompressed` against `compressed`, not `segment`.
- Every discriminated union ships two exported runtime values beside its type:
  - `<THING>_KINDS`, a frozen `as const` array, so an agent can enumerate exhaustively at runtime;
  - `__<THING>_LAYOUTS`, a frozen record from `kind` to factory, so an agent can construct every variant without naming
    one.

  The `__` prefix is reserved for these tables and says who they are for. A caller building one structure imports its
  named factory (`objectDisjointSet`); the table is for code that must cover every layout — a property test, a
  benchmark, a `problems/*` preset — and the prefix keeps it out of the way of everyone else. `*_KINDS` arrays carry no
  prefix, because a caller validating or reporting a `kind` reads them directly.

  Every package shipping more than one layout exports both. `knotkit/scalar-sketch` is the exception on the second half:
  its four families take family-specific option types and return scalar-specific interfaces, so one table would need a
  signature that fits none of its sixteen factories. It exports `SKETCH_KINDS` and `SCALAR_KINDS`, and derives the
  factory names from those two axes instead.

  When a factory's parameter type varies by kind, define a `*ParametersByKind` type and map over its keys. Each row
  takes `ParametersByKind[K]` and returns the specific instance type for `K`. A generic caller can pass a preset typed
  by the same map and retain the relationship between the kind and the parameter type.

### Verification plane

- `__tests__/unit/<module>.test.ts` holds example-based tests, `<module>.props.test.ts` holds `fast-check` properties,
  `__tests__/bench/<package>.bench.ts` holds benchmarks. An agent looking for the tests of an export derives the path
  from the module name.
- `describe` takes the exported name, verbatim and unquoted: `describe('weightedSample')`. Not a prose paraphrase, so
  that grepping an export name finds its contract.
- `it` states the behavior in the third person, positively, and names the mechanism when the mechanism is the point:
  `it('retains the largest logarithmic keys')`, `it('surfaces invalid random-source values from knotkit/prng')`. Not
  `it('should work')`, not `it('test 3')`.
- A benchmark title names the export and its axes as `name (axis = value, axis = value)`:
  `benchmark('sampleIndices (N = 1,000,000, k = 1,000)', …)`. The axes are the ones a reader would need to reproduce the
  row.
- `replaceGlobal(name, value)` from `knotkit/testing` replaces one global and returns its restore function: `replace`
  because the original comes back, not `stub` or `mock`, which name a recording double.
- `benchmarkTest(test)` from `knotkit/testing` turns a runner's `test` into the `benchmark` registrar. Its body receives
  `bench`, which creates a `BenchmarkTask` from a name and a body, and `meta`, the record every comparison reports.
  `bench.compare(...tasks, options)` returns a `BenchmarkComparison`; `task.run(options)` measures one task alone. A
  sample is one timed call; a phase is the warmup or the measurement, bounded by `iterations` and `time`.
- A regression test names the fixed defect in its `it`, so the reason it exists survives the person who wrote it.
- A package with layout tables carries `__tests__/unit/layouts.test.ts`, asserting that the table's keys equal the
  `*_KINDS` array, that each factory produces the kind it is keyed by, and that the table is frozen. That test is what
  keeps the enumeration from becoming a claim nobody checks.

## Evidence vocabulary

A claim in `evidence/` has an address, and these are the words that address it.

- **Interface overhead** is the ratio of a Knotkit call path to a hand-written loop that runs the same algorithm over
  the same input at the same boundary. Above 1 is what the public API adds: argument validation, branded primitives,
  closures, the iteration protocol, and the structure's own allocation. `bun run bench:overhead` measures it over four
  caller workloads, each in a build phase and a query phase.
- **Same-algorithm audit** is the per-panel record of whether the baseline really runs the algorithm the Knotkit side
  runs. When it does not, the ratio describes a different algorithm and is reported under "Algorithm choice"; counting
  it as overhead would attribute an algorithmic difference to the API.
- **Directional verdict** is `knotkit-slower` or `knotkit-faster`, published only when two runs in opposite order agree
  inside the protocol's ratio bound. A cell whose runs disagree is marked unstable and states no direction.

## Sorted merge vocabulary

`mergeSorted(order, sources)` merges already-sorted iterables as one lazy stream. Equal items are emitted in source
order, with the order within each source preserved. Callers can consume a prefix, filter equal keys, or group them under
their own rules.

`mergeSortedAsync(order, sources)` is the same merge over sources that are each an `AsyncIterable` or an `Iterable`,
returning an `AsyncGenerator`. The `Async` suffix names the one change: the result is consumed with `for await`. It is a
suffix, not a qualifier, because it names the calling convention rather than a domain, order, arity, or structure, and
because the sync function keeps the unsuffixed name. A later async twin of a sync export takes the same suffix. Priming
reads every source's first item concurrently and waits for all of them to settle; later advances read only the emitted
item's source.

## LSM compaction vocabulary

A **sorted run** is an immutable sequence with one record per key in ascending order. A **tombstone** is a deletion
record that masks older values for its key. In an LSM workload, `flush` seals the write buffer into a run, and `compact`
merges immutable runs. The `overlap-leveled` policy partitions each level below level zero into files with disjoint
closed key ranges and rewrites destination files intersecting the source key range. A `scan(start, end)` reads a
half-open range from the combined view.

## Sorted block vocabulary

| Name                  | Means                                                                                | Never spelled                              |
| --------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------ |
| block                 | one immutable `Uint8Array` of entries in strictly ascending `compareBytes` key order | `page`, `chunk`, `sstable`, `run`          |
| entry                 | a `[key, value]` pair of `Uint8Array`                                                | `record`, `item`, `cell`, `kv`             |
| restart point         | an entry whose key is stored whole, so a read can start decoding there               | `checkpoint`, `anchor`, `sync point`       |
| `restartInterval`     | entries between two restart points, `16` when omitted                                | `blockRestartInterval`, `stride`, `every`  |
| `ceiling(key)`        | the first entry whose key is at or above `key`                                       | `seek`, `lowerBound`, `floor`, `findFirst` |
| `entries(start, end)` | a walk of the half-open key range `[start, end)`                                     | `scan`, `range`, `iterate`                 |

A block is one sorted run, or one slice of one, in the [LSM vocabulary](#lsm-compaction-vocabulary) above. It is built
whole from entries the caller has already sorted, so a block has no `set`, `delete`, or `flush`; a caller holding
unsorted or changing keys builds a new block. `restart-point` is the one kind in `SORTED_BLOCK_KINDS`.

`SortedBlockInvalidInputError` carries `UNSORTED_KEY` and `DUPLICATE_KEY` for entries out of strictly ascending order,
`INVALID_RANGE` for an `end` that sorts before `start`, and `FOREIGN_SORTED_BLOCK` for an object this package did not
build passed to `serializeSortedBlock`. `SortedBlockParseError` carries `CORRUPT_BLOCK_PAYLOAD` for a block section that
breaks the layout, beside the shared wire codes.

## Interval index vocabulary

| Name                      | Means                                                                                   | Never spelled                                     |
| ------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------- |
| interval                  | a closed range `[start, end]` with `start` at or before `end` under the injected order  | `span`, `segment`, `extent`, `half-open interval` |
| entry                     | a frozen `{ id, start, end, value }`, identified by the `id` that `add` returned        | `record`, `item`, `node`                          |
| `atPoint(point)`          | a walk of every entry whose interval holds `point`                                      | `contains`, `stab`, `query`, `search`, `at`       |
| `overlapping(start, end)` | a walk of every entry sharing at least one point with `[start, end]`; touching overlaps | `intersecting`, `overlaps`, `range`, `findAll`    |

An interval index is a keyed store whose key is an id it mints, so it reads with `has` and `get` by id, adds with `add`,
and removes with `delete(id)`, never by interval. Ids ascend and are never reused, so identical intervals coexist and
every walk yields ascending `(start, id)`. `atPoint` is not `at`, which selects by position elsewhere in the tree. The
kinds are `augmented-red-black-tree` and `sorted-array`, constructed by `augmentedRedBlackIntervalIndex` and
`sortedArrayIntervalIndex` through `__INTERVAL_INDEX_LAYOUTS`.

`IntervalIndexInvalidInputError` carries `INVALID_INTERVAL` for an interval or query range whose start sorts after its
end, and `MODIFIED_DURING_ITERATION` for an iterator advanced after an `add`, a successful `delete`, or a `clear` of a
nonempty index.

## Static filter vocabulary

| Name                        | Means                                                                                             | Never spelled                                |
| --------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| static filter               | an immutable approximate membership filter built once from a key set fixed before the first query | `frozen bloom`, `xor filter`, `static set`   |
| `mightContain(key)`         | `true` for every key the filter was built from, and for a false positive; the scalar-sketch verb  | `has`, `contains`, `test`, `lookup`, `query` |
| fingerprint                 | the 8 or 16 hash bits a key's three slots XOR to                                                  | `tag`, `signature`, `remainder`              |
| slot                        | one fingerprint-wide cell of the filter's array                                                   | `bucket`, `cell`, `position`                 |
| segment                     | a power-of-two run of slots; a key's three slots lie in three adjacent segments                   | `block`, `window`, `partition`               |
| `fingerprintBits`           | bits per fingerprint, `8` or `16`                                                                 | `bitsPerEntry`, `width`, `fingerprintSize`   |
| `falsePositiveRateEstimate` | the theoretical rate `2^-fingerprintBits`, `0` for an empty filter                                | `fpp`, `fpr`, `errorRate`                    |
| attempt seed                | the mixing seed of the construction attempt whose peel succeeded                                  | `retrySeed`, `salt`, `round`                 |

A static filter answers with `mightContain`, the verb `knotkit/scalar-sketch` settled for a Bloom filter, and not `has`,
because `has` is exact membership everywhere else in the tree. It has no `update`, `add`, or `merge`: the key set is
complete at construction, and a changed set builds a new filter. `size` counts distinct keys, so repeated keys count
once. The kinds are `binary-fuse-8` and `binary-fuse-16`, Graf and Lemire's published name with the fingerprint width
appended, constructed by `binaryFuse8StaticFilter` and `binaryFuse16StaticFilter` through `__STATIC_FILTER_LAYOUTS`.

`StaticFilterInvalidInputError` carries `INVALID_KEYS` for keys that are not iterable, `INVALID_KEY` for a key or probe
that is not a `Uint8Array`, `INVALID_SEED` for a seed outside `[0, 2^64)`, `CONSTRUCTION_FAILED` when every attempt
fails to peel, and `FOREIGN_STATIC_FILTER` for an object this package did not build passed to `serializeStaticFilter`.
`StaticFilterParseError` carries `CORRUPT_FILTER_PAYLOAD` for parameters or fingerprints that break the layout, beside
the shared wire codes.

## Cache and time vocabulary

A bounded cache is a keyed store, so it reads with `get`, `peek`, and `has`, writes with `set`, and removes with
`delete`, `clear`, and `deleteExpired`. The words below are the ones a cache needs that no earlier package did.

| Name           | Means                                                                              | Never spelled                                                      |
| -------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `Clock`        | an injected `() => number` reading the current time in milliseconds                | `now`, `timeSource`, `timer`, `TimeProvider`                       |
| `timeToLive`   | how long after its `set` an entry stays readable, in the clock's milliseconds      | `ttl`, `maxAge`, `expiresIn`, `lifetime`                           |
| `weigh`        | an injected `(key, value) => number` giving one entry's positive share of capacity | `sizeOf`, `weigher`, `cost`, `sizeCalculation`                     |
| `totalWeight`  | the summed weight of the entries the cache holds                                   | `weight` as the total's own name, `usedCapacity`, `calculatedSize` |
| evict          | remove an entry to make room under capacity, chosen by the policy                  | `drop`, `purge`, `spill`                                           |
| expire         | stop returning an entry because its age by the clock has reached `timeToLive`      | `stale`, `timeout`                                                 |
| `custom`       | the `kind` of a cache whose eviction order a caller-supplied policy decides        | `user`, `pluggable`, `external`, `byo`                             |
| `policy`       | the option carrying a factory from capacity to a `CacheEvictionPolicy`             | `evictionPolicy`, `strategy`, `evictor`                            |
| `added`        | policy callback: a key the cache did not hold became resident                      | `inserted`, `onInsert`, `admitted`                                 |
| `used`         | policy callback: `get` found a resident key, or `set` replaced it                  | `touched`, `accessed`, `hit`, `onAccess`                           |
| `deleted`      | policy callback: a resident key left, by `delete`, expiry, or eviction             | `removed`, `evicted`, `onRemove`                                   |
| `chooseVictim` | policy callback returning the resident key to evict next                           | `evict`, `selectVictim`, `pickVictim`, `next`                      |
| victim         | the entry an eviction removes                                                      | `target`, `loser`                                                  |

`Clock` is time's counterpart to `RandomSource` in `knotkit/prng`: a package that reads time takes one as a parameter
and never calls `Date.now()` or `performance.now()` itself. It is defined beside the package that first needs it; a
second package in the same layer reads the type from there rather than duplicating it, and `Clock` moves to a shared
package only when a package outside the structure layer needs it. The unit is milliseconds on whatever scale the
caller's clock uses; only differences between readings matter, so a monotonic clock and a wall clock both work.

A caller-supplied eviction policy is told about keys with past-tense callbacks named for the event the cache reports,
not for a verb the policy performs, so they read as notifications rather than commands. They reuse the membership verbs
of the table above in the past tense: `added` and `deleted`, never `inserted` and `removed`, which that table bans.
`deleted` covers every way a key leaves except `clear`, because the policy's bookkeeping changes the same way for each.
`chooseVictim` is the one callback that answers, and it asks rather than commands: the cache validates the key and does
the eviction. The policy itself is a `CacheEvictionPolicy`, built by a `CacheEvictionPolicyFactory`, and `customCache`
reports `kind: 'custom'` from the separate `CUSTOM_CACHE_KINDS` and `__CUSTOM_CACHE_LAYOUTS` pair, because its factory
takes an option the built-in ones do not.

Eviction and expiry are different events and the names keep them apart. `set` reports what it evicted; an expired entry
is not reported as evicted, because the caller could not have read it anyway.

`asyncCache` wraps a policy's `Cache` with asynchronous loading. `getOrCompute` reads a value or runs a loader on a
miss. Concurrent calls share the first pending load for the key. `delete` and `clear` invalidate pending results as well
as removing stored values.

## Rate limiting vocabulary

A rate limit answers one question per request: may this request spend its weight now, and if not, how long until it may.
A **meter** holds that answer's state for one client, and a **keyed table** holds one meter per client under a bound on
how many clients it tracks. The meter is the unit the guarantees are stated about, so a table over a caller's own meter
inherits them.

| Name                                | Means                                                                                                                                                                  | Never spelled                                                       |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `take(weight)`                      | consume `weight` from the meter's state when the request is allowed, and leave the state untouched when it is not                                                      | `admit`, `consume`, `acquire`, `tryTake`, `allow`                   |
| `peek(weight)`                      | return the decision `take(weight)` would return, without changing state                                                                                                | `check`, `dryRun`, `wouldAllow`, `test`                             |
| `weight`                            | what one request costs against `capacity`, a positive safe integer; the ban on `weight` covers only the cache's total, which is `totalWeight`                          | `cost`, `amount`, `tokens`, `size`                                  |
| `capacity`                          | the most weight one instant can admit from a fresh state, the same meaning in every kind                                                                               | `limit`, `burst`, `quota`, `maximum`                                |
| `windowDuration`                    | the width of a kind's trailing window in the clock's milliseconds; `windowLength` keeps its read-clustering meaning of bases per window                                | `windowLength`, `windowMs`, `period`, `interval`, `windowSize`      |
| `refillAmount`                      | the weight a `token-bucket` regains over one `windowDuration`                                                                                                          | `rate`, `refillRate`, `tokensPerSecond`, `perSecond`                |
| `retryAfter`                        | the least whole number of milliseconds after which the same `take` succeeds with no other traffic, never below `1`                                                     | `retryIn`, `waitFor`, `resetIn`, `retryAfterMs`, `nextAllowed`      |
| `allowed` / `denied` / `never-fits` | the three decisions a meter returns; `denied` carries `retryAfter` and `never-fits` carries none because no wait makes the request fit                                 | `ok`, `success`, `permitted`, `rejected`, `too-heavy`, `impossible` |
| `freshAt()`                         | the instant the meter's state equals a fresh one's, so forgetting the meter cannot change a later decision                                                             | `resetAt`, `expiresAt`, `nextFree`, `readyAt`                       |
| `maxKeyCount`                       | the most clients a keyed table holds meters for, following `maxWeightedVertexCount`'s shape                                                                            | `maxKeys`, `keyLimit`, `sizeLimit`                                  |
| `refuse` / `allow-untracked`        | the two behaviors a keyed table applies to a new client it has no room and no forgotten meter for: a distinct `refused` decision, or an `allowed` one marked untracked | `denyNew`, `reject`, `admit`, `admitted`, `passthrough`             |
| `untracked`                         | the field marking an `allowed` table decision for a client whose weight was not recorded                                                                               | `unmetered`, `passthrough`, `notTracked`                            |
| `custom`                            | the `kind` a caller-supplied meter reports, kept out of every `*_KINDS` array because no factory here builds it                                                        | `user`, `pluggable`, `external`, `byo`                              |

The decision names are values, not `kind`s: a rate limit ships `RATE_LIMIT_OUTCOMES`, because an outcome is not a layout
a caller constructs and the two tables that enumerate layouts stay about meters.

`take` is the mutating half of the pair and `peek` the reading half, as they are on a cache and a deque: `take`
consumes, `peek` answers, and neither spends weight on a denial. A keyed table reuses both names for the same pair over
one client's meter.

All quantities are exact: `weight`, `capacity`, `windowDuration`, and `refillAmount` are positive safe integers, clock
readings are rounded down to whole milliseconds, and a construction whose largest product would exceed
`Number.MAX_SAFE_INTEGER` is rejected rather than approximated.

## Deque vocabulary

A deque has two ends, so each of the queue verbs takes the end it acts on as a suffix. There is no unqualified `push` or
`pop` on a deque: an agent that guesses either one would have to guess the end as well, and would guess differently for
a stack and a queue.

| Name                     | Means                                                                               | Never spelled                                                   |
| ------------------------ | ----------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `pushBack` / `pushFront` | add one element at that end                                                         | `push`, `append`, `prepend`, `unshift`, `appendLeft`, `addLast` |
| `popBack` / `popFront`   | remove and return the element at that end                                           | `pop`, `shift`, `popLeft`, `pollFirst`, `removeFirst`           |
| `peekBack` / `peekFront` | return the element at that end without removing it                                  | `front`, `back`, `first`, `last`, `peekFirst`, `peekLast`       |
| `Front` / `Back`         | the two ends; the front is where iteration starts                                   | `head` / `tail`, `first` / `last`, `left` / `right`             |
| `at`                     | read by position, from the front for `0..size-1`, from the back for `-size..-1`     | `get`, `nth`, `elementAt`, `item`                               |
| `capacity`               | the fixed bound a deque keeps itself within, as in cache; `Infinity` when unbounded | `maxLength`, `maxlen`, `limit`, `size`                          |

A deque built with a `capacity` evicts, in the sense the cache vocabulary settles: a push onto a full deque removes the
element at the opposite end and returns it as its victim. A deque without a capacity never evicts.

In `problems/sliding-window-minimum`, `width` counts input items in a complete window. A minimum's `position` is its
zero-based index in the original input. Equal minima select the oldest position still inside the window.

In `problems/sliding-window-median`, the _lower median_ is the item at zero-based rank `floor((width - 1) / 2)` in each
complete window sorted by value. Among equal values, the older item has the lower rank.

## Frequency table vocabulary

`capacity` counts the addressable keys and `size` counts occurrences. `add(key, delta)` changes a single frequency and
`count(key)` reads it. `prefixSum(end)` sums frequencies below the exclusive bound and `rangeSum(start, end)` sums a
half-open range. `at(position)` counts duplicates when selecting by position. Negative positions count from the largest
key.

## Ordered map vocabulary

`rank(key)` counts comparator-ordered keys up to and including the argument. `at(position)` selects a key-value entry,
and negative positions count from the largest. `ceiling(key)` and `floor(key)` return the nearest stored entry at or
above and at or below the argument, the same verbs `knotkit/bitset` uses for ids, and `undefined` when none exists.
`entries()` walks every entry, `entries(start)` walks `[start, +∞)`, and `entries(start, end)` walks the half-open range
`[start, end)`. `entriesReverse(...bounds)` walks exactly the entries `entries(...bounds)` would, in descending order;
the bounds keep their ascending meaning rather than swapping, so one pair of bounds names one key set in both
directions. Never spell it `reverseEntries`, `descendingEntries`, or `entries({ reverse: true })`. Comparator equality
identifies the existing entry on `set`, which preserves the stored key.

The `b-tree` layout is a B+ tree whose branches count the entries under each child; the name is the structure family,
spelled out, and the leaf-linked B+ variant is an implementation detail its README documents. The `indexed-skip-list`
layout indexes by position through forward spans.

## Term index vocabulary

A **token** is one occurrence of a caller-supplied string in a document. A **term** is the exact key shared by all equal
tokens. A counted **posting** is one term–document association with its occurrence `count`; `postings(term)` walks those
associations by ascending document ID. `documentFrequency(term)` counts documents containing the term, and
`documentLength(id)` counts tokens in one document. `documentCount` includes empty documents, and `tokenCount` includes
repeated terms. `search` yields ranked hits, each with a document ID and `score`. The generic `knotkit/inverted-index`
follows the same posting order for exact keys and omits the count.

## Prefix index vocabulary

`keysWithPrefix(prefix, limit)` walks stored string keys that begin with the query prefix. `limit` caps the number of
distinct keys yielded in UTF-16 code unit order. `longestPrefix` in `knotkit/trie` finds a stored key that prefixes the
query.

## E-graph vocabulary

An `EClass` is the opaque handle `add` returns for an equivalence class; it is valid only in the graph that minted it. A
**price** is the caller's local charge for one operator occurrence, passed to `extract` as `price(operator)`. A **cost**
is the summed result on an `EGraphExpression`: its own price plus the cost of each child occurrence. `INVALID_COST`
rejects a price that is negative or nonfinite, and `COST_OVERFLOW` reports that every represented tree sums past the
finite number range.

## Bitset vocabulary

A bitset is a set over a _closed_ id domain, which is the whole reason it is not `Set`: the domain is what lets one bit
stand for one id, and what makes rank and selection answerable without a comparator. Three argument domains are settled
here, and every member accepts exactly one of them.

| Name                                 | Means                                                                                                        | Never spelled                                        |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| `id`                                 | a domain member: an integer in `0 … 2 ** 32 - 1`                                                             | `index`, `value`, `element`, `key`                   |
| `bound`                              | a limit in `0 … 2 ** 32`, inclusive as a lower bound and exclusive as an upper one                           | `limit`, `endExclusive`, `max`                       |
| `position`                           | a signed read position, reused from deque: `0 … size-1` from the smallest, `-size … -1` from the largest     | `index`, `offset`, `nth`                             |
| `items`                              | the option collection a factory starts from, as in deque                                                     | `values`, `ids`, `initial`                           |
| `roaring`                            | the chunked container layout: 65,536-id chunks, each an id array or a bitmap                                 | `chunked`, `paged`, `sparse`                         |
| `dense`                              | the flat container layout: one bitmap over the whole span                                                    | `flat`, `bitmap-only`, `uncompressed`                |
| `equals`                             | whether two sets hold the same ids                                                                           | `isEqual`, `sameAs`, `isEqualTo`                     |
| `isSubsetOf` / `isDisjointFrom`      | the ES2025 set-method spellings, kept verbatim so a bitset and a native `Set` read alike                     | `subsetOf`, `containsAll`, `overlaps`, `intersects`  |
| `intersectionSize`                   | the cardinality of the overlap, computed without allocating it                                               | `intersectionCount`, `countCommon`, `andCardinality` |
| `BitsetOperand`                      | the ES set-like record (`size`, `has`, `keys`) a comparison accepts from a value the package did not produce | `SetLike`, `ReadonlySetLike`, `BitsetLike`           |
| `BITSET_MAX_ID` / `BITSET_MAX_BOUND` | the largest id and the exclusive top of the domain, `2 ** 32 - 1` and `2 ** 32`                              | `MAX_VALUE`, `UNIVERSE`, `DOMAIN_SIZE`               |

`has` is the one member that is total: it returns `false` for anything that is not an id, as `Set.prototype.has` does,
because a caller probing with unvalidated input is the common case and because ES set-like conformance needs it. Every
write and every ordered query validates and throws, `delete` included: unlike `Set.prototype.delete`, a non-id passed to
`delete`, `deleteAll`, or `retainAll` is a caller bug the bitset reports rather than a question it answers with `false`,
since no set over this domain could ever hold it.

`rank`, `ceiling`, and `floor` are the order statistics, and `at` is what Roaring calls `select`, never spelled so here:
`rank(id)` counts stored ids at or below `id`, which is what every Roaring implementation means by the word;
`ceiling(bound)` is the smallest stored id at or above the bound, and it accepts the top of the domain so
`ceiling(id + 1)` is a legal way to resume a scan; `floor(id)` is its mirror, the largest stored id at or below `id`, or
`undefined` when there is none; `at(position)` is the same settled verb deque uses for a positional read, with negative
positions counted from the largest. Their identity is `at(rank(id) - 1) === id` for every stored id, which is what the
property suite proves. `countRange(start, end)` counts over the same bound domain as `addRange`, so "ids below `x`" is
`countRange(0, x)` for every `x`, including `0`, where `rank(x - 1)` would throw.

The comparison members take a `BitsetOperand` rather than a `Bitset`: the same `size`/`has`/`keys` record the ES2025 set
methods read, so `bitset.isSubsetOf(nativeSet)` works exactly as `nativeSet.isSubsetOf(bitset)` does. An operand this
package produced takes a container-by-container path; anything else is read through its `has` and `keys`.

A non-allocating composition is a copy and an in-place verb: `__BITSET_LAYOUTS[a.kind]({ items: a }).addAll(b)` is
`a ∪ b` as a bitset of `a`'s layout. No allocating algebra member ships beside it.

In-place algebra over an operand iterable is spelled `<verb>All`, never `union`, `unionWith`, `setUnion`, `intersect`,
or `difference`: those spellings mean the opposite thing in different ecosystems (Zig's `unionWith` allocates, Rust's
`union_with` mutates, ES2025's `Set.prototype.union` allocates), and `union` is disjoint-set's word in this tree.
Allocating composition is the platform's job: a set-like container hands itself to `Set.prototype.union` instead of
shipping a second spelling of it.

## Inverted index vocabulary

A **posting** is the ID of a record that yielded a given key. The first record has ID zero. One record can yield several
keys, so the index has two useful counts. `size` counts distinct keys and `recordCount` counts every input record,
including records that yielded zero keys.

`postings(key)` iterates the IDs for one exact key. `forEachAny(keys, visit)` visits the union of those lists, once per
record in ascending ID order. In both operations, an absent key contributes an empty list. `keys()` walks the distinct
keys in first-seen order. `entries()` pairs each key with a fresh posting iterator and also serves as the default
iterator.

## Graph vocabulary

A graph here is a set of vertices `0 … vertexCount - 1` and the edges between them. The ids are dense integers on
purpose: typed arrays index by them, every algorithm result is an array indexed by them, and a caller with string keys
interns them with a `Map` in two lines. The words below are the ones a graph needs that no earlier package did.

| Name                                     | Means                                                                                                    | Never spelled                                        |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `vertex`                                 | a graph member: an integer in `0 … vertexCount - 1`                                                      | `node`, `vertice`, `point`                           |
| `edge`                                   | a stored connection between two vertices                                                                 | `arc`, `link`                                        |
| `neighbor`                               | a vertex an edge out of the current one reaches                                                          | `neighbour`, `successor`, `adjacent`                 |
| `predecessor`                            | a vertex with an edge into the current one                                                               | `inNeighbor`, `parentVertex`                         |
| `vertexCount` / `edgeCount`              | the two cardinalities of a graph, each undirected edge counted once                                      | `size`, `order`, `nodeCount`, `numEdges`             |
| `outDegree` / `inDegree`                 | how many stored edges leave or enter a vertex                                                            | `degree`, `outdegree`, `valence`                     |
| `weight`                                 | the number stored on an edge                                                                             | `length`, `distance`, `value`                        |
| `cost`                                   | a per-walk override of the stored weight, passed to `dijkstra`                                           | `weightFn`, `edgeCost`, `metric`                     |
| `forEachNeighbor` / `forEachPredecessor` | the callback walk over one vertex's row, `visit(vertex, weight)` per stored edge                         | `eachNeighbor`, `visitNeighbors`, `adjacentVertices` |
| `neighbors`                              | an eager, fresh `Int32Array` copy of one vertex's row                                                    | `adjacentVertices`, `getNeighbors`, `successors`     |
| `edges()`                                | fresh `sources` / `targets` / `weights` columns, one entry per edge                                      | `edgeList`, `toEdges`, `allEdges`                    |
| `directed` / `weighted`                  | the two flags that change every answer, both required at construction                                    | `isDirected`, `digraph`, `hasWeights`                |
| `parallelEdges` / `selfLoops`            | whether a multigraph keeps repeated edges, and whether an edge may join a vertex to itself               | `multigraph`, `allowDuplicates`, `loops`             |
| `Adjacency`                              | the smallest record an algorithm reads: `vertexCount`, `directed`, `forEachNeighbor`                     | `GraphLike`, `NeighborSource`, `ImplicitGraph`       |
| `sources` / `target`                     | where a search starts, and the vertex at which it may stop early                                         | `start`, `roots`, `from`, `goal`, `destination`      |
| `distance` / `parent` / `visitOrder`     | search results indexed by vertex: hops or summed weight, the previous vertex, and the order of discovery | `dist`, `prev`, `predecessors`, `discoveryOrder`     |
| `order` / `cycle` / `acyclic`            | a topological order, one directed cycle, and the flag that says which of the two a result holds          | `sorted`, `hasCycle`, `isDag`                        |
| `negativeCycle`                          | the flag that says an all-pairs result found a cycle of negative total weight                            | `hasNegativeCycle`, `invalid`                        |
| `reaches` / `rows` / `rowWords`          | whether a walk of one or more edges joins two vertices, a closure's bit matrix, and its words per row    | `canReach`, `isReachable`, `matrix`, `stride`        |
| `component` / `count`                    | a component label per vertex, and how many components exist                                              | `componentId`, `labels`, `islands`                   |
| `path`                                   | the vertices from a source to a target, read from a result's `parent` array                              | `route`, `trail`, `reconstructPath`                  |
| `gridAdjacency` / `cell`                 | an `Adjacency` over a rows × columns board, and the vertex id of one board position                      | `gridGraph`, `tile`, `square`                        |
| `connectivity` / `open` / `passable`     | 4 or 8 moves per cell, whether a cell can be entered at all, and whether one move is allowed             | `neighborhood`, `walkable`, `blocked`                |

The kinds name the storage: `adjacency-list`, `compressed-sparse-row`, and `adjacency-matrix`, never `csr`, `adj`,
`mat`, or `coo`, which `kind-spelling` rejects. The exports carry the same qualifiers.

`Graph` is the union of one interface per layout, discriminated by `kind`, so a `kind` test narrows a graph the way it
narrows any union here. An immutable layout's interface is its factory's name in PascalCase, `CompressedSparseRowGraph`
and `AdjacencyMatrixGraph`, as `IndexedDisjointSet` is `indexedDisjointSet`'s. The `adjacency-list` interface keeps the
name `MutableGraph`, because growing is the one capability that layout alone adds. The members the three share have no
exported name of their own: a caller writes `Graph`.

A graph has two cardinalities and no honest `size`, so `vertexCount` and `edgeCount` are the stated exception to "`size`
is the element count". Emptiness of either is `=== 0`, as everywhere else.

`cost` is a graph word. The cache table bans `cost` only as a spelling of `weigh`, its injected per-entry capacity
share. On a graph, `weight` is the number an edge stores and `cost` is the callback a walk uses in its place, which is
the standard spelling in the shortest-path literature.

An algorithm is named for the problem it answers when its method is invisible to the caller: `breadthFirstSearch`,
`topologicalOrder`, `connectedComponents`, `transitiveClosure`. It keeps its literature name when the caller must check
a precondition the name carries: `dijkstra` needs non-negative costs, and `floydWarshall` costs `O(n³)` time and `O(n²)`
memory. No algorithm is spelled `bfs`, `dfs`, `topoSort`, `toposort`, or `shortestPath`.

`hasEdge` is the one total member, as `has` is on a bitset: it answers `false` for an endpoint outside the graph. Every
other member that takes a vertex validates it and throws.

### Word ladder vocabulary

`problems/word-ladder` is the first place in the tree where a graph's vertices are words, so it settles the words that
come with that. They stay inside that problem: nothing here ships, and a published package that needs one of them should
move the row rather than invent a second spelling.

| Name          | Means                                                                                                     | Never spelled                       |
| ------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `dictionary`  | a list of same-length words indexed by vertex id, with `size`, `wordLength`, `has`, and `indexOf`         | `lexicon`, `vocabulary`, `wordList` |
| `wordLength`  | how many letters every word in a dictionary has                                                           | `length`, `size`, `width`           |
| `ladder`      | a `path` rendered as words, both ends included                                                            | `chain`, `route`, `trail`           |
| `unreachable` | how many words a search never reached, the source excluded                                                | `missed`, `unseen`, `orphaned`      |
| `wildcard`    | the index every representation of a word graph needs: each word filed under the keys that mask one letter | `bucket`, `mask-index`, `hashed`    |
| `from` / `to` | the two words a ladder runs between, in the caller's word vocabulary rather than the search's             | `start`, `goal`, `destination`      |

A `ladder` is the problem's own word, from Lewis Carroll's doublets by way of Knuth's `ladders.w`, and it names words
rather than vertices. The graph word for the vertices stays `path`. `from` and `to` are the graph table's `sources` and
`target` one level up: they name words a caller holds, not vertices a search visits, which is the same carve-out that
keeps `cost` beside `weigh`. The `kind` of an implicit word graph is `implicit`, and the stored kinds are the three
`knotkit/graph` layout names, so `__WORD_GRAPH_LAYOUTS` keys four kinds that a reader can already guess three of.

### Nearest-neighbor vocabulary

In `problems/nearest-neighbors`, `clusters` counts coarse centroids at build time and `probes` counts the centroids
visited by one query. A result reports `candidates`, the number of input vectors or product codes actually scored. A
neighbor's `id` is its original input position in every storage layout. Its `squaredDistance` is measured against the
original coordinates for flat storage and the reconstructed coordinates for product quantization.

The inverted-file kinds spell out the storage choice. `inverted-file-flat` scans postings against input-order vectors,
`inverted-file-flat-clustered` scans physically grouped vectors, and `inverted-file-product-quantization` scans residual
codes. `subquantizers` counts the equal-width blocks in each residual, and `codewords` counts the learned
representatives for each block.

For DiskANN, `degree` caps outgoing Vamana edges, `buildWidth` bounds the candidate list during construction, and
`searchWidth` bounds the PQ-ranked candidate list during queries. `beamWidth` counts expanded vertices per round.
`pageReads` counts 4 KiB units fetched from the record file. `ramBudgetBytes` caps resident numerical index data and the
application page cache. A disk search's `candidates` counts full-precision vectors scored.

HNSW also uses `degree`, `buildWidth`, and `searchWidth` for the paper's M, efConstruction, and efSearch. At insertion
`degree` is the number of neighbors selected. Existing base-layer rows allow twice as many outgoing links. `candidates`
counts distinct corpus vectors scored across all levels of one search. `residentBytes` counts the coordinate snapshot,
packed graph arrays, and entry ID.

### Bit-width allocation vocabulary

In `problems/bit-width-allocation`, a layer's `width` counts bits per parameter. Its `loss` estimates that layer's
contribution to total predicted loss at the given width. `fixedBits` counts storage charged once per assignment.
`BitCount.make` constructs integer bit budgets and overheads. A returned allocation's `bits` includes that overhead.

### Quantized dot product vocabulary

In `problems/quantized-dot-product`, a **code** is the two-bit index of a scalar weight's reconstruction level.
`PackedWeights.codes` holds four codes per byte, least significant first. `PackedWeights.length` counts weights so a dot
product can skip padding in the last byte. The three solver names describe how they read the same row. `expandedDot`
reconstructs the whole row first, `scalarDot` decodes one weight per step, and `groupedDot` decodes a byte at a time.

### Live variables vocabulary

In `problems/live-variables`, a block's `uses` are the variables it reads before assigning them, and its `defines` are
every variable it assigns. `prepareControlFlow` turns basic blocks into a `ControlFlow`. `liveIn` and `liveOut` hold the
variables live on entry to and exit from each block. A result's `evaluations` counts block transfer evaluations,
including those that add no facts; it is neither a capability record's published `evaluations` nor a submodular solver's
`oracleCalls`. The two schedules are `full-sweep`, which repeats complete passes in descending block order, and
`worklist`, which re-evaluates only the predecessors of a block whose `liveIn` grew.

### Road network vocabulary

`problems/road-network` is the first place in the tree that chooses a graph layout from facts about the input rather
than by name, so it settles the words that selection needs. They stay inside that problem: a published package that
needs one of them should move the row rather than invent a second spelling.

| Name                     | Means                                                                                         | Never spelled                                             |
| ------------------------ | --------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `holdsParallelEdges`     | a layout's capability: it stores each copy of a repeated ordered pair as its own edge         | `supportsParallelEdges`, `multigraph`, `allowsDuplicates` |
| `hasParallelEdges`       | a fact about input data: its edge columns contain one ordered pair more than once             | `hasDuplicates`, `isMultigraph`, `repeated`               |
| `maxWeightedVertexCount` | a layout's capacity limit: the largest vertex count it can build when every edge has a weight | `maxVertices`, `vertexLimit`, `capacity`                  |
| `layoutsFor`             | the filter from an input's facts to the layouts that can hold it, in table order              | `selectLayouts`, `compatibleLayouts`, `chooseLayout`      |

The prefix carries the plane. `holds` and `max` describe a layout and live on a layout row; `has` describes the input
and lives on the `NetworkShape` a caller derives from it, so a reader never has to ask whose fact a flag is. All three
sit beside the graph table's `parallelEdges`, which stays the construction flag a factory receives.

## Metric TSP vocabulary

A metric TSP instance is a point set plus the distance table over it, and a tour visits every vertex once. These are the
words a traveling-salesperson problem adds; the graph words above still mean what they mean, so an instance's `graph`
walks `neighbor`s through `forEachNeighbor` exactly as any `Adjacency` does.

| Name           | Means                                                                                 | Never spelled                                  |
| -------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `tour`         | a permutation of every vertex, closed back to the first                               | `route`, `path`, `cycle`                       |
| `length`       | the summed `distance` around a tour's closed walk                                     | `cost`, `weight`, `distance` as a tour's total |
| `optimum`      | the shortest possible `length` over every tour                                        | `best`, `target`                               |
| `distance`     | the instance's value between two vertices, which is also the graph edge's `weight`    | `cost`, `weight` when naming the table         |
| `distanceKind` | the edge-weight rule an instance was built with                                       | `metric`, `edgeWeightType`                     |
| `insertion`    | growing a partial tour one vertex at a time, at the position that adds least `length` | `cheapestInsertion`, `nearestInsertion`        |
| `mstWalk`      | the tree-then-preorder tour, and the 2-approximation bound that follows from it       | `doubleTree`, `treeTsp`, `christofides`        |

A tour's total is its `length`, not its `weight` and not its `distance`: the measurement belongs to the instance, and
the accumulation belongs to the tour. `path` stays a graph word for the vertices between two of them, so a tour is never
a path. `cycle` stays a graph word for the cycle `topologicalOrder` returns as evidence of a dependency loop.

The edge-weight kinds are `euclidean` and `geographic`, never `euc2d`, `geo`, `att`, or `ceil2d`. A kind is spelled out
even where the file format abbreviates it, so the file format's spellings live in the decoding parser's table and
nowhere else. `distanceKind` rather than `kind` because an instance carries two discriminants: the rule it measured
with, and the storage layout its `graph` reports.

The table that maps a `distanceKind` to its rule is `DISTANCE_RULES`, not `__DISTANCE_LAYOUTS`: a layout is storage, and
a rule is the measurement. It is the `*_RULES` sibling of `__GRAPH_LAYOUTS`, frozen and keyed in `DISTANCE_KINDS` order,
and the same enrollment rule applies — a kind the array names is a rule the table constructs.

The public `knotkit/distance` catalog uses those same names for its own rules. A `NumericVector` is a dense, finite
numeric row. Each rule has a `compare` function, an `inputDomain`, and mathematical metadata. Its `triangleInequality`
is `true` for a general guarantee, `false` for a rule with counterexamples, and `null` for a similarity score. The
`better` field names the score direction, `lower` or `higher`. The `2D` suffix on an unchecked Euclidean function names
the scalar planar coordinate signature `(firstX, firstY, secondX, secondY)`. See the
[distance API](../../packages/distance/README.md#api) for the domains and kind names.

The `string` input domain compares Unicode code-point sequences. `levenshtein` counts insertions, deletions, and
substitutions. `damerau-levenshtein` also counts adjacent transpositions and uses unrestricted edit sequences. `hamming`
counts mismatches at corresponding positions within a fixed length. `boundedLevenshtein` returns the exact distance
within an inclusive limit and `undefined` outside it.

`boundedDamerauLevenshtein` applies the same return convention to unrestricted adjacent swaps. `indel` counts insertions
and deletions. `jaroWinklerSimilarity` gives a higher score to a closer pair. `weightedLevenshtein` uses caller-supplied
edit costs and can be directional. The two-argument rules in the catalog carry no edit budgets or costs.

`closestInsertion` and `farthestInsertion` name which candidate wins; the shared machinery is not a third export, so
neither heuristic is spelled `insertionTsp` or `insertionHeuristic`. They say nothing about where the tour starts, and
the two problems that ship them start differently: `problems/metric-tsp` draws the first vertex from the caller's
`random` source and then its nearest neighbor, following the upstream assignment, while `problems/tsp` starts from the
farthest pair and is deterministic. The seeded start is part of the caller's contract, so read the package rather than
the name.

## Submodular maximization vocabulary

`problems/budget-allocation` adds the words a budgeted maximization needs. In capability records, `evaluations` names
published measured evidence. Use `oracleCalls` for the count of marginal-gain computations in new solver contracts. The
existing budget-allocation results retain their `evaluations` field for current callers.

| Name          | Means                                                                             | Never spelled                          |
| ------------- | --------------------------------------------------------------------------------- | -------------------------------------- |
| `budget`      | the total units a solver may spend; the cardinality constraint `r`                | `r`, `k`, `cardinality`, `limit`       |
| `bounds`      | the most units each element of the lattice may receive                            | `B`, `caps`, `upperBounds`, `capacity` |
| `units`       | an allocation: how many units each element received                               | `x`, `vector`, `solution`              |
| `picks`       | the element that received each spent unit, in spending order                      | `order`, `trace`, `history`            |
| `gain`        | the value of one more unit on an element, `f(x + 1ₑ) − f(x)`                      | `marginal`, `delta`, `increment`       |
| `oracleCalls` | marginal-gain computations a solver made, the oracle cost independent of hardware | `calls`, `queries`                     |
| `channel`     | a budget-allocation element; `customer` is what a channel reaches                 | `source`/`target`, `advertiser`/`user` |
| `upperBound`  | a certified value no feasible allocation exceeds                                  | `ub`, `dualBound`, `ceiling`           |
| `optimal`     | true when a search closed every node, so its value is optimal up to `tolerance`   | `proven`, `exact`, `solved`            |
| `nodes`       | search nodes whose relaxation was solved; `nodeLimit` caps them                   | `explored`, `expansions`               |
| `tolerance`   | the relative gap below which a bound counts as no better than the incumbent       | `epsilon`, `gap`, `slack`              |

`budget` rather than `capacity`, because `capacity` already means the bound a container keeps itself within, and a
solver may spend less than its budget only when every bound is full. A solver is named for its rule and the problem it
allocates: `greedyAllocation`, `lazyGreedyAllocation`, `stochasticGreedyAllocation`, `branchAndBoundAllocation`. The
paper names SGL-I and lazy greedy appear in documentation, not in exports. A bound that is not a solver is named for
what it bounds with: `relaxationBound`. `tolerance` is not `epsilon`, which stays the stochastic-greedy error threshold.

In `problems/context-selection`, `insert(item)` advances the arrival window and can change the selection. `remove(id)`
withdraws a candidate and can trigger a refill. `marginalGain(id)` gives its addition gain or removal loss, and
`density(id)` divides that value by the effective token cost. `tokens` reports raw tokens in the selection.

## Distribution vocabulary

`Probability` is the first opaque scalar under `packages/`. `Probability.make` checks a number in [0, 1]. It is the type
for probability-valued inputs and outputs, including the argument to `quantile` and the result `pValue`.

`isProbability` and `isProbabilityVector` are the predicates behind those checks. A probability vector is an ordered
list of probabilities whose compensated total lies within `PROBABILITY_TABLE_SUM_TOLERANCE` of one; it is never spelled
`simplex`, `pmf`, or `weights`. A package that accepts one calls `isProbabilityVector` and throws its own error code
rather than restating the sum rule.

In `knotkit/distance`, `totalVariationDistance` and the kind `total-variation-distance` name the maximum absolute
difference in event probability between two aligned probability vectors.

| Name                    | Means                                             | Never spelled              |
| ----------------------- | ------------------------------------------------- | -------------------------- |
| `draw(random)`          | one variate from an injected random source        | `sample`, `rvs`, `variate` |
| `probability`           | discrete probability mass                         | `pmf`                      |
| `density`               | continuous probability density                    | `pdf`                      |
| `cumulativeProbability` | probability at or below the argument              | `cdf`                      |
| `survivalProbability`   | probability strictly above the argument           | `sf`, `tail`               |
| `quantile`              | first value that reaches a cumulative probability | `ppf`, `isf`, `inverseCdf` |
| `logProbability`        | natural logarithm of the discrete mass            | `logPmf`                   |
| `logDensity`            | natural logarithm of the continuous density       | `logPdf`                   |
| `rawMoment(order)`      | expected value of the variate raised to `order`   | `moment`, `nthMoment`      |
| `parameters`, `support` | captured factory inputs and bounds                | `params`, `domain`         |
| distribution            | one probability model built by a factory          | `law`                      |
| point mass              | a distribution whose support is a single value    | `degenerate`, `constant`   |

Parameter limits spell out the family and field, as in `POISSON_MAX_MEAN` and `BINOMIAL_MAX_TRIALS`. A shared operation
uses a package prefix, as in `DISTRIBUTION_MAX_MOMENT_ORDER`. A probability table names the bound on its sum
`PROBABILITY_TABLE_SUM_TOLERANCE`.

`random` keeps its meaning as a supplied `RandomSource`. Kind strings spell out `normal`, `log-normal`, `poisson`,
`binomial`, `geometric`, `hypergeometric`, `chi-squared`, `student-t`, `f`, and `uniform`; `norm`, `lnorm`, `pois`,
`binom`, `geom`, `hyper`, `chisq`, and `unif` are banned kind segments. `student-t` and `f` keep their published
letters: a kind is the literature name lowercased, and the F distribution has no longer name. The Student's t kind keeps
its `student` qualifier, so its export is `studentTDistribution`, and the F export `fDistribution` agrees with the kind
`f`. The caller-defined kinds are `probability-table`, `custom-discrete`, and `custom-continuous`.

| Factory family    | Parameters                                                                                                    | Never spelled                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Poisson           | `mean`                                                                                                        | `lambda`, `mu`                          |
| Binomial          | `trials`, `successProbability`                                                                                | `n`, `p`                                |
| Geometric         | `successProbability`                                                                                          | `p`                                     |
| Hypergeometric    | `populationSize`, `successCount`, `sampleSize`                                                                | `N`, `K`, `n`                           |
| Normal            | `mean`, `standardDeviation`                                                                                   | `mu`, `sigma`                           |
| Log-normal        | `logMean`, `logStandardDeviation`                                                                             | `mu`, `sigma`                           |
| Gamma             | `shape`, `rate`                                                                                               | `k`, `scale`                            |
| Exponential       | `rate`                                                                                                        | `lambda`, `scale`                       |
| Chi-squared       | `degreesOfFreedom`                                                                                            | `df`, `dof`                             |
| Beta              | `alpha`, `beta`                                                                                               | `a`, `b`                                |
| Student's t       | `degreesOfFreedom`                                                                                            | `df`, `nu`, `v`                         |
| F                 | `numeratorDegreesOfFreedom`, `denominatorDegreesOfFreedom`                                                    | `dfn`, `dfd`, `d1`, `d2`                |
| Uniform           | `lowerBound`, `upperBound`                                                                                    | `min`, `max`, `a`, `b`                  |
| Probability table | `values`, `probabilities`                                                                                     | `x`, `weights`                          |
| Custom discrete   | `lowerBound`, `upperBound`, `probability`, optional `cumulativeProbability`                                   | `min`, `max`, `pmf`, `cdf`              |
| Custom continuous | `lowerBound`, `upperBound`, `cumulativeProbability`, `density`, optional `survivalProbability` and `quantile` | `min`, `max`, `cdf`, `pdf`, `sf`, `ppf` |

### Sample statistics

`knotkit/distribution` also describes a sample of observed numbers, as `NumericSample` (`ArrayLike<number>`, so a plain
array or a typed array). These functions are plain functions, not factories, and never mutate their input.

| Name                                   | Means                                                                         | Never spelled                              |
| -------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------ |
| `sampleMean`, `sampleVariance`         | mean and variance of observed values, apart from a distribution's own `mean`  | `mean(values)`, `var`, `variance(values)`  |
| `sampleQuantile(values, probability)`  | Hyndman and Fan type 7 interpolation between order statistics                 | `percentile`, `quantileOf`, `ppf`          |
| `median(values)`                       | `sampleQuantile(values, 0.5)`                                                 | `middle`                                   |
| `histogram(values, { bins \| edges })` | counts per half-open bin, last bin closed, as `np.histogram`                  | `bin`, `hist`, `buckets`                   |
| `covariance`, `pearsonCorrelation`     | sample covariance and the product-moment coefficient `r`                      | `cov`, `corr`, `corrcoef`, `correlation`   |
| `degreesOfFreedomCorrection`           | integer subtracted from the length in a divisor; `1` unbiased, `0` population | `ddof`, `bessel`, `unbiased`, `population` |

`sample` is the noun for observed values and `distribution` for a model, so `sampleMean` never collides with the `mean`
of a distribution.

`DistributionInvalidInputError` carries `INVALID_PARAMETER` for a factory parameter, a histogram `bins` or `edges`, and
a `degreesOfFreedomCorrection`, `INVALID_ARGUMENT` for an invalid evaluation point, `INVALID_PROBABILITY` for
`Probability.make` and a quantile probability, `INVALID_MOMENT_ORDER` for a moment order, `INVALID_TABLE` for an invalid
table, `INVALID_CALLBACK_VALUE` for a custom callback result, and `QUANTILE_NOT_BRACKETED` for an unsuccessful custom
quantile bracket search, `INVALID_SAMPLE` for an empty, too short, mismatched, or non-finite sample, and `ZERO_VARIANCE`
for a correlation over a constant sample. A quantile probability outside [0, 1] stays `INVALID_PROBABILITY`.

## Combinatorics vocabulary

| Name                                                    | Means                                                                  | Never spelled                                                 |
| ------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------- |
| `factorial`                                             | ordered permutations of all items                                      | `fact`                                                        |
| `binomialCoefficient`                                   | combinations of k from n items                                         | `choose`, `nCr`                                               |
| `stirlingFirstKind`, `stirlingFirstKindRow`             | permutations by cycle count, unsigned                                  | `stirling1`, `s1`                                             |
| `stirlingSecondKind`, `stirlingSecondKindRow`           | partitions by block count                                              | `stirling2`, `s2`                                             |
| `bellNumber`                                            | all partitions of the items                                            | `bell`, `B`                                                   |
| `log` prefix                                            | natural logarithm of the count                                         | `ln` prefix                                                   |
| `COMBINATORICS_MAX_COUNT`                               | largest n the exact bigint counts accept                               | `MAX_N`                                                       |
| `combinations`                                          | lazily yield every combination of k from n items as fresh index arrays | `choose`, `subsets`, `kSubsets`, `combinationsOf`             |
| `nextPermutation`                                       | rearrange numbers into their lexicographic successor, in place         | `next_permutation`, `permute`, `nextOrdering`                 |
| `nextTuple`                                             | step a mixed-radix tuple to its lexicographic successor, in place      | `odometer`, `cartesianProduct`, `nextMixedRadix`, `increment` |
| `combinationCursor`, `permutationCursor`, `tupleCursor` | an owned array that steps through one enumeration, checked once        | `stepper`, `walker`, `enumerator`, `iterator`                 |
| `current`, `step`                                       | a cursor's arrangement, and the move to its successor                  | `value`, `state`; `next`, `advance`                           |
| `nextCombination`                                       | step a combination to its lexicographic successor, in place            | `successor`, `advance`, `nextSubset`, `next_combination`      |

`n` is the number of items and `k` the number of cycles, blocks, or chosen items; a count is the function's result.
"First kind" and "second kind" are the literature's numbering of Stirling numbers and unrelated to the `kind`
discriminant.

A `next` prefix names an in-place step through an enumeration in lexicographic order. The function takes the current
arrangement as a mutable index array, rewrites it to the following one, and returns `true`. After the last arrangement
it rewrites the array to the first one and returns `false`, as C++ `std::next_permutation` does, so one `do…while` loop
visits each arrangement once. This is not the bitset `ceiling` verb, which reads a stored neighbour and never mutates. A
combination is k strictly increasing item indices; its items are the caller's, reached by index.

A `*Cursor` factory checks its arguments once and returns `{ current, step }`. `current` is an array the cursor owns,
typed `readonly`; `step()` runs the same step as the matching `next*` function on it without checking again and returns
the same boolean. The member is `step`, not `next`, because `next` belongs to the iterator protocol and returns an
`IteratorResult`. Every enumeration is lexicographic. A cursor and `combinations` start from the first arrangement; a
`next*` function continues from the arrangement the caller passes, as the module README's Enumeration order section
states.

`CombinatoricsInvalidInputError` carries `INVALID_COUNT` for an input outside the nonnegative safe integers,
`COUNT_TOO_LARGE` for an input above the bounded function's supported count or a combination longer than an array can
hold, `INVALID_COMBINATION` for an index array that is longer than n or is not strictly increasing integers from 0 to n
− 1, `INVALID_PERMUTATION` for a value `nextPermutation` cannot order, which is NaN, and `INVALID_TUPLE` for digits and
radices of different lengths, a radix that is not a positive safe integer, or a digit outside its radix.

A tuple is m digits, `digits[i]` a choice from 0 to `radices[i] − 1`; the radices are the sizes of the option lists
whose Cartesian product the tuples enumerate. "Tuple" is the literature's word (Knuth, mixed-radix n-tuples), so the
step is `nextTuple`, not a name for the product.

## Key encoding vocabulary

| Name                                      | Means                                                                                 | Never spelled                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------- |
| key                                       | a `Uint8Array` compared by `compareBytes`, unsigned and left to right, a prefix first | `sortKey`, `memcmpKey`, `binaryKey`           |
| `encode<Domain>Key` / `decode<Domain>Key` | order-preserving element codec for one value domain                                   | `pack`, `toSortableBytes`, `serializeKey`     |
| `encodeKeyTuple` / `decodeKeyTuple`       | composite key over typed parts                                                        | `encodeComposite`, `packTuple`, `encodeKeys`  |
| part                                      | one element of a key tuple: `kind`, `value`, and `direction`                          | `field`, `component`, `segment`, `element`    |
| `direction: 'ascending' \| 'descending'`  | the order one part sorts in; omitted means `'ascending'`                              | `asc`, `desc`, `order`, `reverse`, `inverted` |
| `compareBytes`                            | the byte order every key is defined by, an `Order<Uint8Array>`                        | `compareKeys`, `memcmp`, `byteCompare`        |
| `commonPrefixLength`                      | count of leading bytes two keys share                                                 | `sharedPrefix`, `lcp`                         |
| `bytesPrefixEnd`                          | the exclusive upper bound of a prefix scan                                            | `prefixSuccessor`, `nextPrefix`, `upperBound` |
| `invertKeyBytes`                          | the bitwise complement of a key                                                       | `negate`, `flip`, `reverseKey`                |

`encode` and `decode` keep their wire meaning: one element to and from bytes. A key is an element, so these codecs never
take the `serialize*` verbs. Every `decode*Key` reads `bytes` as exactly one key when `offset` is omitted, and reads in
place, leaving the rest to the caller, when it is given.

`KEY_TUPLE_PART_KINDS` lists the value domains a part can hold — `bytes`, `string`, `uint32`, `int32`, `uint64`,
`int64`, `float64` — spelled as `knotkit/scalar-sketch` spells `SCALAR_KINDS`. They discriminate data, not layouts, so
no `__*_LAYOUTS` table accompanies them; each kind's record entry names its scalar encoder. The array's order is the tag
order of the format and only grows at the end.

`KeyEncodingInvalidInputError` carries `INVALID_KEY_VALUE` for a value outside its codec's domain and `INVALID_OFFSET`
for a decode offset outside the array. `KeyEncodingParseError` carries `TRUNCATED_KEY`, `INVALID_ESCAPE_SEQUENCE`,
`UNKNOWN_PART_TAG`, `INVALID_UTF8`, `NON_CANONICAL_FLOAT64` for a `NaN` or `-0` bit pattern no encoder writes, and
`TRAILING_BYTES` for bytes after a key decoded without an offset.

## Hypothesis test vocabulary

| Name                                              | Means                                                                        | Never spelled                 |
| ------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------- |
| `chiSquaredGoodnessOfFitTest`                     | observed category counts against specified probabilities                     | `chisq`, `chiSquareTest`      |
| `kolmogorovSmirnovTest`                           | one sample against a continuous distribution                                 | `ksTest`, `oneSampleKsTest`   |
| `twoSampleKolmogorovSmirnovTest`                  | two unpaired samples against one another                                     | `ks2Test`                     |
| `oneSampleTTest`, `twoSampleTTest`                | t-test of one mean, and the pooled-variance t-test of two independent means  | `ttest1`, `studentTTest`      |
| `welchTTest`, `pairedTTest`                       | unequal-variance t-test, and the t-test of paired differences                | `unequalVarTTest`, `ttestRel` |
| `oneWayAnova`                                     | F-test of the means of `k >= 2` independent groups; upper tail only          | `anova`, `fOneway`            |
| `mannWhitneyUTest`                                | rank test of two independent samples; `statistic` is the U of `first`        | `wilcoxonRankSum`, `uTest`    |
| `wilcoxonSignedRankTest`                          | rank test of paired or one-sample differences about zero                     | `wilcoxonTest`, `signRank`    |
| `kruskalWallisTest`                               | H-test of `k >= 2` independent groups by rank; upper tail only               | `kruskal`, `hTest`            |
| `degreesOfFreedom`, `numeratorDegreesOfFreedom`   | t-test result field, and the two F fields of an ANOVA result                 | `df`, `dof`                   |
| `binomialTest`, `fisherExactTest`                 | exact tests of a success count or a 2×2 table                                | `binomTest`, `fisherTest`     |
| `statistic`, `pValue`, `method`                   | measured statistic, null tail probability, calculation method                | `score`, `p`, `mode`          |
| `alternative`                                     | one of `HYPOTHESIS_TEST_ALTERNATIVES`: `two-sided`, `less`, `greater`        | `tail`, `two-tailed`          |
| `minimumExpectedCount`, `estimatedParameterCount` | pooling threshold option and count of estimated parameters                   | `minExpected`, `ddof`         |
| `smallestExpectedCount`                           | smallest expected count among the categories kept after pooling              | `minimumExpectedCount`        |
| `successProbability`                              | the binomial test's null success probability, as in `binomialDistribution`   | `probability`, `p`            |
| mass allowance                                    | relative slack under which two outcomes count as equally likely              | `tie tolerance`               |
| repeated values                                   | equal values within a sample; they force the asymptotic method               | `ties`                        |
| `continuityCorrection`                            | rank-test option moving the normal approximation half a unit toward the mean | `correction`, `useContinuity` |

`HypothesisTestInvalidInputError` uses `EMPTY_SAMPLE`, `NON_FINITE_SAMPLE`, `INVALID_COUNT`, `INVALID_PROBABILITIES`,
`LENGTH_MISMATCH`, `TOO_FEW_CATEGORIES`, `INVALID_TABLE`, `SUCCESSES_EXCEED_TRIALS`, `INVALID_DEGREES_OF_FREEDOM`,
`ZERO_TOTAL_COUNT`, `INVALID_OPTION`, `TOO_SMALL_SAMPLE`, `TOO_FEW_GROUPS`, and `ZERO_VARIANCE` for invalid test inputs.
`ZERO_VARIANCE` is thrown where SciPy returns NaN for a t-test, ANOVA, or rank test whose denominator is zero, or where
every Wilcoxon difference is zero. `method` is `exact` or `asymptotic`. Two-sided exact tests use the documented
relative allowance when comparing outcome probabilities. A caller supplies no convergence or comparison allowance.

## Read clustering vocabulary

`problems/read-clustering` adds the words a long-read clustering needs. A posting still means the inverted-index word:
here it is one (minimizer key, representative id) pair.

| Name                      | Means                                                                                                     | Never spelled                   |
| ------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `read`                    | one sequenced molecule: `name`, `sequence`, and Phred+33 `quality`                                        | `record`, `entry`               |
| k-mer                     | `kmerLength` consecutive bases of a read; a read of n bases has n − `kmerLength` + 1, one per start       | `kmer` in prose, `gram`, `word` |
| `kmerLength`              | bases per k-mer, isONclust's `k`                                                                          | `k`, `kSize`, `k_size`          |
| `key`                     | a k-mer's two-bit code, `A` = 0 … `T` = 3, first base most significant, so numeric order is lexicographic | `hash`, `code` in exports       |
| `windowLength`            | bases per minimizer window, as isONclust's `--w` counts them                                              | `w`, `wSize`, `width`           |
| minimizer                 | the smallest k-mer of a window, leftmost on ties; emitted once while consecutive windows select it        | `seed`, `anchor`                |
| representative            | the read a cluster is compared through; its id is the cluster id                                          | `center`, `origin`, `medoid`    |
| shared minimizer          | a minimizer of the read being clustered whose key a representative also holds                             | `hit`                           |
| `forEachPosting`          | visit every representative holding one minimizer key, in ascending id order                               | `lookup`, `get`, `hits`         |
| `minimumSharedMinimizers` | the shared minimizers the best representative needs before any representative is tried                    | `minShared`, `minimumHits`      |
| `minimumSharedFraction`   | a representative is tried only while its shared count is at least this fraction of the best one's         | `minFraction`, `hitFraction`    |
| `mappedFraction`          | the share of a compressed read that shared minimizers and plausible gaps must exceed for it to join       | `mappedThreshold`, `coverage`   |
| `minimumGapProbability`   | the least probability, under a shared origin, of a run of unshared minimizers still mapped                | `minProbNoHits`, `gapThreshold` |

`windowLength` rather than the sliding-window problems' `width`, because isONclust counts a window in bases and those
problems count it in items; a window of `windowLength` bases holds `windowLength - kmerLength + 1` k-mers. The deque the
scan keeps candidates in is a `PositionDequeFactory`, as in `problems/sliding-window-minimum`, never a "window". The
index kinds name what stores the postings: `inline-singleton`, `map-of-sets`, `map-of-arrays`, and
`rebuilt-inverted-index`, the last for `knotkit/inverted-index` rebuilt as representatives arrive.
`__MINIMIZER_INDEX_LAYOUTS` constructs them, and `clusterReads` takes one of its factories. "Preset" names an option
record such as `NANOPORE_CLUSTER_OPTIONS`, never an index layout.

## Near-duplicate detection vocabulary

| Name                  | Means                                                               | Never spelled     |
| --------------------- | ------------------------------------------------------------------- | ----------------- |
| word window           | a fixed-length run of consecutive words in a document               | gram              |
| `wordWindowLength`    | number of words per window                                          | `k`, `windowSize` |
| band                  | a contiguous slice of MinHash coordinates                           | bucket            |
| `bandCount`           | number of bands in a signature prefix                               | `b`               |
| `rowsPerBand`         | MinHash coordinates per band                                        | `r`, `bandSize`   |
| band key              | a band index paired with the ordered coordinate words at that index | hash              |
| candidate pair        | a document pair scheduled for exact verification                    | match             |
| near-duplicate group  | connected component of verified pairs, with singletons omitted      | cluster           |
| `similarityThreshold` | inclusive lower bound on exact Jaccard similarity                   | `threshold`       |

The candidate-generation kinds are `exhaustive` and `locality-sensitive-hashing`. `__CANDIDATE_GENERATION_LAYOUTS`
constructs both. Spell out locality-sensitive hashing in kind values and factory names.

## Iteration

A container that can be walked with `for…of` exposes `[Symbol.iterator]` as the same function as its canonical lazy
iterator — `values()` for a sequence or a set, `entries()` for a keyed store — so the two never disagree on order or on
what they yield. It is declared as a `readonly` arrow property like every other member. `knotkit/deque` is the first
container to do this; a container that gains an iterator later follows the same rule. Heap follows it: a heap's
`values()` and a priority queue's `entries()` walk the internal array in heap order, neither sorted nor insertion order,
and a mutation during a walk is unsupported with unspecified contents rather than refused, so push and pop pay no
version counter.

An iterator over a mutable container either defines what it does when the container changes under it, as cache's
iterators do, or refuses: a deque's iterator throws `MODIFIED_DURING_ITERATION` from its next step after any mutation,
because a ring buffer that grows or rotates under a walk would otherwise skip or repeat elements without a sign.

## Error vocabulary

- Constants and classes are prefixed with the **package** name, never with the structure the package ships:
  `knotkit/trie` throws `TrieParseError` carrying a code from `TRIE_ERROR_CODES`, even though the structure is a
  `SegmentedTrie`.
- Two categories exist. `InvalidInputError` is a caller contract violation; `ParseError` is a decode failure over
  untrusted input. A package declares the per-category list as the canonical `as const` array and derives the aggregate
  `*_ERROR_CODES` from it, in that direction, even with one category.
- Codes are `SCREAMING_SNAKE_CASE` and name the violated rule, not the symptom: `INVALID_ARITY`, `UNKNOWN_KIND`,
  `TRUNCATED_PAYLOAD`. A code an agent cannot map to a fix is a bad code.
- Deque settles three codes. `INVALID_INDEX` is a position `at` cannot read: not an integer, or outside `-size..size-1`.
  `MAX_CAPACITY_EXCEEDED` is a push that would grow storage past the package's stated maximum, or that the runtime
  refuses to allocate. `MODIFIED_DURING_ITERATION` is a step of an iterator after its container changed. Reading an
  empty container's end reuses heap's `EMPTY`.
- Bitset settles four codes. `INVALID_RANGE` is a range write whose start is past its end; `INVALID_ID` is a value
  outside the id domain passed to a member that validates (never to `has`, which is total); `FOREIGN_BITSET` is a value
  passed where only a bitset this package produced will do, which is `serializeBitset`; `INVALID_OPERAND` is a
  comparison operand that is not a set-like at all. `CARDINALITY_MISMATCH` is a decoded container whose declared
  cardinality contradicts its contents.
- Graph settles its codes for a graph's shape and its algorithms' preconditions. `INVALID_VERTEX_COUNT` is a vertex
  count outside `0 … GRAPH_MAX_VERTEX_COUNT`; `INVALID_VERTEX` is an endpoint or vertex argument outside the graph
  (never from `hasEdge`, which is total); `INVALID_EDGE` is an edge tuple of the wrong length or edge columns of unequal
  length; `INVALID_WEIGHT` is a weight or cost that is not a finite number; `MISSING_WEIGHT` and `UNEXPECTED_WEIGHT` are
  an edge that disagrees with the graph's `weighted` flag; `INVALID_FLAG` is a `directed`, `weighted`, `parallelEdges`,
  or `selfLoops` option that is not a boolean, so a missing required flag never reads as `false`; `SELF_LOOP` and
  `PARALLEL_EDGE` are an edge a simple graph cannot hold, and `PARALLEL_EDGES_UNSUPPORTED` is a layout that cannot hold
  parallel edges at all; `NEGATIVE_WEIGHT` is a negative cost handed to `dijkstra`; `DIRECTED_GRAPH_REQUIRED` and
  `UNDIRECTED_GRAPH_REQUIRED` are an algorithm handed the other direction; `INVALID_GRID` is a grid with bad dimensions
  or connectivity; `FOREIGN_GRAPH` follows `FOREIGN_BITSET`. `INVALID_EDGE_SEQUENCE` and `INVALID_GRAPH_FLAGS` are
  decoded edges out of order, or contradicting the flags the artifact declares.
- A caller-supplied callback that breaks its contract is still caller input, so it raises `InvalidInputError`. Cache
  settles two such codes: `INVALID_VICTIM` for an eviction answer the cache cannot carry out, and `REENTRANT_POLICY` for
  a callback calling back into the structure that invoked it. A later package with callbacks reuses the `REENTRANT_`
  prefix for the same rule.
- The shared binary parse-code spellings are `INVALID_MAGIC`, `UNSUPPORTED_ENVELOPE_VERSION`,
  `UNSUPPORTED_PAYLOAD_VERSION`, `INVALID_SECTION_GEOMETRY`, `NONZERO_PADDING`, `MISALIGNED_SECTION`,
  `TRUNCATED_PAYLOAD`, `INVALID_CODEC_RESULT`, `DECODE_BUDGET_EXCEEDED`, `UNSTABLE_BUFFER`, `WRONG_FORMAT`,
  `INTEGRITY_MISMATCH`, and `UNKNOWN_KIND`. Each package owns the corresponding code in its own closed list.
- One condition has one code in every binary decoder, because `knotkit/wire` raises it. A value that is not a
  `Uint8Array` is `WRONG_FORMAT`, whatever else it is; another payload version is `UNSUPPORTED_PAYLOAD_VERSION`; a kind
  tag no kind is written as is `UNKNOWN_KIND`, the same code a JSON projection's unknown `kind` string raises.
  `INVALID_PACKAGE_HEADER` is left for the fields only the module can read: its length, reserved bytes, counts, and
  widths.
- `knotkit/wire` names failure reasons, never consumer-package error codes. Its frozen `WIRE_FAILURE_REASONS`
  enumeration is mapped exhaustively to a package's `ParseError` factories at that package's boundary.

## Wire vocabulary

Two versions travel in serialized output, and they answer different questions. `KNOTKIT_PACKAGE_VERSION`, exported by
`knotkit/wire` and derived from the manifest, is the **producer version**: which release wrote the artifact. It is
provenance, and no decoder accepts or rejects a payload by it. A `*_WIRE_VERSION` or `*_IDENTITY_VERSION` is a
**compatibility version**: it changes only when the bytes or the mapping it names change, and it is the only version a
decoder may gate on. `HASH_IDENTITY_VERSION` is the identity version of `xxh64`; it does not move with a release. `wire`
names the L1 package that owns the reusable binary-envelope vocabulary and byte primitives. An `envelope` is the fixed
prefix and section directory that identifies and bounds an artifact; package payloads follow it. `encode` and `decode`
are element-codec operations only. `serialize` and `deserialize` remain whole-structure operations.

A digest is an element, so `knotkit/hash` spells its projection to bytes `encode` and its projection to lowercase
hexadecimal `encodeHex`: the unsuffixed verb is the canonical byte form, and the suffix names the alternate format. A
hash is not a store, so `toBytes` — the spelling the verb table bans — never appears beside it.

`read*` and `write*` name a fixed-width field primitive that moves bytes within an already-bounded region:
`writeIntegerRun`, `readIntegerRun`, `writeUnsigned`, `readUnsigned`, `writeSemver`, `readSemver`. They are not synonyms
for `encode`/`decode`, which stay element-codec operations, nor for `serialize`/`deserialize`, which stay
whole-structure operations.

A **state bridge** is how a factory hands its closure state to the package's own serializer without widening the public
interface. `knotkit/wire` owns the mechanism: `createStateBridge` returns a package-scoped object whose two members are
`attach` and `stateOf`. `stateOf` is the only spelling for a bridge read — never `getState`, `readState`, or
`internalState` — and it reads an own data property only, so an inherited key or an accessor is not state and is never
invoked. A bridge key reads `knotkit/<module>/<name>@<version>`; the version suffix lets a release move its state shape
without reading state attached by an older copy loaded beside it.

`mapWireSerializationError` names the translation of wire's caller-contract codes into a package's own invalid-input
codes, and the record it takes is a `WireSerializationCodeMap`. That record is what keeps the two closed lists in step:
adding a code to `WireInvalidInputErrorCode`, or removing one from a package's `*_INVALID_INPUT_ERROR_CODES`, fails to
typecheck at every package that has not said what the failure means.

`WIRE_FAILURE_REASONS` holds the kebab-case reasons; `WIRE_FAILURE_CODES` is their `SCREAMING_SNAKE_CASE` projection,
which is the spelling each consumer package owns in its own closed code list. `wireFailureFactories` builds a consumer's
`WireFailureFactories` record from that projection, so a package proves its coverage at the type level rather than by
restating every key.

An **artifact** is one module's complete binary output: the envelope and the payload inside it. `artifactFormat`
declares it once per module — magic, payload version, kind tags, section tags, and the two error translations — and
returns the module's `ArtifactFormat`. Its members are `serialize` and `deserialize`, which frame and open the envelope
around the module's payload; `kindTag` and `kindOf`, which map a kind to its header byte and back; and `failures`, the
module's `WireFailureFactories`. A module keeps its payload version number, its header fields, and its sections, and
never restates the prelude: the bytes check, the payload-version gate, and the unknown-kind rule are the format's.

Three words name work on an artifact that is already trusted, and none of them is a decoder. `inspect` takes a valid
envelope apart into the parts `serializeEnvelope` takes back (`inspectEnvelope`). `tamper` damages a copy so that
decoding fails for exactly one named reason (`tamperEnvelope`, over `WIRE_TAMPER_REASONS`). `edit` changes a header or a
section and frames the result valid again (`editArtifact`, in `knotkit/testing`). A suite never computes an offset from
the envelope layout; it edits through these, and takes one probe per failure reason from `wireConformanceRows`.

Wire's own caller-contract codes are `INVALID_ARGUMENT`, `INVALID_STRING` (an unpaired surrogate has no strict UTF-8
encoding), `INVALID_CODEC_RESULT`, and `NON_INJECTIVE_CODEC` (a codec emitting no bytes, or identical bytes for two
values the caller treats as distinct).

## Enforcement

The following rules are enforced mechanically by `oxlint-plugins/knotkit-vocabulary.mjs`, which is wired into
`.oxlintrc.jsonc` for `**/src/**` only — the vocabulary governs what a package ships, not what a test or a benchmark
calls while proving it. `src/internal/` is exempt from the accessor rule, because a module the entrypoint cannot reach
is not surface.

| Rule                  | What it rejects                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| `scalar-constructor`  | a same-named object literal for a branded primitive that omits `make`                              |
| `kind-spelling`       | a `kind` value or `*_KINDS` entry that is not lowercase kebab-case, or that abbreviates            |
| `banned-member`       | a member named for a banned verb spelling, including the past-tense `inserted` and `removed`       |
| `no-bare-error`       | a `throw new Error`, `TypeError`, `RangeError`, or sibling, from `src/`                            |
| `package-error-name`  | an error class without `moduleName`, with the wrong package, or without its prefix                 |
| `error-code-spelling` | a code in an `*_ERROR_CODES` list that is not `SCREAMING_SNAKE_CASE`                               |
| `wire-entrypoint`     | a `serialize*`, `deserialize*`, `Serialized*`, or `*_MAX_DECODE_*` export from `src/index.ts`      |
| `parser-boundary`     | an `arktype` or classic `zod` import, or `zod/mini` outside `src/wire.ts` and `src/serialization*` |
| `parse-unknown`       | `typeof x === 'object'`, `'key' in x`, or an `isRecord` guard where untrusted input is parsed      |

`bun --bun run check:vocabulary` lints a fixture per rule and fails if one stops reporting, so a rule cannot rot into a
comment. Prose still covers what a regex cannot: whether a name is _right_, not merely well-formed.

## Settling a new word

When a package needs a name the tree has not used:

1. Check whether an existing verb already covers it. Most apparent gaps are synonyms.
2. If it is genuinely new, add the row to the table above **in the same change** that introduces the name, with the
   spellings it displaces in the "Never spelled" column.
3. Add the corresponding rule to `AGENTS.md` if an agent could get it wrong without being told.

A name that is settled locally and generalized later is the failure mode this document exists to prevent: by the time
the second package needs the word, the first package's spelling is already in someone's published tarball.

## Fixpoint vocabulary

| Name       | Meaning                                                                             |
| ---------- | ----------------------------------------------------------------------------------- |
| fact       | A value in the caller's ordered domain.                                             |
| equation   | A fact ID, its declared dependencies, and the evaluator that computes it.           |
| root       | A fact requested by the caller. The solve also reaches its transitive dependencies. |
| bottom     | The least fact in the domain and the initial value for every reached equation.      |
| worklist   | Pending equations in evaluation order.                                              |
| evaluation | One completed call to an equation evaluator, whether or not it changes a fact.      |

The module is `knotkit/fixpoint`. Use _least fixed point_ in prose and `solveLeastFixpoint` for the operation.

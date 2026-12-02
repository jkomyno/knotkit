# `knotkit/heap`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/heap&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fheap)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/heap/)

`knotkit/heap` provides binary and k-ary heaps, min and max, plus indexed priority queues with in-place key updates and
deletion, all ordered by a comparator you supply. Use it under schedulers, Dijkstra-style algorithms, event loops, top-k
selection, and any workload that repeatedly takes the best remaining item.

Construction from an iterable is O(n) with Floyd's bottom-up heapify, `push` and `pop` are logarithmic, and every
structure serializes to a binary or JSON snapshot that restores exactly.

## Install

```bash
npm install knotkit
```

`knotkit/heap` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { minBinaryHeap, numberOrder } from 'knotkit/heap'

const heap = minBinaryHeap(numberOrder, [30, 1, 50, 20])

heap.peek() // 1
;[heap.pop(), heap.pop(), heap.pop(), heap.pop()] // [1, 20, 30, 50]
heap.size // 0
```

To keep the three largest values, start a min heap with the first three. Once full, only admit a value that beats the
current minimum. `replaceRoot` always installs its argument and returns the displaced element.

```ts
import { minBinaryHeap, numberOrder } from 'knotkit/heap'

const largest = minBinaryHeap(numberOrder, [5, 8, 3])
if (7 > largest.peek()) largest.replaceRoot(7) // returns 3
largest.peek() // 5
```

An indexed priority queue tracks values by identity. Change a job's priority with `updateKey` or cancel it with
`delete`.

```ts
import { maxPriorityQueue, numberOrder } from 'knotkit/heap'

const pq = maxPriorityQueue(numberOrder, [
  [5, 'a'],
  [1, 'b'],
  [3, 'c'],
])

pq.peek() // 'a'
pq.updateKey(10, 'b') // 'b' climbs to the root
pq.peek() // 'b'
pq.keyOf('b') // 10
pq.delete('b') // true
pq.peek() // 'a'
pq.delete('b') // false
```

### Demo

Compare work for draining a heap and for updating priorities by identity.

Run `bun run demo:heap` from the repository root to compare heap arities and reprioritize queued items.

![At 2,048 items, the 4-ary heap makes about 53% more comparisons per pop than the binary heap and about 40% fewer per priority decrease.](./figures/arity-trade-off.png)

Both panels count comparator calls after construction for SplitMix32 seed 42. Draining favors the binary heap on this
fixture. Decreasing priorities by identity favors the shallower 4-ary queue. [Operation bounds](#members)

## Choose an implementation

| Situation                                              | Choose                                                   |
| ------------------------------------------------------ | -------------------------------------------------------- |
| You only push and pop elements                         | A heap: `minBinaryHeap` / `maxBinaryHeap`                |
| You change a priority or cancel a queued value         | A priority queue: `minPriorityQueue`, `maxPriorityQueue` |
| The same value may be resident more than once          | A heap; priority-queue values are unique                 |
| Pushes far outnumber pops                              | A k-ary layout (`minKHeap`, `minKPriorityQueue`)         |
| Pops are as frequent as pushes                         | The binary layout                                        |
| Elements are numbers or strings                        | `numberOrder` or `stringOrder`                           |
| Elements carry the sort key in a field                 | `mapInputOrder(order, (element) => element.field)`       |
| You already have a `(a, b) => number` comparator       | `makeOrder(compare)`                                     |
| You need the opposite direction of an existing `Order` | `reverseOrder(order)`                                    |

Four `*_KINDS` arrays list every `kind` the package ships (`BINARY_HEAP_KINDS`, `K_HEAP_KINDS`,
`BINARY_PRIORITY_QUEUE_KINDS`, `K_PRIORITY_QUEUE_KINDS`) and four matching `__*_LAYOUTS` records map each kind to its
factory. The k-ary tables are separate because their factories take the arity first.

```ts
import { __BINARY_PRIORITY_QUEUE_LAYOUTS, numberOrder } from 'knotkit/heap'

for (const [kind, create] of Object.entries(__BINARY_PRIORITY_QUEUE_LAYOUTS)) {
  const queue = create<number, string>(numberOrder)
}
```

## API

### Factories

| Factory                                    | Returns                     | `kind`                        |
| ------------------------------------------ | --------------------------- | ----------------------------- |
| `minBinaryHeap(order, items?)`             | `BinaryHeap<A>`             | `'binary-min'`                |
| `maxBinaryHeap(order, items?)`             | `BinaryHeap<A>`             | `'binary-max'`                |
| `minKHeap(k, order, items?)`               | `KHeap<A>`                  | `'k-min'`                     |
| `maxKHeap(k, order, items?)`               | `KHeap<A>`                  | `'k-max'`                     |
| `minPriorityQueue(keyOrder, entries?)`     | `BinaryPriorityQueue<K, V>` | `'binary-priority-queue-min'` |
| `maxPriorityQueue(keyOrder, entries?)`     | `BinaryPriorityQueue<K, V>` | `'binary-priority-queue-max'` |
| `minKPriorityQueue(k, keyOrder, entries?)` | `KPriorityQueue<K, V>`      | `'k-priority-queue-min'`      |
| `maxKPriorityQueue(k, keyOrder, entries?)` | `KPriorityQueue<K, V>`      | `'k-priority-queue-max'`      |

`Heap<A>` and `PriorityQueue<K, V>` are union aliases over the layouts. `k` must be a safe integer >= 2. Initial `items`
and `entries` are any iterable; they are copied and heapified in O(n).

### Members

Members from `push(key, value)` down exist on priority queues only, where `n` is the entry count.

| Member                  | Description                                           | Binary       | k-ary        |
| ----------------------- | ----------------------------------------------------- | ------------ | ------------ |
| `kind`                  | Layout and direction discriminant                     | O(1)         | O(1)         |
| `arity`                 | Children per node (k-ary only)                        | —            | O(1)         |
| `size`                  | Number of elements                                    | O(1)         | O(1)         |
| `peek()`                | Extreme element, not removed                          | O(1)         | O(1)         |
| `pop()`                 | Removes and returns the extreme element               | O(log n)     | O(k log_k n) |
| `replaceRoot(value)`    | Returns the old root and installs the value (heap)    | O(log n)     | O(k log_k n) |
| `push(value)`           | Inserts an element (heap)                             | O(log n)     | O(log_k n)   |
| `push(key, value)`      | Inserts an entry (priority queue)                     | O(log n)     | O(log_k n)   |
| `peekEntry()`           | Fresh `readonly [key, value]` tuple for the top entry | O(1)         | O(1)         |
| `popEntry()`            | Removes the extreme entry, returns a fresh tuple      | O(log n)     | O(k log_k n) |
| `updateKey(key, value)` | Replaces a resident value's key, sifts one direction  | O(log n)     | O(k log_k n) |
| `delete(value)`         | Deletes a value and returns whether it was resident   | O(log n)     | O(k log_k n) |
| `keyOf(value)`          | The key currently stored for `value`                  | O(1) average | O(1) average |
| `has(value)`            | Whether `value` is resident                           | O(1) average | O(1) average |
| `clear()`               | Removes every element or entry (O(n) on queues)       | O(1) / O(n)  | O(1) / O(n)  |
| `values()`              | Lazy heap-order walk of elements (heap)               | O(n)         | O(n)         |
| `entries()`             | Lazy heap-order walk of fresh tuples (priority queue) | O(n)         | O(n)         |

`values()` and `entries()` walk the internal array in heap order: the root first, every parent before its children,
neither sorted nor insertion order. A heap is iterable through `values()` and a priority queue through `entries()`, so
`[...heap]` and `for (const [key, value] of queue)` work, and `[Symbol.iterator]` is the same function as the named
walk. A walk takes O(n) time and O(1) extra space, never mutates the structure, and allocates a fresh tuple per entry.
Changing the structure while a walk is open is unsupported: the walk still ends, but what it yields is unspecified. To
read in priority order, `pop` instead. `clear()` empties the structure, keeping its kind, arity, and order; every
previously resident priority-queue value can be pushed again.

`peek`, `pop`, `replaceRoot`, `peekEntry`, and `popEntry` throw `EMPTY` on an empty structure rather than returning
`undefined`. Heap elements may repeat; elements that compare equal have unspecified relative extraction order.
Priority-queue values are unique by `SameValueZero`: objects match by reference, `NaN` matches itself, and `0` matches
`-0`. Pushing a resident value throws `DUPLICATE_VALUE`. A value becomes pushable again after it is popped or deleted.
Duplicate keys are allowed. `keyOf` and `updateKey` throw `VALUE_NOT_FOUND` for an absent value. An equal-priority key
update keeps the entry in place.

The table gives costs once the position index exists. The first `keyOf`, `updateKey`, or successful `delete` builds it
in O(n) if needed. Deleting an absent value returns `false` in O(1) average time.

### Orders

| Export                    | Description                                                 |
| ------------------------- | ----------------------------------------------------------- |
| `Order<A>`                | `(self: A, that: A) => number`, contravariant in `A`        |
| `makeOrder(compare)`      | Wraps a comparison function; short-circuits `self === that` |
| `reverseOrder(order)`     | Flips every nonzero result                                  |
| `mapInputOrder(order, f)` | Compares `f` projections                                    |
| `numberOrder`             | Total order on `number`; see the NaN rule below             |
| `stringOrder`             | Lexicographic by UTF-16 code unit                           |

A negative result orders `self` before `that`; a positive result orders it after. `numberOrder` is total:
`-Infinity < -0 = 0 < 1 < Infinity < NaN`, so `NaN` drains last from a min heap and first from a max heap. A custom
`Order` must be total, deterministic, pure, and non-throwing, and elements must not mutate order-relevant fields while
resident. Violating either leaves the structure inconsistent with no error signal.

### Dense integer priority queue

`denseIntegerMinPriorityQueue(capacity, numberOrder, entries?)` preallocates an integer domain `[0, capacity)`, for
example the vertices of a road graph. It keeps numeric keys in `Float64Array` and positions in `Int32Array`, using no
hash index. Construction takes `O(capacity + entries)` time including allocation and Floyd heapify. Key reads and
membership take constant time. Inserts, extraction, deletion, and changes to a key take logarithmic time in the number
of residents. `clear()` releases the residents in linear time and keeps the arrays for reuse. `entries()` and iteration
behave as on the other queues.

The factory accepts a capacity from zero through 2³¹ − 1. A push outside the domain throws `INVALID_VALUE`. Pushing a
resident id throws `DUPLICATE_VALUE`. An extracted, deleted, or cleared id can be pushed again. Membership and deletion
return `false` for an out-of-domain id. Key reads and updates of any missing id throw `VALUE_NOT_FOUND`.

The binary wire format stores capacity alongside arity 2 and uses parallel key and value runs in exact heap order. JSON
projects the same entries and capacity. Both formats enforce the decoder's one-million-entry capacity budget for this
layout. Supply numeric codecs and the original order to the binary decoder.

The bounded priority-queue model checks all five layouts against insertion, key updates, deletion, and extraction. The
dense layout also has an interleaved reference-model property test and a dense-domain benchmark.

## Save and restore

The unsuffixed pairs are canonical binary: `serializeHeap`/`deserializeHeap` and
`serializePriorityQueue`/`deserializePriorityQueue`. The `Json` pairs, `serializeHeapJson`/`deserializeHeapJson` and
`serializePriorityQueueJson`/`deserializePriorityQueueJson`, produce inspectable plain objects. Binary uses the
[`knotkit/wire` envelope](https://github.com/jkomyno/knotkit/tree/main/packages/wire#binary-envelope) and accepts
`{ integrity: true }` for an optional CRC-32 section. Serialization lives in the `knotkit/heap/wire` subpath, which
parses JSON payloads with [zod/mini](https://zod.dev/packages/mini); the main entrypoint does not load it.

```ts
import { maxBinaryHeap, numberOrder } from 'knotkit/heap'
import { deserializeHeap, deserializeHeapJson, serializeHeap, serializeHeapJson } from 'knotkit/heap/wire'
import { uint32Codec } from 'knotkit/wire'

const heap = maxBinaryHeap(numberOrder, [3, 1, 2])
const binary = serializeHeap(heap, uint32Codec)
const restored = deserializeHeap(binary, numberOrder, { codec: uint32Codec })
restored.kind // 'binary-max' — the direction lives in the payload

const json = serializeHeapJson(heap) // { schemaVersion: 1, kind: 'binary-max', nodes: [3, 1, 2] }
const decoded: unknown = JSON.parse(JSON.stringify(json))
const restoredJson = deserializeHeapJson(decoded, numberOrder, {
  isElement: (value): value is number => typeof value === 'number',
})
```

Comparators are not serialized: every restore call must re-supply the base order used at construction, and the payload
carries the direction, `kind`, and `arity`. Persist a comparator identifier beside the artifact when more than one order
can reach the restore site. Binary heaps need one `ElementCodec<A>`; priority queues need key and value codecs, and each
codec must be injective under the structure's equality relation. Treat decoded JSON as `unknown` and pass guards. JSON
turns `NaN` into `null` and `-0` into `0`, loses object identity, and rejects `bigint`; choose binary when those matter.
Every decoder validates the full heap invariant under the supplied order and restores the exact node order without
reheapifying.

## Errors

Two classes from [`knotkit/errors`](https://www.npmjs.com/package/knotkit): `HeapInvalidInputError` for misusing a live
structure and `HeapParseError` for a rejected payload. Each carries `moduleName: 'knotkit/heap'`, a category `_tag`, and
a `code`; `HeapErrorCode` combines both category unions.

```ts
import { isInvalidInputError } from 'knotkit/errors'
import { minBinaryHeap, numberOrder } from 'knotkit/heap'

try {
  minBinaryHeap(numberOrder).pop()
} catch (error) {
  if (isInvalidInputError(error) && error.moduleName === 'knotkit/heap') {
    error.code // 'EMPTY'
  }
}
```

| Class                   | Code                                                | Thrown when                                               |
| ----------------------- | --------------------------------------------------- | --------------------------------------------------------- |
| `HeapInvalidInputError` | `EMPTY`                                             | Reading, removing or replacing the root when size is zero |
| `HeapInvalidInputError` | `INVALID_ARITY`                                     | A factory `k` that is not a safe integer ≥ 2              |
| `HeapInvalidInputError` | `DUPLICATE_VALUE`                                   | Pushing an already-resident priority-queue value          |
| `HeapInvalidInputError` | `VALUE_NOT_FOUND`                                   | `keyOf`/`updateKey` on an absent value                    |
| `HeapInvalidInputError` | `FOREIGN_STRUCTURE`                                 | Serializing an object this package did not produce        |
| `HeapInvalidInputError` | `MISSING_ELEMENT_CODEC`                             | A binary serialize or deserialize call without a codec    |
| `HeapParseError`        | `INVALID_SHAPE`                                     | Payload is not an object, or a PQ entry is not a pair     |
| `HeapParseError`        | `UNSUPPORTED_SCHEMA_VERSION`                        | Payload does not use schema version 1                     |
| `HeapParseError`        | `UNKNOWN_KIND`                                      | A `kind` string, or binary kind tag, outside the family   |
| `HeapParseError`        | `MISSING_NODES` / `MISSING_ENTRIES`                 | The data array is absent or not an array                  |
| `HeapParseError`        | `INVALID_ARITY`                                     | A serialized k-ary arity that is unsafe or below 2        |
| `HeapParseError`        | `INVALID_ELEMENT` / `INVALID_KEY` / `INVALID_VALUE` | A guard rejects a decoded element, key, or value          |
| `HeapParseError`        | `DUPLICATE_VALUE`                                   | A payload carries one priority-queue value twice          |
| `HeapParseError`        | `HEAP_INVARIANT_VIOLATION`                          | A parent-child pair fails the invariant walk              |

Binary persistence also reports the following codes. `HEAP_INVALID_INPUT_ERROR_CODES` and `HEAP_PARSE_ERROR_CODES` are
the closed category lists; `HEAP_ERROR_CODES` combines them.

| Class                   | Code                                                                                        | Thrown when                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `HeapInvalidInputError` | `INVALID_CODEC_RESULT` / `NON_INJECTIVE_CODEC`                                              | A codec fails, returns invalid bytes, or maps distinct values to the same bytes |
| `HeapInvalidInputError` | `SERIALIZATION_LIMIT_EXCEEDED`                                                              | The structure exceeds a representable binary count or size                      |
| `HeapParseError`        | `INVALID_MAGIC` / `UNSUPPORTED_ENVELOPE_VERSION` / `UNSUPPORTED_PAYLOAD_VERSION`            | The artifact belongs to another format or uses an unsupported binary version    |
| `HeapParseError`        | `INVALID_SECTION_GEOMETRY` / `NONZERO_PADDING` / `MISALIGNED_SECTION` / `TRUNCATED_PAYLOAD` | Section bounds, alignment, padding, or byte length are invalid                  |
| `HeapParseError`        | `INVALID_PACKAGE_HEADER`                                                                    | Header length, arity, or reserved bytes are invalid, or the other family's kind |
| `HeapParseError`        | `INVALID_CODEC_RESULT`                                                                      | A codec rejects a serialized element or its encoded length                      |
| `HeapParseError`        | `DECODE_BUDGET_EXCEEDED`                                                                    | Decoding would exceed the configured byte or element limits                     |
| `HeapParseError`        | `UNSTABLE_BUFFER`                                                                           | The input is backed by a shared or resizable buffer                             |
| `HeapParseError`        | `WRONG_FORMAT`                                                                              | A value that is not bytes reaches the binary decoder, or bytes the JSON decoder |
| `HeapParseError`        | `INTEGRITY_MISMATCH`                                                                        | The optional CRC-32 check fails                                                 |

Binary decoders stage at most `HEAP_MAX_DECODE_ELEMENTS` nodes or entries. Supply the same codecs and semantic order
used for serialization; these cannot be inferred from the artifact.

## Performance

The table below measures construction, insertion, and extraction on seeded `splitmix32` inputs.

Measured on an Apple M4 Pro, macOS arm64, Node.js 26.8.1 (V8 14.6.202.34-node.28). Each value is the median of the
final-repeat p50 latencies from three fresh processes, with three repeats per process. Times are milliseconds per
workload invocation. These are standalone measurements, not comparisons with other libraries.

| Workload                     | Layout    |      N |   p50 ms |
| ---------------------------- | --------- | -----: | -------: |
| Construct (Floyd)            | Binary    |  1,000 | 0.002625 |
| Construct (Floyd)            | K-ary (4) |  1,000 | 0.002750 |
| Push N                       | Binary    |  1,000 | 0.034375 |
| Push N                       | K-ary (4) |  1,000 | 0.036063 |
| Construct-and-drain          | Binary    |  1,000 | 0.039146 |
| Construct-and-drain          | K-ary (4) |  1,000 | 0.044541 |
| Construct (Floyd)            | Binary    | 10,000 | 0.024980 |
| Construct (Floyd)            | K-ary (4) | 10,000 | 0.023542 |
| Push N                       | Binary    | 10,000 | 0.358958 |
| Push N                       | K-ary (4) | 10,000 | 0.340501 |
| Construct-and-drain          | Binary    | 10,000 | 0.652209 |
| Construct-and-drain          | K-ary (4) | 10,000 | 0.742479 |
| Single-instance drain/refill | Binary    | 10,000 | 0.808979 |

Run the suite from `packages/heap`:

```bash
bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/heap.bench.ts
```

Each `bench.compare` prints a table and a `knotkit-benchmark` JSON line; set `KNOTKIT_BENCH_SAMPLES=1` to include the
raw samples. Re-measure on your deployment hardware and keep generated reports local.

### Cancel queued jobs

The cancellation benchmark starts with 10,000 jobs, cancels 5,000, then drains the survivors in priority order. Indexed
deletion leaves 5,000 entries in the queue. The lazy cancellation set leaves all 10,000 entries in the heap until they
are popped. Both start with fresh heaps outside the timer. Run the comparison from `packages/heap`.

```bash
bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/priority-queue.bench.ts -t 'cancel and drain'
```

### Fixed-size top-k replacement

On an Apple M1 Pro with Bun 1.4.0, a batch of 4,096 admitted values in a 32-element binary min heap took **0.116 ms**
with `replaceRoot` and **0.212 ms** with `pop` followed by `push` (45% less time). The stream is increasing, so every
value displaces the minimum. Figures are the median of five fresh processes' p50s, with 200 timed batches per process.
Run the paired benchmark from this package:

```sh
bun --bun run bench __tests__/bench/heap.bench.ts -t 'top-k admitted replacements' --reporter=json
```

The [SIFT10K search benchmark](../../problems/nearest-neighbors/README.md#in-memory-hnsw) also measures distance
calculations, candidate admission and traversal. Each cell below is the median of four fresh processes' held-out p95
times on the same machine. With A as base `bce4a14` and B as the feature, the run order was ABBA BAAB. All 100 queries
returned identical ordered IDs, squared distances and candidate counts across the two versions.

| Search                       | Pop then push | Replace root |
| ---------------------------- | ------------: | -----------: |
| HNSW, width 10               |      0.118 ms |     0.120 ms |
| HNSW, width 32               |      0.227 ms |     0.197 ms |
| Clustered IVF-Flat, 4 probes |      0.285 ms |     0.283 ms |
| Exhaustive                   |      1.580 ms |     1.546 ms |

At width 32, the four HNSW base runs ranged from 0.182 to 0.273 ms and the feature runs from 0.189 to 0.208 ms. That
spread limits the speedup one can attribute to heap replacement in a complete query.

## How it works

Every structure stores its nodes in one flat array. For a binary layout the children of node `i` live at `2i + 1` and
`2i + 2`; for a k-ary layout the j-th child lives at `k·i + j + 1` and the parent of node `i` at
`Math.floor((i − 1) / k)`. Construction copies the iterable and runs Floyd's bottom-up heapify, which is O(n) total
because shallow subtrees outnumber deep ones. Both sift directions use the hole technique: the moving value is held
aside, each level costs one array write, and one final write settles it. Each factory derives its direction once and
calls the comparator directly inside sift kernels specialized per shape, so no hot-path comparison pays a wrapper call.
Plain heap `pop` promotes the better child down to a leaf, then inserts the former last value upward. That value
typically belongs near the bottom, so this saves comparisons during draining. Construction retains its early-exit sift.
The factory selects the root kernel and push implementation once, and native array `pop` truncates storage.

Generic priority queues store `{ key, value }` entries in the same array layout, plus a `Set<V>` for membership and a
lazy `Map<V, number>` from value to heap position. A sift updates the position of each entry it moves. Deletion fills
the vacant position with the final entry and compares the two keys to choose the direction of the sift. A queue used
only for pushes and pops never builds the map.

## License

`knotkit/heap` is available under the [MIT License](../LICENSE).

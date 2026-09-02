# `@knotkit/heap`

[![npm version](https://img.shields.io/npm/v/@knotkit/heap?style=flat-square&color=blue)](https://www.npmjs.com/package/@knotkit/heap)
[![bundle size](https://img.shields.io/bundlejs/size/@knotkit/heap?style=flat-square)](https://bundlejs.com/?q=@knotkit%2Fheap)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3D@knotkit%2Fheap&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=@knotkit%2Fheap)

`@knotkit/heap` provides binary and k-ary heaps, min and max, plus indexed priority queues built on the same kernels —
all ordered by caller-supplied comparators (`Order`), all created by factory functions that return documented interfaces
with their state held in closures.

That shape — "extreme element first, under my ordering" — sits under schedulers, Dijkstra-style algorithms, event loops,
top-k selection, and any workload where you repeatedly take the best remaining item. Construct from an iterable in O(n)
with Floyd's bottom-up heapify, then `push` and `pop` in logarithmic time. The priority queues add a value-to-index
overlay, so `updateKey`, `keyOf`, and `has` are O(1) average lookups instead of searches.

Every structure serializes to a faithful raw-layout snapshot and restores exactly — you re-supply the comparator on the
way back in.

## Install

```bash
bun add @knotkit/heap
```

## Use

Min and max binary heaps, over any totally ordered element type:

```ts
import { maxBinaryHeap, minBinaryHeap, numberOrder } from '@knotkit/heap'

const heap = minBinaryHeap(numberOrder, [30, 1, 50, 20])

heap.peek() // 1
;[heap.pop(), heap.pop(), heap.pop(), heap.pop()] // [1, 20, 30, 50]
heap.size // 0
```

`maxBinaryHeap` mirrors it: the largest element drains first. K-ary heaps trade tree height for branching — up to `k`
children per node, so sifts traverse fewer levels but scan more children per level:

```ts
import { maxKHeap, minKHeap } from '@knotkit/heap'

const k4 = minKHeap(4, numberOrder, [30, 1, 50, 20]) // k must be a safe integer >= 2
k4.arity // 4
k4.kind // 'k-min'
```

An indexed priority queue tracks values by `SameValueZero` identity and orders them by key, so a key can change in place
without removing and re-inserting:

```ts
import { maxPriorityQueue, numberOrder } from '@knotkit/heap'

const pq = maxPriorityQueue(numberOrder, [
  [5, 'a'],
  [1, 'b'],
  [3, 'c'],
])

pq.peek() // 'a' — the entry with the largest key ([5, 'a']) is at the root
pq.updateKey(10, 'b') // 'b' climbs to the root
pq.peek() // 'b'
pq.keyOf('b') // 10
```

Custom orders compose: build one from a comparison function, reverse an existing one, or project a field:

```ts
import { makeOrder, mapInputOrder, minBinaryHeap, numberOrder } from '@knotkit/heap'

interface Task {
  readonly priority: number
}

const byPriority = mapInputOrder(numberOrder, (task: Task) => task.priority)
const tasks = minBinaryHeap(byPriority)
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

`Heap<A>` and `PriorityQueue<K, V>` are union aliases over the layouts. Initial `items` and `entries` are any iterables;
they are copied, and a heap is heapified over the copy in O(n) rather than inserted one element at a time.

### Heap members

| Member        | Description                             | Binary   | k-ary        |
| ------------- | --------------------------------------- | -------- | ------------ |
| `kind`        | Layout and direction discriminant       | O(1)     | O(1)         |
| `arity`       | Children per node (k-ary only)          | —        | O(1)         |
| `size`        | Number of elements                      | O(1)     | O(1)         |
| `peek()`      | Extreme element, not removed            | O(1)     | O(1)         |
| `pop()`       | Removes and returns the extreme element | O(log n) | O(k log_k n) |
| `push(value)` | Inserts an element                      | O(log n) | O(log_k n)   |

`peek` and `pop` throw on an empty heap (`EMPTY`) rather than returning `undefined`, because element types may
legitimately include `undefined`. Duplicate elements are allowed; elements that compare equal have unspecified relative
extraction order.

### Priority-queue members

Everything above plus the indexed surface, where `n` is the entry count:

| Member                  | Description                                               | Binary       | k-ary        |
| ----------------------- | --------------------------------------------------------- | ------------ | ------------ |
| `peekEntry()`           | Fresh `readonly [key, value]` tuple for the extreme entry | O(1)         | O(1)         |
| `popEntry()`            | Removes the extreme entry, returns a fresh tuple          | O(log n)     | O(k log_k n) |
| `push(key, value)`      | Inserts an entry                                          | O(log n)     | O(log_k n)   |
| `updateKey(key, value)` | Replaces a resident value's key, sifts one direction      | O(log n)     | O(k log_k n) |
| `keyOf(value)`          | The key currently stored for `value`                      | O(1) average | O(1) average |
| `has(value)`            | Whether `value` is resident                               | O(1) average | O(1) average |

Values are unique by `SameValueZero` — the equality `Map` uses — so objects match by reference, `NaN` matches itself,
and `0` matches `-0`. Pushing a value that is already resident throws `DUPLICATE_VALUE`; a value becomes pushable again
once popped. Duplicate **keys** are fine. `updateKey` compares the old and new key once: a better key sifts up, a worse
one sifts down, and a comparator-equal key replaces the stored key in O(1) with no movement. `keyOf` and `updateKey`
throw `VALUE_NOT_FOUND` for an absent value.

### Orders

| Export                    | Description                                                 |
| ------------------------- | ----------------------------------------------------------- |
| `Order<A>`                | `(self: A, that: A) => number`, contravariant in `A`        |
| `makeOrder(compare)`      | Wraps a comparison function; short-circuits `self === that` |
| `reverseOrder(order)`     | Flips every nonzero result                                  |
| `mapInputOrder(order, f)` | Compares `f` projections                                    |
| `numberOrder`             | Total order on `number`; see the NaN rule below             |
| `stringOrder`             | Lexicographic by UTF-16 code unit                           |

`numberOrder` is **total**: `NaN` compares greater than every other number and equal only to itself, and `0` equals
`-0`. The full chain reads `-Infinity < -0 = 0 < 1 < Infinity < NaN`, so `NaN` drains last from a min heap and first
from a max heap. The language's `<`/`>` cannot give you this — they leave `NaN` incomparable, which makes any comparator
built naively on them non-transitive and able to strand smaller elements behind a `NaN`.

Any negative result orders `self` before `that`; any positive result orders it after `that`. Conventional comparators
such as `(a, b) => a - b` work directly.

**Custom-order obligations.** An `Order` you supply must be total, deterministic, pure, and non-throwing, and elements
must not mutate order-relevant fields while resident in the structure. Violating either can leave the structure
permanently inconsistent with no error signal — the heaps have no way to detect a comparator that changed its mind.

### Enumerate the layouts

Four `*_KINDS` arrays list every `kind` this package ships, and four matching `*_LAYOUTS` tables map each one to its
factory. Sweep a table rather than naming factories one by one, so a direction added later is covered without an edit:

```ts
import { BINARY_PRIORITY_QUEUE_LAYOUTS, numberOrder } from '@knotkit/heap'

for (const [kind, create] of Object.entries(BINARY_PRIORITY_QUEUE_LAYOUTS)) {
  const queue = create<number, string>(numberOrder)
  console.log(kind, queue.kind)
}
```

The k-ary tables stay separate from the binary ones because their factories take the arity first: `k` is a construction
parameter, not part of the `kind`.

## Save and restore

The unsuffixed pairs are canonical binary: `serializeHeap`/`deserializeHeap` for heaps and
`serializePriorityQueue`/`deserializePriorityQueue` for indexed queues. The `Json` pairs —
`serializeHeapJson`/`deserializeHeapJson` and `serializePriorityQueueJson`/`deserializePriorityQueueJson` — retain the
inspectable plain-object projections.

```ts
import {
  deserializeHeap,
  deserializeHeapJson,
  maxBinaryHeap,
  numberOrder,
  serializeHeap,
  serializeHeapJson,
} from '@knotkit/heap'
import { uint32Codec } from '@knotkit/wire'

const heap = maxBinaryHeap(numberOrder, [3, 1, 2])
const binary = serializeHeap(heap, uint32Codec)
const restored = deserializeHeap(binary, numberOrder, { codec: uint32Codec })
restored.kind // 'binary-max' — the direction lives in the payload, not the order

const json = serializeHeapJson(heap)
// { schemaVersion: 1, kind: 'binary-max', nodes: [3, 1, 2] } — the exact internal layout
const restoredJson = deserializeHeapJson(JSON.parse(JSON.stringify(json)), numberOrder, {
  isElement: (value): value is number => typeof value === 'number',
})
```

Choose the binary pair when the storage or transport accepts bytes and compact canonical output matters. Choose the
`Json` pair when a human, JSON-only system, or schema-free inspection step must see the nodes or entries. Binary uses
the shared [`@knotkit/wire` envelope](../wire#binary-envelope) and can include its optional CRC-32 integrity section
through `{ integrity: true }`.

Serialization is **comparator-blind by contract**: functions cannot serialize an `Order`, so every restore call must
re-supply the base order used at construction. Both formats carry the layout `kind`, `arity` for k-ary kinds, and the
internal node or entry run in exact order. A max-kind payload restored with the plain base order still extracts
maximum-first. A different order is accepted when the stored run happens to satisfy it, and the restored structure then
follows that supplied order. Comparator identity is therefore the caller's metadata responsibility. This risk is harder
to audit in binary than in the JSON projection because the node run is not human-readable; persist an application-level
comparator identifier beside binary artifacts whenever more than one order can reach the restore site.

`deserializeHeap` and `deserializePriorityQueue` are separate functions, not overloads, because their comparators mean
different things: an `Order<A>` over elements versus an `Order<K>` over keys. Their `Json` counterparts keep the same
split. Every decoder validates the artifact, arity, family, values, duplicates where relevant, and the complete heap
invariant under the direction-adjusted supplied order before restoring exact internal order; it never reheapifies.

Binary heap nodes require one matching `ElementCodec<A>`; a priority queue requires matching key and value codecs. A
caller-supplied codec must be injective under the structure's equality relation. If distinct elements, keys, or values
encode to the same bytes, the round-trip contract does not hold. The shipped `@knotkit/wire` codecs satisfy that
contract for their documented domains.

JSON data decoded from a runtime transport should start as `unknown` and use guards before returning a narrower heap.
The same rule applies to priority-queue keys and values:

```ts
const decoded: unknown = JSON.parse(stored)
const restoredUnknown = deserializeHeapJson(decoded, numberOrder, {
  isElement: (value): value is number => typeof value === 'number',
})
```

The JSON projection survives `structuredClone` and `JSON.stringify` when the elements themselves do. JSON turns `NaN`
into `null`, `-0` into `0`, loses object identity, and rejects `bigint`; choose binary with appropriate codecs when
those transformations would violate the stored domain.

## Errors

Two error classes, both from [`@knotkit/errors`](https://www.npmjs.com/package/@knotkit/errors): `HeapInvalidInputError`
for misusing a live structure and `HeapParseError` for a rejected payload. Each carries `packageName: '@knotkit/heap'`,
a category `_tag`, and a `code` from its exact category union. `HeapErrorCode` combines both category unions.

```ts
import { HeapInvalidInputError, minBinaryHeap, numberOrder } from '@knotkit/heap'

const heap = minBinaryHeap(numberOrder)

try {
  heap.pop()
} catch (error) {
  if (error instanceof HeapInvalidInputError) {
    error.code // 'EMPTY'
  }
}
```

| Class                   | Code                                                | Thrown when                                               |
| ----------------------- | --------------------------------------------------- | --------------------------------------------------------- |
| `HeapInvalidInputError` | `EMPTY`                                             | `peek`/`pop`/`peekEntry`/`popEntry` on an empty structure |
| `HeapInvalidInputError` | `INVALID_ARITY`                                     | A factory `k` that is not a safe integer ≥ 2              |
| `HeapInvalidInputError` | `DUPLICATE_VALUE`                                   | Pushing an already-resident priority-queue value          |
| `HeapInvalidInputError` | `VALUE_NOT_FOUND`                                   | `keyOf`/`updateKey` on an absent value                    |
| `HeapInvalidInputError` | `FOREIGN_STRUCTURE`                                 | Serializing an object this package did not produce        |
| `HeapInvalidInputError` | `MISSING_ELEMENT_CODEC`                             | A binary serialize or deserialize call without a codec    |
| `HeapParseError`        | `INVALID_SHAPE`                                     | Payload is not an object, or a PQ entry is not a pair     |
| `HeapParseError`        | `UNSUPPORTED_SCHEMA_VERSION`                        | Payload does not use schema version 1                     |
| `HeapParseError`        | `UNKNOWN_KIND`                                      | A `kind` string outside the family being decoded          |
| `HeapParseError`        | `MISSING_NODES` / `MISSING_ENTRIES`                 | The data array is absent or not an array                  |
| `HeapParseError`        | `INVALID_ARITY`                                     | A serialized k-ary arity that is unsafe or below 2        |
| `HeapParseError`        | `INVALID_ELEMENT` / `INVALID_KEY` / `INVALID_VALUE` | A guard rejects a decoded element, key, or value          |
| `HeapParseError`        | `DUPLICATE_VALUE`                                   | A payload carries one priority-queue value twice          |
| `HeapParseError`        | `HEAP_INVARIANT_VIOLATION`                          | A parent-child pair fails the invariant walk              |

## Performance

### JSON serialization qualification (2026-09-01)

Against the immutable [pre-optimization baseline](../../docs/evaluations/serialization/baseline.json), positive deltas
mean faster and negative deltas mean slower. Each range covers every named JSON benchmark at N = 1,000 and N = 10,000
and averages two retained whole-package runs per engine.

| Runtime                                    | Serialize delta | Deserialize delta | Maximum RME |
| ------------------------------------------ | --------------- | ----------------- | ----------- |
| Bun 1.4.0 / JavaScriptCore `0f966e81`      | 0.0% to 7.3%    | 2.1% to 14.0%     | 0.61%       |
| Node.js 24.20.0 / V8 `13.6.233.17-node.53` | -1.4% to 9.7%   | -20.4% to 15.9%   | 1.27%       |

Priority-queue decoding avoids temporary pair and key arrays and approaches the target in the largest cases. Plain heaps
were already dominated by defensive copying and invariant validation; indexed copying is runtime-sensitive, so the
package does not meet 15% in every case.

These figures are historical. Re-run `bun --bun run --filter @knotkit/heap bench` on the target hardware before using
them for a runtime decision, with seeded `splitmix32` data. Timed bodies build their structure from scratch unless
noted, so push/drain rows include per-call dispatch on fresh instances. Milliseconds per operation set; speed varies by
machine.

The reference column is the [`heap-js`](https://www.npmjs.com/package/heap-js) npm package (v2.7.1), installed as a
devDependency, used as a real external baseline — a `Heap` built with a min comparator for the plain-heap rows, and a
`Heap` over `{ key, value }` entries compared by key for the priority-queue rows. `heap-js` has no k-ary heap and no
indexed decrease-key, so the k=4 rows have no `heap-js` counterpart, and the PQ update row uses `remove` + `push` as the
honest baseline for a generic heap library without a value-to-index overlay. The sort baseline is
`[...data].toSorted((a, b) => a - b)` plus an index walk — the "just sort it" answer that wins when you only ever need
everything in order once.

| Workload, N = 10,000                           | Closure kernels | heap-js reference | Sort baseline |
| ---------------------------------------------- | --------------- | ----------------- | ------------- |
| Construct (Floyd), binary                      | 0.039           | 0.131             | 1.533         |
| Construct (Floyd), k=4                         | 0.027           | —                 | —             |
| Construct-and-drain, binary                    | 0.931           | 0.717             | 1.499         |
| Construct-and-drain, k=4                       | 1.047           | —                 | —             |
| PQ construct-and-drain, binary                 | 2.005           | 1.134             | —             |
| PQ construct-and-drain, k=4                    | 2.171           | —                 | —             |
| PQ updateKey sweep (build + N updates), binary | 1.670           | 3,521.80          | —             |
| PQ updateKey sweep (build + N updates), k=4    | 1.626           | —                 | —             |

Reading the table honestly: `heap-js` still wins on these construction and construct-and-drain rows on some variants,
while this package is much faster than sort on both heap rows by a wide margin. Inlining the comparator (above) narrowed
the plain-heap construct-and-drain gap. Lazy indexing avoids positional map writes on construct-and-drain rows that do
not query by value. The PQ updateKey sweep remains the key indexed-operation result: `heap-js` has no indexed
decrease-key, so its baseline does an O(n) `remove` scan per update, while this package activates its index once and
then performs O(log n) updates. Plain-binary push/drain rows built on fresh instances still trail `heap-js` somewhat —
that residual gap is per-call dispatch (each fresh factory result mints new function identities, so a shared call site
goes megamorphic), not algorithmic work: the single-instance group above isolates it, and on those stable call sites the
closure heap sits within roughly a similar constant factor of `heap-js` while the factory-over-class architecture — this
repository's convention — stays intact.

## How it works

Every structure stores its nodes in one flat array. For a binary layout the children of node `i` live at `2i + 1` and
`2i + 2`; for a k-ary layout the j-th child lives at `k·i + j + 1`, and the parent of node `i` at
`Math.floor((i − 1) / k)`. Construction from an iterable copies it and runs Floyd's bottom-up heapify — sift down every
non-leaf from the last to the root — which is O(n) total because the shallow subtrees outnumber the deep ones.

Both sift directions use the **hole technique**. To sift a value up, the value is read once and held aside; each level
that would swap moves the parent down with a single array write, and one final write settles the value. Swap-based
movement costs three writes per level; the hole costs one per level plus the final write. Sift-down mirrors it: the
winning child is promoted into the vacated slot with one write per level. For the priority queues, whose overlay must
observe every move, each write also refreshes one `Map` entry — so the hole technique halves the overlay traffic a
swap-based implementation pays.

Each factory derives a direction once — min kinds fire on a positive `order`/`keyOrder` result, max kinds on a negative
result — and every sift comparison calls `order`/`keyOrder` directly against that fixed direction, inlined in the
kernel's loop body; no hot-path comparison pays a `reverseOrder` wrapper call, and none pays a `shouldSwap` predicate
wrapper either. An earlier version routed every comparison through such a wrapper (kept deliberately, on the theory that
`heap-js`'s reference pays an equal per-instance comparator cost); once measured directly against `heap-js` the
wrapper's extra JS call turned out to be a real, non-negligible cost on top of that — roughly 10–15% of a
construct-and-drain workload's wall-clock — so it was inlined away. The sift kernels themselves are specialized per
shape (binary and k-ary, plain and indexed) with the index arithmetic written lexically in each kernel; an earlier
single generic kernel parameterized by a driver object measured 3–4× slower against a class-based reference because the
per-instance driver closures made the shared kernel's call sites megamorphic — the same monomorphic-vs-megamorphic gap
that still applies against `heap-js`'s prototype-method dispatch, this package's current bench reference below.

Priority queues store `{ key, value }` entries in the same array layout, compared by key, plus a `Set<V>` for membership
and a lazily-created `Map<V, number>` overlay from value to live index for `keyOf` and `updateKey`. Bulk construction —
initial entries and deserialization alike — checks values with the set and Floyd-heapifies without an index map. The
first indexed lookup builds the map in O(n); afterwards, indexed operations retain O(1)-average lookups and updates. A
construct-and-drain workload never activates the map, so popping does not perform positional `Map.set` writes.

## Deferred work

- **`replaceRoot`/`pushPop` fused operations** for top-k workloads — add when a consumer needs them.
- **`drain()` convenience iterator** — destructive-iteration semantics need their own design pass.
- **Exported `lessThan`/`greaterThan`** order-derived predicates — internal and test-local for now.
- **Subpath exports** — only with bundle-size evidence that `sideEffects: false` tree-shaking is insufficient.
- **A changeset** — created when the package is first published, per this repository's after-publication rule.

## License

`@knotkit/heap` is available under the [MIT License](./LICENSE).

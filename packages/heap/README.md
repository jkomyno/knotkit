# `@knotkit/heap`

[![npm version](https://img.shields.io/npm/v/@knotkit/heap?style=flat-square&color=blue)](https://www.npmjs.com/package/@knotkit/heap)
[![bundle size](https://img.shields.io/bundlejs/size/@knotkit/heap?style=flat-square)](https://bundlejs.com/?q=@knotkit%2Fheap)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3D@knotkit%2Fheap&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=@knotkit%2Fheap)

`@knotkit/heap` provides binary and k-ary heaps, min and max, plus indexed priority queues with O(1) lookup and in-place
`updateKey`, all ordered by a comparator you supply. Use it under schedulers, Dijkstra-style algorithms, event loops,
top-k selection, and any workload that repeatedly takes the best remaining item.

Construction from an iterable is O(n) with Floyd's bottom-up heapify, `push` and `pop` are logarithmic, and every
structure serializes to a binary or JSON snapshot that restores exactly.

## Install

```bash
npm install @knotkit/heap
```

`@knotkit/heap` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { minBinaryHeap, numberOrder } from '@knotkit/heap'

const heap = minBinaryHeap(numberOrder, [30, 1, 50, 20])

heap.peek() // 1
;[heap.pop(), heap.pop(), heap.pop(), heap.pop()] // [1, 20, 30, 50]
heap.size // 0
```

An indexed priority queue tracks values by identity and orders them by key, so a key can change in place:

```ts
import { maxPriorityQueue, numberOrder } from '@knotkit/heap'

const pq = maxPriorityQueue(numberOrder, [
  [5, 'a'],
  [1, 'b'],
  [3, 'c'],
])

pq.peek() // 'a'
pq.updateKey(10, 'b') // 'b' climbs to the root
pq.peek() // 'b'
pq.keyOf('b') // 10
```

## Choose an implementation

| Situation                                              | Choose                                                   |
| ------------------------------------------------------ | -------------------------------------------------------- |
| You only push and pop elements                         | A heap: `minBinaryHeap` / `maxBinaryHeap`                |
| You change a resident element's priority               | A priority queue: `minPriorityQueue`, `maxPriorityQueue` |
| The same value may be resident more than once          | A heap; priority-queue values are unique                 |
| Pushes far outnumber pops                              | A k-ary layout (`minKHeap`, `minKPriorityQueue`)         |
| Pops are as frequent as pushes                         | The binary layout                                        |
| Elements are numbers or strings                        | `numberOrder` or `stringOrder`                           |
| Elements carry the sort key in a field                 | `mapInputOrder(order, (element) => element.field)`       |
| You already have a `(a, b) => number` comparator       | `makeOrder(compare)`                                     |
| You need the opposite direction of an existing `Order` | `reverseOrder(order)`                                    |

Four `*_KINDS` arrays list every `kind` the package ships (`BINARY_HEAP_KINDS`, `K_HEAP_KINDS`,
`BINARY_PRIORITY_QUEUE_KINDS`, `K_PRIORITY_QUEUE_KINDS`) and four matching `*_LAYOUTS` records map each kind to its
factory. The k-ary tables are separate because their factories take the arity first.

```ts
import { BINARY_PRIORITY_QUEUE_LAYOUTS, numberOrder } from '@knotkit/heap'

for (const [kind, create] of Object.entries(BINARY_PRIORITY_QUEUE_LAYOUTS)) {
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
| `push(value)`           | Inserts an element (heap)                             | O(log n)     | O(log_k n)   |
| `push(key, value)`      | Inserts an entry (priority queue)                     | O(log n)     | O(log_k n)   |
| `peekEntry()`           | Fresh `readonly [key, value]` tuple for the top entry | O(1)         | O(1)         |
| `popEntry()`            | Removes the extreme entry, returns a fresh tuple      | O(log n)     | O(k log_k n) |
| `updateKey(key, value)` | Replaces a resident value's key, sifts one direction  | O(log n)     | O(k log_k n) |
| `keyOf(value)`          | The key currently stored for `value`                  | O(1) average | O(1) average |
| `has(value)`            | Whether `value` is resident                           | O(1) average | O(1) average |

`peek`, `pop`, `peekEntry`, and `popEntry` throw `EMPTY` on an empty structure rather than returning `undefined`. Heap
elements may repeat; elements that compare equal have unspecified relative extraction order. Priority-queue values are
unique by `SameValueZero`: objects match by reference, `NaN` matches itself, and `0` matches `-0`. Pushing a resident
value throws `DUPLICATE_VALUE`; a value becomes pushable again once popped. Duplicate keys are fine. `keyOf` and
`updateKey` throw `VALUE_NOT_FOUND` for an absent value; a comparator-equal key in `updateKey` replaces the stored key
in O(1) with no movement.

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

## Save and restore

The unsuffixed pairs are canonical binary: `serializeHeap`/`deserializeHeap` and
`serializePriorityQueue`/`deserializePriorityQueue`. The `Json` pairs, `serializeHeapJson`/`deserializeHeapJson` and
`serializePriorityQueueJson`/`deserializePriorityQueueJson`, produce inspectable plain objects. Binary uses the
[`@knotkit/wire` envelope](https://github.com/jkomyno/knotkit/tree/main/packages/wire#binary-envelope) and accepts
`{ integrity: true }` for an optional CRC-32 section.

```ts
import { deserializeHeap, deserializeHeapJson, maxBinaryHeap, numberOrder } from '@knotkit/heap'
import { serializeHeap, serializeHeapJson } from '@knotkit/heap'
import { uint32Codec } from '@knotkit/wire'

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

Two classes from [`@knotkit/errors`](https://www.npmjs.com/package/@knotkit/errors): `HeapInvalidInputError` for
misusing a live structure and `HeapParseError` for a rejected payload. Each carries `packageName: '@knotkit/heap'`, a
category `_tag`, and a `code`; `HeapErrorCode` combines both category unions.

```ts
import { HeapInvalidInputError, minBinaryHeap, numberOrder } from '@knotkit/heap'

try {
  minBinaryHeap(numberOrder).pop()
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

These figures are historical; re-run `bun --bun run --filter @knotkit/heap bench` on the target hardware before using
them for a runtime decision. Milliseconds per operation set at N = 10,000 with seeded `splitmix32` data. The reference
is [`heap-js`](https://www.npmjs.com/package/heap-js) v2.7.1, which has no k-ary heap and no indexed decrease-key, so
its update row uses `remove` + `push`; the sort baseline is `[...data].toSorted((a, b) => a - b)` plus an index walk.

| Workload, N = 10,000                           | `@knotkit/heap` | heap-js reference | Sort baseline |
| ---------------------------------------------- | --------------- | ----------------- | ------------- |
| Construct (Floyd), binary                      | 0.039           | 0.131             | 1.533         |
| Construct-and-drain, binary                    | 0.931           | 0.717             | 1.499         |
| PQ construct-and-drain, binary                 | 2.005           | 1.134             | —             |
| PQ updateKey sweep (build + N updates), binary | 1.670           | 3,521.80          | —             |

`heap-js` wins the construct-and-drain rows; this package wins construction and beats sort by a wide margin. The
updateKey sweep is the indexed result: `heap-js` pays an O(n) `remove` scan per update while this package performs O(log
n) updates against its value-to-index map.

## How it works

Every structure stores its nodes in one flat array. For a binary layout the children of node `i` live at `2i + 1` and
`2i + 2`; for a k-ary layout the j-th child lives at `k·i + j + 1` and the parent of node `i` at
`Math.floor((i − 1) / k)`. Construction copies the iterable and runs Floyd's bottom-up heapify, which is O(n) total
because shallow subtrees outnumber deep ones. Both sift directions use the hole technique: the moving value is held
aside, each level costs one array write, and one final write settles it. Each factory derives its direction once and
calls the comparator directly inside sift kernels specialized per shape, so no hot-path comparison pays a wrapper call.

Priority queues store `{ key, value }` entries in the same array layout, compared by key, plus a `Set<V>` for membership
and a lazily-created `Map<V, number>` from value to live index. Bulk construction and deserialization check values with
the set and heapify without the map; the first `keyOf` or `updateKey` builds it in O(n), after which indexed operations
stay O(1) average and every sift write refreshes one map entry. A construct-and-drain workload never activates the map.

## License

`@knotkit/heap` is available under the [MIT License](./LICENSE).

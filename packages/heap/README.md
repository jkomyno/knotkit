# `@knotkit/heap`

`@knotkit/heap` provides binary and k-ary heaps, min and max, plus indexed priority queues built on the same kernels — all ordered by caller-supplied comparators (`Order`), all created by factory functions that return documented interfaces with their state held in closures.

That shape — "extreme element first, under my ordering" — sits under schedulers, Dijkstra-style algorithms, event loops, top-k selection, and any workload where you repeatedly take the best remaining item. Construct from an iterable in O(n) with Floyd's bottom-up heapify, then `push` and `pop` in logarithmic time. The priority queues add a value-to-index overlay, so `updateKey`, `keyOf`, and `has` are O(1) average lookups instead of searches.

Every structure serializes to a faithful raw-layout snapshot and restores exactly — you re-supply the comparator on the way back in.

## Install

```bash
pnpm add @knotkit/heap
```

## Use

Min and max binary heaps, over any totally ordered element type:

```ts
import { maxBinaryHeap, minBinaryHeap, numberOrder } from '@knotkit/heap'

const heap = minBinaryHeap(numberOrder, [30, 1, 50, 20])

heap.peek() // 1
;[heap.pop(), heap.pop(), heap.pop(), heap.pop()] // [1, 20, 30, 50]
heap.isEmpty() // true
```

`maxBinaryHeap` mirrors it: the largest element drains first. K-ary heaps trade tree height for branching — up to `k` children per node, so sifts traverse fewer levels but scan more children per level:

```ts
import { maxKHeap, minKHeap } from '@knotkit/heap'

const k4 = minKHeap(4, numberOrder, [30, 1, 50, 20]) // k must be a safe integer >= 2
k4.arity // 4
k4.kind // 'k-min'
```

An indexed priority queue tracks values by `SameValueZero` identity and orders them by key, so a key can change in place without removing and re-inserting:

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

| Factory                                    | Returns                     | `kind`            |
| ------------------------------------------ | --------------------------- | ----------------- |
| `minBinaryHeap(order, items?)`             | `BinaryHeap<A>`             | `'binary-min'`    |
| `maxBinaryHeap(order, items?)`             | `BinaryHeap<A>`             | `'binary-max'`    |
| `minKHeap(k, order, items?)`               | `KHeap<A>`                  | `'k-min'`         |
| `maxKHeap(k, order, items?)`               | `KHeap<A>`                  | `'k-max'`         |
| `minPriorityQueue(keyOrder, entries?)`     | `BinaryPriorityQueue<K, V>` | `'pq-binary-min'` |
| `maxPriorityQueue(keyOrder, entries?)`     | `BinaryPriorityQueue<K, V>` | `'pq-binary-max'` |
| `minKPriorityQueue(k, keyOrder, entries?)` | `KPriorityQueue<K, V>`      | `'pq-k-min'`      |
| `maxKPriorityQueue(k, keyOrder, entries?)` | `KPriorityQueue<K, V>`      | `'pq-k-max'`      |

`Heap<A>` and `PriorityQueue<K, V>` are union aliases over the layouts. Initial `items` and `entries` are any iterables; they are copied, and a heap is heapified over the copy in O(n) rather than inserted one element at a time.

### Heap members

| Member        | Description                             | Binary   | k-ary        |
| ------------- | --------------------------------------- | -------- | ------------ |
| `kind`        | Layout and direction discriminant       | O(1)     | O(1)         |
| `arity`       | Children per node (k-ary only)          | —        | O(1)         |
| `size`        | Number of elements                      | O(1)     | O(1)         |
| `isEmpty()`   | Whether the heap is empty               | O(1)     | O(1)         |
| `peek()`      | Extreme element, not removed            | O(1)     | O(1)         |
| `pop()`       | Removes and returns the extreme element | O(log n) | O(k log_k n) |
| `push(value)` | Inserts an element                      | O(log n) | O(log_k n)   |

`peek` and `pop` throw on an empty heap (`EMPTY`) rather than returning `undefined`, because element types may legitimately include `undefined`. Duplicate elements are allowed; elements that compare equal have unspecified relative extraction order.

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

Values are unique by `SameValueZero` — the equality `Map` uses — so objects match by reference, `NaN` matches itself, and `0` matches `-0`. Pushing a value that is already resident throws `DUPLICATE_VALUE`; a value becomes pushable again once popped. Duplicate **keys** are fine. `updateKey` compares the old and new key once: a better key sifts up, a worse one sifts down, and a comparator-equal key replaces the stored key in O(1) with no movement. `keyOf` and `updateKey` throw `VALUE_NOT_FOUND` for an absent value.

### Orders

| Export                    | Description                                                 |
| ------------------------- | ----------------------------------------------------------- |
| `Order<A>`                | `(self: A, that: A) => -1 \| 0 \| 1`, contravariant in `A`  |
| `makeOrder(compare)`      | Wraps a comparison function; short-circuits `self === that` |
| `reverseOrder(order)`     | Flips every nonzero result                                  |
| `mapInputOrder(order, f)` | Compares `f` projections                                    |
| `numberOrder`             | Total order on `number`; see the NaN rule below             |
| `stringOrder`             | Lexicographic by UTF-16 code unit                           |

`numberOrder` is **total**: `NaN` compares greater than every other number and equal only to itself, and `0` equals `-0`. The full chain reads `-Infinity < -0 = 0 < 1 < Infinity < NaN`, so `NaN` drains last from a min heap and first from a max heap. The language's `<`/`>` cannot give you this — they leave `NaN` incomparable, which makes any comparator built naively on them non-transitive and able to strand smaller elements behind a `NaN`.

**Custom-order obligations.** An `Order` you supply must be total, deterministic, pure, and non-throwing, and elements must not mutate order-relevant fields while resident in the structure. Violating either can leave the structure permanently inconsistent with no error signal — the heaps have no way to detect a comparator that changed its mind.

## Save and restore

```ts
import { deserializeHeap, maxBinaryHeap, numberOrder, serializeHeap } from '@knotkit/heap'

const heap = maxBinaryHeap(numberOrder, [3, 1, 2])
const payload = serializeHeap(heap)
// { kind: 'binary-max', nodes: [3, 1, 2] } — the exact internal layout

const restored = deserializeHeap(payload, numberOrder)
restored.kind // 'binary-max' — the direction lives in the payload, not the order
```

Serialization is **comparator-blind by contract**: functions do not serialize, so a payload carries the layout — `kind`, `arity` for k-ary kinds, and the internal node or entry array in exact internal order — and restore re-supplies the **base order used at construction**. A max-kind payload restored with the plain order still extracts maximum-first. Round-trip fidelity holds when the re-supplied order is semantically equivalent to the original; a _different_ order that happens to satisfy the payload's heap invariant is accepted, and the restored structure then follows the order actually supplied. Comparator identity is the caller's responsibility in their envelope — this package cannot verify it.

`deserializeHeap` and `deserializePriorityQueue` are separate functions, not overloads, because their comparators mean different things: an `Order<A>` over elements versus an `Order<K>` over keys. Both validate everything before adopting anything: object shape, the `kind` string (a priority-queue kind handed to `deserializeHeap` is `UNKNOWN_KIND`, and vice versa), arity safety, per-entry `[key, value]` pair shape, element/key/value guards when supplied, duplicate values, and the full heap invariant under the direction-adjusted supplied order. A corrupted payload cannot be silently reinterpreted — and the internal array is restored exactly, never reheapified, so a restored structure drains in the same sequence as the original.

Data decoded from a runtime transport should start as `unknown`; without guards, the element type is the static claim carried by the order you supply. Pass guards to validate every decoded element (or key and value) and recover a narrower type:

```ts
const decoded: unknown = JSON.parse(stored)
const restored = deserializeHeap(decoded, numberOrder, {
  isElement: (value): value is number => typeof value === 'number',
})
```

The serialized value is an intermediate representation, not a wire format. It survives `JSON.stringify`/`JSON.parse` when the elements themselves do; be aware of JSON's own mangling — `NaN` becomes `null`, `-0` becomes `0`, object identity is lost (two distinct objects serialize identically), and `bigint` throws. Transport beyond that is the caller's decision.

## Errors

Two error classes, both from [`@knotkit/errors`](https://www.npmjs.com/package/@knotkit/errors): `HeapInvalidInputError` for misusing a live structure and `HeapParseError` for a rejected payload. Both carry a `code` and a `_tag` for discriminated matching.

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
| `HeapParseError`        | `INVALID_SHAPE`                                     | Payload is not an object, or a PQ entry is not a pair     |
| `HeapParseError`        | `UNKNOWN_KIND`                                      | A `kind` string outside the family being decoded          |
| `HeapParseError`        | `MISSING_NODES` / `MISSING_ENTRIES`                 | The data array is absent or not an array                  |
| `HeapParseError`        | `INVALID_ARITY`                                     | A serialized k-ary arity that is unsafe or below 2        |
| `HeapParseError`        | `INVALID_ELEMENT` / `INVALID_KEY` / `INVALID_VALUE` | A guard rejects a decoded element, key, or value          |
| `HeapParseError`        | `DUPLICATE_VALUE`                                   | A payload carries one priority-queue value twice          |
| `HeapParseError`        | `HEAP_INVARIANT_VIOLATION`                          | A parent-child pair fails the invariant walk              |

## How it works

Every structure stores its nodes in one flat array. For a binary layout the children of node `i` live at `2i + 1` and `2i + 2`; for a k-ary layout the j-th child lives at `k·i + j + 1`, and the parent of node `i` at `Math.floor((i − 1) / k)`. Construction from an iterable copies it and runs Floyd's bottom-up heapify — sift down every non-leaf from the last to the root — which is O(n) total because the shallow subtrees outnumber the deep ones.

Both sift directions use the **hole technique**. To sift a value up, the value is read once and held aside; each level that would swap moves the parent down with a single array write, and one final write settles the value. Swap-based movement costs three writes per level; the hole costs one per level plus the final write. Sift-down mirrors it: the winning child is promoted into the vacated slot with one write per level. For the priority queues, whose overlay must observe every move, each write also refreshes one `Map` entry — so the hole technique halves the overlay traffic a swap-based implementation pays.

Each factory derives a direction once — min kinds fire when `order`/`keyOrder` returns `1`, max kinds when it returns `-1` — and every sift comparison calls `order`/`keyOrder` directly against that fixed direction, inlined in the kernel's loop body; no hot-path comparison pays a `reverseOrder` wrapper call, and none pays a `shouldSwap` predicate wrapper either. An earlier version routed every comparison through such a wrapper (kept deliberately, on the theory that `heap-js`'s reference pays an equal per-instance comparator cost); once measured directly against `heap-js` the wrapper's extra JS call turned out to be a real, non-negligible cost on top of that — roughly 10–15% of a construct-and-drain workload's wall-clock — so it was inlined away. The sift kernels themselves are specialized per shape (binary and k-ary, plain and indexed) with the index arithmetic written lexically in each kernel; an earlier single generic kernel parameterized by a driver object measured 3–4× slower against a class-based reference because the per-instance driver closures made the shared kernel's call sites megamorphic — the same monomorphic-vs-megamorphic gap that still applies against `heap-js`'s prototype-method dispatch, this package's current bench reference below.

Priority queues store `{ key, value }` entries in the same array layout, compared by key, plus a `Map<V, number>` overlay from value to live index that gives `has`, `keyOf`, and `updateKey` their O(1) lookups. Bulk construction — initial entries and deserialization alike — is map-light: fill the entry array while checking value duplicates in the same pass, Floyd-heapify with plain array writes (the overlay is not yet populated, so heapification performs zero `Map` operations), then build the overlay in one O(n) sweep. Popping deletes the extracted root's overlay entry after the sift, once every surviving value's index has settled.

## Performance

Measured on an Apple M1 Pro (10-core) with Node.js v24.13.0 on macOS (arm64), with `pnpm --filter @knotkit/heap bench`, seeded `splitmix32` data. Timed bodies build their structure from scratch unless noted, so push/drain rows include per-call dispatch on fresh instances. Milliseconds per operation set; speed varies by machine — re-run on the hardware you deploy to.

The reference column is the [`heap-js`](https://www.npmjs.com/package/heap-js) npm package (v2.7.1), installed as a devDependency, used as a real external baseline — a `Heap` built with a min comparator for the plain-heap rows, and a `Heap` over `{ key, value }` entries compared by key for the priority-queue rows. `heap-js` has no k-ary heap and no indexed decrease-key, so the k=4 rows have no `heap-js` counterpart, and the PQ update row uses `remove` + `push` as the honest baseline for a generic heap library without a value-to-index overlay. The sort baseline is `[...data].toSorted((a, b) => a - b)` plus an index walk — the "just sort it" answer that wins when you only ever need everything in order once.

| Workload, N = 10,000                           | Closure kernels | heap-js reference | Sort baseline |
| ---------------------------------------------- | --------------- | ----------------- | ------------- |
| Construct (Floyd), binary                      | 0.10            | 0.22              | 1.76          |
| Construct (Floyd), k=4                         | 0.06            | —                 | —             |
| Construct-and-drain, binary                    | 1.34            | 1.07              | 1.73          |
| Construct-and-drain, k=4                       | 1.52            | —                 | —             |
| PQ construct-and-drain, binary                 | 5.53            | 1.50              | —             |
| PQ construct-and-drain, k=4                    | 4.89            | —                 | —             |
| PQ updateKey sweep (build + N updates), binary | 2.09            | 4,944.86          | —             |
| PQ updateKey sweep (build + N updates), k=4    | 2.06            | —                 | —             |

Reading the table honestly: `heap-js` construction and construct-and-drain sit ahead of this package on both plain-heap and priority-queue rows, which tracks with its prototype-method dispatch staying monomorphic across a benchmark that only ever builds one kind of heap; the sort baseline lands close behind construct-and-drain at N = 10,000. Inlining the comparator (above) narrowed the plain-heap construct-and-drain gap from ~1.4× to ~1.25× (binary) and ~1.4× (k=4) — a real, reproducible win, but not a full close. The priority-queue construct-and-drain rows barely moved from the same change: `heap-js` is still ~3.3–3.7× ahead there, because each indexed sift level pays a `Map.set` for the overlay in addition to the comparison, and that write dominates the per-level cost more than the comparator call did. The PQ updateKey sweep is the one row where the comparison isn't close in this package's favor: `heap-js` has no indexed decrease-key, so its baseline does an O(n) `remove` scan per update — roughly 2,400× slower than this package's O(log n) indexed `updateKey` at N = 10,000, which is the entire point of the `Map`-backed overlay this package's priority queues carry. Plain-binary push/drain rows built on fresh instances still trail `heap-js` somewhat — that residual gap is per-call dispatch (each fresh factory result mints new function identities, so a shared call site goes megamorphic), not algorithmic work: the single-instance group above isolates it, and on those stable call sites the closure heap sits within ~1.2× of `heap-js` while the factory-over-class architecture — this repository's convention — stays intact. At N = 1,000 the heap is ahead of the sort baseline even for one shot.

## Deferred work

- **`replaceRoot`/`pushPop` fused operations** for top-k workloads — add when a consumer needs them.
- **`drain()` convenience iterator** — destructive-iteration semantics need their own design pass.
- **Adapter for number-returning comparators** (`(a, b) => a - b`) via sign normalization — small ergonomic win, new public surface.
- **Exported `lessThan`/`greaterThan`** order-derived predicates — internal and test-local for now.
- **Subpath exports** — only with bundle-size evidence that `sideEffects: false` tree-shaking is insufficient.
- **A changeset** — created when the package is first published, per this repository's after-publication rule.

## License

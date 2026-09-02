# `@knotkit/disjoint-set`

[![npm version](https://img.shields.io/npm/v/@knotkit/disjoint-set?style=flat-square&color=blue)](https://www.npmjs.com/package/@knotkit/disjoint-set)
[![bundle size](https://img.shields.io/bundlejs/size/@knotkit/disjoint-set?style=flat-square)](https://bundlejs.com/?q=@knotkit%2Fdisjoint-set)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3D@knotkit%2Fdisjoint-set&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=@knotkit%2Fdisjoint-set)

`@knotkit/disjoint-set` tracks which elements belong to the same set while connections arrive one at a time. Merging two
sets and asking whether two elements are connected both run in near constant time.

The structure is also known as union-find. It sits under Kruskal's minimum spanning tree, cycle detection in undirected
graphs, connected components, percolation models, image segmentation, and any equivalence relation that only ever grows
by merging.

The package ships three implementations of the same contract. `indexedDisjointSet` is the numeric-first path for a dense
`0..size - 1` range and stores only parent pointers and ranks in typed arrays. For arbitrary values, `objectDisjointSet`
stores one `{ parent, rank }` object per element, while `structOfArraysDisjointSet` keeps the generic element registry
but moves parents and ranks into typed arrays. All three use union by rank and path halving.

## Install

```bash
bun add @knotkit/disjoint-set
```

## Use

For dense integer IDs, pass the number of elements:

```ts
import { indexedDisjointSet } from '@knotkit/disjoint-set'

const components = indexedDisjointSet(4) // elements 0, 1, 2, 3

components.unite(0, 1)
components.unite(1, 2)

components.areConnected(0, 2) // true
components.areConnected(0, 3) // false
components.setCount // 2
```

Use a generic factory when identifiers are strings, objects, sparse numbers, or any other JavaScript values:

```ts
import { objectDisjointSet } from '@knotkit/disjoint-set'

const network = objectDisjointSet(['a', 'b', 'c', 'd'])

network.unite('a', 'b') // true, two sets became one
network.unite('b', 'c') // true
network.unite('a', 'c') // false, they were already connected

network.areConnected('a', 'c') // true
network.areConnected('a', 'd') // false

network.size // 4
network.setCount // 2
network.sets() // Map { 'a' => ['a', 'b', 'c'], 'd' => ['d'] }
```

Every element starts in its own singleton set. Generic factories accept an iterable and allow any new value through
`add`. `indexedDisjointSet(size)` creates `0..size - 1`; `append()` adds the next dense index and returns it.

`unite` returns `true` only when it merged two distinct sets, so counting successful merges is enough to run Kruskal's
algorithm or to detect a cycle.

Generic elements can be any value. They are compared the way `Map` keys are compared, with `SameValueZero`, so objects
match by reference, `NaN` matches itself, and `0` matches `-0`.

`find` returns the representative of a set, which is one of its members. Which member holds that role is an
implementation detail and can change after any `unite` call. Compare representatives for equality, and do not store one
as a stable identity.

## Choose an implementation

| Situation                                                                                 | Implementation              |
| ----------------------------------------------------------------------------------------- | --------------------------- |
| Elements are the dense range `0..size - 1`                                                | `indexedDisjointSet`        |
| Arbitrary or sparse identifiers at large scale                                            | `structOfArraysDisjointSet` |
| Arbitrary identifiers where debuggable node objects matter more than compact node storage | `objectDisjointSet`         |
| Elements may be appended in an order other than the next dense integer                    | Either generic factory      |

`indexedDisjointSet` allocates 5 bytes of typed-array storage per initial element: one `Int32Array` parent and one
`Uint8Array` rank. It has no per-element `Map` or element array. Calling `append` grows capacity geometrically, so an
incrementally grown instance can reserve up to twice its current size.

The generic struct-of-arrays layout uses the same 5 bytes of node storage per allocated slot, but also keeps a
`Map<T, number>` and `T[]` to translate arbitrary values into dense indices. The object layout keeps that same registry
and measured 48 bytes of node storage per element in a prior V8 run (arm64). At a million initial dense indices,
`indexedDisjointSet` uses 5 MB for its node buffers and has no per-element registry; the generic implementations pay
their registry cost in addition to node storage. The typed-array payload figure is exact on any runtime. The 48-byte
figure is a V8 measurement.

A `Uint8Array` is wide enough for ranks. Union by rank keeps the rank of a tree bounded by its height, which is at most
log2(n), so 255 covers every element count an `Int32Array` can index.

Speed varies by machine. The indexed implementation's main advantage is avoiding the generic registry; garbage
collection and cache behavior also affect the measured gap. Re-run `bun --bun run bench` on the hardware and runtime you
deploy to.

### Enumerate the layouts

`DISJOINT_SET_KINDS` lists every `kind` this package ships, and `GROWABLE_DISJOINT_SET_LAYOUTS` maps each growable kind
to its factory. Sweep them rather than naming factories one by one, so a layout added later is covered without an edit:

```ts
import { GROWABLE_DISJOINT_SET_LAYOUTS } from '@knotkit/disjoint-set'

for (const [kind, create] of Object.entries(GROWABLE_DISJOINT_SET_LAYOUTS)) {
  const set = create(['a', 'b', 'c'])
  console.log(kind, set.kind, set.size)
}
```

`indexedDisjointSet` is deliberately absent from that table. It is built from an element count rather than an iterable,
so it does not share the growable construction contract; `GROWABLE_DISJOINT_SET_KINDS` names the two kinds that do.

## API

`indexedDisjointSet(size)` returns `IndexedDisjointSet` over `0..size - 1`. `objectDisjointSet<T>(elements?)` and
`structOfArraysDisjointSet<T>(elements?)` return `GrowableDisjointSet<T>` for arbitrary values. All three extend the
common `DisjointSet<T>` read/merge contract.

| Member               | Description                                                     | Complexity                |
| -------------------- | --------------------------------------------------------------- | ------------------------- |
| `size`               | Number of elements across all sets                              | O(1)                      |
| `setCount`           | Number of disjoint sets                                         | O(1)                      |
| `has(element)`       | Whether the element belongs to the structure                    | O(1) average              |
| `unite(x, y)`        | Merges the two sets. Returns `true` when the sets were distinct | O(alpha(n)) amortized     |
| `areConnected(x, y)` | Whether both elements resolve to the same representative        | O(alpha(n)) amortized     |
| `find(element)`      | Returns the representative of the element's set                 | O(alpha(n)) amortized     |
| `elements()`         | Iterates every element in insertion order                       | O(1) per step, O(n) total |
| `sets()`             | Collects every set into a `Map` keyed by representative         | O(n \* alpha(n))          |

`n` is the number of elements, and `alpha` is the inverse Ackermann function, which stays below 5 for every input a
computer can hold. The amortized bounds behave like constants.

`GrowableDisjointSet<T>` adds `add(element): void`; `IndexedDisjointSet` instead adds `append(): number`, which returns
the newly registered dense index. Both are O(1) amortized.

`find`, `unite`, and `areConnected` throw when an element is absent. `sets` returns a copy that does not track later
mutations, and lists members in insertion order. `elements()` covers the elements present when the call was made, so
growing the structure inside the loop is safe and does not extend it.

All operations mutate in place. `find` and `areConnected` compress paths, so they write even though they read like
queries. Do not share one instance across threads.

## Save and restore

The unsuffixed pair is canonical binary: `serializeDisjointSet` returns a `Uint8Array`, and `deserializeDisjointSet`
validates and restores it. The `Json` pair — `serializeDisjointSetJson` and `deserializeDisjointSetJson` — produces and
accepts the inspectable plain-object projection.

```ts
import {
  deserializeDisjointSet,
  deserializeDisjointSetJson,
  objectDisjointSet,
  structOfArraysDisjointSet,
  serializeDisjointSet,
  serializeDisjointSetJson,
} from '@knotkit/disjoint-set'
import { stringCodec } from '@knotkit/wire'

const network = objectDisjointSet(['a', 'b', 'c', 'd'])
network.unite('a', 'b')

const binary = serializeDisjointSet(network, stringCodec)
const restored = deserializeDisjointSet(binary, { codec: stringCodec })
// restored.kind === 'object'

const json = serializeDisjointSetJson(network)
// { schemaVersion: 1, kind: 'object', elements: ['a', 'b', 'c', 'd'], labels: [0, 0, 1, 2] }
const restoredJson = deserializeDisjointSetJson(JSON.parse(JSON.stringify(json)))

// A factory override deliberately converts the storage layout.
const asTypedArrays = deserializeDisjointSet(binary, { codec: stringCodec, create: structOfArraysDisjointSet })
```

Choose the binary pair when the storage or transport accepts bytes and compact canonical output matters. Choose the
`Json` pair when a human, JSON-only system, or schema-free inspection step must read or edit the projection. Both
formats preserve the implementation kind unless a factory override is supplied.

Binary uses the shared [`@knotkit/wire` envelope](../wire#binary-envelope), right-sizes the label run, and can include
the optional CRC-32 integrity section through `{ integrity: true }`. Growable layouts require an `ElementCodec<T>` on
serialize and the matching codec on restore. The indexed layout needs no codec and synthesizes the dense numeric range
`0..size - 1`; restoring it through a growable factory uses those numbers as elements.

The JSON projection records `schemaVersion: 1`, its implementation as `kind`, and its partition as parallel `elements`
and `labels` arrays. Elements retain insertion order. Labels are opaque integers assigned from 0 in first-appearance
order, so equal labels mean the same set and nothing more. The projection survives `structuredClone` and
`JSON.stringify` when its elements do.

Data decoded from JSON should start as `unknown`. Pass an element type guard to validate every generic element and
recover a narrower union:

```ts
const decoded: unknown = JSON.parse(stored)
const restoredNumbers = deserializeDisjointSetJson(decoded, {
  isElement: (value): value is number => typeof value === 'number',
})
// GrowableDisjointSet<number> | IndexedDisjointSet
```

A caller-supplied binary codec must be injective under the set's equality relation: distinct elements must encode to
different byte strings. A non-injective codec voids the round-trip contract even if decoding succeeds. The shipped
`@knotkit/wire` codecs satisfy that contract for their documented domains. JSON can turn a `Date` into a string, cannot
encode `BigInt` without help, and cannot restore arbitrary prototypes; use binary with an appropriate codec when those
facts matter.

| Function                                      | Description                                    | Complexity                        |
| --------------------------------------------- | ---------------------------------------------- | --------------------------------- |
| `serializeDisjointSet(set, codec?, options?)` | Writes canonical binary partition bytes        | O(n \* alpha(n)) time, O(n) space |
| `deserializeDisjointSet(bytes, options?)`     | Validates binary and restores a live set       | O(n \* alpha(n))                  |
| `serializeDisjointSetJson(set)`               | Produces the plain-object partition projection | O(n \* alpha(n)) time, O(n) space |
| `deserializeDisjointSetJson(value, options?)` | Validates a projection and restores a live set | O(n \* alpha(n))                  |

A round trip preserves the implementation kind, `size`, `setCount`, element order, and connectivity. It does not
preserve which member is the representative, or the internal tree shape and ranks, because none of those are observable
through `DisjointSet`.

## Errors

`@knotkit/disjoint-set` throws two error classes, both from
[`@knotkit/errors`](https://www.npmjs.com/package/@knotkit/errors): `DisjointSetInvalidInputError` for a caller misusing
the live API and `DisjointSetParseError` for either deserializer rejecting a malformed payload. Each carries
`packageName: '@knotkit/disjoint-set'`, a category `_tag`, and a `code` from its exact category union
(`DisjointSetInvalidInputErrorCode` or `DisjointSetParseErrorCode`). `DisjointSetErrorCode` is their combined union.

Omitting the element codec is a caller-contract violation rather than a decode failure, in both directions:
`serializeDisjointSet` and `deserializeDisjointSet` throw `DisjointSetInvalidInputError` with `MISSING_ELEMENT_CODEC`
when a growable layout is serialized or a growable artifact is restored without one.

```ts
import {
  DisjointSetInvalidInputError,
  DisjointSetParseError,
  deserializeDisjointSetJson,
  objectDisjointSet,
} from '@knotkit/disjoint-set'

const network = objectDisjointSet(['a'])

try {
  network.find('missing')
} catch (error) {
  if (error instanceof DisjointSetInvalidInputError) {
    error.code // 'ELEMENT_NOT_FOUND'
  }
}

try {
  deserializeDisjointSetJson({ schemaVersion: 1, kind: 'unknown' })
} catch (error) {
  if (error instanceof DisjointSetParseError) {
    error.code // 'UNKNOWN_KIND'
  }
}
```

## Performance

### JSON serialization qualification (2026-09-01)

Against the immutable [pre-optimization baseline](../../docs/evaluations/serialization/baseline.json), positive deltas
mean faster and negative deltas mean slower. Each range covers every named JSON benchmark at N = 1,000 and N = 10,000
and averages two retained whole-package runs per engine.

| Runtime                                    | Serialize delta | Deserialize delta | Maximum RME |
| ------------------------------------------ | --------------- | ----------------- | ----------- |
| Bun 1.4.0 / JavaScriptCore `0f966e81`      | -83.5% to -6.9% | -12.3% to -0.1%   | 0.70%       |
| Node.js 24.20.0 / V8 `13.6.233.17-node.53` | -23.3% to 1.9%  | -14.2% to 3.8%    | 1.20%       |

No JSON optimization was retained. Fusing element validation with partition restoration slowed both growable layouts in
JavaScriptCore, so the original implementation was restored; the measured post-binary module graph does not meet the 15%
target and these figures make that shortfall explicit.

These figures are historical. Re-run `bun --bun run --filter @knotkit/disjoint-set bench` on the target hardware before
using them for a runtime decision.

Every timed body rebuilds its structure from scratch, so each row includes construction, and the lookup rows include
their merges too. Each number is the cost of a whole workload, not of one operation. The table reports the fastest
sample of each benchmark at 100,000 elements, in milliseconds, which is the sample least disturbed by garbage
collection.

The two merge shapes matter, because union by rank decides how tall a tree is allowed to get. Uniting ascending pairs
leaves a star of depth 1, since every merge after the first attaches a fresh singleton under the one tall root. Merging
in doubling strides always pairs trees of equal rank, the only case that adds a level, and leaves a depth of 16 at
100,000 elements. The lookup rows use that second shape, so they measure path halving doing real work instead of one-hop
lookups.

| Workload over 100,000 elements           | `indexedDisjointSet` | `objectDisjointSet` | `structOfArraysDisjointSet` | Naive `Map<T, Set<T>>` |
| ---------------------------------------- | -------------------- | ------------------- | --------------------------- | ---------------------- |
| Construct                                | 0.05                 | 6.90                | 5.77                        | 10.47                  |
| Unite ascending pairs                    | 0.95                 | 11.70               | 10.35                       | 19.52                  |
| Unite scattered pairs                    | 3.68                 | 21.75               | 15.53                       | 55.98                  |
| Find every element after balanced merges | 1.62                 | 16.76               | 14.92                       | 61.10                  |
| Check connectivity after balanced merges | 1.75                 | 18.59               | 17.12                       | 60.87                  |
| Group 10,000 sets with `sets`            | 1.77                 | 13.04               | 11.75                       | 18.19                  |

On fastest samples, removing the generic registry makes `indexedDisjointSet` between roughly 4.2x and 138x faster than
the best generic implementation at 100,000 elements. Construction shows the largest gap because it initializes two typed
arrays without inserting 100,000 `Map` entries. Workloads that rebuild, merge, and inspect the structure still run 4.2x
to 9.8x faster.

At 1,000 elements, `indexedDisjointSet` still stays in the tens of times range versus generic layouts. The generic
object and SoA layouts remain close enough at that size that identifier requirements and debuggability should decide
between them.

## How it works

Each set is a tree of parent pointers, and the root of the tree is the representative. Left alone, that tree degenerates
into a linked list and every lookup walks it. Two optimizations keep it flat.

Union by rank decides which root survives a merge. Rank is an upper bound on the height of a tree. The shorter tree
hangs under the taller one, so the merged tree only gains a level when two trees of equal rank meet. That alone bounds
height at log2(n).

Path halving flattens the tree during lookups. Walking from an element to its root, it repoints each node it visits to
that node's grandparent and then continues from the grandparent, so one walk halves the length of the path. Full path
compression flattens more per pass, but it needs either recursion or a second walk back down to rewrite the nodes it
passed. Halving reaches the same asymptotic bound in a single loop with no extra memory.

Together they give the O(alpha(n)) amortized bound listed in the API table above.

## References

- [Disjoint Set Union](https://cp-algorithms.com/data_structures/disjoint_set_union.html), the classic dense-integer
  presentation using a parent array, path compression, and union by rank or size.
- [Worst-case Analysis of Set Union Algorithms](https://dl.acm.org/doi/10.1145/62.2160), the 1984 paper by Tarjan and
  van Leeuwen that analyzes path splitting and halving alongside union by rank and size.
- [Efficiency of a Good But Not Linear Set Union Algorithm](https://dl.acm.org/doi/10.1145/321879.321884), the 1975
  paper by Tarjan that first proved the inverse Ackermann bound.

## License

`@knotkit/disjoint-set` is available under the [MIT License](./LICENSE).

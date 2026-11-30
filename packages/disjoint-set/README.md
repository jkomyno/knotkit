# `knotkit/disjoint-set`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/disjoint-set&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fdisjoint-set)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/disjoint-set/)

`knotkit/disjoint-set` tracks which elements belong to the same set while connections arrive one at a time. Merging two
sets and asking whether two elements are connected both run in near constant time.

The structure is also known as union-find. It sits under Kruskal's minimum spanning tree, cycle detection in undirected
graphs, connected components, percolation models, image segmentation, and any equivalence relation that only ever grows
by merging.

## Install

```bash
npm install knotkit
```

`knotkit/disjoint-set` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

For dense integer IDs, pass the number of elements:

```ts
import { indexedDisjointSet } from 'knotkit/disjoint-set'

const components = indexedDisjointSet(4) // elements 0, 1, 2, 3

components.unite(0, 1)
components.unite(1, 2)

components.areConnected(0, 2) // true
components.areConnected(0, 3) // false
components.setCount // 2
```

Use a generic factory when identifiers are strings, objects, sparse numbers, or any other JavaScript values:

```ts
import { objectDisjointSet } from 'knotkit/disjoint-set'

const network = objectDisjointSet(['a', 'b', 'c', 'd'])

network.unite('a', 'b') // true, two sets became one
network.unite('b', 'c') // true
network.unite('a', 'c') // false, they were already connected

network.areConnected('a', 'd') // false
network.sets() // Map { 'a' => ['a', 'b', 'c'], 'd' => ['d'] }
```

Every element starts in its own singleton set. `unite` returns `true` only when it merged two distinct sets, so counting
successful merges is enough to run Kruskal's algorithm or to detect a cycle.

### Demo

Compare successful unions with repeats to see when extra edges add no connectivity.

Run `bun run demo:disjoint-set` from the repository root to add edges to an eight-node network.

![Across ten edges, seven successful unions reduce eight components to one and three edges close cycles.](./figures/connectivity.png)

This fixed edge sequence starts with eight singleton sets. All three layouts finish in one component. They differ in how
they store the elements, so pick the indexed layout if the IDs are dense and fixed.
[Layout guide](#choose-an-implementation)

## Choose an implementation

| Situation                                                                                 | Choose                      |
| ----------------------------------------------------------------------------------------- | --------------------------- |
| Elements are the dense range `0..size - 1`                                                | `indexedDisjointSet`        |
| Arbitrary or sparse identifiers at large scale                                            | `structOfArraysDisjointSet` |
| Arbitrary identifiers where debuggable node objects matter more than compact node storage | `objectDisjointSet`         |
| Elements may be appended in an order other than the next dense integer                    | Either generic factory      |

`indexedDisjointSet` allocates 5 bytes of typed-array storage per initial element, one `Int32Array` parent and one
`Uint8Array` rank, and no per-element `Map` or element array; at a million initial indices that is 5 MB. `append` grows
capacity geometrically, so an incrementally grown instance can reserve up to twice its current size.
`structOfArraysDisjointSet` uses the same 5 bytes of node storage per allocated slot plus a `Map<T, number>` and `T[]`
that translate arbitrary values into dense indices. `objectDisjointSet` keeps that same registry and one
`{ parent, rank }` object per element.

`DISJOINT_SET_KINDS` lists every `kind` this package ships, and `__GROWABLE_DISJOINT_SET_LAYOUTS` maps each kind in
`GROWABLE_DISJOINT_SET_KINDS` to its factory, so a sweep covers a layout added later without an edit.
`indexedDisjointSet` is absent from that table because it is built from an element count, not an iterable:

```ts
import { __GROWABLE_DISJOINT_SET_LAYOUTS } from 'knotkit/disjoint-set'

for (const [kind, create] of Object.entries(__GROWABLE_DISJOINT_SET_LAYOUTS)) {
  console.log(kind, create(['a', 'b', 'c']).size)
}
```

## API

`indexedDisjointSet(size)` returns `IndexedDisjointSet` over `0..size - 1`. `objectDisjointSet<T>(elements?)` and
`structOfArraysDisjointSet<T>(elements?)` return `GrowableDisjointSet<T>` for arbitrary values. All three extend the
common `DisjointSet<T>` read/merge contract.

| Member               | Description                                                     | Complexity                |
| -------------------- | --------------------------------------------------------------- | ------------------------- |
| `kind`               | `'indexed'`, `'object'`, or `'struct-of-arrays'`                | O(1)                      |
| `size`               | Number of elements across all sets                              | O(1)                      |
| `setCount`           | Number of disjoint sets                                         | O(1)                      |
| `has(element)`       | Whether the element belongs to the structure                    | O(1) average              |
| `unite(x, y)`        | Merges the two sets. Returns `true` when the sets were distinct | O(alpha(n)) amortized     |
| `areConnected(x, y)` | Whether both elements resolve to the same representative        | O(alpha(n)) amortized     |
| `find(element)`      | Returns the representative of the element's set                 | O(alpha(n)) amortized     |
| `elements()`         | Iterates every element in insertion order                       | O(1) per step, O(n) total |
| `sets()`             | Collects every set into a `Map` keyed by representative         | O(n \* alpha(n))          |

`n` is the number of elements, and `alpha` is the inverse Ackermann function, which stays below 5 for every input a
computer can hold. `GrowableDisjointSet<T>` adds `add(element): void`; `IndexedDisjointSet` instead adds
`append(): number`, which returns the newly registered dense index. Both are O(1) amortized.

Generic elements compare the way `Map` keys do, with `SameValueZero`: objects match by reference, `NaN` matches itself,
and `0` matches `-0`. `find`, `unite`, and `areConnected` throw when an element is absent. `find` returns one member of
the set as its representative; which member holds that role can change after any `unite`, so compare representatives for
equality and do not store one as a stable identity. `sets` returns a copy that does not track later mutations, and lists
members in insertion order. `elements()` covers the elements present when the call was made, so growing the structure
inside the loop is safe. All operations mutate in place, including `find` and `areConnected`, which compress paths; do
not share one instance across threads.

## Save and restore

Serialization lives in the `knotkit/disjoint-set/wire` subpath, which parses untrusted JSON with zod/mini; the main
entrypoint does not load it. The unsuffixed pair is canonical binary: `serializeDisjointSet` returns a `Uint8Array` in
the [`knotkit/wire` envelope](https://github.com/jkomyno/knotkit/tree/main/packages/wire#binary-envelope), and
`deserializeDisjointSet` validates and restores it. The `Json` pair, `serializeDisjointSetJson` and
`deserializeDisjointSetJson`, produces and accepts an inspectable `{ schemaVersion: 1, kind, elements, labels }`
projection, where equal labels mean the same set and nothing more. Both pairs restore the recorded `kind` unless a
factory override is supplied, and run in O(n \* alpha(n)) time and O(n) space.

```ts
import { objectDisjointSet, structOfArraysDisjointSet } from 'knotkit/disjoint-set'
import {
  deserializeDisjointSet,
  deserializeDisjointSetJson,
  serializeDisjointSet,
  serializeDisjointSetJson,
} from 'knotkit/disjoint-set/wire'
import { stringCodec } from 'knotkit/wire'

const network = objectDisjointSet(['a', 'b', 'c', 'd'])
network.unite('a', 'b')

const binary = serializeDisjointSet(network, stringCodec, { integrity: true })
const restored = deserializeDisjointSet(binary, { codec: stringCodec })
// restored.kind === 'object'

const json = serializeDisjointSetJson(network)
// { schemaVersion: 1, kind: 'object', elements: ['a', 'b', 'c', 'd'], labels: [0, 0, 1, 2] }
const decoded: unknown = JSON.parse(JSON.stringify(json))
const restoredJson = deserializeDisjointSetJson(decoded, {
  isElement: (value): value is string => typeof value === 'string',
})

// A factory override converts the storage layout.
const asTypedArrays = deserializeDisjointSet(binary, { codec: stringCodec, create: structOfArraysDisjointSet })
```

Growable layouts require an `ElementCodec<T>` on serialize and the matching codec on restore; the indexed layout needs
none, and restoring it through a growable factory uses the dense numbers as elements. The codec must be injective under
the set's equality relation: distinct elements that encode to the same bytes void the round-trip contract. Pass
`{ integrity: true }` to append a CRC-32 section. Treat decoded JSON as `unknown` and pass `isElement` to validate every
generic element; JSON turns a `Date` into a string, cannot encode `BigInt`, and cannot restore arbitrary prototypes, so
use binary with a suitable codec when those facts matter. A round trip preserves `kind`, `size`, `setCount`, element
order, and connectivity, but not which member is the representative or the internal tree shape.

## Errors

`knotkit/disjoint-set` throws `DisjointSetInvalidInputError` for a caller misusing the live API and
`DisjointSetParseError` for a deserializer rejecting a malformed payload, both from
[`knotkit/errors`](https://www.npmjs.com/package/knotkit) with `moduleName: 'knotkit/disjoint-set'` and a `code` from
`DISJOINT_SET_INVALID_INPUT_ERROR_CODES` or `DISJOINT_SET_PARSE_ERROR_CODES`.

```ts
import { objectDisjointSet } from 'knotkit/disjoint-set'
import { isInvalidInputError } from 'knotkit/errors'

try {
  objectDisjointSet(['a']).find('missing')
} catch (error) {
  if (isInvalidInputError(error) && error.moduleName === 'knotkit/disjoint-set') {
    error.code // 'ELEMENT_NOT_FOUND'
  }
}
```

| Class                          | Code                                                                                                                                                                                                                      | Thrown when                                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `DisjointSetInvalidInputError` | `ELEMENT_NOT_FOUND`                                                                                                                                                                                                       | `find`, `unite`, or `areConnected` names an absent element                                               |
| `DisjointSetInvalidInputError` | `ELEMENT_ALREADY_REGISTERED`                                                                                                                                                                                              | `add` receives an element that is already present                                                        |
| `DisjointSetInvalidInputError` | `SIZE_OUT_OF_RANGE`                                                                                                                                                                                                       | `indexedDisjointSet(size)` receives a size outside its safe-integer range                                |
| `DisjointSetInvalidInputError` | `MAX_SIZE_EXCEEDED`                                                                                                                                                                                                       | `append` would grow past the maximum capacity                                                            |
| `DisjointSetInvalidInputError` | `MISSING_ELEMENT_CODEC`                                                                                                                                                                                                   | A growable layout is serialized or restored from binary without a codec                                  |
| `DisjointSetInvalidInputError` | `INVALID_CODEC_RESULT` / `NON_INJECTIVE_CODEC`                                                                                                                                                                            | The codec returns non-bytes, or two distinct elements encode identically                                 |
| `DisjointSetInvalidInputError` | `SERIALIZATION_LIMIT_EXCEEDED`                                                                                                                                                                                            | The element count exceeds `DISJOINT_SET_MAX_DECODE_ELEMENTS`, or the envelope cannot hold a codec output |
| `DisjointSetParseError`        | `INVALID_SHAPE` / `WRONG_FORMAT`                                                                                                                                                                                          | Payload is not an object or `Uint8Array`, or was passed to the other decoder                             |
| `DisjointSetParseError`        | `UNSUPPORTED_SCHEMA_VERSION` / `UNKNOWN_KIND`                                                                                                                                                                             | Not schema version 1, or a `kind` or binary kind tag outside `DISJOINT_SET_KINDS`                        |
| `DisjointSetParseError`        | `MISSING_ELEMENTS` / `INVALID_LABELS` / `ELEMENTS_LABELS_LENGTH_MISMATCH`                                                                                                                                                 | `elements` is absent, `labels` is not a canonical numeric run, or their lengths differ                   |
| `DisjointSetParseError`        | `INVALID_INDEXED_ELEMENT`                                                                                                                                                                                                 | An `indexed` projection's elements are not the dense range `0..size - 1`                                 |
| `DisjointSetParseError`        | `INVALID_ELEMENT`                                                                                                                                                                                                         | The `isElement` guard rejects a decoded element                                                          |
| `DisjointSetParseError`        | `DUPLICATE_ELEMENT`                                                                                                                                                                                                       | A decoded element occurs more than once                                                                  |
| `DisjointSetParseError`        | `INVALID_PACKAGE_HEADER`                                                                                                                                                                                                  | Binary counts, label width, or reserved bytes are not canonical                                          |
| `DisjointSetParseError`        | `INVALID_CODEC_RESULT` / `DECODE_BUDGET_EXCEEDED`                                                                                                                                                                         | The codec rejects stored bytes, or the element count exceeds `DISJOINT_SET_MAX_DECODE_ELEMENTS`          |
| `DisjointSetParseError`        | `INVALID_MAGIC` / `UNSUPPORTED_ENVELOPE_VERSION` / `UNSUPPORTED_PAYLOAD_VERSION` / `INVALID_SECTION_GEOMETRY` / `NONZERO_PADDING` / `MISALIGNED_SECTION` / `TRUNCATED_PAYLOAD` / `UNSTABLE_BUFFER` / `INTEGRITY_MISMATCH` | The `knotkit/wire` envelope rejects the bytes                                                            |

## Performance

These figures are historical; re-run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts`
from `packages/disjoint-set` on the target hardware before using them for a runtime decision. Every timed body rebuilds
its structure from scratch, so each row includes construction, and the lookup rows include their merges. Each number is
the fastest sample of a whole workload at 100,000 elements, in milliseconds. The lookup rows merge in doubling strides,
which pairs trees of equal rank and leaves a depth of 16, so they measure path halving doing real work rather than
one-hop lookups.

| Workload over 100,000 elements           | `indexedDisjointSet` | `objectDisjointSet` | `structOfArraysDisjointSet` | Naive `Map<T, Set<T>>` |
| ---------------------------------------- | -------------------- | ------------------- | --------------------------- | ---------------------- |
| Construct                                | 0.05                 | 6.90                | 5.77                        | 10.47                  |
| Unite ascending pairs                    | 0.95                 | 11.70               | 10.35                       | 19.52                  |
| Unite scattered pairs                    | 3.68                 | 21.75               | 15.53                       | 55.98                  |
| Find every element after balanced merges | 1.62                 | 16.76               | 14.92                       | 61.10                  |
| Check connectivity after balanced merges | 1.75                 | 18.59               | 17.12                       | 60.87                  |
| Group 10,000 sets with `sets`            | 1.77                 | 13.04               | 11.75                       | 18.19                  |

Removing the generic registry makes `indexedDisjointSet` between roughly 4.2x and 138x faster than the best generic
implementation; construction shows the largest gap because it initializes two typed arrays without inserting 100,000
`Map` entries, and workloads that rebuild, merge, and inspect still run 4.2x to 9.8x faster. The object and
struct-of-arrays layouts stay close enough that identifier requirements and debuggability should decide between them.

## How it works

Each set is a tree of parent pointers, and the root of the tree is the representative. Left alone, that tree degenerates
into a linked list and every lookup walks it. Two optimizations keep it flat.

Union by rank decides which root survives a merge. Rank is an upper bound on the height of a tree. The shorter tree
hangs under the taller one, so the merged tree only gains a level when two trees of equal rank meet, which bounds height
at log2(n) and lets a `Uint8Array` hold every rank an `Int32Array` can index.

Path halving flattens the tree during lookups. Walking from an element to its root, it repoints each node it visits to
that node's grandparent and then continues from the grandparent, so one walk halves the length of the path in a single
loop with no extra memory. Together they give the O(alpha(n)) amortized bound listed in the API table.

## References

- [Disjoint Set Union](https://cp-algorithms.com/data_structures/disjoint_set_union.html), the classic dense-integer
  presentation using a parent array, path compression, and union by rank or size.
- [Worst-case Analysis of Set Union Algorithms](https://dl.acm.org/doi/10.1145/62.2160), the 1984 paper by Tarjan and
  van Leeuwen that analyzes path splitting and halving alongside union by rank and size.
- [Efficiency of a Good But Not Linear Set Union Algorithm](https://dl.acm.org/doi/10.1145/321879.321884), the 1975
  paper by Tarjan that first proved the inverse Ackermann bound.

## License

`knotkit/disjoint-set` is available under the [MIT License](../LICENSE).

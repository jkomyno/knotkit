# `@knotkit/disjoint-set`

`@knotkit/disjoint-set` tracks which elements belong to the same set while connections arrive one at a time. Merging two sets and asking whether two elements are connected both run in near constant time.

The structure is also known as union-find. It sits under Kruskal's minimum spanning tree, cycle detection in undirected graphs, connected components, percolation models, image segmentation, and any equivalence relation that only ever grows by merging.

The package ships two implementations of the same `DisjointSet<T>` contract. `disjointSet` stores one `{ parent, rank }` object per element. `disjointSetSoA` stores parent pointers and ranks in typed arrays. Both use union by rank and path halving. `serialize` and `deserialize` move a partition between the two layouts, or in and out of storage.

## Install

```bash
pnpm add @knotkit/disjoint-set
```

## Use

```ts
import { disjointSet } from '@knotkit/disjoint-set'

const network = disjointSet(['a', 'b', 'c', 'd'])

network.unite('a', 'b') // true, two sets became one
network.unite('b', 'c') // true
network.unite('a', 'c') // false, they were already connected

network.areConnected('a', 'c') // true
network.areConnected('a', 'd') // false

network.size // 4
network.setCount // 2
network.getSets() // Map { 'a' => ['a', 'b', 'c'], 'd' => ['d'] }
```

Every element starts in its own singleton set. Pass an iterable to the factory, or call `add` as elements appear.

`unite` returns `true` only when it merged two distinct sets, so counting successful merges is enough to run Kruskal's algorithm or to detect a cycle.

Elements can be any value. They are compared the way `Map` keys are compared, with `SameValueZero`, so objects match by reference, `NaN` matches itself, and `0` matches `-0`.

`find` returns the representative of a set, which is one of its members. Which member holds that role is an implementation detail and can change after any `unite` call. Compare representatives for equality, and do not store one as a stable identity.

## Choose an implementation

Both factories return the same interface, so switching between them is a one-word change.

| Situation                                                                                           | Implementation   |
| --------------------------------------------------------------------------------------------------- | ---------------- |
| Up to a few thousand elements, where the layouts measure within 6% of each other                    | `disjointSet`    |
| Tens of thousands of elements or more                                                               | `disjointSetSoA` |
| Memory budget is the binding constraint, such as a browser tab, a mobile device, or an edge runtime | `disjointSetSoA` |
| Merge-heavy work over scattered pairs                                                               | `disjointSetSoA` |
| Debugging, where stepping through `{ parent, rank }` objects beats reading two typed arrays         | `disjointSet`    |

Node storage in the object layout measures 48 bytes per element on Node.js 24 (arm64), counting the object header, the hidden-class pointer, alignment, and the pointer held in the backing array. The typed arrays cost exactly 5 bytes per element, one `Int32Array` entry for the parent and one `Uint8Array` entry for the rank. At a million elements that is 5 MB against 48 MB. Both layouts also keep a `Map` and an array for the element-to-index mapping, at identical cost. The 5 bytes are exact on any runtime. The 48 is a V8 measurement.

A `Uint8Array` is wide enough for ranks. Union by rank keeps the rank of a tree bounded by its height, which is at most log2(n), so 255 covers every element count an `Int32Array` can index.

Speed is the part that varies by machine, and most of the gap below is garbage collection rather than cache behavior. Re-run `pnpm bench` on the hardware and runtime you deploy to.

## Performance

Measured on an Apple M1 Pro with 32 GB of memory, running Node.js 24.13.0 on macOS (arm64), with `pnpm --filter @knotkit/disjoint-set bench`.

Every timed body rebuilds its structure from scratch, so each row includes construction, and the rows below the union rows include those unions too. Each number is the cost of a whole workload, not of one operation. The table reports the fastest sample of each benchmark at 100,000 elements, in milliseconds, which is the sample least disturbed by garbage collection.

| Workload over 100,000 elements    | `disjointSet` | `disjointSetSoA` | Naive `Map<T, Set<T>>` |
| --------------------------------- | ------------- | ---------------- | ---------------------- |
| Construct                         | 7.37          | 6.51             | 7.21                   |
| Unite along a chain               | 12.03         | 11.15            | 19.48                  |
| Unite scattered pairs             | 20.91         | 18.01            | 55.44                  |
| Find every element after a chain  | 16.16         | 14.96            | 23.81                  |
| Check connectivity across a chain | 18.86         | 17.46            | 26.45                  |
| Group 10,000 sets with `getSets`  | 14.24         | 14.29            | 21.96                  |

On fastest samples the typed arrays lead by 8% to 16% on five of the six workloads and tie on `getSets`. On mean times the gap widens to between 1.13x and 1.63x, and most of that extra distance is collection work the object layout pays for allocating 100,000 nodes. The mean is also the noisier statistic. The `disjointSet` construction mean landed at 12.4 ms with a relative margin of error of 21%, against a fastest sample of 7.37 ms.

At 1,000 elements the two layouts land within 6% of each other on fastest samples, and construction is a tie.

The naive baseline constructs about as fast as either layout, since it only fills a `Map` with singleton `Set`s. At 1,000 elements its `areConnected` matched the object layout too, because one lookup and a reference comparison beat walking a tree. Merging is where it loses. On scattered unions at 100,000 elements it runs 3.08x behind `disjointSetSoA`.

Construction is dominated by the `Map` that both layouts share for the element-to-index mapping. That `Map` also caps what any change of layout can save on the other operations.

## API

`disjointSet<T>(elements?)` and `disjointSetSoA<T>(elements?)` both return a `DisjointSet<T>`.

| Member               | Description                                                                  | Complexity                |
| -------------------- | ---------------------------------------------------------------------------- | ------------------------- |
| `size`               | Number of elements across all sets                                           | O(1)                      |
| `setCount`           | Number of disjoint sets                                                      | O(1)                      |
| `has(element)`       | Whether the element belongs to the structure                                 | O(1) average              |
| `add(element)`       | Adds the element as its own singleton set. Throws when it is already present | O(1) amortized            |
| `unite(x, y)`        | Merges the two sets. Returns `true` when the sets were distinct              | O(alpha(n)) amortized     |
| `areConnected(x, y)` | Whether both elements resolve to the same representative                     | O(alpha(n)) amortized     |
| `find(element)`      | Returns the representative of the element's set                              | O(alpha(n)) amortized     |
| `elements()`         | Iterates every element in insertion order                                    | O(1) per step, O(n) total |
| `getSets()`          | Collects every set into a `Map` keyed by representative                      | O(n \* alpha(n))          |

`n` is the number of elements, and `alpha` is the inverse Ackermann function, which stays below 5 for every input a computer can hold. The amortized bounds behave like constants.

`find`, `unite`, and `areConnected` throw when an element is absent. `getSets` returns a copy that does not track later mutations, and lists members in insertion order. `elements()` covers the elements present when the call was made, so calling `add` inside the loop is safe and does not extend it.

All operations mutate in place. `find` and `areConnected` compress paths, so they write even though they read like queries. Do not share one instance across threads.

## Save and restore a partition

`serialize` and `deserialize` live outside the structure and work with either implementation.

```ts
import { deserialize, disjointSet, disjointSetSoA, serialize } from '@knotkit/disjoint-set'

const network = disjointSet(['a', 'b', 'c', 'd'])
network.unite('a', 'b')

const serialized = serialize(network)
// { elements: ['a', 'b', 'c', 'd'], labels: [0, 0, 1, 2] }

const restored = deserialize(serialized)
const asTypedArrays = deserialize(serialized, disjointSetSoA)
```

A serialized disjoint set is two parallel arrays. `elements` holds every element in insertion order, and `labels[i]` is the group of `elements[i]`. Labels are opaque integers assigned from 0 in order of first appearance, so equal labels mean the same set and nothing more. The value holds no behavior and no reference back to the structure, so it survives `structuredClone`, `postMessage`, and `JSON.stringify` whenever the elements themselves do.

| Function                           | Description                                              | Complexity                        |
| ---------------------------------- | -------------------------------------------------------- | --------------------------------- |
| `serialize(set)`                   | Captures the partition as a `SerializedDisjointSet<T>`   | O(n \* alpha(n)) time, O(n) space |
| `deserialize(serialized, create?)` | Rebuilds a structure. `create` defaults to `disjointSet` | O(n \* alpha(n))                  |

A round trip preserves `size`, `setCount`, element order, and connectivity. It does not preserve which member is the representative, or the internal tree shape and ranks, because none of those are observable through `DisjointSet`.

## How it works

Each set is a tree of parent pointers, and the root of the tree is the representative. Left alone, that tree degenerates into a linked list and every lookup walks it. Two optimizations keep it flat.

Union by rank decides which root survives a merge. Rank is an upper bound on the height of a tree. The shorter tree hangs under the taller one, so the merged tree only gains a level when two trees of equal rank meet. That alone bounds height at log2(n).

Path halving flattens the tree during lookups. Walking from an element to its root, it repoints each node it visits to that node's grandparent and then continues from the grandparent, so one walk halves the length of the path. Full path compression flattens more per pass, but it needs either recursion or a second walk back down to rewrite the nodes it passed. Halving reaches the same asymptotic bound in a single loop with no extra memory.

Together they give the O(alpha(n)) amortized bound listed in the API table above.

## References

- [Worst-case Analysis of Set Union Algorithms](https://dl.acm.org/doi/10.1145/62.2160), the 1984 paper by Tarjan and van Leeuwen that analyzes path splitting and halving alongside union by rank and size.
- [Efficiency of a Good But Not Linear Set Union Algorithm](https://dl.acm.org/doi/10.1145/321879.321884), the 1975 paper by Tarjan that first proved the inverse Ackermann bound.

## License

`@knotkit/disjoint-set` is available under the [MIT License](./LICENSE).

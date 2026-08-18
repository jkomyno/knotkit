# `@knotkit/trie`

`@knotkit/trie` resolves delimiter-separated token keys by longest prefix. Build it once from a known key set, then resolve any query with a single top-down walk: `GOOGLE_ANALYTICS_RUN_REPORT` resolves to `google_analytics` even though `google` is also a key, and no lookup slices or rejoins the query to get there.

The structure is a trie keyed on segments, not characters — one level per token. That is the shape behind slug-to-toolkit resolution, file-path and package-name matching, locale and header fallbacks, and any lookup where the answer is the longest known prefix of the query. The naive alternative, a `Set` of joined keys plus a loop that re-joins ever-shorter prefixes until one hits, allocates O(m²) string bytes per query and hashes every candidate; the trie pays one `Map` operation per segment and stops at the first mismatch.

The package ships two storage layouts behind one contract: `segmentedTrie`, with one node per segment, and `segmentedTrieCompressed`, which packs runs of non-branching segments into edge labels the way a radix tree packs character runs. Both are mutable, serialize through the same entry-list format, and pass the same property suites against a reference model.

## Install

```bash
pnpm add @knotkit/trie
```

## Use

Split keys once, on the delimiter you choose, and let the trie walk the segments:

```ts
import { segmentedTrie } from '@knotkit/trie'

const toolkits = segmentedTrie(
  ['google', 'google_analytics', 'zoho', 'zoho_crm', 'composio_search'].map((slug, index) => ({
    segments: slug.split('_'),
    value: index,
  })),
)

toolkits.longestPrefix('GOOGLE_ANALYTICS_RUN_REPORT'.toLowerCase().split('_'))
// { segments: ['google', 'analytics'], value: 1 } — the longest stored prefix wins
toolkits.longestPrefix(['zoho', 'sheets', 'read'])
// { segments: ['zoho'], value: 2 }
toolkits.longestPrefix(['zillow', 'list'])
// undefined — no stored key prefixes the query
```

Keys and queries are arrays of strings, so splitting, the delimiter, and any normalization such as lowercasing stay caller policy. Segments compare by exact string equality: `'Google'` and `'google'` are different tokens, and the empty string is a legal one, as produced by splitting on consecutive delimiters. Arrays also stay unambiguous where joining would not: `['a_b', 'c']` and `['a', 'b_c']` are different keys, though both would join to `'a_b_c'` on `'_'`.

The empty key `[]` is legal and makes `longestPrefix` answer every query, which suits a default entry:

```ts
const regions = segmentedTrie<string>([
  { segments: ['eu', 'west', '1'], value: 'eu-west-1' },
  { segments: [], value: 'us-east-1' },
])

regions.longestPrefix(['eu', 'west', '1', 'a']) // { segments: ['eu', 'west', '1'], value: 'eu-west-1' }
regions.longestPrefix(['ap', 'south', '1']) // { segments: [], value: 'us-east-1' }
```

Every operation mutates in place. `set` stores or overwrites a value, `delete` removes a key and prunes the branch it emptied, and reading methods (`has`, `get`, `longestPrefix`) treat an invalid query as a miss while mutating methods throw — an invalid key cannot corrupt anything, but an invalid store should not fail silently.

## Choose an implementation

| Situation                                                                    | Implementation            |
| ---------------------------------------------------------------------------- | ------------------------- |
| Shallow, branchy keys such as slugs, where most segments are keys themselves | `segmentedTrie`           |
| Deep or mostly non-branching keys such as paths and dotted identifiers       | `segmentedTrieCompressed` |
| Only exact matches are ever needed                                           | A plain `Map<string, V>`  |

`segmentedTrie` keeps one node per segment. `segmentedTrieCompressed` keeps one node per branch point or key end and carries the segments between them as edge labels, so its walks pay one `Map` lookup per edge instead of one per segment, at the cost of split bookkeeping on insert.

On the benchmark corpora, that difference leaves far fewer nodes alive. Counting the nodes each layout allocates for the same keys:

| Corpus                         | Keys    | `segmentedTrie` nodes | `segmentedTrieCompressed` nodes |
| ------------------------------ | ------- | --------------------- | ------------------------------- |
| Underscore slugs, 1–4 segments | 1,000   | 1,825                 | 1,119                           |
| Slash paths, 8–12 segments     | 1,000   | 8,896                 | 1,167                           |
| Underscore slugs, 1–4 segments | 100,000 | 126,343               | 111,987                         |
| Slash paths, 8–12 segments     | 100,000 | 786,791               | 118,994                         |

Every node owns a `Map`, so node count is the memory story: on deep keys compression holds around 7x fewer. On branchy slug keys the two come within 12%, because most nodes there are key ends, which neither layout can drop.

`segmentedTrieCompressed` never merges a single-child run back into its parent's edge after a delete, so a trie with a delete history can hold more nodes than one built from the same keys without deletes. Both are correct; only memory differs.

## Performance

Measured on an Apple M1 Pro with 32 GB of memory, running Node.js 24.13.0 on macOS (arm64), with `pnpm --filter @knotkit/trie bench`.

The lookup bodies resolve 10,000 queries against a matcher built once outside the timed body, which is the workload the package exists for. The construct rows time a whole build. Each number is the fastest sample of each benchmark, in milliseconds, which is the sample least disturbed by garbage collection. Queries tokenize with one `split` per query in every implementation, so that cost is shared.

The slug corpus holds keys of 1–4 words; hit queries append one or two action words to a stored key, and miss queries replace a stored key's last word, so they resolve to a shorter stored prefix or nothing. The path corpus holds 8–12-segment keys with long components, the deep shape where the two layouts and the scan separate.

| Workload, 10,000 queries | `segmentedTrie` | `segmentedTrieCompressed` | Naive Set scan |
| ------------------------ | --------------- | ------------------------- | -------------- |
| Slug hits, N = 1,000     | 3.23            | 3.32                      | 4.00           |
| Slug misses, N = 1,000   | 2.35            | 2.39                      | 3.09           |
| Slug hits, N = 100,000   | 6.65            | 6.79                      | 5.48           |
| Slug misses, N = 100,000 | 4.28            | 4.48                      | 3.73           |
| Path hits, N = 1,000     | 10.81           | 8.52                      | 9.93           |
| Path misses, N = 1,000   | 9.56            | 7.61                      | 25.63          |
| Path hits, N = 100,000   | 22.19           | 18.28                     | 11.43          |
| Path misses, N = 100,000 | 20.31           | 15.19                     | 31.82          |

| Whole build            | `segmentedTrie` | `segmentedTrieCompressed` | `Set<string>` | `Map<string, number>` |
| ---------------------- | --------------- | ------------------------- | ------------- | --------------------- |
| Construct, N = 1,000   | 0.30            | 0.31                      | 0.02          | 0.03                  |
| Construct, N = 100,000 | 59.63           | 64.47                     | 4.48          | 7.36                  |

Three honest readings:

- **Depth and misses are the trie's ground.** On 8–12-segment queries the scan must re-join a candidate prefix per step, so misses cost it 25–32 ms where the tries pay 7.6–20.3 ms, and compression adds another 1.2–1.3x on top. A miss that diverges early is cheaper for everyone.
- **Shallow slug lookups are close, and the scan can edge ahead at 100,000 keys** (5.48 ms against 6.65 ms on hits, on this machine). V8 slices, joins, and hashes short strings very fast, while each trie level is a `Map` lookup through a heap pointer. What the trie still buys there is the worst-case bound: its cost grows with the query's own depth, never with the candidate loop, and it allocates no candidate strings.
- **Exact matches are not this structure's job.** A `Map<string, number>` keyed on the joined string resolves stored keys in 0.07–0.21 ms against the trie's 2.28–6.20 ms, roughly 20–30x faster, because it hashes one string instead of walking a level per segment. Reach for a trie when prefixes must resolve; reach for a `Map` when they must not.

Construction costs the tries roughly 10–15x a `Set` of the same keys, because building them splits every key once and allocates a node per level or branch point. For a matcher built once and queried thousands of times, that amortizes immediately; for a structure rebuilt per lookup, prefer the scan.

Speed varies by machine. Re-run `pnpm bench` on the hardware and runtime you deploy to.

## API

`segmentedTrie<V>(entries?)` and `segmentedTrieCompressed<V>(entries?)` return `SegmentedTrie<V>`. Both accept an optional iterable of `{ segments, value }` entries, stored in iteration order; a repeated key overwrites the earlier value, mirroring `Map`.

| Member                    | Description                                                        | Complexity    |
| ------------------------- | ------------------------------------------------------------------ | ------------- |
| `kind`                    | `'segment'` or `'compressed'`, the storage layout                  | O(1)          |
| `size`                    | Number of stored keys                                              | O(1)          |
| `has(segments)`           | Whether the exact key is stored                                    | O(m) expected |
| `get(segments)`           | The value under the exact key, or `undefined`                      | O(m) expected |
| `set(segments, value)`    | Stores or overwrites a value                                       | O(m) expected |
| `delete(segments)`        | Removes a key, prunes its emptied branch. Returns what was removed | O(m) expected |
| `longestPrefix(segments)` | Longest stored key that prefixes the query, with its value         | O(m) expected |
| `keys()`                  | Iterates every stored key, depth-first                             | O(k) total    |
| `entries()`               | Iterates every key-value pair in the order `keys()` documents      | O(k) total    |

`m` is the number of segments in the key or query, `k` the total number of stored segments. Iteration is depth-first with each node's children in insertion order, so a key always precedes its extensions. The iterators cover the keys present when the call was made: mutating the trie mid-iteration neither extends nor disturbs the walk, and each yielded array is fresh and safe to keep. `longestPrefix` returns a fresh prefix of the query array, so callers may keep or mutate it without touching the trie.

`set` and `delete` throw a `SegmentedTrieInvalidInputError` when the key is not an array of strings, and nothing is stored in that case. `has`, `get`, and `longestPrefix` treat such input as a miss instead, because a bad query cannot corrupt anything. Values are stored as given; a `V` that includes `undefined` cannot be distinguished from a miss by `get`, so prefer a sentinel in that case.

## Save and restore a trie

`serialize` and `deserialize` live outside the structure and work with both layouts.

```ts
import { deserialize, segmentedTrie, segmentedTrieCompressed, serialize } from '@knotkit/trie'

const toolkits = segmentedTrie([
  /* ... */
])

const serialized = serialize(toolkits)
// { kind: 'segment', entries: [{ segments: ['google'], value: 0 }, ...] }

const restored = deserialize(serialized)
// restored.kind === 'segment'

// A factory override deliberately converts the storage layout.
const asCompressed = deserialize(serialized, segmentedTrieCompressed)
```

A serialized trie records its layout as `kind` and its contents as the entry list, in the iteration order `entries()` reports. `deserialize` dispatches on `kind`; passing a factory explicitly overrides it.

The format is an entry list rather than a dump of the node tree, deliberately. Replaying entries rebuilds any layout from the same data — including layouts this package may add — so the wire format never couples to one storage shape, and it needs no post-restore hydration pass or versioned legacy fallback. The cost is that shared prefixes are written out once per key rather than once per branch, which compression in the encoding layer can recover if it ever matters.

The serialized value is a snapshot: later mutations cannot change it. A round trip preserves `size`, iteration order, every stored value, and every `longestPrefix` answer, and re-serializing a restored trie produces the identical value. The same entries in the same order serialize identically from either layout.

The value type is preserved statically as `SerializedSegmentedTrie<V>`. Data decoded from a runtime transport should start as `unknown`; without further evidence, `deserialize` returns `SegmentedTrie<unknown>`. Pass a value type guard to validate every decoded value and recover a narrower type:

```ts
const decoded: unknown = JSON.parse(stored)
const restored = deserialize(decoded, { isValue: (value): value is number => typeof value === 'number' })
// SegmentedTrie<number>
```

`deserialize` rejects malformed payloads with `SegmentedTrieParseError` and a machine-readable `code`: `INVALID_SHAPE`, `UNKNOWN_KIND`, `MISSING_ENTRIES`, `INVALID_ENTRY`, `INVALID_SEGMENT`, `INVALID_VALUE`, or `DUPLICATE_KEY`. Keys must be arrays of strings, and no key may repeat, because replaying a repeat would be a silent overwrite.

| Function                           | Description                                            | Complexity |
| ---------------------------------- | ------------------------------------------------------ | ---------- |
| `serialize(trie)`                  | Captures the entries as a `SerializedSegmentedTrie<V>` | O(k)       |
| `deserialize(serialized, create?)` | Rebuilds typed input, optionally using `create`        | O(k)       |
| `deserialize(unknown, options?)`   | Validates decoded input and optionally narrows values  | O(k)       |

## Errors

`@knotkit/trie` throws two error classes, both from [`@knotkit/errors`](https://www.npmjs.com/package/@knotkit/errors): `SegmentedTrieInvalidInputError` for a caller misusing the live API (a key that is not an array of strings) and `SegmentedTrieParseError` for `deserialize` rejecting a malformed payload. Both carry a `code` from `SegmentedTrieErrorCode` and a `_tag` for discriminated matching, so they survive serialization, realms, and duplicate bundle copies the way `instanceof` does not.

```ts
import { SegmentedTrieInvalidInputError, segmentedTrie } from '@knotkit/trie'

try {
  segmentedTrie<number>().set(42, 1)
} catch (error) {
  if (error instanceof SegmentedTrieInvalidInputError) {
    error.code // 'INVALID_KEY'
  }
}
```

## How it works

Every stored key names a path from the root, one segment per level, and each node holds its children in a `Map` keyed by the next segment. Shared prefixes are stored once and walked once. `longestPrefix` descends the query as far as the tree allows, remembers the deepest node that holds an entry, and returns that depth's key and value; the first missing segment ends the walk, because no deeper stored key can prefix the query.

```text
['com'] -> 1, ['google'] -> 2, ['google_analytics'] -> 3, ['google_ads'] -> 4

            root
            ├── 'com': 1
            └── 'google': 2
                ├── 'ads': 4
                └── 'analytics': 3
```

The compressed layout applies radix-style path compression to segment runs. A node is created only where keys branch or end, and the segments between are carried by one edge label. Keys always end at nodes: storing a key that would end inside an edge splits the edge around a fresh node.

```text
['a','b','c'] -> 1, ['a','b','d'] -> 2

uncompressed                     compressed

root                             root
└── 'a'                          └── edge ['a', 'b']        no entry of its own
    └── 'b'                          ├── 'c': 1
        ├── 'c': 1                   └── 'd': 2
        └── 'd': 2

storing ['a','b'] -> 3 splits the edge, because keys end at nodes:

root
└── edge ['a'] -> 3
    └── edge ['b']
        ├── 'c': 1
        └── 'd': 2
```

Walking a query then costs one `Map` lookup per edge rather than one per segment, and the skipped labels are compared with `===` instead of being hashed. That is the same trade a character radix tree such as zbsearch's makes, moved up from characters to whole tokens, which is why it pays on deep keys and barely moves on branchy ones.

## Deferred work

- **Merging single-child runs back on `delete`.** `segmentedTrieCompressed` prunes emptied nodes but never re-merges a chain into its parent's edge. Trigger: a workload that deletes and re-inserts heavily and holds tries long enough for the slack to matter.
- **A prefix-presence query** ("does any stored key extend this prefix?"). Cheap to add to either layout, and distinct from `has`, which is exact. Trigger: a second caller that needs it — autocomplete-style consumers are the likely shape.
- **A cache-friendlier children layout** (sorted parallel arrays, or a double-array). Prototypes of both ran slower than `Map` children on these corpora, because string hashing in V8 is fast and fan-out is modest; the win, if any, is in memory density. Trigger: a memory-bound deployment where node count, not walk speed, is the limit.
- **Fuzzy or bounded-edit-distance matching.** Character-level concern, orthogonal to segment keys, and available in dedicated search packages. Trigger: a caller needing typo-tolerant slug resolution, which would justify its own package rather than a `kind` here.

## References

- [zbsearch's radix tree](https://github.com/micheleriva/zbsearch/blob/main/packages/zbsearch/src/trees/radix.ts), the character-keyed path-compressed trie this package's compressed layout learned from, including what its structural serialization and prefix-based `contains` would cost if ported.
- [Radix tree](https://en.wikipedia.org/wiki/Radix_tree), the path-compression technique and its node-splitting invariants.
- [PATRICIA — A Machine Method for Processing Text](https://dl.acm.org/doi/10.1145/321439.321447), Morrison's 1968 paper that introduced compressed tries.

## License

`@knotkit/trie` is available under the [MIT License](./LICENSE).

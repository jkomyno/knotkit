# `@knotkit/trie`

[![npm version](https://img.shields.io/npm/v/@knotkit/trie?style=flat-square&color=blue)](https://www.npmjs.com/package/@knotkit/trie)
[![bundle size](https://img.shields.io/bundlejs/size/@knotkit/trie?style=flat-square)](https://bundlejs.com/?q=@knotkit%2Ftrie)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3D@knotkit%2Ftrie&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=@knotkit%2Ftrie)

`@knotkit/trie` resolves delimiter-separated token keys by longest prefix. Build it once from a known key set, then
resolve any query with a single top-down walk: `GOOGLE_ANALYTICS_RUN_REPORT` resolves to `google_analytics` even though
`google` is also a key, and no lookup slices or rejoins the query to get there.

The structure is a trie keyed on segments, not characters — one level per token. That is the shape behind resolving tool
slugs against a known catalog, file-path and package-name matching, locale and header fallbacks, and any lookup where
the answer is the longest known prefix of the query. The naive alternative, a `Set` of joined keys plus a loop that
re-joins ever-shorter prefixes until one hits, allocates O(m²) string bytes per query and hashes every candidate; the
trie pays one `Map` operation per segment and stops at the first mismatch.

The package ships two storage layouts behind one contract: `segmentedTrie`, with one node per segment, and
`segmentedTrieCompressed`, which packs runs of non-branching segments into edge labels the way a radix tree packs
character runs. Both are mutable, serialize through the same entry-list format, and pass the same property suites
against a reference model.

## Install

```bash
bun add @knotkit/trie
```

## Use

Split keys once, on the delimiter you choose, and let the trie walk the segments:

```ts
import { segmentedTrie } from '@knotkit/trie'

const catalog = segmentedTrie(
  ['google', 'google_analytics', 'zoho', 'zoho_crm', 'internal_search'].map((slug, index) => ({
    segments: slug.split('_'),
    value: index,
  })),
)

catalog.longestPrefix('GOOGLE_ANALYTICS_RUN_REPORT'.toLowerCase().split('_'))
// { segments: ['google', 'analytics'], value: 1 } — the longest stored prefix wins
catalog.longestPrefix(['zoho', 'sheets', 'read'])
// { segments: ['zoho'], value: 2 }
catalog.longestPrefix(['zillow', 'list'])
// undefined — no stored key prefixes the query
```

Keys and queries are arrays of strings, so splitting, the delimiter, and any normalization such as lowercasing stay
caller policy. Segments compare by exact string equality: `'Google'` and `'google'` are different tokens, and the empty
string is a legal one, as produced by splitting on consecutive delimiters. Arrays also stay unambiguous where joining
would not: `['a_b', 'c']` and `['a', 'b_c']` are different keys, though both would join to `'a_b_c'` on `'_'`.

The empty key `[]` is legal and makes `longestPrefix` answer every query, which suits a default entry:

```ts
const regions = segmentedTrie<string>([
  { segments: ['eu', 'west', '1'], value: 'eu-west-1' },
  { segments: [], value: 'us-east-1' },
])

regions.longestPrefix(['eu', 'west', '1', 'a']) // { segments: ['eu', 'west', '1'], value: 'eu-west-1' }
regions.longestPrefix(['ap', 'south', '1']) // { segments: [], value: 'us-east-1' }
```

Every operation mutates in place. `set` stores or overwrites a value, `delete` removes a key and prunes the branch it
emptied, and reading methods (`has`, `get`, `longestPrefix`) treat an invalid query as a miss while mutating methods
throw — an invalid key cannot corrupt anything, but an invalid store should not fail silently.

## Choose an implementation

| Situation                                                                    | Implementation            |
| ---------------------------------------------------------------------------- | ------------------------- |
| Shallow, branchy keys such as slugs, where most segments are keys themselves | `segmentedTrie`           |
| Deep or mostly non-branching keys such as paths and dotted identifiers       | `segmentedTrieCompressed` |
| Only exact matches are ever needed                                           | A plain `Map<string, V>`  |

`segmentedTrie` keeps one node per segment. `segmentedTrieCompressed` keeps one node per branch point or key end and
carries the segments between them as edge labels, so its walks pay one `Map` lookup per edge instead of one per segment,
at the cost of split bookkeeping on insert.

On the benchmark corpora, that difference leaves far fewer nodes alive. Counting the nodes each layout allocates for the
same keys:

| Corpus                         | Keys    | `segmentedTrie` nodes | `segmentedTrieCompressed` nodes |
| ------------------------------ | ------- | --------------------- | ------------------------------- |
| Underscore slugs, 1–4 segments | 1,000   | 1,825                 | 1,119                           |
| Slash paths, 8–12 segments     | 1,000   | 8,896                 | 1,167                           |
| Underscore slugs, 1–4 segments | 100,000 | 126,343               | 111,987                         |
| Slash paths, 8–12 segments     | 100,000 | 786,791               | 118,994                         |

Every node owns a `Map`, so node count is the memory story: on deep keys compression holds around 7x fewer. On branchy
slug keys the two come within 12%, because most nodes there are key ends, which neither layout can drop.

`delete` prunes emptied nodes and merges a single-child run back into its parent's edge, so a trie with a delete history
holds the same nodes as one built from the same keys.

### Enumerate the layouts

`SEGMENTED_TRIE_KINDS` lists every `kind` this package ships, and `SEGMENTED_TRIE_LAYOUTS` maps each one to its factory.
Sweep them rather than naming factories one by one, so a layout added later is covered without an edit:

```ts
import { SEGMENTED_TRIE_LAYOUTS } from '@knotkit/trie'

for (const [kind, create] of Object.entries(SEGMENTED_TRIE_LAYOUTS)) {
  const trie = create<number>([{ segments: ['api', 'v1'], value: 1 }])
  console.log(kind, trie.kind, trie.size)
}
```

## API

`segmentedTrie<V>(entries?)` and `segmentedTrieCompressed<V>(entries?)` return `SegmentedTrie<V>`. Both accept an
optional iterable of `{ segments, value }` entries, stored in iteration order; a repeated key overwrites the earlier
value, mirroring `Map`.

| Member                    | Description                                                                            | Complexity    |
| ------------------------- | -------------------------------------------------------------------------------------- | ------------- |
| `kind`                    | `'uncompressed'` or `'compressed'`, the storage layout                                 | O(1)          |
| `size`                    | Number of stored keys                                                                  | O(1)          |
| `has(segments)`           | Whether the exact key is stored                                                        | O(m) expected |
| `get(segments)`           | The value under the exact key, or `undefined`                                          | O(m) expected |
| `set(segments, value)`    | Stores or overwrites a value                                                           | O(m) expected |
| `delete(segments)`        | Removes a key, prunes its emptied branch. Returns `true` when a stored key was removed | O(m) expected |
| `longestPrefix(segments)` | Longest stored key that prefixes the query, with its value                             | O(m) expected |
| `keys()`                  | Iterates every stored key, depth-first                                                 | O(k) total    |
| `entries()`               | Iterates every key-value pair in the order `keys()` documents                          | O(k) total    |

`m` is the number of segments in the key or query, `k` the total number of stored segments. Iteration is depth-first
with each node's children in insertion order, so a key always precedes its extensions. The iterators cover the keys
present when the call was made: mutating the trie mid-iteration neither extends nor disturbs the walk, and each yielded
array is fresh and safe to keep. `longestPrefix` returns a fresh prefix of the query array, so callers may keep or
mutate it without touching the trie.

`set` and `delete` throw a `TrieInvalidInputError` when the key is not an array of strings, and nothing is stored in
that case. `has`, `get`, and `longestPrefix` treat such input as a miss instead, because a bad query cannot corrupt
anything. Values are stored as given; a `V` that includes `undefined` cannot be distinguished from a miss by `get`, so
prefer a sentinel in that case.

## Save and restore

The unsuffixed pair is canonical binary: `serializeSegmentedTrie` returns a `Uint8Array`, and `deserializeSegmentedTrie`
validates and restores it. The `Json` pair — `serializeSegmentedTrieJson` and `deserializeSegmentedTrieJson` — produces
and accepts the inspectable entry-list projection. Both pairs work with both layouts.

```ts
import {
  deserializeSegmentedTrie,
  deserializeSegmentedTrieJson,
  segmentedTrie,
  segmentedTrieCompressed,
  serializeSegmentedTrie,
  serializeSegmentedTrieJson,
} from '@knotkit/trie'
import { uint32Codec } from '@knotkit/wire'

const catalog = segmentedTrie([
  /* ... */
])

const binary = serializeSegmentedTrie(catalog, uint32Codec)
const restored = deserializeSegmentedTrie(binary, { codec: uint32Codec })
// restored.kind === 'uncompressed'

const json = serializeSegmentedTrieJson(catalog)
// { schemaVersion: 1, kind: 'uncompressed', entries: [{ segments: ['google'], value: 0 }, ...] }
const restoredJson = deserializeSegmentedTrieJson(JSON.parse(JSON.stringify(json)))

// A factory override deliberately converts the storage layout.
const asCompressed = deserializeSegmentedTrie(binary, { codec: uint32Codec, create: segmentedTrieCompressed })
```

Choose the binary pair when the storage or transport accepts bytes and compact canonical output matters. Choose the
`Json` pair when a human, JSON-only system, or schema-free inspection step must read or edit the entries. Both dispatch
on the recorded `kind`; passing a factory override deliberately converts the storage layout.

Binary uses the shared [`@knotkit/wire` envelope](../wire#binary-envelope), deduplicates segments in a strict UTF-8
string table, stores a depth-first parent-pointer node table, and can include the optional CRC-32 integrity section
through `{ integrity: true }`. It requires an `ElementCodec<V>` on serialize and the matching codec on restore; omitting
it throws `TrieInvalidInputError` with `MISSING_ELEMENT_CODEC` on both paths, because a missing codec is a caller
mistake rather than malformed bytes. A caller-supplied codec must be injective under the trie's value equality relation:
if distinct stored values encode to the same bytes, the round-trip contract does not hold. The shipped `@knotkit/wire`
codecs satisfy that contract for their documented domains.

The JSON projection records `schemaVersion: 1`, the layout `kind`, and an entry list in `entries()` iteration order.
Replaying entries rebuilds either layout without coupling the projection to one node shape. The projection survives
`structuredClone` and `JSON.stringify` when its values do.

Data decoded from JSON should start as `unknown`. Pass a value type guard to validate every decoded value and recover a
narrower type:

```ts
const decoded: unknown = JSON.parse(stored)
const restoredUnknown = deserializeSegmentedTrieJson(decoded, {
  isValue: (value): value is number => typeof value === 'number',
})
// SegmentedTrie<number>
```

Both decoders reject malformed state with `TrieParseError`. Binary additionally validates envelope geometry, its full
node graph, decoded keys, counts, widths, budgets, codec results, and integrity when present before constructing a trie.

| Function                                        | Description                                     | Complexity |
| ----------------------------------------------- | ----------------------------------------------- | ---------- |
| `serializeSegmentedTrie(trie, codec, options?)` | Writes canonical binary trie bytes              | O(k)       |
| `deserializeSegmentedTrie(bytes, options)`      | Validates binary and restores a live trie       | O(k)       |
| `serializeSegmentedTrieJson(trie)`              | Produces the plain-object entry-list projection | O(k)       |
| `deserializeSegmentedTrieJson(value, options?)` | Validates a projection and restores a live trie | O(k)       |

Both artifacts are snapshots: later mutations cannot change them. A round trip preserves `size`, iteration order, every
stored value, and every `longestPrefix` answer. Apart from the recorded layout `kind`, the same entries in the same
order produce the same logical content from either layout.

## Errors

`@knotkit/trie` throws two error classes, both from [`@knotkit/errors`](https://www.npmjs.com/package/@knotkit/errors):
`TrieInvalidInputError` for a caller misusing the live API and `TrieParseError` for either deserializer rejecting
malformed state. Each carries `packageName: '@knotkit/trie'`, a category `_tag`, and a `code` from its exact category
union. `TrieErrorCode` combines both category unions.

```js
import { TrieInvalidInputError, segmentedTrie } from '@knotkit/trie'

try {
  segmentedTrie().set(42, 1)
} catch (error) {
  if (error instanceof TrieInvalidInputError) {
    error.code // 'INVALID_KEY'
  }
}
```

## Performance

### JSON serialization qualification (2026-09-01)

Against the immutable [pre-optimization baseline](../../docs/evaluations/serialization/baseline.json), positive deltas
mean faster and negative deltas mean slower. Each range covers both layouts at N = 1,000 and N = 10,000 and averages two
retained whole-package runs per engine.

| Runtime                                    | Serialize delta | Deserialize delta | Maximum RME |
| ------------------------------------------ | --------------- | ----------------- | ----------- |
| Bun 1.4.0 / JavaScriptCore `0f966e81`      | -4.3% to 1.8%   | 4.5% to 7.2%      | 1.55%       |
| Node.js 24.20.0 / V8 `13.6.233.17-node.53` | 1.8% to 11.7%   | 4.3% to 6.5%      | 1.52%       |

Decoding combines entry, segment, value, and duplicate-key validation before rebuilding the selected layout. Key
materialization and trie insertion remain the dominant costs. Encoding retains the original iterator capture after an
indexed version regressed JavaScriptCore, so the package does not meet 15% in either direction.

These figures are historical. Re-run `bun --bun run --filter @knotkit/trie bench` on the target hardware before using
them for a runtime decision.

The lookup bodies resolve 10,000 queries against a matcher built once outside the timed body, which is the workload the
package exists for. The construct rows time a whole build. Each number is the fastest sample of each benchmark, in
milliseconds, which is the sample least disturbed by garbage collection. Queries tokenize with one `split` per query in
every implementation, so that cost is shared.

The slug corpus holds keys of 1–4 words; hit queries append one or two action words to a stored key, and miss queries
replace a stored key's last word, so they resolve to a shorter stored prefix or nothing. The path corpus holds
8–12-segment keys with long components, the deep shape where the two layouts and the scan separate.

| Workload, 10,000 queries | `segmentedTrie` | `segmentedTrieCompressed` | Naive Set scan |
| ------------------------ | --------------- | ------------------------- | -------------- |
| Slug hits, N = 1,000     | 2.55            | 2.55                      | 3.07           |
| Slug misses, N = 1,000   | 1.84            | 1.84                      | 2.29           |
| Slug hits, N = 100,000   | 4.79            | 4.97                      | 3.87           |
| Slug misses, N = 100,000 | 2.99            | 3.30                      | 2.80           |
| Path hits, N = 1,000     | 7.57            | 6.35                      | 7.77           |
| Path misses, N = 1,000   | 6.55            | 5.51                      | 19.78          |
| Path hits, N = 100,000   | 16.71           | 14.52                     | 8.56           |
| Path misses, N = 100,000 | 13.19           | 9.78                      | 22.97          |

| Whole build            | `segmentedTrie` | `segmentedTrieCompressed` | `Set<string>` | `Map<string, number>` |
| ---------------------- | --------------- | ------------------------- | ------------- | --------------------- |
| Construct, N = 1,000   | 0.39            | 0.38                      | 0.02          | 0.03                  |
| Construct, N = 100,000 | 47.86           | 65.10                     | 3.32          | 4.76                  |

Three honest readings:

- **Depth and misses are the trie's ground.** On 8–12-segment queries the scan must re-join a candidate prefix per step,
  so misses cost it around 23 ms where the tries pay 13–16 ms, and compression helps most on this deep corpus. A miss
  that diverges early is cheaper for everyone.
- **Shallow slug lookups are close, and the scan can edge ahead** (3.87 ms against 4.79 ms on segment hits, on this
  machine). V8 slices, joins, and hashes short strings very fast, while each trie level is a `Map` lookup through a heap
  pointer. What the trie still buys there is the worst-case bound: its cost grows with the query's own depth, never with
  the candidate loop, and it allocates no candidate strings.
- **Exact matches are not this structure's job.** A `Map<string, number>` keyed on the joined string resolves stored
  keys far faster than longest-prefix traversal, because it hashes one string instead of walking the full segment path.
  Reach for a trie when prefixes must resolve; reach for a `Map` when they must not.

Construction costs the tries roughly 15–20x a `Set` of the same keys, because building them splits every key once and
allocates a node per level or branch point. For a matcher built once and queried thousands of times, that amortizes
immediately; for a structure rebuilt per lookup, prefer the scan.

Speed varies by machine. Re-run `bun --bun run bench` on the hardware and runtime you deploy to.

## How it works

Every stored key names a path from the root, one segment per level, and each node holds its children in a `Map` keyed by
the next segment. Shared prefixes are stored once and walked once. `longestPrefix` descends the query as far as the tree
allows, remembers the deepest node that holds an entry, and returns that depth's key and value; the first missing
segment ends the walk, because no deeper stored key can prefix the query.

```text
['com'] -> 1, ['google'] -> 2, ['google_analytics'] -> 3, ['google_ads'] -> 4

            root
            ├── 'com': 1
            └── 'google': 2
                ├── 'ads': 4
                └── 'analytics': 3
```

The compressed layout applies radix-style path compression to segment runs. A node is created only where keys branch or
end, and the segments between are carried by one edge label. Keys always end at nodes: storing a key that would end
inside an edge splits the edge around a fresh node.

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

Walking a query then costs one `Map` lookup per edge rather than one per segment, and the skipped labels are compared
with `===` instead of being hashed. That is the same trade a character-keyed radix tree makes, moved up from characters
to whole tokens, which is why it pays on deep keys and barely moves on branchy ones.

## Deferred work

- **A prefix-presence query** ("does any stored key extend this prefix?"). Cheap to add to either layout, and distinct
  from `has`, which is exact. Trigger: a second caller that needs it — autocomplete-style consumers are the likely
  shape.
- **A cache-friendlier children layout** (sorted parallel arrays, or a double-array). Prototypes of both ran slower than
  `Map` children on these corpora, because string hashing in V8 is fast and fan-out is modest; the win, if any, is in
  memory density. Trigger: a memory-bound deployment where node count, not walk speed, is the limit.
- **Fuzzy or bounded-edit-distance matching.** Character-level concern, orthogonal to segment keys, and available in
  dedicated search packages. Trigger: a caller needing typo-tolerant slug resolution, which would justify its own
  package rather than a `kind` here.

## References

- [Radix tree](https://en.wikipedia.org/wiki/Radix_tree), the path-compression technique and its node-splitting
  invariants.
- [PATRICIA — A Machine Method for Processing Text](https://dl.acm.org/doi/10.1145/321439.321447), Morrison's 1968 paper
  that introduced compressed tries.

## License

`@knotkit/trie` is available under the [MIT License](./LICENSE).

# `knotkit/trie`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/trie&style=flat-square)](https://bundlejs.com/?q=knotkit%2Ftrie)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/trie/)

`knotkit/trie` resolves delimiter-separated token keys by longest prefix. Build it once from a known key set, then
resolve any query with a single top-down walk: `GOOGLE_ANALYTICS_RUN_REPORT` resolves to `google_analytics` even though
`google` is also a key.

The structure is a trie keyed on segments rather than characters, with a radix-tree compressed layout beside it. It sits
under tool-slug resolution against a known catalog, file-path and package-name matching, locale and header fallbacks,
and any lookup where the answer is the longest known prefix of the query.

## Install

```bash
npm install knotkit
```

`knotkit/trie` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

Split keys once, on the delimiter you choose, and let the trie walk the segments:

```ts
import { uncompressedSegmentedTrie } from 'knotkit/trie'

const catalog = uncompressedSegmentedTrie(
  ['google', 'google_analytics', 'zoho', 'zoho_crm', 'internal_search'].map((slug, index) => ({
    segments: slug.split('_'),
    value: index,
  })),
)

catalog.longestPrefix('GOOGLE_ANALYTICS_RUN_REPORT'.toLowerCase().split('_'))
// { segments: ['google', 'analytics'], value: 1 } (longest stored prefix wins)
catalog.longestPrefix(['zoho', 'sheets', 'read'])
// { segments: ['zoho'], value: 2 }
catalog.longestPrefix(['zillow', 'list'])
// undefined — no stored key prefixes the query
```

The empty key `[]` is legal and makes `longestPrefix` answer every query, which suits a default entry:

```ts continue
const regions = uncompressedSegmentedTrie<string>([
  { segments: ['eu', 'west', '1'], value: 'eu-west-1' },
  { segments: [], value: 'us-east-1' },
])

regions.longestPrefix(['eu', 'west', '1', 'a']) // { segments: ['eu', 'west', '1'], value: 'eu-west-1' }
regions.longestPrefix(['ap', 'south', '1']) // { segments: [], value: 'us-east-1' }
```

Keys and queries are arrays of strings, so splitting, the delimiter, and any normalization such as lowercasing stay
caller policy. Segments compare by exact string equality: `'Google'` and `'google'` are different tokens, and the empty
string is a legal one. `['a_b', 'c']` and `['a', 'b_c']` are different keys, though both join to `'a_b_c'` on `'_'`.

### Demo

Compare node counts as the unbranched part of each route gets longer.

Run `bun run demo:trie` from the repository root to route a query through both layouts.

![The uncompressed trie adds a node per segment on each suffix, while the compressed trie keeps one endpoint per route.](./figures/route-storage.png)

The node-count model uses 32 routes sharing only an `api` prefix. With long unbranched suffixes, compression folds the
suffix into one edge label per route. Both layouts resolve the same longest prefix and serialize the same logical
entries. [Layout guide](#choose-an-implementation)

## Choose an implementation

| Situation                                                                    | Choose                      |
| ---------------------------------------------------------------------------- | --------------------------- |
| Shallow, branchy keys such as slugs, where most segments are keys themselves | `uncompressedSegmentedTrie` |
| Deep or mostly non-branching keys such as paths and dotted identifiers       | `compressedSegmentedTrie`   |
| Only exact matches are ever needed                                           | A plain `Map<string, V>`    |

`uncompressedSegmentedTrie` keeps one node per segment. `compressedSegmentedTrie` keeps one node per branch point or key
end and carries the segments between them as edge labels. Every node owns a `Map`, so node count is the memory story: on
100,000 slash paths of 8–12 segments, `uncompressedSegmentedTrie` allocates 786,791 nodes and `compressedSegmentedTrie`
118,994, around 7x fewer. On 100,000 underscore slugs of 1–4 segments the counts are 126,343 and 111,987, within 12%,
because most nodes there are key ends, which neither layout can drop.

`SEGMENTED_TRIE_KINDS` lists every `kind` this package ships, and `__SEGMENTED_TRIE_LAYOUTS` maps each one to its
factory, so a sweep covers a layout added later without an edit:

```ts
import { SEGMENTED_TRIE_KINDS, __SEGMENTED_TRIE_LAYOUTS } from 'knotkit/trie'
import { layoutRows } from 'knotkit/testing'

for (const [kind, create] of layoutRows(SEGMENTED_TRIE_KINDS, __SEGMENTED_TRIE_LAYOUTS)) {
  console.log(kind, create<number>([{ segments: ['api', 'v1'], value: 1 }]).size)
}
```

## API

`uncompressedSegmentedTrie<V>(entries?)` and `compressedSegmentedTrie<V>(entries?)` return `SegmentedTrie<V>`. Both
accept an optional iterable of `{ segments, value }` entries, stored in iteration order; a repeated key overwrites the
earlier value, mirroring `Map`.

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
present when the call was made, and each yielded array is fresh and safe to keep. `longestPrefix` returns a fresh prefix
of the query array.

Every operation mutates in place. `set` and `delete` throw `TrieInvalidInputError` when the key is not an array of
strings, and nothing is stored in that case; `has`, `get`, and `longestPrefix` treat such input as a miss. Values are
stored as given, so a `V` that includes `undefined` cannot be distinguished from a miss by `get`; prefer a sentinel.

## Save and restore

The unsuffixed pair is canonical binary: `serializeSegmentedTrie` returns a `Uint8Array` in the
[`knotkit/wire` envelope](https://github.com/jkomyno/knotkit/tree/main/packages/wire#binary-envelope), and
`deserializeSegmentedTrie` validates and restores it. The `Json` pair, `serializeSegmentedTrieJson` and
`deserializeSegmentedTrieJson`, produces and accepts an inspectable `{ schemaVersion: 1, kind, entries }` projection in
`entries()` order. Both pairs work with both layouts, dispatch on the recorded `kind`, and run in O(k). Serialization
lives in the `knotkit/trie/wire` subpath, which parses with [zod/mini](https://zod.dev/packages/mini); the main
entrypoint does not load it.

```ts
import { uncompressedSegmentedTrie, compressedSegmentedTrie } from 'knotkit/trie'
import {
  deserializeSegmentedTrie,
  deserializeSegmentedTrieJson,
  serializeSegmentedTrie,
  serializeSegmentedTrieJson,
} from 'knotkit/trie/wire'
import { uint32Codec } from 'knotkit/wire'

const catalog = uncompressedSegmentedTrie([{ segments: ['google'], value: 0 }])

const binary = serializeSegmentedTrie(catalog, uint32Codec, { integrity: true })
const restored = deserializeSegmentedTrie(binary, { codec: uint32Codec })
// restored.kind === 'uncompressed'

const json = serializeSegmentedTrieJson(catalog)
// { schemaVersion: 1, kind: 'uncompressed', entries: [{ segments: ['google'], value: 0 }] }
const decoded: unknown = JSON.parse(JSON.stringify(json))
const restoredJson = deserializeSegmentedTrieJson(decoded, {
  isValue: (value): value is number => typeof value === 'number',
})

// A factory override converts the storage layout.
const asCompressed = deserializeSegmentedTrie(binary, { codec: uint32Codec, create: compressedSegmentedTrie })
```

Binary requires an `ElementCodec<V>` on serialize and the matching codec on restore. The codec must be injective under
the trie's value equality: distinct stored values that encode to the same bytes void the round-trip contract. Pass
`{ integrity: true }` to append a CRC-32 section. Treat decoded JSON as `unknown` and pass `isValue` to validate every
value; the projection survives `structuredClone` and `JSON.stringify` only when its values do, so `NaN`, `-0`, and
`bigint` values need the binary pair with a suitable codec. Both artifacts are snapshots: a round trip preserves `size`,
iteration order, every stored value, and every `longestPrefix` answer.

## Errors

`knotkit/trie` throws `TrieInvalidInputError` for a caller misusing the live API and `TrieParseError` for a deserializer
rejecting malformed state, both from [`knotkit/errors`](https://www.npmjs.com/package/knotkit) with
`moduleName: 'knotkit/trie'` and a `code` from `TRIE_INVALID_INPUT_ERROR_CODES` or `TRIE_PARSE_ERROR_CODES`.

```ts
import { isInvalidInputError } from 'knotkit/errors'
import { uncompressedSegmentedTrie } from 'knotkit/trie'

try {
  uncompressedSegmentedTrie().set(42, 1)
} catch (error) {
  if (isInvalidInputError(error) && error.moduleName === 'knotkit/trie') {
    error.code // 'INVALID_KEY'
  }
}
```

| Class                   | Code                                                                                                                                                                                                                      | Thrown when                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `TrieInvalidInputError` | `INVALID_KEY`                                                                                                                                                                                                             | `set` or `delete` receives a key that is not an array                                    |
| `TrieInvalidInputError` | `INVALID_SEGMENT`                                                                                                                                                                                                         | A key segment is not a string                                                            |
| `TrieInvalidInputError` | `FOREIGN_STRUCTURE`                                                                                                                                                                                                       | Serializing an object whose `kind` this package did not produce                          |
| `TrieInvalidInputError` | `MISSING_ELEMENT_CODEC`                                                                                                                                                                                                   | A binary serialize or deserialize call without a codec                                   |
| `TrieInvalidInputError` | `INVALID_CODEC_RESULT` / `NON_INJECTIVE_CODEC`                                                                                                                                                                            | The codec returns non-bytes, or two distinct values encode identically                   |
| `TrieInvalidInputError` | `SERIALIZATION_LIMIT_EXCEEDED`                                                                                                                                                                                            | Node, key-segment, or string-table size exceeds the `TRIE_MAX_DECODE_*` limits           |
| `TrieParseError`        | `INVALID_SHAPE` / `WRONG_FORMAT`                                                                                                                                                                                          | Payload is not an object or `Uint8Array`, or was passed to the other decoder             |
| `TrieParseError`        | `UNSUPPORTED_SCHEMA_VERSION` / `UNKNOWN_KIND`                                                                                                                                                                             | Not schema version 1, or a `kind` or binary kind tag outside `SEGMENTED_TRIE_KINDS`      |
| `TrieParseError`        | `MISSING_ENTRIES` / `INVALID_ENTRY` / `INVALID_SEGMENT`                                                                                                                                                                   | `entries` is absent, an entry is not `{ segments, value }`, or a segment is not a string |
| `TrieParseError`        | `INVALID_VALUE`                                                                                                                                                                                                           | The `isValue` guard rejects a decoded value                                              |
| `TrieParseError`        | `DUPLICATE_KEY`                                                                                                                                                                                                           | The same key appears twice                                                               |
| `TrieParseError`        | `INVALID_PACKAGE_HEADER`                                                                                                                                                                                                  | Binary counts, integer widths, or reserved bytes are not canonical                       |
| `TrieParseError`        | `INVALID_CODEC_RESULT` / `DECODE_BUDGET_EXCEEDED`                                                                                                                                                                         | The codec rejects stored bytes, or the node count exceeds `TRIE_MAX_DECODE_NODES`        |
| `TrieParseError`        | `INVALID_MAGIC` / `UNSUPPORTED_ENVELOPE_VERSION` / `UNSUPPORTED_PAYLOAD_VERSION` / `INVALID_SECTION_GEOMETRY` / `NONZERO_PADDING` / `MISALIGNED_SECTION` / `TRUNCATED_PAYLOAD` / `UNSTABLE_BUFFER` / `INTEGRITY_MISMATCH` | The `knotkit/wire` envelope rejects the bytes                                            |

## Performance

These figures are historical; re-run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts`
from `packages/trie` on the target hardware before using them for a runtime decision. Each body resolves 10,000 queries
against a matcher built outside the timed body; each number is the fastest sample in milliseconds. The slug corpus holds
1–4-word keys, the path corpus 8–12-segment keys.

| Workload, 10,000 queries | `uncompressedSegmentedTrie` | `compressedSegmentedTrie` | Naive Set scan |
| ------------------------ | --------------------------- | ------------------------- | -------------- |
| Slug hits, N = 1,000     | 2.55                        | 2.55                      | 3.07           |
| Slug misses, N = 1,000   | 1.84                        | 1.84                      | 2.29           |
| Slug hits, N = 100,000   | 4.79                        | 4.97                      | 3.87           |
| Slug misses, N = 100,000 | 2.99                        | 3.30                      | 2.80           |
| Path hits, N = 1,000     | 7.57                        | 6.35                      | 7.77           |
| Path misses, N = 1,000   | 6.55                        | 5.51                      | 19.78          |
| Path hits, N = 100,000   | 16.71                       | 14.52                     | 8.56           |
| Path misses, N = 100,000 | 13.19                       | 9.78                      | 22.97          |

The naive scan, a `Set` of joined keys probed with ever-shorter re-joined prefixes, beats both tries on slug lookups and
path hits at N = 100,000, because V8 slices, joins, and hashes short strings very fast. Deep misses are the trie's
ground: the scan re-joins a candidate per step and pays around 23 ms where the tries pay 9.78–13.19 ms, and compression
helps most there. Construction is the other cost: at N = 100,000 slug keys, building `uncompressedSegmentedTrie` and
`compressedSegmentedTrie` takes about 17 and 21 times as long as a `Set` of the same keys, and about 10 and 12 times as
long as a `Map` from those keys to values, the baseline the [benchmark gallery](../../evidence/benchmarks/README.md)
charts. Those construction ratios compare medians of five p50 latencies from one Vitest run with `--repeats 4` of the
`construct` tests, under Node.js 26.13.1 on an Apple M1 Pro, macOS 14.4.1, arm64. Build once and query many times.

## How it works

Every stored key names a path from the root, one segment per level, and each node holds its children in a `Map` keyed by
the next segment. Shared prefixes are stored once and walked once. `longestPrefix` descends the query as far as the tree
allows, remembers the deepest node that holds an entry, and returns that depth's key and value; the first missing
segment ends the walk, because no deeper stored key can prefix the query. `delete` prunes emptied nodes, so a trie with
a delete history holds the same nodes as one built from the same keys.

The compressed layout applies radix-style path compression to segment runs. A node is created only where keys branch or
end, and the segments between are carried by one edge label. Keys always end at nodes, so storing a key that would end
inside an edge splits the edge around a fresh node, and deleting a key merges a single-child run back into its parent's
edge.

```text
['a','b','c'] -> 1, ['a','b','d'] -> 2         then set ['a','b'] -> 3

uncompressed          compressed               compressed, edge split

root                  root                     root
└── 'a'               └── edge ['a', 'b']      └── edge ['a'] -> 3
    └── 'b'               ├── 'c': 1               └── edge ['b']
        ├── 'c': 1        └── 'd': 2                   ├── 'c': 1
        └── 'd': 2                                     └── 'd': 2
```

Walking a query then costs one `Map` lookup per edge rather than one per segment, and the skipped labels are compared
with `===` instead of being hashed, which is why compression pays on deep keys and barely moves on branchy ones.

## References

- [Radix tree](https://en.wikipedia.org/wiki/Radix_tree), the path-compression technique and its node-splitting
  invariants.
- [PATRICIA — A Machine Method for Processing Text](https://dl.acm.org/doi/10.1145/321439.321447), Morrison's 1968 paper
  that introduced compressed tries.

## License

`knotkit/trie` is available under the [MIT License](../LICENSE).

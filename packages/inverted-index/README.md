# `knotkit/inverted-index`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/inverted-index/)

Build an index over a collection once, then find the records that carry a particular tag, token, or other exact key.
Each result is the record's position in the original input. You can also query several keys together and visit each
matching record once in input order.

## Install

```bash
npm install knotkit
```

`knotkit/inverted-index` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { invertedIndex } from 'knotkit/inverted-index'

const issues = [
  { title: 'Fix login', labels: ['open', 'urgent'] },
  { title: 'Document setup', labels: [] },
  { title: 'Fix export', labels: ['urgent', 'urgent'] },
]
const index = invertedIndex(issues, (issue) => issue.labels)

index.size // 2 distinct labels
index.recordCount // 3 issues
Array.from(index.postings('urgent')) // [0, 2]
Array.from(index.postings('closed')) // []

const titles: string[] = []
index.forEachAny(['urgent', 'open'], (id) => titles.push(issues[id].title))
// titles holds ['Fix login', 'Fix export']
```

The factory accepts any iterable of records, including a generator. It calls `keysOf(record, id)` once per record and
consumes the returned iterable once. Keys use the same equality as `Map`. `NaN` matches `NaN`, and object keys match by
identity. Repeating a key on one record contributes one posting. Records with no keys still occupy an ID. Keep the
original record order if you resolve IDs with `issues[id]`. To reflect edited keys, build a new index.

### Demo

Compare how many posting entries a query reads with the number of unique records it returns and with a full scan.

Run `bun run demo:inverted-index` from the repository root to query two overlapping labels.

![Over 2,048 records, the posting entries a two-tag query reads grow with its matches, from 6 to 1,366, while a full scan always reads 2,048.](./figures/postings-union.png)

The plot sweeps how often the two tags occur. Each point counts the entries across both posting lists and the unique IDs
emitted by `forEachAny`; the demo's own fixture reads 86 entries for 64 matches. These counts describe a query after
index construction. [Index cost](#performance)

## API

```ts
invertedIndex<R, K>(
  records: Iterable<R>,
  keysOf: (record: R, id: number) => Iterable<K>,
): InvertedIndex<K>
```

Construction takes expected O(n + t) time for n records and t yielded keys, plus the selector's own work. Denote the
number of distinct keys by b and the number of distinct (key, record) associations by p. Build workspace and retained
index space are both O(b + p). The index retains its keys and their postings. Records used as keys are retained by
identity.

| Member                             | Result                                                                             | Cost                                                                  |
| ---------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `size`                             | Number of distinct keys                                                            | O(1)                                                                  |
| `recordCount`                      | Number of input records, including records with zero keys                          | O(1)                                                                  |
| `postings(key)`                    | Fresh iterator over matching IDs, ascending and unique                             | O(1) expected lookup, then O(1) per ID                                |
| `keys()`                           | Fresh iterator over keys in first-seen order                                       | O(1) per key                                                          |
| `entries()`, `[Symbol.iterator]()` | Fresh iterator of `[key, postingIterator]` pairs in first-seen key order           | O(1) per key, then O(1) per ID read                                   |
| `forEachAny(keys, visit)`          | Calls `visit(id)` once per record matching at least one key, in ascending ID order | O(q × (u + 1)) time and O(q) workspace for q query keys and u matches |

A missing key yields an empty posting iterator. An empty union query visits nothing. Each iterator and visitor call has
independent traversal state, so nested queries are safe. For example, this reads two posting lists independently even
after advancing the outer iterator:

```ts
const rows = Array.from(index)
Array.from(rows[0][1]) // [0] for 'open'
Array.from(rows[1][1]) // [0, 2] for 'urgent'
```

## Errors

`invertedIndex` throws `InvertedIndexInvalidInputError` with code `MAX_CAPACITY_EXCEEDED` when a record ID or the
posting count exceeds 2³² − 1, or the runtime refuses the key map or packed storage. The final offset must fit even when
every individual record ID is small. Errors from caller-provided iterables, selectors, and visitors propagate to the
caller.

## Performance

The suite compares construction and single-key enumeration against a map of arrays. For a five-key union it compares the
ordered visit with collecting IDs in a set and sorting the result. The input has 8,192 records, each with one unique key
and two shared keys. Reads use indexes built before timing. [Benchmark cases](./__tests__/bench/inverted-index.bench.ts)

Run it from `packages/inverted-index`:

```bash
bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts
```

## How it works

During a single pass over the input, each new key receives an ordinal. The last record ID seen for an ordinal detects
repeated keys within the same record. Prefix sums of the per-key counts locate each posting list in one packed array.
Filling the lists from the back preserves ascending record order.

The packed IDs and offsets independently use 16-bit or 32-bit unsigned integers. With 65,536 associations, the final
offset needs 32 bits even if all record IDs fit in 16 bits. Keys first encountered as the consecutive numbers from zero
address rows directly. If a later key breaks that sequence, construction creates a lookup map and includes the earlier
keys in their original order.

An exact query walks one contiguous range. A union query keeps a cursor for each matching input key, selects the lowest
current ID and advances every cursor at that ID. Its cost depends on how many keys the query supplies and how many
distinct records match. [Implementation](./src/inverted-index.ts)

## References

The [Word Ladder problem](../../problems/word-ladder/README.md) indexes words by masked letter positions. Querying the
union of a word's wildcard patterns returns the word itself and all of its one-letter neighbors. The graph skips the
word's own ID.

## License

[MIT](../LICENSE)

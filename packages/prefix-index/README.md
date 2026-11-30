# `knotkit/prefix-index`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/prefix-index/)

Build a read-only vocabulary once and fetch the first few keys that start with a prefix. Use it for autocomplete,
identifier or path lookup, or expanding a partial token into exact search terms.

## Install

```bash
npm install knotkit
```

`knotkit/prefix-index` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { prefixIndex } from 'knotkit/prefix-index'

const commands = prefixIndex(['cache', 'compile', 'cat', 'cache', 'copy'])
Array.from(commands.keysWithPrefix('ca', 2)) // ['cache', 'cat']
Array.from(commands.keysWithPrefix('co', 1)) // ['compile']
```

For ranked search, build a prefix index from the `keys()` of a [term index](../term-index/README.md). Reuse both indexes
across queries. Choose the expansion limit separately from the document hit limit.

```ts
import { prefixIndex } from 'knotkit/prefix-index'
import { termIndex } from 'knotkit/term-index'

const docs = [
  ['cache', 'setup'],
  ['caching', 'rules'],
  ['queue', 'setup'],
]
const index = termIndex(docs, (tokens) => tokens)
const vocabulary = prefixIndex(index.keys())

const terms = Array.from(vocabulary.keysWithPrefix('cac', 8))
const hits = index.search(terms, { limit: 5 })
```

Normalize keys and queries the same way when the application needs case folding or Unicode normalization. For a longest
stored prefix of a segmented query, use [`knotkit/trie`](../trie/README.md).

### Demo

Run `bun run demo:prefix-index` to search 2,048 generated help titles built from topics, tasks, and platforms. Of the 16
terms that start with “con”, the demo expands up to one, four, or eight. A full title scan counts every article with a
word that starts with “con”. Each row shows the share of those articles found at that cap, along with suggested terms
and an example hit. The plot sweeps every cap from 1 to 16 and compares the alphabetical order `keysWithPrefix` yields
with expanding the most frequent terms first.

![Alphabetical caps of 1, 4, and 8 terms find 4%, 25%, and 50% of the 768 matching articles; taking the most frequent terms first would reach 50% at a cap of 4.](./figures/prefix-expansion.png)

## API

`prefixIndex(input)` consumes an iterable of strings once and snapshots its distinct keys.

| Member                          | Result                                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------ |
| `size`                          | Number of distinct keys                                                                          |
| `keys()`, `[Symbol.iterator]()` | Fresh iterator of all keys in ascending UTF-16 code unit order                                   |
| `keysWithPrefix(prefix, limit)` | Fresh lazy iterator of at most `limit` distinct keys that start with `prefix`, in the same order |

The empty prefix matches every key, including the empty string. A missing prefix and a zero limit both yield no keys.
Pass `size` as the limit to enumerate every match. The limit counts keys, so a search using those keys can still visit
many postings.

## Errors

`PrefixIndexInvalidInputError` carries `INVALID_LIMIT` when the limit is outside the nonnegative safe integers. The
error is thrown when `keysWithPrefix` is called. Errors from the input iterable propagate.

## Performance

Building with n input keys and u distinct keys takes expected O(n) set operations and O(u log(u + 1)) string
comparisons. Retained space is O(u) references. A query returning k results takes O(log(u + 1) + k) string comparisons
and O(1) extra space per iterator, excluding the output. A zero limit requires no comparisons. Comparison cost depends
on string length.

The benchmark compares bounded enumeration against a short-circuiting scan over the same 8,192 sorted keys. Setup
happens before the timed queries.

Run it from `packages/prefix-index`:

```bash
bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts
```

## How it works

All strings beginning with a prefix form a contiguous range in UTF-16 code unit order. Binary search finds the first key
at or after the prefix. The iterator starts there and stops at the first mismatch, at the limit, or when the vocabulary
ends. This also handles prefixes that end in `\uffff`, as the search only needs a lower bound.

### Formal verification

Run `bun run check:structures prefix-index`. The [TLA+ model](../../verification/models/PrefixIndex.tla) checks 1,555
build histories of up to four keys. It derives each expected row by selecting from a fixed ordered vocabulary and
compares six prefixes at four limits, along with full enumeration and `size`.

In a disposable checkout, skipping an exact-prefix key failed after building with `['']`. Ignoring the cap failed with
`['', 'a']`, and walking past the prefix range failed with `['ab']`.

## References

- [ECMAScript string matching](https://tc39.es/ecma262/#sec-string.prototype.startswith)
- [ECMAScript array comparison](https://tc39.es/ecma262/#sec-comparearrayelements)

## License

[MIT](../LICENSE)

# `knotkit/term-index`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/term-index/)

Build a read-only keyword index for a docs site, catalog, or other fixed collection. Supply a token array for each
document and get ranked input positions back, or read exact term counts and document lengths for your own scorer.

## Install

```bash
npm install knotkit
```

`knotkit/term-index` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { termIndex } from 'knotkit/term-index'

const pages = [
  { title: 'Cache guide', text: 'cache cache invalidation rules' },
  { title: 'Setup', text: 'cache setup for teams' },
  { title: 'Queues', text: 'queue jobs' },
]

const tokenize = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
const index = termIndex(pages, (page) => tokenize(page.text))

const hits = index.search(tokenize('Cache'), { limit: 2 })
hits.map(({ id }) => pages[id].title) // ['Cache guide', 'Setup']
Array.from(index.postings('cache'))
// [{ id: 0, count: 2 }, { id: 1, count: 1 }]

const setupOnly = index.search(['cache'], {
  limit: 1,
  eligibleIds: new Set([1]),
})
setupOnly[0].id // 1
```

The same tokenizer serves documents and queries. Terms compare by exact string equality, with case, punctuation and word
boundaries decided by the caller. Combine fields in the selector if they should share one document length. Keep the
input order when resolving IDs, and rebuild after changing the indexed text. For exact tag membership use
[`knotkit/inverted-index`](../inverted-index/README.md). For language analyzers, automatic prefix expansion, or typo
tolerance use a text search engine such as [zbsearch](https://github.com/micheleriva/zbsearch).

To cap prefix expansion yourself, build a [prefix index](../prefix-index/README.md#use) from `index.keys()` and pass the
returned keys to `search`.

### Demo

Run `bun run demo:term-index` to search four sample help articles for “cache”. The demo reports match counts, article
lengths in words, and BM25 scores. Two equally long articles show the effect of repeated matches. Two articles with one
match each show the effect of length. The one-hit filtered search shows how to restrict the result to Operations.

![BM25 scores 0.51 for “cache” twice in 4 words, 0.37 for once in 4 words, and 0.27 for once in 8 words.](./figures/cache-search.png)

## API

`termIndex(records, termsOf)` accepts an iterable of documents and calls `termsOf(record, id)` once for each one. The
selector returns a token array. The index retains vocabulary, postings and lengths. Changes to the original records or
token arrays after the build have no effect.

| Member                    | Result                                                                                                                              |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `size`                    | Number of distinct terms                                                                                                            |
| `documentCount`           | Number of indexed documents, including documents with zero tokens                                                                   |
| `tokenCount`              | Number of token occurrences, including repeats                                                                                      |
| `averageDocumentLength`   | Tokens per document, or zero for an empty corpus                                                                                    |
| `keys()`                  | Fresh iterator of distinct terms in first-seen order                                                                                |
| `documentLength(id)`      | Number of tokens at that input position, or `undefined` for an absent ID                                                            |
| `documentFrequency(term)` | Number of documents containing the term, or zero for a missing term                                                                 |
| `postings(term)`          | Fresh iterator of `{ id, count }` in ascending ID order, empty for a missing term                                                   |
| `search(terms, options?)` | Array of `{ id, score }` for documents matching any exact query term, highest BM25 score first with lower IDs first at equal scores |

`search` counts each distinct query term once. An empty query or a query with no known terms yields an empty array.
`limit` defaults to 10 and may be zero. `eligibleIds` may be a native set, a Knotkit bitset, or any object with
`has(id)` that stays stable during the query. It excludes hits before the limit and leaves corpus statistics intact.
Queries return independent results and leave the index intact.

## Errors

`TermIndexInvalidInputError` carries `INVALID_TERMS` when a token list is anything other than an array of strings,
`INVALID_LIMIT` when the search limit is outside the nonnegative safe integers, or `MAX_CAPACITY_EXCEEDED` when
documents, lengths or posting offsets exceed 32-bit capacity, the total token count would exceed the safe integer range,
or the runtime rejects the packed storage. Caller iterator, selector and eligibility errors propagate.

## Performance

Construction takes expected O(n + t) time for n documents and t token occurrences, in addition to any tokenization. For
v distinct terms and p distinct term–document pairs, build workspace and retained space are both O(n + v + p). Corpus
statistics and document lengths take O(1) to read. Document frequency and posting lookup take expected O(1) time, plus
O(1) per posting read.

Search takes expected O(q + u log(u + 1) + p + c log(k + 1)) time for q query tokens, u distinct known terms, p visited
postings, c eligible matching documents, and k retained hits. Workspace is O(u + c + k). These bounds exclude caller
eligibility checks.

The benchmark measures build time and a three-term top-10 query on 8,192 synthetic documents, with a document scan that
computes the same BM25 scores as the query baseline. Tokenization and index setup are outside the timed query.

Run it from `packages/term-index`:

```bash
bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts
```

## How it works

Each distinct term gets an ordinal. One posting stores the document ID and count together in parallel arrays. Row
offsets delimit contiguous lists and give document frequency by subtraction. A separate column holds the length of each
document. The numbers are packed into unsigned 32-bit columns.

Search visits the postings of the distinct known query terms and sums their BM25 contributions per eligible document.
For a term in a document, with occurrence count `tf`, document frequency `df`, full corpus size `N`, document length
`dl`, and average document length `avgdl`, the contribution is:

```text
log1p((N - df + 0.5) / (df + 0.5)) × (2.2 × tf) / (tf + 1.2 × (0.25 + 0.75 × dl / avgdl))
```

Empty documents enter `N` and `avgdl`. All matching documents have at least one token, so a score is only computed when
`avgdl` is positive. Accumulation uses vocabulary order so permutations of a query produce the same scores. A bounded
heap keeps the best hits and breaks equal scores by lower input position.

### Formal verification

Run `bun run check:structures term-index`. The [TLA+ model](../../verification/models/TermIndex.tla) checks 781
sequences of up to four documents from five token lists. It derives vocabulary, posting counts, document lengths,
frequencies, and one-term ranking independently of the packed representation. It compares one-term ranks by integer
cross multiplication and checks both unfiltered and eligible-ID queries. The replay also compares BM25 scores and
multi-term ordering against a document scan.

The checker caught omitted repeat counts and inverted eligibility after indexing `['a', 'a']` and caught a reversed tie
break after indexing two copies of that document. Each source change was tested in a disposable checkout.

## References

- [Lucene BM25Similarity](https://lucene.apache.org/core/10_3_1/core/org/apache/lucene/search/similarities/BM25Similarity.html)
  for the IDF expression and default `k1 = 1.2`, `b = 0.75`.

## License

[MIT](../LICENSE)

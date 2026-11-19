# ZBSearch inverted indexes

Knotkit's first experiment should pack Word Ladder's posting lists into one integer array and give each list a start and
end offset. ZBSearch shows how a writable search engine can use a different representation once its data is built. Word
Ladder already resolves wildcard keys to integer bucket IDs during construction, so its query path can address a list
directly.
[ZBSearch segment layout](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/trees/frozen.ts#L1-L55)
· [Word Ladder bucket construction](../../problems/word-ladder/src/internal/buckets.ts#L46-L72)

## From text to postings

A posting associates a term with a document ID. ZBSearch's built-in index creates a radix tree per searchable string
field. On insertion, the first occurrence of a token in a field adds the document ID to that token's list. Further
occurrences increment the document's term frequency. A map points from complete terms to posting arrays. Inserting an
already indexed term appends directly, and an exact hit copies its list. The radix tree handles prefix expansion and
typo-tolerant lookup.
[Field index](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/components/index.ts#L469-L475)
·
[Token insertion](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/components/index.ts#L356-L377)
·
[Mutable lookups](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/trees/radix.ts#L679-L709)

Freezing collects a field's terms into a sorted dictionary. Each ordinal identifies a document frequency and two
adjacent byte offsets in a shared postings buffer. Blocks of up to 128 postings store variable-length ID gaps followed
by term frequencies. Updates can put an older ID at the end of a list, so the encoder preserves that order with signed
gaps when needed. Exact lookup binary-searches the dictionary. Prefix lookup finds a contiguous interval. Fuzzy lookup
reuses edit-distance rows along shared prefixes and skips prefixes that exceed the tolerance.
[Segment encoding](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/trees/frozen.ts#L193-L285)
·
[Dictionary searches](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/trees/frozen.ts#L499-L570)

The database stays writable. New entries go into a mutable tail. Removals mark IDs in a deletion bitmap, and an updated
document can reappear in the tail. Queries decode a term's live IDs across segments and append its tail IDs. An explicit
freeze merges live postings into one segment per field. Threshold-triggered freezes add segments until a ninth would be
needed, then compact them. Upstream tests compare this lifecycle with a database that stayed mutable, allowing score
differences up to `1e-9` and permutations inside tied groups.
[Read path](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/components/index.ts#L208-L287)
·
[Deletion bitmap](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/trees/frozen.ts#L85-L100)
·
[Compaction](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/components/index.ts#L2211-L2274)
·
[Parity tests](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/tests/frozen.test.ts#L20-L26)

Matching and ranking have different costs. A multi-token query requiring all terms intersects the smallest candidate
lists first within each field, then scores the survivors. The frozen decoder skips the block directory and materializes
the matching lists. Although the format records score bounds, this path still visits every posting of each matching
term.
[Intersection](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/components/index.ts#L1402-L1449)
·
[Scoring](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/components/index.ts#L1466-L1487)
·
[Decoder](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/trees/frozen.ts#L340-L390)

## What the measurements show

Upstream's matched BM25 runs on an Apple M5 Pro with Node 26.10.0 used 160,000 synthetic passages, a Zipf-distributed
vocabulary of 40,000 words and 200 queries requiring all terms, with ten hits requested. Both configurations excluded
the passage body from stored documents.
[Workload and environment](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/apps/docs/lib/benchmarks/results/large-index-engines.json#L1-L46)
·
[Engine configuration](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/benchmarks/large-index-engines.js#L110-L135)

| Upstream measurement                                  |         Mutable |          Frozen |
| ----------------------------------------------------- | --------------: | --------------: |
| Build, including freeze                               |          6.37 s |          9.01 s |
| Heap used plus array buffers above baseline, after GC |     1,486.5 MiB |        99.9 MiB |
| Process RSS after build                               |     2,499.3 MiB |     2,592.1 MiB |
| Query p50 / p95                                       | 6.37 / 57.47 ms | 3.63 / 23.79 ms |

Freezing took 2.51 s of the 9.01 s build. The retained-memory metric fell by about 93% while process RSS at the same
checkpoint rose. Query timings include dictionary matching, posting retrieval and ranking. The local measurement below
isolates the bytes needed for Word Ladder’s much shorter, ID-only lists.
[Mutable results](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/apps/docs/lib/benchmarks/results/large-index-engines.json#L1063-L1085)
·
[Frozen results](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/apps/docs/lib/benchmarks/results/large-index-engines.json#L1116-L1138)
·
[Memory measurement](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/benchmarks/large-index-engines.js#L250-L258)
·
[Benchmark sequence](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/benchmarks/large-index-engines.js#L311-L337)

## Portability check

I bundled the pinned source for the browser and ran the same bundle under Chrome 157 headless, Node 24.11.0 and Bun
1.4.4. In each runtime, a three-document index produced identical ordered IDs and BM25 scores to a mutable reference on
four queries (exact, prefix, one-edit tolerance and all terms required). The twelve comparisons per runtime covered a
fresh freeze, a frozen deletion plus a new insertion, and another freeze. This checks the public read and write paths on
a small corpus. The performance figures above come from Node.
[Public entrypoints](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/index.ts)

## Measuring the layouts on Knotkit's Word Ladder fixture

I fed the existing wildcard buckets to the upstream `FrozenSegmentBuilder` in lexicographic pattern order, with one
occurrence per word-pattern pair and field length five. Using Bun 1.4.0, I decoded all 20,859 lists and checked each ID
against the original row in order. The 5,757 words produced 28,785 postings. Of the lists, 16,039 had a single ID and
the longest held 13. Every list fits in one ZBSearch block.
[Word list](../../problems/word-ladder/fixtures/sgb-words.txt) ·
[Bucket construction](../../problems/word-ladder/src/internal/buckets.ts) ·
[Upstream encoder](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/trees/frozen.ts#L193-L319)

| Layout on the same rows                                                                                     | Typed-buffer bytes |
| ----------------------------------------------------------------------------------------------------------- | -----------------: |
| Flat 32-bit IDs and 32-bit row offsets                                                                      |            198,580 |
| Flat 16-bit IDs and 16-bit row offsets                                                                      |             99,290 |
| Unsigned variable-length ID gaps and 16-bit byte offsets                                                    |             97,834 |
| ZBSearch frozen segment, including frequencies, block directories, term counts, offsets and document bitmap |            377,301 |

The first two totals are one ID per posting plus one offset per row and a final sentinel, at four or two bytes apiece.
For the gap row, the first ID in each list is encoded relative to zero. Seven payload bits per byte give 56,114 posting
bytes plus 41,720 offset bytes. All IDs and offsets fit in 16 bits on this fixture. The upstream segment used 209,705
encoded bytes, 83,436 count bytes, 83,440 offset bytes and 720 bitmap bytes. Each layout reproduced every row. The
comparison excludes strings, object headers, temporary allocations and the common 115,140-byte word-to-bucket array. It
measures buffer size alone. [Existing layout](../../problems/word-ladder/src/internal/buckets.ts) ·
[Segment fields](https://github.com/micheleriva/zbsearch/blob/a1d95b7ee53f26905bfe04ae129d8192a07998e1/packages/zbsearch/src/trees/frozen.ts#L36-L55)

For Knotkit, start by addressing rows by integer ordinal and packing their IDs contiguously. Keep wide offsets or IDs
available when their respective bounds exceed 65,535. On this fixture, variable-length decoding buys only 1,456 bytes
over the narrow fixed-width layout. The next decision belongs to a comparison with today's separate arrays on retained
memory, construction time and end-to-end traversal, preserving the ascending neighbor order on which path selection
depends. A ranking payload or a mutable tail can earn its place in a workload that consumes it.
[Word Ladder traversal](../../problems/word-ladder/src/implicit-word-graph.ts) ·
[Existing workload](../../problems/word-ladder/__tests__/bench/word-ladder.bench.ts)

isONclust supplies a distinct workload for a future public contract. It reads and updates its term-to-ID index during
clustering, checks duplicate associations on insert, and reports 65.9% singleton lists. That makes inline singleton
storage worth testing for mutable postings. ZBSearch's compressed blocks, term frequencies and mutable tail each answer
a further requirement that can be evaluated if a Knotkit caller needs it.
[isONclust posting lengths](https://github.com/ksahlin/isONclust/blob/1c65682a9ff462aec4ce7873bf76a9754d18c877/rust/src/cluster.rs#L85-L101)
·
[Insertion and lookup](https://github.com/ksahlin/isONclust/blob/1c65682a9ff462aec4ce7873bf76a9754d18c877/rust/src/cluster.rs#L142-L159)

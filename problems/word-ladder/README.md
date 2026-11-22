# `@knotkit/problem-word-ladder`

Shortest word ladders, distance profiles, and connected components over Knuth's Stanford GraphBase five-letter words,
solved over four representations of the same graph: an implicit adjacency that stores no edge, and the three stored
layouts of `knotkit/graph`.

This package is **private, never published, and never built**. It exercises `knotkit/graph` and `knotkit/inverted-index`
on the same dictionary and measures what representing the same edges four ways costs.

## Origin

The `words` graph of Donald Knuth's _The Stanford GraphBase_ (1993): 5,757 five-letter English words, with an edge
between two words that differ in exactly one position. [`fixtures/sgb-words.txt`](./fixtures/sgb-words.txt) is an
unmodified copy of [Knuth's file](https://www-cs-faculty.stanford.edu/~knuth/sgb-words.txt), and
[`fixtures/LICENSE.sgb`](./fixtures/LICENSE.sgb) transcribes the GraphBase copying terms and the source of each one.

The terms permit redistribution on one condition: the file is not changed. It is not changed here, and the dataset suite
pins its SHA-256 so a local edit cannot pass as the upstream file.

The graph definition lives in this package. `knotkit/graph` ships algorithms and storage, not a vocabulary for
five-letter words, and no second package needs one.

### The published figures

| Fact                           | Figure | Source                                                                                                                                         |
| ------------------------------ | -----: | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Words                          |  5,757 | the GraphBase home page and `gb_words.w` in the SGB distribution                                                                               |
| Undirected edges               | 14,135 | the [NetworkX words example](https://networkx.org/documentation/stable/auto_examples/graph/plot_words.html), citing §1.1 of the GraphBase book |
| Connected components           |    853 | printed by the same example                                                                                                                    |
| Words in the largest component |  4,493 | derived here                                                                                                                                   |
| Isolated words                 |    671 | derived here                                                                                                                                   |

The GraphBase sources state the word count and describe the shape qualitatively: `word_components.w` says the words
graph "has one giant component and lots of isolated vertices". They do not state the component count or the size of that
component. The two derived figures come from the brute-force pairwise scan in
[`__tests__/support/oracle.ts`](./__tests__/support/oracle.ts), which shares no code with any solver, and every
representation reports the same numbers.

## Usage

The package is private and has no export map, so a script imports `./src` and reads the fixture by a relative path. Save
this as a `.ts` file in `problems/word-ladder` and run it with `bun` from that directory:

```ts
import { readFileSync } from 'node:fs'
import { __WORD_GRAPH_LAYOUTS, componentSizes, ladderDistribution, parseWords, shortestLadder } from './src'

const dictionary = parseWords(readFileSync('fixtures/sgb-words.txt', 'utf8'))
const graph = __WORD_GRAPH_LAYOUTS['compressed-sparse-row'](dictionary)

shortestLadder(graph, { from: 'chaos', to: 'order' }) // 13 words, chaos first
ladderDistribution(graph, 'chaos').maxDistance // 18, and exactly one word sits that far
componentSizes(graph.adjacency)[0] // 4493, the largest component
```

`parseWords(text)` reads one lowercase word per line. Vertex `i` of every representation is `words[i]`, so the
dictionary fixes the numbering the graph is built over, and every factory keeps it on the graph it returns as
`graph.dictionary`. The two word queries read their words from there rather than taking a dictionary of their own, so a
graph cannot be asked about a second list that numbers other words. A workload that names a word the graph's dictionary
does not hold throws `UNKNOWN_WORD` rather than searching for it.

`shortestLadder` returns the fewest-hops ladder, both ends included, or `undefined` when no ladder joins the two words.
Among equally short ladders it returns the one a breadth-first search that reads neighbors in ascending id finds, which
is why the same call returns the same words on every representation and not merely the same length.

`ladderDistribution` runs one search that reads every vertex, so it costs a whole traversal. `componentSizes` returns
the sizes of the connected components, largest first, where a size of `1` is a word with no neighbor at all.
`componentSizes` and `edgeCount` read no word, so they take `graph.adjacency` or any other `Adjacency`. `edgeCount`
answers the one question the implicit representation cannot answer from storage.

### Terminal demo

Compare the number of words you can reach at each distance from two starting words.

```sh
bun run demo:problem:word-ladder
```

![Cumulative share of the 4,493 words reachable from chaos and from order: half lie within 7 changes of chaos and 11 of order, and every one lies within 18 of chaos and 24 of order](./figures/word-ladder-distances.png)

Breadth-first search groups reachable words by the number of letter changes in the shortest ladder. On the
[Stanford GraphBase dictionary](./fixtures/sgb-words.txt), `chaos` reaches `order` in twelve changes. Use the implicit
graph to avoid storing edges, or packed rows when queries repeatedly traverse the same dictionary.
[Representation trade-offs](#graph-representations)

## Graph representations

`__WORD_GRAPH_LAYOUTS` holds one factory per representation, keyed by the `kind` it reports. Every factory takes the
dictionary and returns a `WordGraph`: that `kind`, the `dictionary` it read, and an `adjacency` that is
`knotkit/graph`'s `Adjacency`. A stored layout puts its own `Graph` there unwrapped, so the algorithms read its storage
directly.

| `kind`                  | Answers a row from                      | Edges stored |
| ----------------------- | --------------------------------------- | ------------ |
| `implicit`              | a wildcard index built at construction  | none         |
| `compressed-sparse-row` | one flat `targets` array plus `offsets` | 28,270 ids   |
| `adjacency-list`        | one sorted slot per vertex in one array | 28,270 ids   |
| `adjacency-matrix`      | one bit per vertex pair                 | 4.1 MB       |

The implicit representation files each word under the `wordLength` keys that mask one of its letters, such as `w_rds`.
Two words are one letter apart exactly when they share a key, so a row is the merge of five sorted bucket lists. It
stores no edge, and it still answers every row in ascending vertex id, so a search makes the same choices on all four
representations and the answers are byte-equal.

A build assigns a numeric key to each of the 20,859 wildcard patterns. The reverse lookup holds five keys per word.
`knotkit/inverted-index` stores the 28,785 corresponding vertex IDs in a single array plus 20,860 row offsets. All three
arrays fit in 16-bit integers on this fixture and total 156,860 bytes. A neighbor visit takes the ascending union of its
word's five keys and skips its own ID. Each visit owns its cursors so the callback can start another walk. Stored graph
layouts enumerate the pairs in each posting list during construction. [Bucket adapter](./src/internal/buckets.ts) ·
[Public posting-list API](../../packages/inverted-index/README.md)

A vertex outside `0 … size - 1` raises `INVALID_VERTEX` from every representation, but from two classes: the implicit
one throws this package's `WordLadderInvalidInputError` and the stored layouts throw `knotkit/graph`'s
`GraphInvalidInputError`, because each package reports its own failure. Match on the code when sweeping the table.

## Correctness

Run the suites independently:

```bash
bun --bun run --filter @knotkit/problem-word-ladder test:unit
bun --bun run --filter @knotkit/problem-word-ladder test:integration
bun --bun run --filter @knotkit/problem-word-ladder bench
```

The unit suite covers parsing and its error codes, the neighbor walk, the layout table, and the three workloads on
hand-written dictionaries. Fast-check generates dictionaries of one to twelve three-letter words and checks four
properties against the brute-force oracle: the edge count, the component sizes, the shortest ladder between two words,
and the distance profile from one word. Every property asserts that all four representations agree before it asserts
anything about the expected answer, and the ladder is compared word for word, so a search that returns a different
equally short ladder fails.

The integration suite pins the fixture inventory, the upstream SHA-256, and the file order the vertex numbering depends
on. It then checks the published figures above on every representation, the distance profile from `chaos` against the
pairwise scan, the ladder from `chaos` to `order` and the one from `nodes` to `graph` word for word against it, the
absence of a ladder between `pound` and `marks`, and agreement across all four representations on 24 seeded word pairs
from the largest component. The budget is fixed rather than timeout-driven, and the complete `test` script runs in about
4 seconds on the benchmark machine.

## Benchmarks

The suite parses the word list once and builds all four representations once, before any timed body. The ladder rows run
16 word pairs drawn once with seed `20261117` from the largest component, and every row answers the same work on every
representation. Counts are fixed at 25 measured iterations plus five warmups for the build rows, and 50 plus five for
the query rows; `time` is `0`, so no row stops on a clock.

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision. On
an Apple M1 Pro with macOS 14.4.1 and Bun 1.4.0, three runs each compared the per-bucket arrays at
[`7ff467d`](https://github.com/jkomyno/knotkit/tree/7ff467dcedd3618f011dd0b93a6394ae29d5a538/problems/word-ladder) with
packed postings. The six runs used the order old, packed, packed, old, old, packed. Each cell below is the median of
three run means in milliseconds. The graph and queries are identical in both revisions.
[Benchmark cases](./__tests__/bench/word-ladder.bench.ts)

| Layout                                            | Build | 16 shortest ladders | Distribution from `chaos` | Component sweep |
| ------------------------------------------------- | ----: | ------------------: | ------------------------: | --------------: |
| Implicit, previous per-bucket arrays              |  4.60 |               13.91 |                      2.24 |            2.24 |
| Implicit, packed postings                         |  7.11 |               14.12 |                      2.34 |            2.50 |
| Compressed sparse row, built from packed postings |  9.36 |                0.79 |                      0.30 |            0.17 |
| Adjacency list, built from packed postings        |  9.59 |                0.78 |                      0.31 |            0.21 |
| Adjacency matrix, built from packed postings      | 10.84 |                6.17 |                      1.28 |            1.40 |

The implicit graph paid 2.51 ms more at build time to pack its rows. The 16-pair search times overlapped between runs.
The component sweep took 0.26 ms longer at the median. Stored layouts also pay packing and pair enumeration during
construction. For example, the previous compressed sparse row build took 5.52 ms. Once built, it answered the same 16
ladders in 0.83 ms. For repeated searches over this dictionary, storing the edges pays for itself within that 16-pair
sample. These timings include Vitest's module runner.

### Retained memory

| Implicit graph representation | Bytes retained per graph |
| ----------------------------- | -----------------------: |
| Previous per-bucket arrays    |                4,972,684 |
| Packed postings               |                  161,259 |

The packed graph retained **96.8% less memory**. The harness parses the dictionary before taking its baseline, keeps 16
graphs over that shared dictionary reachable, and measures the change in Node's `heapUsed + arrayBuffers` after two full
garbage collections at each checkpoint. The table gives the median of three fresh Node 26.8.1 processes per version,
rounded to the nearest byte. This measures the graph after construction. Peak build memory and process RSS are separate
quantities. [Retained-memory harness](./__tests__/bench/retained-memory.mjs)

Run the timing suite from this directory with `bun --bun run bench --reporter=verbose`. To reproduce the retained memory
measurement from the repository root:

```bash
bun build problems/word-ladder/__tests__/bench/retained-memory.mjs --target=node \
  --conditions=@knotkit/source --outfile=/tmp/word-ladder-memory.mjs
node --expose-gc /tmp/word-ladder-memory.mjs problems/word-ladder/fixtures/sgb-words.txt
```

## Layout

```text
fixtures/    the upstream word list and the GraphBase copying terms
src/         dictionary, wildcard index, four representations, workloads, errors
__tests__/
  unit/      examples and fast-check properties against a brute-force oracle
  dataset/   provenance guards, the published figures, and the four-way agreement sweep
  bench/     build cost and per-query cost per representation
```

## License

[MIT](../../LICENSE). The vendored word list retains its [GraphBase copying terms](./fixtures/LICENSE.sgb), which permit
redistribution of unchanged copies.

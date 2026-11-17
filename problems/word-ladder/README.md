# `@knotkit/problem-word-ladder`

Shortest word ladders, distance profiles, and connected components over Knuth's Stanford GraphBase five-letter words,
solved over four representations of the same graph: an implicit adjacency that stores no edge, and the three stored
layouts of `@knotkit/graph`.

This package is **private, never published, and never built**. It exists to exercise a published Knotkit structure
inside a real graph workload, and to measure what representing the same edges four ways costs.

## Origin

The `words` graph of Donald Knuth's _The Stanford GraphBase_ (1993): 5,757 five-letter English words, with an edge
between two words that differ in exactly one position. [`fixtures/sgb-words.txt`](./fixtures/sgb-words.txt) is an
unmodified copy of [Knuth's file](https://www-cs-faculty.stanford.edu/~knuth/sgb-words.txt), and
[`fixtures/LICENSE.sgb`](./fixtures/LICENSE.sgb) transcribes the GraphBase copying terms and the source of each one.

The terms permit redistribution on one condition: the file is not changed. It is not changed here, and the dataset suite
pins its SHA-256 so a local edit cannot pass as the upstream file.

The graph definition lives in this package. `@knotkit/graph` ships algorithms and storage, not a vocabulary for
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

```ts
import {
  WORD_GRAPH_LAYOUTS,
  componentSizes,
  ladderDistribution,
  parseWords,
  shortestLadder,
} from '@knotkit/problem-word-ladder'

const dictionary = parseWords(text)
const graph = WORD_GRAPH_LAYOUTS['compressed-sparse-row'](dictionary)

shortestLadder(dictionary, graph, { from: 'chaos', to: 'order' }) // 13 words, chaos first
ladderDistribution(dictionary, graph, 'chaos') // counts per distance, 18 at the far end
componentSizes(graph)[0] // 4493, the largest component
```

`parseWords(text)` reads one lowercase word per line. Vertex `i` of every representation is `words[i]`, so the
dictionary fixes the numbering the graph is built over. A workload that names a word the dictionary does not hold throws
`UNKNOWN_WORD` rather than searching for it.

`shortestLadder` returns the fewest-hops ladder, both ends included, or `undefined` when no ladder joins the two words.
Among equally short ladders it returns the one a breadth-first search that reads neighbors in ascending id finds, which
is why the same call returns the same words on every representation and not merely the same length.

`ladderDistribution` runs one search that reads every vertex, so it costs a whole traversal. `componentSizes` returns
the sizes of the connected components, largest first, where a size of `1` is a word with no neighbor at all.
`edgeCount(adjacency)` answers the one question the implicit representation cannot answer from storage.

## Graph representations

`WORD_GRAPH_LAYOUTS` holds one factory per representation, keyed by the `kind` it reports. Every factory takes the
dictionary and returns a `WordGraph`, which is `@knotkit/graph`'s `Adjacency` plus that `kind`.

| `kind`                  | Answers a row from                      | Edges stored |
| ----------------------- | --------------------------------------- | ------------ |
| `implicit`              | a wildcard index built at construction  | none         |
| `compressed-sparse-row` | one flat `targets` array plus `offsets` | 28,270 ids   |
| `adjacency-list`        | one growable typed array per vertex     | 28,270 ids   |
| `adjacency-matrix`      | one bit per vertex pair                 | 4.1 MB       |

The implicit representation files each word under the `wordLength` keys that mask one of its letters, such as `w_rds`.
Two words are one letter apart exactly when they share a key, so a row is the merge of five sorted bucket lists. It
stores no edge, and it still answers every row in ascending vertex id, so a search makes the same choices on all four
representations and the answers are byte-equal.

The wildcard index costs two ids per word per position, one in `rowOf` and one in the bucket rows, or 57,570 ids for
this dictionary. The edge list it stands in for costs two ids per edge, or 28,270 ids. At an average degree of 4.91
against five letters the index is 2.0 times the size of the edges it replaces, so on these words the implicit
representation buys no memory back either. It would only win above an average degree of ten, where two ids per edge
outweigh two ids per letter.

A vertex outside `0 … size - 1` raises `INVALID_VERTEX` from every representation, but from two classes: the implicit
one throws this package's `WordLadderInvalidInputError` and the stored layouts throw `@knotkit/graph`'s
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

Measured on an Apple M1 Pro, macOS 14.4.1, Bun 1.4.0, running `bun --bun run bench --reporter=verbose` on an otherwise
idle machine.

These figures are historical. Re-run `bun --bun run --filter @knotkit/problem-word-ladder bench` on the target hardware
before using them for a runtime decision. Times are arithmetic means in milliseconds; lower is better.

A second run of the same suite on the same machine kept every row within a factor of 1.9 and kept the query ordering
exactly. The build rows are the exception: the three non-matrix rows came within 0.2 ms of each other in this run and
2.4 ms apart in the other, so treat their order as noise.

### Build cost

| Representation          | Mean (ms) |
| ----------------------- | --------: |
| `compressed-sparse-row` |  **5.36** |
| `implicit`              |      5.48 |
| `adjacency-list`        |      5.52 |
| `adjacency-matrix`      |      7.13 |

Every representation pays the same wildcard index, because that index is how the edges are found. The implicit row is
the index alone. The three stored rows are the index plus the materialised edges plus the layout's own construction, and
they land within 0.2 ms of the implicit one, so on this dictionary materialising 14,135 edges is not what the build pays
for. The matrix is the one build that separates, at 1.6 ms more, because it allocates and fills its 4.1 MB buffer.

### Query cost

`shortestLadder` over 16 seeded pairs:

| Representation          | Mean (ms) |
| ----------------------- | --------: |
| `compressed-sparse-row` |  **0.87** |
| `adjacency-list`        |      1.25 |
| `adjacency-matrix`      |      6.53 |
| `implicit`              |     11.09 |

`ladderDistribution` from `chaos`, one traversal of the whole component:

| Representation          | Mean (ms) |
| ----------------------- | --------: |
| `compressed-sparse-row` |  **0.17** |
| `adjacency-list`        |      0.24 |
| `adjacency-matrix`      |      1.10 |
| `implicit`              |      1.87 |

`componentSizes`, one traversal of the whole graph:

| Representation          | Mean (ms) |
| ----------------------- | --------: |
| `compressed-sparse-row` |  **0.20** |
| `adjacency-list`        |      0.25 |
| `adjacency-matrix`      |      1.62 |
| `implicit`              |      2.01 |

### When storing the graph pays for itself

The build rows came within 2.2 ms of each other, and in the other run the implicit row was not even the cheapest. Call
the storage premium "at most 2 ms". The queries are where the difference shows: one 16-pair ladder sample saves 10.2 ms
against the implicit row, one full distance profile 1.7 ms, and one component sweep 1.8 ms.

So storing pays for itself inside the first query of every workload measured here. Once the graph is built, the implicit
row is 12.7 times slower on the ladder sample, 11.3 times on the distance profile, and 10.0 times on the component
sweep. The compressed sparse row is the layout to pick for a workload like this one; the matrix is worth its build only
when the graph is dense enough that a row scan beats a row walk, which 4.91 neighbors per word does not reach.

The implicit representation is not a memory win either: its index costs 57,570 ids and the edge list it replaces costs
28,270. It would only win above an average degree of ten. What it does buy is a graph a caller never has to build, which
matters when the word list is short enough that one search is the whole program, or when the edges cannot be enumerated
ahead of the first query.

Three caveats bound all of the above. It is one machine, one seed, and one word list. The `implicit` rows also pay an
export getter per neighbor inside Vitest's module runner, which a bundled build would not charge. And the whole suite is
one measurement of a graph whose largest component is 4,493 vertices, so nothing here generalizes to a much larger
dictionary without re-measuring.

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

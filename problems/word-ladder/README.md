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

The package is private and has no export map, so a script imports `./src` and reads the fixture by a relative path. Save
this as a `.ts` file in `problems/word-ladder` and run it with `bun` from that directory:

```ts
import { readFileSync } from 'node:fs'
import { WORD_GRAPH_LAYOUTS, componentSizes, ladderDistribution, parseWords, shortestLadder } from './src'

const dictionary = parseWords(readFileSync('fixtures/sgb-words.txt', 'utf8'))
const graph = WORD_GRAPH_LAYOUTS['compressed-sparse-row'](dictionary)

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

## Graph representations

`WORD_GRAPH_LAYOUTS` holds one factory per representation, keyed by the `kind` it reports. Every factory takes the
dictionary and returns a `WordGraph`: that `kind`, the `dictionary` it read, and an `adjacency` that is
`@knotkit/graph`'s `Adjacency`. A stored layout puts its own `Graph` there unwrapped, so the algorithms read its storage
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

Counted as id payload alone, the wildcard index holds two ids per word per position, one in `rowOf` and one in the
bucket rows, or 57,570 ids for this dictionary. The edge list it stands in for holds two ids per edge, or 28,270 ids, so
at an average degree of 4.91 the index carries 2.0 times the payload of the edges it replaces.

That ratio compares payloads, not retained memory. The index keeps its bucket rows as 20,859 separate `Int32Array`s,
16,039 of them holding a single id, plus the array that holds them, so most rows cost more in object and backing-store
overhead than in ids. The compressed sparse row keeps 5,758 row offsets beside its targets, and the adjacency list keeps
a start, an end, and a capacity per vertex. Those costs grow with the bucket count and the vertex count rather than with
the ids, so no average degree read off the payload says when the implicit representation would use less memory. Settling
that needs a retained-heap measurement, which this package does not take.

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

A second run of the same suite on the same machine reproduced every row within a factor of 1.3, with
`compressed-sparse-row` fastest on all three workloads in both runs.

### Build cost

| Representation          | Mean (ms) |
| ----------------------- | --------: |
| `implicit`              |  **5.80** |
| `adjacency-list`        |      6.70 |
| `compressed-sparse-row` |      6.84 |
| `adjacency-matrix`      |      6.89 |

Every representation pays the same wildcard index, because that index is how the edges are found. The implicit row is
the index alone. The three stored rows are the index plus the materialised edges plus the layout's own construction, and
all four land within 1.1 ms of each other, so on this dictionary materialising 14,135 edges does not separate the build
from run-to-run noise. The matrix is the only build that allocates and fills a 4.1 MB buffer; it sat 0.05 ms above the
compressed sparse row here and 1.6 ms above it in a later run, which is how much the row order is worth.

### Query cost

`shortestLadder` over 16 seeded pairs:

| Representation          | Mean (ms) |
| ----------------------- | --------: |
| `compressed-sparse-row` |  **1.07** |
| `adjacency-list`        |      1.62 |
| `adjacency-matrix`      |      8.04 |
| `implicit`              |     13.38 |

`ladderDistribution` from `chaos`, one traversal of the whole component:

| Representation          | Mean (ms) |
| ----------------------- | --------: |
| `compressed-sparse-row` |  **0.16** |
| `adjacency-list`        |      0.27 |
| `adjacency-matrix`      |      1.35 |
| `implicit`              |      2.09 |

`componentSizes`, one traversal of the whole graph:

| Representation          | Mean (ms) |
| ----------------------- | --------: |
| `compressed-sparse-row` |  **0.24** |
| `adjacency-list`        |      0.28 |
| `adjacency-matrix`      |      1.82 |
| `implicit`              |      2.17 |

### When storing the graph pays for itself

Materialising the edges costs at most about 2.5 ms, which is the widest the four build rows came apart across the runs
measured. The queries are where the difference shows: one 16-pair ladder sample saves 12.3 ms against the implicit row,
one full distance profile 1.9 ms, and one component sweep 1.9 ms.

So storing pays for itself inside the first ladder sample, and within two traversals on the two workloads that read
every vertex. Once the graph is built, the implicit row is 12.5 times slower on the ladder sample and 12.7 times on the
distance profile, and 8.9 times on the component sweep. For a workload shaped like this one the compressed sparse row is
the layout to pick. The matrix is worth its build only when a row scan beats a row walk, which 4.91 neighbors per word
does not reach.

The implicit representation does not win on payload either: its index holds 57,570 ids against the 28,270 of the edge
list it replaces, and its per-row overhead is not measured here. What it does buy is a graph a caller never has to
build, which matters when the word list is short enough that one search is the whole program, or when the edges cannot
be enumerated ahead of the first query.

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

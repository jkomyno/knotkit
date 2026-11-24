# `@knotkit/problem-nearest-neighbors`

Find the nearest vectors by squared Euclidean distance. Two IVF-Flat layouts isolate the cost of gathering coordinates
by record position versus scanning a cluster contiguously. Residual IVF-PQ searches the same clusters using compressed
vector codes. Disk-backed IVF-PQ can search a supplied set of eligible IDs. HNSW searches a hierarchy of in-memory
proximity graphs. DiskANN traverses a disk-backed Vamana graph, scoring its frontier with PQ. An exhaustive scan
supplies the exact answer.

## Origin

This private workload uses Knotkit's packed inverted index for cluster membership and its binary max-heap for bounded
top-k selection. The coarse inverted file and residual encoding follow the algorithms described in the
[Faiss index guide](https://github.com/facebookresearch/faiss/wiki/Faiss-indexes) and the
[IVF-PQ reference](https://faiss.ai/cpp_api/struct/structfaiss_1_1IndexIVFPQ.html).

## Usage

From a test or workload in this directory:

```ts
import { NeighborCount, exhaustiveFlat, invertedFileFlat, invertedFileProductQuantization } from './src'

const vectors = [
  [0, 0],
  [10, 10],
  [1, 0],
  [11, 10],
]
const flat = invertedFileFlat(vectors, { clusters: 2 })
const pq = invertedFileProductQuantization(vectors, { clusters: 2, subquantizers: 2, codewords: 2 })

const k = NeighborCount.make(2)
flat.search([1, 0], { k, probes: 1 })
// { neighbors: [{ id: 2, squaredDistance: 0 }, { id: 0, squaredDistance: 1 }], candidates: 2 }

pq.search([1, 0], { k, probes: 1 })
exhaustiveFlat(vectors).search([1, 0], k)
```

Every hit carries its zero-based position in the build input. Results sort by ascending squared distance, then position.
Search returns up to `k` hits. A query visiting small or empty lists can return fewer. A valid query with `k: 0` scores
zero candidates. Each index takes a snapshot at construction.

Provide at least one vector with at least one coordinate. Vectors and queries must have the same dimension `d` and
finite coordinates of magnitude at most `sqrt(Number.MAX_VALUE / d) / 8`, to keep residual distance calculations finite.
`clusters` ranges from one to the number of training vectors, and `probes` from one to `clusters`. Invalid corpora,
queries, and options raise `NearestNeighborsInvalidInputError` with `INVALID_VECTORS`, `INVALID_QUERY`, or
`INVALID_OPTIONS`. Oversized posting lists propagate `InvertedIndexInvalidInputError` with `MAX_CAPACITY_EXCEEDED`.

### Terminal demo

Compare held-out recall and latency across methods on the same set of queries.

```sh
bun run demo:problem:nearest-neighbors
```

![Left: on the held-out SIFT10K queries, HNSW at width 32 reaches 99.4% recall at 0.21 ms p95, 7.1 times faster than exhaustive search, while IVF-Flat with 4 probes is both slower and less accurate. Right: on the 2,048-vector synthetic fixture, HNSW reaches 100% recall scoring 179 vectors per query, while clustered IVF-Flat needs 1,065.](./figures/sift10k-recall-latency.png)

The historical comparison uses the same 50 held-out SIFT10K queries for every setting. The left panel reads
[the recorded run](./__tests__/bench/results/hnsw-sift10k.json): HNSW at width 32 reached 99.4% recall at 0.21 ms p95,
the median of three Bun 1.4.4 processes on an Apple M1 Pro. The right panel is computed when the demo runs: it sweeps
HNSW search width and IVF probe count on the 2,048 × 8 synthetic fixture and counts vectors scored per query, which,
unlike latency, does not vary between runs. HNSW reaches 100% held-out recall@10 at 179 vectors per query; clustered
IVF-Flat needs 1,065. The demo also runs a small local query through IVF-Flat and exhaustive search.
[Benchmark settings and results](#in-memory-hnsw)

## Layouts

| Factory                           | Retained vector payload                                               | Candidate scoring                                                                   |
| --------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `invertedFileFlat`                | Float64 coordinates in input order                                    | Read the posting IDs, then gather their vectors.                                    |
| `invertedFileFlatClustered`       | Float64 coordinates contiguous within each cluster, plus original IDs | Scan one contiguous range per selected cluster.                                     |
| `invertedFileProductQuantization` | One byte per subquantizer per vector, plus shared codebooks           | Sum lookup-table entries for each code using the query's residual for that cluster. |

Each factory seeds the first coarse centroid with the first row, then selects the row furthest from its nearest existing
centroid. Lloyd updates stop at convergence or the `iterations` budget (default 12). Empty clusters keep their centers.
Distance ties select the earlier centroid. Search scores every centroid to select the nearest `probes`.

The product quantizer subtracts each vector's assigned coarse centroid and splits the residual into `subquantizers`
equal-width blocks. Each block trains its own codebook shared across all clusters. `subquantizers` must divide the
dimension, and `codewords` ranges from one to the smaller of 256 and the corpus size. Codes occupy a full byte even with
fewer than 256 entries. At query time the scanner scores the reconstructed vectors using asymmetric distance
computation. Probing all clusters gives exact global neighbors for IVF-Flat. IVF-PQ can still lose neighbors through
quantization.

For `c` clusters, `p` probes, dimension `d`, and `s` candidates, routing costs O(c × (d + log(p + 1))). Flat scoring
costs O(s × (d + log(k + 1))). With `m` subquantizers and `w` codewords, PQ scoring costs O(p × w × d + s × (m + log(k +
1))). The `candidates` counter counts individual vectors or codes scored and excludes centroid routing and lookup-table
preparation.

## HNSW

```ts
import { NeighborCount, hnsw } from './src'

const index = hnsw(vectors)
const { neighbors, candidates } = index.search(query, { k: NeighborCount.make(10) })
```

HNSW inserts vectors in input order and samples their maximum levels using a seed. Queries descend greedily through the
upper levels, then search the base graph best-first. `searchWidth` bounds the retained candidates at the base and
defaults to the larger of 32 and the requested result count capped at corpus size. Distances are squared Euclidean. A
vector visited on several levels is scored once per query.

The build options are `degree` (M, default 16), `buildWidth` (efConstruction, default at least 64 and at least M), and
`seed` (default 0). The index retains a Float64 snapshot, two Uint32 offset arrays, the packed outgoing IDs, and a
four-byte entry ID. `residentBytes` reports that numerical payload. Build and query scratch and runtime object overhead
are additional.

Reciprocal pruning can leave directed links. Widening a query explores more of its reachable component. For example,
inserting 12 identical vectors with degree 2, build width 5, and seed 0 leaves only IDs 0–4 reachable from the query's
base entry, even at width 12. Callers that need exactly k neighbors for every valid corpus can use the exhaustive index.
[Duplicate-vector regression](./__tests__/unit/hnsw.test.ts).

## DiskANN

```ts
import { NeighborCount, diskAnn } from './src'

await using index = await diskAnn(vectors, { ramBudgetBytes: 512 * 1024 })
const { neighbors, pageReads } = await index.search(query, { k: NeighborCount.make(10) })
```

The builder creates a seeded directed graph, visits vertices in shuffled order, and prunes outgoing and reverse edges in
two passes. The first pass uses `alpha = 1`, the second uses the configured multiplier (default 1.2). The entry vertex
is the input vector nearest the corpus mean. Duplicate vectors can produce disconnected components during pruning. A
final breadth-first walk links any remaining components while preserving existing tree paths and the degree bound.
[DiskANN, algorithms 1–3 and §3](https://papers.nips.cc/paper_files/paper/2019/file/09853c7fb1d3f8ee67a61b6bf4a7f8e6-Paper.pdf).

Each file record holds the full-precision vector and its outgoing IDs. DiskANN trains product codes directly on the
coordinates so it can score any vertex from the same query lookup table. Search expands a beam of unvisited vertices,
coalesces reads that share a block, and ranks expanded vertices by their exact distance. Routing uses approximate
distances, so a narrow search can miss a closer vertex. A full-width traversal can reach every vertex.

`degree` defaults to 16 (bounded by available neighbors), `buildWidth` to at least 48, and `seed` to zero. The default
quantizer uses four equal subspaces when the dimension is divisible by four, one otherwise, and up to 16 codewords. At
query time `searchWidth` defaults to at least 32 and covers the requested result count up to the corpus size.
`beamWidth` defaults to four or the available width. Larger widths spend more compute and reads on recall.

This is a single-partition, in-memory build for a static workload. The returned index owns a temporary file. Call
`await index.close()` or use `await using`. Closing waits for outstanding queries and removes the file. Searches issued
after close reject with `INDEX_CLOSED`. Short files reject with `INCOMPLETE_IO`. Native filesystem failures propagate.

## Filtered disk IVF-PQ

```ts
import { NeighborCount, diskInvertedFileProductQuantization } from './src'

await using index = await diskInvertedFileProductQuantization(vectors, {
  clusters: 16,
  subquantizers: 4,
  codewords: 16,
  ramBudgetBytes: 512 * 1024,
})
const { neighbors, candidates, quantizedCandidates, pageReads } = await index.search(query, {
  k: NeighborCount.make(10),
  eligibleIds: matchingIds,
  rerank: 256,
})
```

Supply an iterable of original input IDs, such as Knotkit's bitmap or the result of a postings query. IDs start at zero,
and duplicates count once. The index reads every eligible row exactly when the unique set fits the rerank budget.
Otherwise it scores only eligible codes, using each row's cluster for its residual lookup table, and reads the best
`rerank` rows at full precision. Final ties favor lower input IDs. An empty filter returns an empty result.

Filtered searches default to a rerank budget of at least 64, raised to cover `k` up to the corpus size. An explicit
budget must cover the smaller of `k` and the eligible count. For unfiltered search, supply `probes` in place of
`eligibleIds`. The unfiltered budget must cover the smaller of `k` and the corpus size. It defaults to that count, with
a minimum of one. The returned counters distinguish exact scores, PQ scores, and 4 KiB page requests. The resident byte
budget covers the packed numerical index and file cache. The query uses scratch space for its unique IDs and one PQ
lookup table per eligible cluster when quantized scoring is needed.

The index owns a temporary file until `close()` or async disposal. See the
[filtered-search experiment](./research/filter-aware-vector-search.md) for the recall and read-work tradeoffs.

## Correctness

The dataset suite generates 2,048 eight-dimensional corpus vectors and 64 held-out queries from independently seeded
streams over 24 overlapping boxes. It pins the center fixture and both generated datasets by SHA-256. Full-coverage Flat
searches must agree with a separate exhaustive distance-and-sort oracle, including ties. A hand-reconstructed lossy PQ
example checks reported scores independently of the encoder and the query lookup tables.

```sh
bun --bun run test:unit
bun --bun run test:integration
bun run quality
```

### Comparison with the reference algorithms

| Implementation        | What was checked against the source                                                                                                                                                                                                                                                       | Choices in this implementation                                                                                                                                                                |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Packed inverted index | Entries for each key are unique record positions in increasing order. Merging lists implements Boolean OR. [Stanford IR lecture](https://web.stanford.edu/class/cs276/handouts/lecture1-intro-handout-1-per.pdf)                                                                          | IDs follow input order. Typed columns store offsets and positions.                                                                                                                            |
| IVF-Flat              | Both layouts probe nearest coarse centroids and score every vector in the selected lists at full precision. [Douze et al., §5.1](https://arxiv.org/pdf/2401.08281)                                                                                                                        | One layout gathers coordinates by original ID. The other packs full vectors by cluster.                                                                                                       |
| IVF-PQ                | Each subspace learns a shared codebook over coarse residuals. Queries build per-cluster asymmetric distance tables and sum the entries selected by a code. [Jégou et al.](https://doi.org/10.1109/TPAMI.2010.57)                                                                          | Codes use one byte per subspace. The disk benchmark reranks the shortlist against full vectors.                                                                                               |
| DiskANN / Vamana      | Two-pass robust pruning and reverse edges build the graph. Beam search routes on PQ scores and reranks expanded records exactly. [Subramanya et al., algorithms 1–3 and §3](https://papers.nips.cc/paper_files/paper/2019/file/09853c7fb1d3f8ee67a61b6bf4a7f8e6-Paper.pdf)                | The entry is nearest to the arithmetic mean. This can differ from the paper's Euclidean medoid. The build repairs disconnected components, and all disk layouts use a common LRU cache.       |
| HNSW                  | Insertion passes the full candidate set down overlapping layers. Layer search uses separate nearest-first expansion and bounded worst-first result heaps. The diversity heuristic prunes reverse edges. [Malkov and Yashunin, algorithms 1, 2, 4 and 5](https://arxiv.org/pdf/1603.09320) | Level normalization is 1/ln(M). Candidate extension is off, pruned candidates backfill unused slots, and equal distances favor smaller IDs. The static build packs adjacency after insertion. |

During a one-time paper review, an independent, unpacked HNSW reference matched all 612 ordered top-five results on nine
seeded graphs, including 3,060 checks of individual distances. The independent IVF comparison covered 1,440 full-probe
method/query results and a separate lossy residual-code fixture. An exhaustive packed-postings check covered 1,792
ordered unions. The ongoing HNSW property tests compare generated inputs with an exhaustive oracle and exercise the
directed-reachability case above. [HNSW tests](./__tests__/unit/hnsw.test.ts).

## Formal verification

Run `bun run check:structures nearest-neighbors` from the repository root. TLA+ checks ordered IDs, scores, and
candidate counts from the public search APIs over 192 build histories across ten scenarios.

| Index                            | Finite domain and property                                                                                                                                                                                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Both IVF-Flat layouts and IVF-PQ | Start with two pairs of 2D points. Append up to two pairs in either cluster and either order. The cluster means stay fixed. Compare one- and two-probe rankings, including a centroid tie. One codeword per subspace reconstructs each list's center. Two represent both residuals exactly. |
| Filtered disk IVF-PQ             | On the same 21 corpora, compare exact and PQ shortlist rankings under far-cluster, alternating-ID, all-match, and empty filters. Check tie order, zero and oversized requests, and counts in both scoring stages.                                                                           |
| DiskANN and dense HNSW           | Search the same 21 corpora per layout at full width. DiskANN traverses a degree-two graph with a single PQ codeword and reranks exact records. HNSW has enough links for every vertex. Both agree with independently ranked input coordinates.                                              |
| Width-one HNSW                   | On a line of up to seven vertices with degree two, each new point links to its two predecessors once both exist. Four queries check nearest IDs, midpoint ties and distinct IDs scored. One seed gives a single layer. Another routes between IDs 0 and 4 above the base.                   |
| Pruned HNSW                      | Four to ten coincident vertices share a single layer. With degree two, at most the first five vertices are reachable from ID zero. Width one and full width both check the scored count and the reachable result IDs.                                                                       |

The separate Dafny proof covers arbitrary finite directed base graphs. At full width HNSW recovers the top k among the
vertices reachable from its entry. Bounded-width admission retains the best IDs encountered. Claims about recall on real
data still come from the held-out benchmarks. Run `bun run check:proofs` with Dafny 4.11.0.
[Proof and assumptions](../../verification/proofs/README.md#hnsw-search) ·
[Implementation replay](../../verification/nearest-neighbors.mjs)

As a negative control, changing the HNSW early-stop comparison from `>` to `>=` failed on the initial four-point corpus.
Skipping upper-layer descent failed after appending the first gap of one to the line corpus. For filtered disk IVF-PQ,
skipping the exact path failed on the initial corpus. Scoring against the wrong centroid failed after appending one pair
in each cluster.

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision. The
fixture uses center seed 20261118, corpus seed 20261119, and query seed 20261120. Each row uses 16 coarse centroids, six
Lloyd updates at most, and k = 10. PQ uses four subquantizers and 16 codewords per subspace, or four code bytes per
vector. Each Flat vector occupies 64 coordinate bytes. Both figures exclude IDs, routing, and codebooks.

| Probes | Mean candidates per query | Flat recall@10 (both layouts) | PQ recall@10 |
| -----: | ------------------------: | ----------------------------: | -----------: |
|      1 |                     134.7 |                        74.69% |       59.22% |
|      4 |                     536.2 |                        97.50% |       67.34% |
|     16 |                     2,048 |                       100.00% |       68.28% |

Recall@10 is the mean fraction of the exact ten nearest IDs recovered. Run `bun run quality` to reproduce the table. The
timing suite builds all indexes outside the timed section. On an Apple M1 Pro running macOS 14.4.1 and Bun 1.4.0, mean
time per batch of 64 queries at four probes was 1.189 ms for IVF-Flat in input order, 0.956 ms for clustered IVF-Flat,
and 0.858 ms for IVF-PQ. Exhaustive search took 3.077 ms per batch. These are 40 warm in-memory batch samples on one
small synthetic corpus. The command uses the native module loader to avoid Vitest's export-getter overhead.

```sh
NODE_OPTIONS=--conditions=@knotkit/source bun --bun run bench --reporter=verbose \
  --experimental.viteModuleRunner=false --experimental.nodeLoader=false
```

### In-memory HNSW

Run `bun run bench:hnsw` on the synthetic fixture or `bun run bench:hnsw --sift /path/to/siftsmall` on the byte-pinned
SIFT10K corpus described below. Both use M=16, efConstruction=100 and seed 20261118. On each dataset the benchmark
selects the smallest width and probe count reaching 95% recall@10 on calibration queries. It also reports HNSW's default
query width on the same graph. Held-out timings exclude construction and use five serial repetitions per query with
rotating layout order. HNSW counts distinct vectors scored at every layer. IVF counts full vectors scored in probed
lists. [Benchmark](./__tests__/bench/hnsw-search.ts).

`bun run bench:hnsw:record`, with or without `--sift`, runs the benchmark in three fresh processes and writes
[`hnsw-sift10k.json`](./__tests__/bench/results/hnsw-sift10k.json) or
[`hnsw-synthetic.json`](./__tests__/bench/results/hnsw-synthetic.json) under `__tests__/bench/results/`. The p95
latencies below are the median of the three processes' p95s, rounded to two significant figures.

On SIFT10K (10,000 × 128), the graph and its full-precision coordinates occupied 11,388,848 bytes. The 95% calibration
target selected width 10. That setting missed the target on the 50 held-out queries. The default query width of 32
recovered 497 of the 500 reference neighbors. These timings are from one Apple M1 Pro running macOS 14.4.1 and Bun 1.4.4
with the index in memory.

| Method             | Setting  | Calibration recall@10 | Held-out recall@10 | Vectors scored/query | p95 latency |
| ------------------ | -------- | --------------------: | -----------------: | -------------------: | ----------: |
| HNSW               | width 10 |                 96.8% |              93.8% |               231.52 |     0.13 ms |
| HNSW               | width 32 |                 99.8% |              99.4% |               443.94 |     0.21 ms |
| Clustered IVF-Flat | 4 probes |                 97.0% |              94.4% |             1,297.24 |     0.28 ms |
| Exhaustive         | all      |                  100% |               100% |               10,000 |      1.5 ms |

On the 2,048 × 8 synthetic fixture, HNSW retained 367,004 numerical bytes. Width 10 reached 99.84% held-out recall at
0.030 ms p95 and scored 165.75 vectors per query. Clustered IVF-Flat reached 97.97% at 0.020 ms and scored 542.75
vectors. The file-backed workloads below operate under smaller resident budgets.

### File-backed search at a fixed resident budget

Run the synthetic workload from this directory with `bun run bench:disk`. To run SIFT10K, pass the directory containing
the extracted `siftsmall_base.fvecs`, `siftsmall_query.fvecs`, and `siftsmall_groundtruth.ivecs`. The loader checks each
file's SHA-256. [TexMex dataset inventory](http://corpus-texmex.irisa.fr/) ·
[Pinned SIFT10K archive mirror](https://huggingface.co/datasets/vecdata/siftsmall/blob/3106e1b83049c44713b1ce06942d0ab474bbdfb6/siftsmall.tar.gz).

```sh
bun run bench:disk --sift /path/to/siftsmall
```

Each layout gets the same byte ceiling on its resident numerical index and Knotkit's LRU page cache. DiskANN charges for
its PQ codes, codebooks, and entry ID. IVF charges for centroids, offsets, and row IDs. IVF-PQ additionally charges for
its residual codebooks, codes, and reverse row mapping. The remainder buys whole cache blocks. Build memory, query
scratch, the benchmark's reference corpus, and runtime overhead are outside the ceiling. The comparison uses LRU for all
three layouts, with no pinned graph entry pages. Each query issues up to four concurrent block reads. The fixture's
blocks are 4 KiB. Larger records use a whole multiple of 4 KiB. Page reads count application cache misses (including
repeat fetches), in 4 KiB units. The tables below use an Apple M1 Pro with an internal SSD, macOS 14.4.1 and Bun 1.4.0.
On macOS the benchmark uses Python 3 to set `F_NOCACHE` on each file before writing it. Other platforms and `--buffered`
use the OS page cache. Device-level operations can differ from these requested reads.

The benchmark selects the setting with the fewest page reads reaching 95% recall@10 on calibration queries and then
freezes it. It reports exact scores from the original vectors for all three layouts. IVF-Flat reads every vector in the
probed clusters; IVF-PQ fetches only its PQ-ranked shortlist for exact reranking. P95 is the nearest-rank latency over
three serial repetitions per held-out query, rotating layout order. Training and exact ground truth computation are
outside the timed interval. [Experiment](./__tests__/bench/disk-search.ts).

**SIFT10K.** The corpus contains 10,000 real 128-dimensional descriptors. Even-numbered official queries calibrate the
settings. The 50 odd-numbered queries supply the held-out recall against the published neighbor IDs. The resident cap is
512 KiB. Each PQ encoder uses 16 subquantizers and 32 codewords. IVF uses 32 centroids. On both workloads Vamana uses
degree 16, build width 48, alpha 1.2, seed 20261118, and beam width 4.

| Layout                | Calibrated setting     | Held-out recall@10 | 4 KiB reads/query | Full vectors scored/query | p95 latency | Resident bytes (including cache) |
| --------------------- | ---------------------- | -----------------: | ----------------: | ------------------------: | ----------: | -------------------------------: |
| DiskANN               | width 96               |             95.80% |            118.78 |                    123.06 |    7.254 ms |                          520,452 |
| Clustered IVF-Flat    | 4 probes               |             94.40% |            322.88 |                  1,297.24 |   12.848 ms |                          523,460 |
| IVF-PQ + exact rerank | 8 probes, shortlist 64 |             95.60% |             51.68 |                     64.00 |    3.396 ms |                          522,756 |

DiskANN and IVF-PQ met the held-out target. IVF-Flat reached 97.0% on calibration and 94.4% on held-out queries. On this
corpus, clustering the shortlist's full vectors on disk let IVF-PQ fetch 64 vectors in about 52 pages. DiskANN reduced
reads compared with scanning whole IVF clusters, and used more reads than reranking the shortlist.

**Synthetic fixture.** The 2,048 eight-dimensional vectors use the same training options as the in-memory comparison.
The resident cap is 32 KiB, with 64 calibration queries (seed 20261121) and 64 held-out queries (seed 20261123). Widths
and probe counts were selected separately for this corpus.

| Layout                | Calibrated setting     | Held-out recall@10 | 4 KiB reads/query | p95 latency |
| --------------------- | ---------------------- | -----------------: | ----------------: | ----------: |
| DiskANN               | width 64               |             98.28% |             64.46 |    2.272 ms |
| Clustered IVF-Flat    | 4 probes               |             97.97% |             10.95 |    0.361 ms |
| IVF-PQ + exact rerank | 4 probes, shortlist 32 |             96.09% |              6.75 |    0.292 ms |

Both experiments use a single local SSD under one-query-at-a-time load. The timing includes engine and filesystem
overhead. Neither experiment measures billion-vector scaling or concurrent serving.

## Layout

- `src/coarse.ts` trains and probes centroids. `src/search.ts` defines the query contract, distance, and top-k
  selection.
- `src/inverted-file-flat.ts` and `src/inverted-file-product-quantization.ts` implement the three layouts.
- `src/disk-inverted-file-product-quantization.ts` searches disk-backed IVF-PQ with optional eligible IDs.
- `src/hnsw.ts` builds and searches the packed hierarchical graph in memory.
- `src/vamana.ts`, `src/disk-ann.ts`, and `src/record-file.ts` build the graph, search it, and manage paged file I/O.
- `src/injectables.ts` selects Knotkit's membership index and bounded-search heap. `src/layouts.ts` enumerates the IVF
  factories.
- `fixtures/` holds the mixture centers. `__tests__/support/` supplies the shared workload, and `__tests__/bench/`
  measures quality and query time.

## License

[MIT](../../LICENSE)

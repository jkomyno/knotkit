# Filter-aware vector search

## What ParadeDB does

ParadeDB puts text, filterable fields, and vectors in one Postgres index. For a selective query it can materialize
matching document IDs and check them before loading or scoring a quantized vector. Hierarchical centroid routing, two
one-bit residual quantization layers, and replication near cluster boundaries narrow the candidates for full-precision
ranking. Streaming k-means bounds training memory, and the announcement describes a mostly static vector workload. Its
warm single-client comparisons with Turbopuffer use different hardware and sometimes different recall.
[ParadeDB announcement](https://www.paradedb.com/blog/filter-aware-vector-search)

The release source also shows when ParadeDB changes course. In v0.27.0, Tantivy materializes small match sets and can
defer larger fast-field predicates until after routing, either before quantized scoring or on the approximate shortlist.
A sparse match set can bypass centroid routing through a document-location map. The storage planner can price sparse,
contiguous, and exact reads. Quantized codes are stored in cluster order and full vectors in document order.
[Release pin](https://github.com/paradedb/paradedb/blob/v0.27.0/Cargo.lock#L7408-L7410) ·
[Filter planner](https://github.com/paradedb/tantivy/blob/58fd4384f9f8794653a16e0ceda143fb67ae8d5b/src/vector/filter.rs#L27-L98)
·
[Sparse lookup](https://github.com/paradedb/tantivy/blob/58fd4384f9f8794653a16e0ceda143fb67ae8d5b/src/vector/search/source/matches.rs#L32-L95)
·
[Read planner](https://github.com/paradedb/tantivy/blob/58fd4384f9f8794653a16e0ceda143fb67ae8d5b/src/vector/search/scan/plan.rs#L87-L172)
·
[Storage layout](https://github.com/paradedb/tantivy/blob/58fd4384f9f8794653a16e0ceda143fb67ae8d5b/src/vector/storage/FORMAT.md#L37-L50)

## What transfers to Knotkit

- **Pass eligible input IDs into IVF.** Disk IVF-PQ uses its ID-to-row map to reach eligible codes or exact records.
  Filters can be computed outside the vector index with Knotkit's set and postings primitives.
  [Disk IVF-PQ](../src/disk-inverted-file-product-quantization.ts) ·
  [Bitset operand](../../../packages/bitset/src/bitset.ts#L27)
- **Treat cluster coverage and scoring cost as separate decisions.** A mask saves work within probed clusters. The
  nearest centroids can still point to clusters with few eligible vectors. Routing among clusters known to contain
  matches or scanning a small eligible set directly can recover those candidates. A useful planner needs match counts,
  cluster coverage, and the cost of reading the selected rows.
- **Keep graph traversal separate from result eligibility.** HNSW and DiskANN use a candidate’s neighbors to advance the
  search. An ineligible node can connect the frontier to an eligible region. A graph-filtering experiment needs to
  preserve those paths or explicitly test a predicate-aware traversal. [HNSW traversal](../src/hnsw.ts#L64) ·
  [DiskANN traversal](../src/disk-ann.ts#L81) · [ACORN paper](https://arxiv.org/abs/2403.04871)
- **Measure work before changing quantization or storage.** Current disk IVF already separates approximate scoring from
  exact reads, and its record reader batches rows by block. A second quantization stage or boundary replication would
  each add storage and build work, so compare them at matched filtered recall. Streaming training is a separate
  build-memory experiment because current k-means takes the full vector corpus as input.
  [Disk IVF-PQ](../src/disk-inverted-file-product-quantization.ts) · [Block reads](../src/record-file.ts) ·
  [Coarse training](../src/coarse.ts#L57)

## Local experiment

The [experiment](../__tests__/bench/filtered-disk-ivf.ts) reuses Knotkit's coarse clustering, residual PQ, and disk
record reader. It runs top-10 search on the 2,048-vector 8D mixture with 64 held-out queries and on SIFT10K with 50
odd-numbered official queries, using the repository's byte-pinned SIFT loader. It evaluates 0.1%, 1%, 10%, and 30%
eligible-ID sets. The scattered set uses a fixed permutation. The two clustered sets fill the same cardinality from the
nearest or farthest centroids for each query. Those two sets are deliberate stress cases for correlation between
predicates and vectors. SIFT supplies real vectors with synthetic filters.

The late-filter baselines apply the ID set after PQ shortlisting and before exact scoring. The four-probe baseline keeps
64 candidates. Its all-cluster variant scales that budget by the inverse eligible fraction, capped at the corpus size.
Early filtering keeps 64 eligible candidates and tries four nearest clusters, four eligible clusters, or all clusters.
The located strategy calls the [filtered index API](../README.md#filtered-disk-ivf-pq) with exact rerank budgets of 64,
256, and 512. The index locates each matching row and uses its cluster's lookup table when scoring PQ codes. When all
matches fit the budget, the same API reads them directly. Every result is checked for eligibility and the exact strategy
is checked against an independently sorted full-precision reference.

Recall and fill use the smaller of ten and the eligible count as denominator. Pages are 4 KiB read requests with
Knotkit's page cache disabled and normal OS buffering. The counters measure scores and reads. Predicate evaluation, ID
lookup, and centroid routing also contribute to query latency. End-to-end latency, physical disk reads, index build
memory, and update throughput need separate measurements.

From the repo root, use the fixture or supply the
[pinned SIFT10K archive](https://huggingface.co/datasets/vecdata/siftsmall/blob/3106e1b83049c44713b1ce06942d0ab474bbdfb6/siftsmall.tar.gz).

```sh
bun --conditions=@knotkit/source problems/nearest-neighbors/__tests__/bench/filtered-disk-ivf.ts
bun --conditions=@knotkit/source problems/nearest-neighbors/__tests__/bench/filtered-disk-ivf.ts --sift /path/to/siftsmall
```

### Selected results

Work columns are means per query. The two runs emit 108 rows per dataset as JSON.

| Dataset and eligible set | Strategy                          | Recall@10 |  Fill | PQ scores | Exact scores | Pages |
| ------------------------ | --------------------------------- | --------: | ----: | --------: | -----------: | ----: |
| Mixture, 1% scattered    | Late, four probes                 |      5.0% |  5.0% |     542.8 |          0.5 |   0.5 |
| Mixture, 1% scattered    | Early, four probes                |     39.5% | 47.3% |       4.7 |          4.7 |   3.6 |
| Mixture, 1% scattered    | Exact matching IDs                |      100% |  100% |         0 |           20 |  14.0 |
| SIFT10K, 0.1% scattered  | Exact matching IDs                |      100% |  100% |         0 |           10 |  10.0 |
| SIFT10K, 1% scattered    | Late, all probes and oversampling |      100% |  100% |    10,000 |         65.7 |  65.1 |
| SIFT10K, 1% scattered    | Located PQ, rerank 64             |      100% |  100% |       100 |           64 |  63.4 |
| SIFT10K, 1% scattered    | Exact matching IDs                |      100% |  100% |         0 |          100 |  99.0 |
| SIFT10K, 1% far          | Early, four probes                |        0% |    0% |         0 |            0 |     0 |
| SIFT10K, 1% far          | Early, four eligible probes       |     99.0% |  100% |       100 |           64 |  52.1 |
| SIFT10K, 30% far         | Late, all probes and oversampling |        0% |    0% |    10,000 |            0 |     0 |
| SIFT10K, 30% far         | Located PQ, rerank 64             |     75.8% |  100% |     3,000 |           64 |  60.1 |
| SIFT10K, 30% far         | Located PQ, rerank 512            |     99.4% |  100% |     3,000 |          512 | 346.7 |
| SIFT10K, 30% far         | Exact matching IDs                |      100% |  100% |         0 |        3,000 | 779.6 |

### Implications

- **Start with an exact path over an enumerable ID set.** At 0.1% on SIFT10K and 1% on the mixture, exact reads covered
  every match. Adding PQ there performed extra work and read the same pages because the entire match set fit in the
  rerank budget. Match count, distinct page count, and row geometry are better planning inputs than a fixed selectivity
  cutoff.
- **Use direct eligible-ID lookup for selective approximate search.** With 100 scattered SIFT10K matches, located PQ
  matched the 100% recall of global oversampling with 100 versus 10,000 PQ scores and similar page requests. Located PQ
  at 64 produced the same ranked neighbors as early filtering over all clusters on every query while bypassing the full
  posting scan. Each match uses the existing row map and a binary search of cluster offsets. A latency benchmark can
  measure how that lookup cost affects the crossover.
- **Budget separately for cluster coverage and exact reranking.** The four-nearest-cluster route found zero far matches
  even with early filtering. Routing across eligible clusters restored coverage for the 1% far set. For the 30% far set,
  even scoring all eligible codes with a shortlist of 64 filled all ten slots at 75.8% recall. Reranking 512 lifted
  recall to 99.4% with 346.7 requested pages, compared with 779.6 pages for exact scanning. This isolates the PQ
  shortlist as a second quality limit after routing.

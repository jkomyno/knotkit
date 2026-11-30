# Read clustering

Group long transcriptome reads by the gene they came from, without a reference genome. Reads are visited from most to
least reliable. Each read either joins the first representative whose minimizers cover most of it, or becomes a new
representative and adds its minimizers to the index. This private workload runs that greedy loop over four minimizer
index layouts, one of them built from `knotkit/inverted-index`, and checks every assignment against an independent
reference.

## Terms

[`contributing/design/vocabulary.md`](../../contributing/design/vocabulary.md#read-clustering-vocabulary) settles these
names.

- **Read**: one sequenced molecule, as a name, its bases (`A`, `C`, `G`, `T`), and one Phred+33 quality character per
  base.
- **k-mer**: `kmerLength` consecutive bases of a read. A read of n bases has n − `kmerLength` + 1 k-mers, one starting
  at each position. `ACGTA` holds the 3-mers `ACG`, `CGT`, and `GTA`.
- **Key**: a k-mer's two-bit code, `A` = 0 through `T` = 3 with the first base most significant, so comparing keys
  compares k-mers lexicographically.
- **Window**: `windowLength` consecutive bases, which hold `windowLength − kmerLength + 1` k-mers.
- **Minimizer**: the smallest k-mer of a window, the leftmost on ties. Consecutive windows often select the same k-mer;
  it is emitted once. Minimizers are a sparse, position-stable sample of a read's k-mers, so two reads of one transcript
  select many of the same ones.
- **Homopolymer**: a run of one repeated base, such as `AAAA`. Compression collapses each run to one base first.
- **Representative**: the read a cluster is compared through. Its id is the cluster id.
- **Posting**: one (minimizer key, representative id) pair in the index.
- **Shared minimizer**: a minimizer of the read being clustered whose key a representative also holds.

## Origin

The loop follows isONclust (Sahlin and Medvedev, _J. Comput. Biol._ 2020), at a pinned commit of its Python reference
and Rust port. The reference homopolymer-compresses each read and selects lexicographic minimizers with the scanner that
[`problems/sliding-window-minimum`](../sliding-window-minimum/README.md) measures. It orders reads by expected
error-free k-mers and assigns each one through its minimizer-mapping step. The Rust port's index notes record 2,117,416
minimizers holding 3,362,042 postings on 100,000 Drosophila reads, with 65.9% of minimizers holding exactly one. That
measurement sets this problem's question: what a mutable index should look like when most of its lists hold one id.
[Reference loop](https://github.com/ksahlin/isONclust/blob/1c65682a9ff462aec4ce7873bf76a9754d18c877/modules/cluster.py#L209-L374)
·
[Mapping step](https://github.com/ksahlin/isONclust/blob/1c65682a9ff462aec4ce7873bf76a9754d18c877/modules/cluster.py#L68-L124)
·
[Read order](https://github.com/ksahlin/isONclust/blob/1c65682a9ff462aec4ce7873bf76a9754d18c877/modules/get_sorted_fastq_for_cluster.py#L24-L39)
·
[Posting lengths](https://github.com/ksahlin/isONclust/blob/1c65682a9ff462aec4ce7873bf76a9754d18c877/rust/src/cluster.rs#L85-L101)

isONclust is GPL-3.0. This package copies none of its code or data. The implementation follows the published algorithm,
the corpus is simulated here, and the upstream SIRV sample below was read from a local checkout without being vendored.

## Usage

```ts
import { __MINIMIZER_INDEX_LAYOUTS, NANOPORE_CLUSTER_OPTIONS, clusterReads, parseFastq } from './src'

const sequence = 'ACTGCATCGTACGATCGTGAATCGGCA'
const reads = parseFastq(`@read1\n${sequence}\n+\n${'I'.repeat(sequence.length)}\n`)
const { clusters, representatives, index } = clusterReads(
  reads,
  __MINIMIZER_INDEX_LAYOUTS['inline-singleton'],
  NANOPORE_CLUSTER_OPTIONS,
)
// clusters[i] is read i's cluster id, and representatives[c] is the read that represents cluster c
```

`NANOPORE_CLUSTER_OPTIONS` is isONclust's `--ont` preset: 13-mers, 20-base windows, at least 5 shared minimizers,
candidates within 80% of the best count, and more than 70% of the read mapped. `ISOSEQ_CLUSTER_OPTIONS` switches to
15-mers in 50-base windows. `parseFastq` reads four-line records and throws `ReadClusteringParseError` with
`PARSE_ERROR`, naming the line. `clusterReads` throws `ReadClusteringInvalidInputError` with `INVALID_READ` for a
hand-built read outside uppercase `ACGT` or Phred+33, and with `INVALID_OPTIONS` for an option outside its range.
Clustering is deterministic: ties in read order fall to input position, and ties among candidates fall to the lower
representative id.

### Terminal demo

Use the index distribution to see how often a feature points to just one group.

```sh
bun run demo:problem:read-clustering
```

![On log-log axes, 54,588 of 74,391 minimizer keys (73.4%) hold a single posting, and the counts fall with posting length to two keys with 52 postings, the longest, in the simulated corpus](./figures/posting-lengths.png)

On the pinned simulated corpus, 73.4% of the 74,391 minimizers in the index point to a single representative. That shape
is where the inline-singleton layout saves an allocation per singleton key. [Corpus and index benchmark](#benchmarks)

## Differences from isONclust

- **No alignment fallback.** When no representative passes mapping but one shares enough minimizers, isONclust aligns
  the read to it with parasail. This package stops at mapping. The index workload is unchanged, but clusters split more
  often. On the 120-read SIRV sample in the upstream repository, every read stays a singleton under both presets. The
  sample marks every base `I` (Q40), yet across its 109 same-transcript pairs a read shares only 11% to 36% of its
  13-mer minimizers with the other, all in the forward orientation. The gaps between shared minimizers are too long for
  a read that claims to be nearly error-free. The upstream golden output for that sample has 76 clusters.
- **An analytic shared-minimizer probability.** isONclust looks up the chance that a minimizer survives in both reads
  from an empirical table. Here it is `((1 − e₁)(1 − e₂))^k`, with each error rate clamped to 1% … 15% as upstream
  clamps its table lookup.
- **Exact full-length k-mers only.** k-mers are two-bit codes of at most 15 bases, so numeric order is lexicographic
  order. The reference can emit shorter or empty k-mers past the end of a short read, and repeat a minimizer when an
  equal value expires. The Rust port documents both and reproduces them; this package does neither.
- **No quality or length filter.** Every read gets a cluster. A read with no k-mer after compression becomes a
  representative without postings.

## Injected layouts

The index contract is `add(keys)`, which returns the next dense representative id, and `forEachPosting(key, visit)`,
which visits holders in ascending id order. Ids only grow, so a repeated key within one representative is a comparison
with the last stored id. `clusterReads` takes one factory from `__MINIMIZER_INDEX_LAYOUTS`; every run scans with the
`float64-array` layout of `knotkit/deque`, so a layout changes the index and nothing else.
[Contract and map layouts](./src/minimizer-index.ts) · [Inverted-index layout](./src/injectables.ts) ·
[Table](./src/layouts.ts)

| Kind                     | Postings for one minimizer                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `inline-singleton`       | the id itself as the `Map` value, promoted to an array at the second id                                      |
| `map-of-sets`            | a `Set`, as in the Python reference                                                                          |
| `map-of-arrays`          | an array, as in the Rust port before it inlined short lists                                                  |
| `rebuilt-inverted-index` | a packed `knotkit/inverted-index` list plus a pending array, rebuilt when pending ids reach the packed count |

`knotkit/inverted-index` is built once, so `rebuilt-inverted-index` keeps every representative's keys and rebuilds the
whole index when the pending count reaches the packed count, with the first rebuild at 64 representatives. For r
representatives and t supplied keys, doubling bounds the number of rebuilds to O(log r). The record scans sum to O(r),
and the key scans take O(t log r) in the worst case. A lookup reads the packed list through a fresh iterator, then the
pending array.

## Correctness

The reference clustering in [`__tests__/support/oracle.ts`](./__tests__/support/oracle.ts) shares no code with `src/`.
It writes k-mers as strings, rescans every window, multiplies each window's probabilities directly, keeps a string-keyed
map of representative lists, and computes the mapped region with the reference's slice products. Every layout assigns
all 4,000 reads of the simulated corpus exactly as it does, and matches it on 40 generated small corpora, each under a
randomly chosen option preset. Seeded properties check the scan against per-window string minima, compression against a
run-by-run reference, the score against direct products, and each index against a list-of-pairs model over 300
representatives, enough to cross several rebuilds. The dataset test pins the corpus SHA-256, the index shape, and the
agreement scores below. [Conformance](./__tests__/dataset/conformance.test.ts) ·
[Index properties](./__tests__/unit/minimizer-index.props.test.ts)

The simulated corpus has 4,000 reads and 3,855,527 bases drawn from 120 genes. Its parameters are in
[`fixtures/corpus.json`](./fixtures/corpus.json), seeded with SplitMix32 seed 20261119. Each gene after the first has a
one-in-four chance of being a paralog of an earlier gene, differing from it at 8% of bases, and isoforms skip internal
exons. Abundance falls as one over gene rank, 30% of reads lose up to 30% of their 5' end, and per-read error rates run
from 2% to 12%. Scored against the true genes, the clustering reaches the numbers below. They are the same under every
layout, because the layouts change storage and nothing else.

| Clusters | Homogeneity | Completeness | V-measure | Adjusted Rand | Largest cluster |
| -------: | ----------: | -----------: | --------: | ------------: | --------------: |
|      910 |      0.9997 |       0.6498 |    0.7877 |        0.2166 |             187 |

Clusters almost never mix genes, but genes split into several clusters. That matches a mapping-only pass over truncated
reads and skipped exons.

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision.

From this directory, run `bun --bun run bench --reporter=json --outputFile=/tmp/read-clustering.json`. The first case
clusters the whole corpus. The second replays the 910 `add` and 612,230 `forEachPosting` calls that clustering made,
recorded once before timing, so it measures the index alone. Each row uses 5 warmups and 30 measured runs. Times are
milliseconds per run, taking the median p50 of three fresh Bun 1.4.4 processes on an Apple M1 Pro.
[Timed cases](./__tests__/bench/read-clustering.bench.ts)

`bun run memory <kind>` reports retained bytes in a process of its own. It replays the 910 `add` calls into 16 fresh
indexes and reads `heapUsed` after `Bun.gc(true)`. Three processes per kind agreed within 600 bytes.
[Retained memory](./__tests__/bench/retained-memory.ts)

| Kind                     | Clustering ms | Index replay ms | Retained bytes per index |
| ------------------------ | ------------: | --------------: | -----------------------: |
| `inline-singleton`       |         300.1 |            39.5 |                5,367,998 |
| `map-of-arrays`          |         309.9 |            38.5 |                7,987,434 |
| `map-of-sets`            |         322.5 |            52.0 |               26,328,798 |
| `rebuilt-inverted-index` |         376.0 |           108.4 |               10,987,080 |

The index holds 74,391 minimizers and 145,064 postings. 73.4% of minimizers have one posting and 85.5% have at most two,
which is close to the Rust port's 65.9% and 87.1% on Drosophila. Storing a lone id inline cuts the `map-of-arrays` bytes
by 33% and the `map-of-sets` bytes by 80%, at the same replay speed as arrays. The inverted-index layout takes 2.7 to
2.8 times the replay time of either array layout, and its bytes include a copy of every representative's keys for the
next rebuild. The packed layout allocates an iterator per lookup and rebuilds the index as it grows. The index is 13% of
the end-to-end time under `inline-singleton`; scanning, scoring, and mapping take the rest.

`bun run quality` prints the agreement table and index shape for each layout. `bun run quality --fastq <path>` clusters
any FASTQ file instead, and scores reads named `…_from_<label>` against that label. Add `--isoseq` for the 15-mer
preset.

## Layout

`src/` holds the FASTQ parser, the scan, the index contract with its map layouts, the clustering loop, and the one
module naming knotkit structures. `fixtures/` records the corpus parameters. `__tests__/` holds the corpus simulator,
the independent reference, agreement scores, the index call recorder, unit and dataset tests, and the benchmarks.

## License

[MIT](../../LICENSE).

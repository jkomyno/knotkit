# Near-duplicate detection

Find repeated text in a retrieval corpus with MinHash banding, exact Jaccard similarity over word windows, and connected
groups. On the pinned 400-document corpus, 16 bands of 4 coordinates score 77 candidates out of 79,800 possible pairs
and recover all 62 pairs above the inclusive 0.6 threshold.

## Origin

The problem follows Broder's set-based method for measuring document resemblance and the banding construction in _Mining
of Massive Datasets_, §3.4. It uses synthetic retrieval chunks with planted copies, substitutions, and deletions.
[On the Resemblance and Containment of Documents](https://doi.org/10.1109/SEQUEN.1997.666900),
[Mining of Massive Datasets](https://infolab.stanford.edu/~ullman/mmds/book.pdf).

## Usage

Run from the repository root after `bun install`. The problem is private. Inside the problem directory, import the
detector and layouts from `./src/index.ts`.

```ts
import { detectNearDuplicates } from './src/index.ts'

const documents = ['the same paragraph', 'the same paragraph', 'another short paragraph']
const result = detectNearDuplicates(documents, {
  kind: 'locality-sensitive-hashing',
  wordWindowLength: 2,
  similarityThreshold: 0.6,
  signatureSize: 128,
  seed: 42n,
  bandCount: 16,
  rowsPerBand: 4,
})

result.groups // [[0, 1]]
result.pairs // [{ left: 0, right: 1, intersection: 2, union: 2 }]
result.candidateCount // 1
result.possiblePairCount // 3
```

The detector splits documents on ASCII whitespace and preserves case. It takes every overlapping run of
`wordWindowLength` consecutive words and counts each distinct window once per document. A document with too few words
fails with `DOCUMENT_TOO_SHORT` and its zero-based index. Pair membership uses the inclusive ratio
`intersection / union >= similarityThreshold`. A group is a connected component of qualifying pairs, so two members can
be connected through a third document. Singleton indices are omitted.

The detector, seeded corpus generator, and quality measurements use browser-compatible APIs for future demos.

### Terminal demo

Compare how many pairs MinHash sends to exact scoring with how many matches you recover.

```sh
bun run demo:problem:near-duplicate-detection
```

![Left: the theoretical S-curves 1 − (1 − s^r)^b for 48 × 2, 24 × 3, and 16 × 4 banding against the 0.6 match threshold, with the measured candidate share of each 0.1 similarity bin for 16 × 4, each dot labelled with its pair count n, from 79,680 pairs in the lowest bin to 5 to 24 above the threshold. Right: pairs scored, 77 for 16 × 4, 101 for 24 × 3, 153 for 48 × 2, and 79,800 for scoring every pair](./figures/banding-tradeoff.png)

Each curve is the probability `1 − (1 − s^r)^b` that a pair at similarity `s` shares at least one of `b` bands of `r`
coordinates. The dots are what the pinned 400-document fixture measured for 16 bands of four rows: dissimilar pairs
almost never share a band, and every pair above the 0.6 threshold does. Each dot is labelled with the number of pairs in
its bin, and the bins near and above the threshold hold 5 to 24 pairs, so one pair moves a dot by 4 to 20 points. That
filter scores 77 of 79,800 pairs and still recovers all 62 reference matches. The 100% recall is one corpus seed and one
MinHash seed. The curve gives a pair at exactly 0.6 an 89% chance of sharing a band, so another MinHash seed can miss
one. Shorter bands move the curve left and score more pairs without finding more matches. Change the banding in the demo
to compare the settings. [Fixture and settings](#benchmarks)

## Candidate generation and injected layouts

- `exhaustive` verifies all unordered pairs. It takes `wordWindowLength` and `similarityThreshold`.
- `locality-sensitive-hashing` verifies pairs sharing at least one band key. It also takes `signatureSize`, `seed`,
  `bandCount`, and `rowsPerBand`. The product of the band dimensions must fit the signature. The exact verifier rejects
  non-matches, and the candidate filter can miss qualifying pairs.

`__CANDIDATE_GENERATION_LAYOUTS` exposes both factories for repeated calls with the same configuration.
`DISJOINT_SET_PRESETS` exposes the indexed, object, and struct-of-arrays grouping implementations. The indexed layout is
the default.

## Terms

The project vocabulary defines a word window, a band key, a candidate pair, and a near-duplicate group.
[Near-duplicate detection vocabulary](../../contributing/design/vocabulary.md#near-duplicate-detection-vocabulary).

## Correctness

The property tests compare exhaustive detection with an independent set intersection and graph traversal oracle and
check that permuting the corpus only changes result indices. They compare the banded detector's verified pairs and
counts against exhaustive results. Dataset checks replay the generated text's XXH64 digest `72f55be3f475821f` and the
pinned candidate totals under Bun and Node.

The model assumes independent MinHash coordinates. At similarity `s`, with `b` bands and `r` coordinates per band, the
probability of at least one matching band is `1 − (1 − s^r)^b`. A set-level binomial check uses 512 constructed pairs at
Jaccard 0.5 and alpha 0.01. A separate planted-pair check uses one pair from each text cluster and compares the observed
count with the Poisson-binomial mean within four standard deviations. These seeded checks measure agreement with the
model. Recall on other corpora depends on their similarities and the band settings.

```sh
bun --bun run --filter @knotkit/problem-near-duplicate-detection test
```

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision.

```sh
bun --bun run --filter @knotkit/problem-near-duplicate-detection quality
bun --bun run --filter @knotkit/problem-near-duplicate-detection bench
```

The report uses corpus seed 38025, MinHash seed 42, 128 signature coordinates, three-word windows, and similarity
threshold 0.6. An Apple M1 Pro with Bun 1.4.4 produced the following work counts. Recall is measured on that single
corpus and MinHash seed, not averaged over seeds.

| Bands × rows | Candidate pairs scored | Verified pairs | Recall |
| ------------ | ---------------------: | -------------: | -----: |
| Exhaustive   |                 79,800 |             62 |   100% |
| 16 × 4       |                     77 |             62 |   100% |
| 24 × 3       |                    101 |             62 |   100% |
| 48 × 2       |                    153 |             62 |   100% |

Benchmark rows cover both complete detectors and isolate signing, band indexing and enumeration, exact verification, and
grouping. Signing each document takes time proportional to its number of distinct word windows times the signature size.
End-to-end time includes that work. The benefit of banding depends on the size and similarity distribution of the
corpus.

## Layout

- `src/` contains tokenization, signing, inverted-index banding, exact verification, and grouping.
- `fixtures/corpus.json` pins generation parameters. `__tests__/support/` generates the corpus, builds the oracle, and
  measures quality.
- `__tests__/dataset/` checks the fixture and curve. `__tests__/bench/` reports work and measures latency.

## License

[MIT](../../LICENSE)

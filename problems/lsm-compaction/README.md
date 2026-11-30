# LSM compaction

Replay the same key-value workload through size-tiered and full-level compaction. On the skewed update trace at fanout
4, size-tiered writes **1.81×** the input bytes and searches **2.70** runs per point lookup. Leveling writes **2.24×**
and searches **1.97** runs.

## Origin

The original LSM-tree paper describes batching index changes and merging them across storage components. The compaction
study by Sarkar et al. separates policy design into choices such as when a merge starts and how much data it rewrites.
This workload holds the input and merge code fixed and changes the policy.
[Original paper](https://db.cs.berkeley.edu/cs286/papers/lsm-acta1996.pdf) ·
[Compaction design space](https://arxiv.org/abs/2202.04522)

## Usage

Run the terminal demo from the repository root.

```sh
bun install --frozen-lockfile
bun run demo:problem:lsm-compaction
```

Choose **Insert-only trace** at the prompt to see what changes when keys are never overwritten. In a terminal that
supports inline images, the demo displays the figure. Pass `--no-input --text-plot` for the default trace and terminal
plots.

![On the update-heavy trace, one path per policy as fanout rises from 2 to 8, plotting bytes written per input byte against runs searched per point lookup, each dot labelled with its fanout. At fanout 4, size-tiered writes 1.81 times its input against 2.24 for leveled, while leveled searches 1.97 runs per lookup against 2.70.](./figures/update-heavy.png)

## Compaction policies

A log-structured merge-tree (LSM tree) collects writes in a sorted buffer. A flush turns the buffer into an immutable
**sorted run**. A lookup can seek within each run by binary search. Compaction merges runs to give readers fewer places
to look.

All three policies use [Knotkit's indexed skip list](../../packages/ordered-map) as the write buffer and its
[lazy sorted merge](../../packages/sorted-merge) for multiway merging. The [store](./src/compaction-store.ts) walks the
buffer and runs newest first. For each key, the first record wins. A deletion leaves a **tombstone** so a read of an
older run cannot bring the value back. For example, if an older level contains `x = 7` and two newer runs compact, the
merge must carry forward the newer deletion of `x` while that old level remains.

The three [policies](./src/injectables.ts) choose which runs the same merge reads:

- **Size-tiered.** Merge the oldest `fanout` runs at a level and append the result to the next level. Runs in a level
  represent the same number of flush batches in the demo. Their byte sizes can differ after overwrites.
- **Full-level compaction.** Batch `fanout` flushes from level zero into the first level. Each higher level holds at
  most one run. When a higher level exceeds `flushEntries × fanout^level` records, merge that entire run with the next
  level. Systems such as RocksDB can split a level into files and rewrite just the overlapping files. This workload uses
  whole levels so the rewrite rule is visible in a few lines.

- **Overlap-only leveling.** Batch the oldest `fanout` flushes at level zero. Above it, use the same record-count
  budgets as full-level compaction and move the oldest file from an over-budget level. Query an
  [interval index](../../packages/interval-index) for all destination files that intersect the source's combined closed
  key range, merge those inputs, and split the output every `flushEntries` records. Deeper files have disjoint key
  ranges. The model rebuilds the fence index when selecting files and counts bytes written by compaction.

All three policies keep tombstones at every level and materialize each compaction output, including promotions into an
empty level. The model uses in-memory runs and synchronous compaction. It measures policy work in record bytes and run
searches. Disk traffic, indexes and filters on disk blocks, and concurrent compaction outside the foreground write path
require a different experiment.

## Clustered and spread overwrites

```sh
bun run --filter @knotkit/problem-lsm-compaction demo:overlap
```

Load 4,096 consecutive keys, then overwrite every key once in batches of 64 with fanout 4. In the clustered trace, each
batch updates consecutive keys. In the spread trace, each batch interleaves 16 regions of the same key space. The table
counts record bytes emitted by compaction during the updates. Initial loading and the identical 36,864 flush bytes are
excluded. Both policies drain eligible compactions after every batch.

| Policy       | Clustered updates | Spread updates |
| ------------ | ----------------: | -------------: |
| Full-level   |         239,616 B |      238,464 B |
| Overlap-only |         110,592 B |      366,624 B |

Selecting files cut compaction writes by 54% on clustered updates. With spread updates it wrote 54% more than full-level
compaction. A batch spanning multiple regions can select destination files even when few keys in each change. The
policies also differ in how much data they promote at once. These totals measure their combined behavior.

![Compaction on the same 4,096 overwrites: overlap-only rewrites 108 KiB clustered and 358 KiB spread, against about 234 and 233 KiB for full-level.](./figures/overlap-rewrites.png)

## Point lookup demo

Run the point lookup comparison, including filter construction time on your machine:

```sh
bun run --filter @knotkit/problem-lsm-compaction demo:reads
```

The demo stores each size-tiered run in one [prefix-compressed sorted block](../../packages/sorted-block). A point
lookup checks run key ranges newest first. Within each candidate range it either searches the block directly or asks a
[split-block Bloom filter](../../packages/scalar-sketch) or [Binary Fuse 8 filter](../../packages/static-filter) whether
the block could contain the key. Both filters include tombstones. Finding one stops the lookup before an older value can
reappear. This models the [SSTable read path](https://lsmtrees.fyi/#read) in memory.

On the skewed trace at fanout 4, key 1405 falls within two candidate ranges. Both filters rule it out in both runs. All
617 successful queries hit the first candidate block. The 935 unsuccessful queries include deleted keys, so some block
lookups correctly find a tombstone. The Bloom filter targets the same 1/256 false-positive probability as Binary Fuse 8.
Final bytes count only live filter state. The local timing sums filter construction, including key collection, on every
flush and compaction. It excludes the common work of encoding and building each block.

![Of 3,568 candidate block lookups for missing keys, Bloom searches 167 blocks and Binary Fuse 8 searches 169. Their final filter states occupy 2,176 and 2,048 bytes.](./figures/point-lookups.png)

## Correctness

The unit tests check generated histories and compares every query in both original demo traces with a separate `Map`
oracle across fanouts 2 through 8. The [dataset check](./__tests__/dataset/conformance.test.ts) pins the trace digests.

### Formal verification

```sh
bun run check:structures lsm-compaction
```

The [TLA+ model](../../verification/models/LsmCompaction.tla) specifies a newest-value map. Flushes and compactions
leave the abstract map unchanged. [The replay](../../verification/lsm-compaction.mjs) constructs a fresh store for each
history and compares four point reads, a full scan, a bounded scan, and an empty scan with the model. It also checks
that every run is nonempty and full-level compaction keeps at most one run above level zero. For overlap-only leveling
it also checks the file-size bound and pairwise disjoint ranges below level zero. Each policy starts once empty and once
with older records at level two. The checker explores all histories of up to five actions from five choices at fanout
two, for 3,906 histories per configuration and 23,436 overall. These bounds cover sequential visibility and the
run-shape invariant under the selected inputs and geometry.

A mutation that discards tombstones during merge fails after `set(2, 2) and flush → delete(1) and flush → compact`. The
point read and full scan then resurrect key 1 from level two. A mutation that skips overlapping destination files fails
after two flushes of key 2 and a compaction. Two files in level one then both cover key 2.

## Benchmarks

The figure and table contain deterministic operation counts. Re-run the timed benchmark on the target hardware for
runtime decisions.

Each policy receives 97 batches of 64 writes and issues 16 point lookups and four short range scans after each batch's
eligible compactions finish. The [fixture parameters](./fixtures/workloads.json) pin SplitMix32 seed `0x5eed`. Distinct
inserts permute the key order so run key ranges overlap. On the skewed trace, 80% of updates draw from a 128-key hot
subset and 20% of operations are deletes in expectation. Half of point lookups select a key touched in the latest batch.
The other half target absent odd-numbered keys.

- **Write amplification** divides bytes written in flushes and compactions by input record bytes. The accounting model
  assigns four bytes to the key, one to the operation tag, and four to a written value. An overwrite in the buffer
  counts as input even when only its latest value reaches a run.
- **Runs per read** counts immutable runs actually searched after checking their first and last keys. A point lookup
  stops at its first matching record. A scan merges the slices of all overlapping runs.
- **Retained bytes** counts all records remaining after the last batch, including tombstones and obsolete versions.

| Trace at fanout 4 | Policy      | Bytes written / input byte | Runs / point | Runs / scan | Retained bytes |
| ----------------- | ----------- | -------------------------: | -----------: | ----------: | -------------: |
| Skewed updates    | Size-tiered |                       1.81 |         2.70 |        4.53 |         10,393 |
| Skewed updates    | Full-level  |                       2.24 |         1.97 |        3.06 |          7,876 |
| Distinct inserts  | Size-tiered |                       3.64 |         2.71 |        4.44 |         55,872 |
| Distinct inserts  | Full-level  |                       6.94 |         2.17 |        3.35 |         55,872 |

One result that the general tradeoff hides is fanout 2 on distinct inserts. Both policies search 2.07 runs per lookup
and 3.14 runs per scan, while full-level writes 8.92× input bytes against 6.61× for size-tiered. On the skewed trace at
fanout 3, full-level retains 10,434 bytes and tiering retains 10,208. Flush count, run overlap, and the distribution of
overwrites all matter.

The optional benchmark times each TypeScript replay of the default trace. The numbers above are deterministic operation
counts.

```sh
bun --bun run --filter @knotkit/problem-lsm-compaction bench
```

## Layout

[`src/`](./src) holds the sorted run, the store, the two policies, and the replay. [`fixtures/`](./fixtures) holds the
shared trace parameters, and [`__tests__/`](./__tests__) holds the oracle checks and benchmark.

## License

[MIT](../../LICENSE).

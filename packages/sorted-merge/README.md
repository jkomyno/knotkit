# `knotkit/sorted-merge`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/sorted-merge/)

Merge independently sorted iterables into one ordered stream. `mergeSorted` keeps duplicates and breaks ties by source
order. Consume the prefix you need and close the generator to release unfinished inputs.

## Install

```sh
npm install knotkit
```

`knotkit/sorted-merge` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { numberOrder } from 'knotkit/heap'
import { mergeSorted } from 'knotkit/sorted-merge'

const items = mergeSorted(numberOrder, [
  [1, 4, 4],
  [2, 4, 7],
])
Array.from(items) // [1, 2, 4, 4, 4, 7]
```

Supply the same order each input is sorted under, including when merging in descending order. For a database scan, pass
newer runs first so the first record for a key wins when the caller filters duplicates. The record can be a tombstone.
The [LSM workload](../../problems/lsm-compaction) uses the same merge to read and compact sorted runs.

### Demo

Merge sorted posting lists and count how many input IDs a prefix needs.

```sh
bun run demo:sorted-merge
```

![Merging the first 16 IDs from four sorted posting lists reads 19 of 256 IDs, three more than one read per result; past a few results the reads track that floor.](./figures/prefix-reads.png)

## API

`mergeSorted(order, sources)` takes an `Order<A>` and a finite iterable of independently iterable sorted sources. It
returns a single-use `Generator<A, void, unknown>`. Each inner source can be infinite. All sources must be sorted under
the supplied order, which must give a stable total order over the items. Keep compared values unchanged during
iteration.

Construction opens no inputs. The first `next()` reads one head per source. Each later advance pulls from the source
whose item was last emitted. A `break` in a `for…of` loop or a call to `return()` closes opened, unfinished inputs
through their iterator's `return()` method when present. Iterator `return()` is called once.

## Errors

Errors thrown by the comparator or input iterators propagate. The merge still tries to close all opened, unfinished
inputs. If an iterator throws during cleanup, the first such error surfaces on normal early return. When the merge was
already failing, its original error propagates.

## Performance

For `k` sources, heap construction takes `O(k)` time and `O(k)` working space. Each further item takes `O(log(k + 1))`
time plus one input advance, excluding callback cost. The [benchmark](./__tests__/bench/sorted-merge.bench.ts) compares
a 32-item prefix against materializing and sorting the same eight posting lists.

```sh
bun --bun run --filter knotkit bench sorted-merge
```

## How it works

A min-heap holds one head per active source. Equal values compare by the source's position in the input collection.
After yielding the minimum, the merge replaces that head with the source's next item or removes the source when it ends.
This preserves the order within each source as well as the order between equal heads.

The [bounded TLA+ model](../../verification/models/SortedMerge.tla) checks order and multiplicity across two sources
with repeated keys, including the identity and relative order of tied items. The unit tests cover demand-driven reads
and cleanup.

## References

- [ECMAScript iterator closing](https://tc39.es/ecma262/multipage/abstract-operations.html#sec-iteratorclose)

## License

[MIT](../LICENSE).

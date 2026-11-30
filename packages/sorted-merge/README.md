# `knotkit/sorted-merge`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/sorted-merge/)

Merge independently sorted iterables into one ordered stream. `mergeSorted` keeps duplicates and breaks ties by source
order. `mergeSortedAsync` does the same over async iterables, such as SSTable blocks streamed from object storage, mixed
freely with sync ones. Consume the prefix you need and close the generator to release unfinished inputs.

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

### Merge async streams

```ts
import { numberOrder } from 'knotkit/heap'
import { mergeSortedAsync } from 'knotkit/sorted-merge'

async function* remoteBlock(ids: readonly number[]): AsyncGenerator<number> {
  for (const id of ids) {
    await Promise.resolve() // stands in for a network read
    yield id
  }
}

const items = mergeSortedAsync(numberOrder, [remoteBlock([1, 4, 4]), [2, 4, 7]])
await Array.fromAsync(items) // [1, 2, 4, 4, 4, 7]
```

`mergeSortedAsync` holds at most one item per source, so a compaction or a range scan over remote runs never buffers a
whole run in memory.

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

`mergeSortedAsync(order, sources)` takes the same order and a finite iterable whose sources are each an
`AsyncIterable<A>` or an `Iterable<A>`. A source with `Symbol.asyncIterator` is read through it, as `for await` does;
any other source is read through `Symbol.iterator`. It returns a single-use `AsyncGenerator<Awaited<A>, void, unknown>`
whose ordering, tie-breaking, and duplicate handling match `mergeSorted` item for item. Items are compared as the
sources produce them. When a sync source supplies a promise, the comparator receives the promise and the generator emits
its resolved value. If the selected item rejects, the advance rejects and the merge closes the remaining sources.

Construction opens no inputs. The first `next()` opens every source in collection order, then awaits each source's first
`next()` concurrently with `Promise.allSettled`, so k remote streams pay one round trip of latency rather than k.
Settling all of them before going on means no read is still in flight if the merge has to close the sources. Each later
advance awaits `next()` on the source whose item was last emitted, and on nothing else. A `break` in a `for await` loop
or a call to `return()` awaits `return()` once on each opened, unfinished iterator that exposes it, one source at a time
in collection order.

## Errors

Errors thrown by the comparator or input iterators propagate. The merge still tries to close all opened, unfinished
inputs. If an iterator throws during cleanup, the first such error surfaces on normal early return. When the merge was
already failing, its original error propagates.

`mergeSortedAsync` follows the same rules with rejections in place of throws. When opening a source throws, the sources
already opened are closed before the error propagates. When one or more first reads reject, the merge waits for every
first read to settle, closes each opened source that has not ended, and rethrows the rejection from the earliest source
in collection order. A synchronous throw from a sync source's first `next()` is treated the same way.

## Performance

For `k` sources, heap construction takes `O(k)` time and `O(k)` working space. Each further item takes `O(log(k + 1))`
time plus one input advance, excluding callback cost. `mergeSortedAsync` has the same bounds, with each advance awaited
and the `k` first reads awaited together. The [benchmark](./__tests__/bench/sorted-merge.bench.ts) compares a 32-item
prefix against materializing and sorting the same eight posting lists, and repeats the comparison with every posting
delivered by an async generator, against draining each stream with `Array.fromAsync` and sorting.

Run it from `packages/sorted-merge`:

```sh
bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts
```

## How it works

A min-heap holds one head per active source. Equal values compare by the source's position in the input collection.
After yielding the minimum, the merge replaces that head with the source's next item or removes the source when it ends.
This preserves the order within each source as well as the order between equal heads.

The [bounded TLA+ model](../../verification/models/SortedMerge.tla) checks order and multiplicity across two sources
with repeated keys, including the identity and relative order of tied items. It checks `mergeSortedAsync` over the same
histories with two async sources and with one async and one sync source. The unit and property tests cover demand-driven
reads, concurrent priming, equivalence with `mergeSorted` under microtask delays, and cleanup.

## References

- [ECMAScript iterator closing](https://tc39.es/ecma262/multipage/abstract-operations.html#sec-iteratorclose)

## License

[MIT](../LICENSE).

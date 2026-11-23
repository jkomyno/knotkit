/**
 * The arithmetic behind the interactive demos, separated from the DOM so it can
 * be run — and asserted on — outside a browser.
 *
 * Every function here calls the real module source through the generated
 * `knotkit/*` aliases. Nothing is modelled: a demo reports the work the
 * structure did on the input the reader chose, and the assertions in
 * `demos.test.ts` hold that report to the documented bound.
 */
import { numberOrder, type Order } from 'knotkit/heap'
import { splitmix32 } from 'knotkit/prng'
import { mergeSorted } from 'knotkit/sorted-merge'

export interface MergeItem {
  readonly value: number
  readonly source: number
}

export interface MergeMeasurement {
  readonly sources: number
  readonly size: number
  readonly prefix: number
  /** Items read by the lazy merge: `next()` calls across every source. */
  readonly pulled: number
  /** Comparator calls made by the lazy merge. */
  readonly lazyComparisons: number
  /** Items read by the baseline: materializing reads every item. */
  readonly baselineItems: number
  /** Comparator calls made by sorting the materialized input. */
  readonly baselineComparisons: number
  readonly emitted: readonly MergeItem[]
}

/** `count` sorted runs of `size` items, drawn from one seed so both sides see the same input. */
export function makeSortedSources(count: number, size: number, seed = 42): MergeItem[][] {
  const random = splitmix32(seed)
  const pool = Array.from({ length: count * size }, () => Math.floor(random() * 1_000_000))

  return Array.from({ length: count }, (_, source) =>
    pool
      .slice(source * size, (source + 1) * size)
      .toSorted((left, right) => left - right)
      .map((value) => ({ value, source })),
  )
}

/**
 * Merge a prefix lazily and count what it cost, then materialize and sort the
 * same input and count that. The two counts are the whole argument for the
 * module: a prefix costs the prefix, not the input.
 */
export function measureMergedPrefix(count: number, size: number, prefix: number, seed = 42): MergeMeasurement {
  const sources = makeSortedSources(count, size, seed)
  const pulls = Array.from({ length: count }, () => 0)
  let comparisons = 0
  const order: Order<MergeItem> = (self, that) => {
    comparisons += 1
    return numberOrder(self.value, that.value)
  }

  function* counted(items: readonly MergeItem[], source: number): Generator<MergeItem> {
    for (const item of items) {
      pulls[source] = (pulls[source] ?? 0) + 1
      yield item
    }
  }

  const taken = Math.min(prefix, count * size)
  const emitted: MergeItem[] = []

  for (const item of mergeSorted(
    order,
    sources.map((items, source) => counted(items, source)),
  )) {
    emitted.push(item)
    if (emitted.length === taken) {
      break
    }
  }

  const lazyComparisons = comparisons

  comparisons = 0
  const materialized = sources.flat()
  materialized.sort(order)

  return {
    sources: count,
    size,
    prefix: taken,
    pulled: pulls.reduce((total, value) => total + value, 0),
    lazyComparisons,
    baselineItems: count * size,
    baselineComparisons: comparisons,
    emitted,
  }
}

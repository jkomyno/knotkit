import { bench, describe } from 'vitest'
import { disjointSet, disjointSetSoA } from 'src'

/**
 * Scratch slot that every timed body writes a checksum into, so the optimiser
 * cannot drop work whose result is otherwise unobserved.
 */
const benchmarkSink = new Float64Array(1)

/**
 * Fixed sample counts keep Tinybench's retained timing arrays bounded. Every
 * timed body here allocates a whole structure, so the samples also have to be
 * numerous enough that one garbage collection pause does not move the mean.
 */
const SMALL_BENCH_OPTIONS = {
  iterations: 1_000,
  time: 0,
  warmupIterations: 100,
  warmupTime: 0,
} as const

/**
 * Timing budget for the large element count. A single pass over 100_000
 * elements costs tens of milliseconds, so the sample count is far lower to keep
 * the suite under a minute.
 */
const LARGE_BENCH_OPTIONS = {
  iterations: 30,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

interface BenchRunOptions {
  readonly iterations: number
  readonly time: number
  readonly warmupIterations: number
  readonly warmupTime: number
}

interface BenchConfig {
  /** Number of elements in the workload. */
  readonly size: number
  readonly options: BenchRunOptions
}

// The naive baseline runs at both sizes. Weighted merging keeps it within a
// small factor of union-find even at 100_000 elements, so there is no reason to
// drop it from the larger run.
const CONFIGS: readonly BenchConfig[] = [
  { size: 1_000, options: SMALL_BENCH_OPTIONS },
  { size: 100_000, options: LARGE_BENCH_OPTIONS },
]

/**
 * Naive baseline: every element maps to the `Set` that holds its whole group.
 *
 * Merging is weighted, the smaller group is folded into the larger one, but
 * there is no rank and no path compression, so a merge costs one `Map` write
 * per moved element while a query is a single hash lookup. It is the
 * straightforward implementation someone writes before reaching for union-find.
 */
interface NaiveDisjointSet<T> {
  readonly size: number
  unite(x: T, y: T): boolean
  areConnected(x: T, y: T): boolean
  find(element: T): T
  getSets(): Map<T, T[]>
}

function naiveDisjointSet<T>(elements: Iterable<T>): NaiveDisjointSet<T> {
  const groupOf = new Map<T, Set<T>>()

  for (const element of elements) {
    groupOf.set(element, new Set([element]))
  }

  return {
    get size(): number {
      return groupOf.size
    },

    unite(x: T, y: T): boolean {
      const groupX = groupOf.get(x)!
      const groupY = groupOf.get(y)!

      if (groupX === groupY) {
        return false
      }

      const [large, small] = groupX.size >= groupY.size ? [groupX, groupY] : [groupY, groupX]

      for (const element of small) {
        large.add(element)
        groupOf.set(element, large)
      }

      return true
    },

    areConnected(x: T, y: T): boolean {
      return groupOf.get(x) === groupOf.get(y)
    },

    find(element: T): T {
      return groupOf.get(element)!.values().next().value as T
    },

    getSets(): Map<T, T[]> {
      const sets = new Map<T, T[]>()
      const seen = new Set<Set<T>>()

      for (const group of groupOf.values()) {
        if (!seen.has(group)) {
          seen.add(group)
          sets.set(group.values().next().value as T, [...group])
        }
      }

      return sets
    },
  }
}

const range = (size: number): number[] => Array.from({ length: size }, (_, index) => index)

/**
 * Deterministic scattered partner for `index`: a fixed arithmetic sequence
 * rather than a random draw, so every implementation sees the identical pairing
 * on every iteration.
 */
const scatteredPartner = (index: number, size: number): number => (index * 48_271 + 11) % size

/** Break every tenth link, so a chain over `size` elements leaves `size / 10` sets. */
const isChainBreak = (index: number): boolean => index % 10 === 9

for (const { size, options } of CONFIGS) {
  const label = size.toLocaleString()
  const elements = range(size)
  const halfSize = size >>> 1

  // Construction only: registering `size` elements, each in its own singleton
  // set. Reading `size` back keeps the structure observable.
  describe(`construct (N = ${label})`, () => {
    bench(
      'disjointSet',
      () => {
        benchmarkSink[0] = disjointSet(elements).size
      },
      options,
    )

    bench(
      'disjointSetSoA',
      () => {
        benchmarkSink[0] = disjointSetSoA(elements).size
      },
      options,
    )

    bench(
      'naive Map<T, Set<T>>',
      () => {
        benchmarkSink[0] = naiveDisjointSet(elements).size
      },
      options,
    )
  })

  // `unite` over a linear chain, the shape that grows the deepest trees when
  // nothing compresses them. The timed body rebuilds the structure every
  // iteration, so it measures construction plus `size - 1` merges; subtract the
  // matching `construct` result to isolate the merges.
  describe(`unite chain (N = ${label})`, () => {
    bench(
      'disjointSet',
      () => {
        const structure = disjointSet(elements)
        let merged = 0

        for (let index = 0; index < size - 1; index += 1) {
          if (structure.unite(index, index + 1)) {
            merged += 1
          }
        }

        benchmarkSink[0] = merged
      },
      options,
    )

    bench(
      'disjointSetSoA',
      () => {
        const structure = disjointSetSoA(elements)
        let merged = 0

        for (let index = 0; index < size - 1; index += 1) {
          if (structure.unite(index, index + 1)) {
            merged += 1
          }
        }

        benchmarkSink[0] = merged
      },
      options,
    )

    bench(
      'naive Map<T, Set<T>>',
      () => {
        const structure = naiveDisjointSet(elements)
        let merged = 0

        for (let index = 0; index < size - 1; index += 1) {
          if (structure.unite(index, index + 1)) {
            merged += 1
          }
        }

        benchmarkSink[0] = merged
      },
      options,
    )
  })

  // `unite` over a scattered pairing, where merges hit unrelated trees and the
  // union-by-rank tie-breaking actually varies. Construction is again part of
  // the timed body, because the workload mutates.
  describe(`unite scattered (N = ${label})`, () => {
    bench(
      'disjointSet',
      () => {
        const structure = disjointSet(elements)
        let merged = 0

        for (let index = 0; index < size; index += 1) {
          if (structure.unite(index, scatteredPartner(index, size))) {
            merged += 1
          }
        }

        benchmarkSink[0] = merged
      },
      options,
    )

    bench(
      'disjointSetSoA',
      () => {
        const structure = disjointSetSoA(elements)
        let merged = 0

        for (let index = 0; index < size; index += 1) {
          if (structure.unite(index, scatteredPartner(index, size))) {
            merged += 1
          }
        }

        benchmarkSink[0] = merged
      },
      options,
    )

    bench(
      'naive Map<T, Set<T>>',
      () => {
        const structure = naiveDisjointSet(elements)
        let merged = 0

        for (let index = 0; index < size; index += 1) {
          if (structure.unite(index, scatteredPartner(index, size))) {
            merged += 1
          }
        }

        benchmarkSink[0] = merged
      },
      options,
    )
  })

  // `find` on a freshly chained structure: the pass over the elements is the
  // path-compression-heavy one. Rebuilding inside the timed body is deliberate,
  // since reusing one structure across iterations would measure an already
  // flattened tree from the second iteration onwards. Construction and the
  // chain merges are therefore included, and `unite chain` is the baseline to
  // subtract.
  describe(`find after chain (N = ${label})`, () => {
    bench(
      'disjointSet',
      () => {
        const structure = disjointSet(elements)

        for (let index = 0; index < size - 1; index += 1) {
          structure.unite(index, index + 1)
        }

        let checksum = 0

        for (let index = 0; index < size; index += 1) {
          checksum += structure.find(index)
        }

        benchmarkSink[0] = checksum
      },
      options,
    )

    bench(
      'disjointSetSoA',
      () => {
        const structure = disjointSetSoA(elements)

        for (let index = 0; index < size - 1; index += 1) {
          structure.unite(index, index + 1)
        }

        let checksum = 0

        for (let index = 0; index < size; index += 1) {
          checksum += structure.find(index)
        }

        benchmarkSink[0] = checksum
      },
      options,
    )

    bench(
      'naive Map<T, Set<T>>',
      () => {
        const structure = naiveDisjointSet(elements)

        for (let index = 0; index < size - 1; index += 1) {
          structure.unite(index, index + 1)
        }

        let checksum = 0

        for (let index = 0; index < size; index += 1) {
          checksum += structure.find(index)
        }

        benchmarkSink[0] = checksum
      },
      options,
    )
  })

  // `areConnected` over long-range pairs on a freshly chained structure. Every
  // pair is connected, so each call resolves two roots and compresses the paths
  // it walks. Same rebuild caveat as `find after chain`.
  describe(`areConnected after chain (N = ${label})`, () => {
    bench(
      'disjointSet',
      () => {
        const structure = disjointSet(elements)

        for (let index = 0; index < size - 1; index += 1) {
          structure.unite(index, index + 1)
        }

        let connected = 0

        for (let index = 0; index < size; index += 1) {
          if (structure.areConnected(index, (index + halfSize) % size)) {
            connected += 1
          }
        }

        benchmarkSink[0] = connected
      },
      options,
    )

    bench(
      'disjointSetSoA',
      () => {
        const structure = disjointSetSoA(elements)

        for (let index = 0; index < size - 1; index += 1) {
          structure.unite(index, index + 1)
        }

        let connected = 0

        for (let index = 0; index < size; index += 1) {
          if (structure.areConnected(index, (index + halfSize) % size)) {
            connected += 1
          }
        }

        benchmarkSink[0] = connected
      },
      options,
    )

    bench(
      'naive Map<T, Set<T>>',
      () => {
        const structure = naiveDisjointSet(elements)

        for (let index = 0; index < size - 1; index += 1) {
          structure.unite(index, index + 1)
        }

        let connected = 0

        for (let index = 0; index < size; index += 1) {
          if (structure.areConnected(index, (index + halfSize) % size)) {
            connected += 1
          }
        }

        benchmarkSink[0] = connected
      },
      options,
    )
  })

  // `getSets` over a chain broken every tenth link, so the snapshot holds
  // `size / 10` groups of ten. The timed body includes the rebuild and the
  // merges; `unite chain` is close enough to serve as the baseline, since it
  // runs the same loop minus the skipped links.
  describe(`getSets over ${(size / 10).toLocaleString()} sets (N = ${label})`, () => {
    bench(
      'disjointSet',
      () => {
        const structure = disjointSet(elements)

        for (let index = 0; index < size - 1; index += 1) {
          if (!isChainBreak(index)) {
            structure.unite(index, index + 1)
          }
        }

        benchmarkSink[0] = structure.getSets().size
      },
      options,
    )

    bench(
      'disjointSetSoA',
      () => {
        const structure = disjointSetSoA(elements)

        for (let index = 0; index < size - 1; index += 1) {
          if (!isChainBreak(index)) {
            structure.unite(index, index + 1)
          }
        }

        benchmarkSink[0] = structure.getSets().size
      },
      options,
    )

    bench(
      'naive Map<T, Set<T>>',
      () => {
        const structure = naiveDisjointSet(elements)

        for (let index = 0; index < size - 1; index += 1) {
          if (!isChainBreak(index)) {
            structure.unite(index, index + 1)
          }
        }

        benchmarkSink[0] = structure.getSets().size
      },
      options,
    )
  })
}

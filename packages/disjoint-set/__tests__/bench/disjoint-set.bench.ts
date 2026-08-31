import { bench, describe } from 'vitest'
import { objectDisjointSet, structOfArraysDisjointSet, indexedDisjointSet } from 'src'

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
  sets(): Map<T, T[]>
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

    sets(): Map<T, T[]> {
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

/** Break every tenth link, so ascending pairs over `size` elements leave `size / 10` sets. */
const isChainBreak = (index: number): boolean => index % 10 === 9

for (const { size, options } of CONFIGS) {
  const label = size.toLocaleString()
  const elements = range(size)
  const halfSize = size >>> 1

  // Construction only: creating `size` singleton sets. The generic
  // implementations register every element, while the indexed implementation
  // initializes its parent array directly. Reading `size` back keeps the
  // structure observable.
  describe(`construct (N = ${label})`, () => {
    bench(
      'objectDisjointSet',
      () => {
        benchmarkSink[0] = objectDisjointSet(elements).size
      },
      options,
    )

    bench(
      'structOfArraysDisjointSet',
      () => {
        benchmarkSink[0] = structOfArraysDisjointSet(elements).size
      },
      options,
    )

    bench(
      'indexedDisjointSet',
      () => {
        benchmarkSink[0] = indexedDisjointSet(size).size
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

  // `unite` over ascending pairs. Union by rank collapses this into a star of
  // depth 1, because every merge after the first attaches a fresh singleton to
  // the one tall root, so it measures merge throughput and not deep trees. The
  // timed body rebuilds the structure every iteration, so it costs construction
  // plus `size - 1` merges. Subtract the matching `construct` result to isolate
  // the merges.
  describe(`unite ascending pairs (N = ${label})`, () => {
    bench(
      'objectDisjointSet',
      () => {
        const structure = objectDisjointSet(elements)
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
      'structOfArraysDisjointSet',
      () => {
        const structure = structOfArraysDisjointSet(elements)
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
      'indexedDisjointSet',
      () => {
        const structure = indexedDisjointSet(size)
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
      'objectDisjointSet',
      () => {
        const structure = objectDisjointSet(elements)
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
      'structOfArraysDisjointSet',
      () => {
        const structure = structOfArraysDisjointSet(elements)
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
      'indexedDisjointSet',
      () => {
        const structure = indexedDisjointSet(size)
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

  // `find` over the deepest forest union by rank permits. Merging in doubling
  // strides always pairs trees of equal rank, which is the only case that grows
  // a tree taller, and leaves a depth of log2(N). Rebuilding inside the timed
  // body is deliberate, since reusing one structure would measure an already
  // flattened tree from the second iteration onwards. Construction and the
  // merges are therefore included in every row of this group.
  describe(`find after balanced merges (N = ${label})`, () => {
    bench(
      'objectDisjointSet',
      () => {
        const structure = objectDisjointSet(elements)

        for (let stride = 1; stride < size; stride *= 2) {
          for (let index = 0; index + stride < size; index += stride * 2) {
            structure.unite(index, index + stride)
          }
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
      'structOfArraysDisjointSet',
      () => {
        const structure = structOfArraysDisjointSet(elements)

        for (let stride = 1; stride < size; stride *= 2) {
          for (let index = 0; index + stride < size; index += stride * 2) {
            structure.unite(index, index + stride)
          }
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
      'indexedDisjointSet',
      () => {
        const structure = indexedDisjointSet(size)

        for (let stride = 1; stride < size; stride *= 2) {
          for (let index = 0; index + stride < size; index += stride * 2) {
            structure.unite(index, index + stride)
          }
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

        for (let stride = 1; stride < size; stride *= 2) {
          for (let index = 0; index + stride < size; index += stride * 2) {
            structure.unite(index, index + stride)
          }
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

  // `areConnected` over long-range pairs on the same deep forest. Every pair is
  // connected, so each call resolves two roots and halves the paths it walks.
  // Same rebuild caveat as the `find` group.
  describe(`areConnected after balanced merges (N = ${label})`, () => {
    bench(
      'objectDisjointSet',
      () => {
        const structure = objectDisjointSet(elements)

        for (let stride = 1; stride < size; stride *= 2) {
          for (let index = 0; index + stride < size; index += stride * 2) {
            structure.unite(index, index + stride)
          }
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
      'structOfArraysDisjointSet',
      () => {
        const structure = structOfArraysDisjointSet(elements)

        for (let stride = 1; stride < size; stride *= 2) {
          for (let index = 0; index + stride < size; index += stride * 2) {
            structure.unite(index, index + stride)
          }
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
      'indexedDisjointSet',
      () => {
        const structure = indexedDisjointSet(size)

        for (let stride = 1; stride < size; stride *= 2) {
          for (let index = 0; index + stride < size; index += stride * 2) {
            structure.unite(index, index + stride)
          }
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

        for (let stride = 1; stride < size; stride *= 2) {
          for (let index = 0; index + stride < size; index += stride * 2) {
            structure.unite(index, index + stride)
          }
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

  // `sets` over ascending pairs broken at every tenth link, so the result
  // holds `size / 10` groups of ten. The timed body includes the rebuild and
  // the merges.
  describe(`sets over ${(size / 10).toLocaleString()} sets (N = ${label})`, () => {
    bench(
      'objectDisjointSet',
      () => {
        const structure = objectDisjointSet(elements)

        for (let index = 0; index < size - 1; index += 1) {
          if (!isChainBreak(index)) {
            structure.unite(index, index + 1)
          }
        }

        benchmarkSink[0] = structure.sets().size
      },
      options,
    )

    bench(
      'structOfArraysDisjointSet',
      () => {
        const structure = structOfArraysDisjointSet(elements)

        for (let index = 0; index < size - 1; index += 1) {
          if (!isChainBreak(index)) {
            structure.unite(index, index + 1)
          }
        }

        benchmarkSink[0] = structure.sets().size
      },
      options,
    )

    bench(
      'indexedDisjointSet',
      () => {
        const structure = indexedDisjointSet(size)

        for (let index = 0; index < size - 1; index += 1) {
          if (!isChainBreak(index)) {
            structure.unite(index, index + 1)
          }
        }

        benchmarkSink[0] = structure.sets().size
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

        benchmarkSink[0] = structure.sets().size
      },
      options,
    )
  })
}

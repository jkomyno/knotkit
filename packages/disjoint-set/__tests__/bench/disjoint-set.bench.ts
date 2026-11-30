import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import { objectDisjointSet, structOfArraysDisjointSet, indexedDisjointSet } from '../../src'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()

const SMALL_BENCH_OPTIONS = {
  iterations: 1_000,
  time: 0,
  warmupIterations: 100,
  warmupTime: 0,
} as const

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
  readonly size: number
  readonly options: BenchRunOptions
}

const CONFIGS: readonly BenchConfig[] = [
  { size: 1_000, options: SMALL_BENCH_OPTIONS },
  { size: 100_000, options: LARGE_BENCH_OPTIONS },
]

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

const scatteredPartner = (index: number, size: number): number => (index * 48_271 + 11) % size

const isChainBreak = (index: number): boolean => index % 10 === 9

for (const { size, options } of CONFIGS) {
  const label = size.toLocaleString()
  const elements = range(size)
  const halfSize = size >>> 1

  benchmark(`construct (N = ${label})`, async ({ bench }) => {
    await bench.compare(
      bench('objectDisjointSet', () => {
        sink[0] = objectDisjointSet(elements).size
      }),

      bench('structOfArraysDisjointSet', () => {
        sink[0] = structOfArraysDisjointSet(elements).size
      }),

      bench('indexedDisjointSet', () => {
        sink[0] = indexedDisjointSet(size).size
      }),

      bench('naive Map<T, Set<T>>', () => {
        sink[0] = naiveDisjointSet(elements).size
      }),
      options,
    )
  })

  benchmark(`unite ascending pairs (N = ${label})`, async ({ bench }) => {
    await bench.compare(
      bench('objectDisjointSet', () => {
        const structure = objectDisjointSet(elements)

        let merged = 0

        for (let index = 0; index < size - 1; index += 1) {
          if (structure.unite(index, index + 1)) {
            merged += 1
          }
        }

        sink[0] = merged
      }),

      bench('structOfArraysDisjointSet', () => {
        const structure = structOfArraysDisjointSet(elements)

        let merged = 0

        for (let index = 0; index < size - 1; index += 1) {
          if (structure.unite(index, index + 1)) {
            merged += 1
          }
        }

        sink[0] = merged
      }),

      bench('indexedDisjointSet', () => {
        const structure = indexedDisjointSet(size)

        let merged = 0

        for (let index = 0; index < size - 1; index += 1) {
          if (structure.unite(index, index + 1)) {
            merged += 1
          }
        }

        sink[0] = merged
      }),

      bench('naive Map<T, Set<T>>', () => {
        const structure = naiveDisjointSet(elements)

        let merged = 0

        for (let index = 0; index < size - 1; index += 1) {
          if (structure.unite(index, index + 1)) {
            merged += 1
          }
        }

        sink[0] = merged
      }),
      options,
    )
  })

  benchmark(`unite scattered (N = ${label})`, async ({ bench }) => {
    await bench.compare(
      bench('objectDisjointSet', () => {
        const structure = objectDisjointSet(elements)

        let merged = 0

        for (let index = 0; index < size; index += 1) {
          if (structure.unite(index, scatteredPartner(index, size))) {
            merged += 1
          }
        }

        sink[0] = merged
      }),

      bench('structOfArraysDisjointSet', () => {
        const structure = structOfArraysDisjointSet(elements)

        let merged = 0

        for (let index = 0; index < size; index += 1) {
          if (structure.unite(index, scatteredPartner(index, size))) {
            merged += 1
          }
        }

        sink[0] = merged
      }),

      bench('indexedDisjointSet', () => {
        const structure = indexedDisjointSet(size)

        let merged = 0

        for (let index = 0; index < size; index += 1) {
          if (structure.unite(index, scatteredPartner(index, size))) {
            merged += 1
          }
        }

        sink[0] = merged
      }),

      bench('naive Map<T, Set<T>>', () => {
        const structure = naiveDisjointSet(elements)

        let merged = 0

        for (let index = 0; index < size; index += 1) {
          if (structure.unite(index, scatteredPartner(index, size))) {
            merged += 1
          }
        }

        sink[0] = merged
      }),
      options,
    )
  })

  benchmark(`find after balanced merges (N = ${label})`, async ({ bench }) => {
    await bench.compare(
      bench('objectDisjointSet', () => {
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

        sink[0] = checksum
      }),

      bench('structOfArraysDisjointSet', () => {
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

        sink[0] = checksum
      }),

      bench('indexedDisjointSet', () => {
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

        sink[0] = checksum
      }),

      bench('naive Map<T, Set<T>>', () => {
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

        sink[0] = checksum
      }),
      options,
    )
  })

  benchmark(`areConnected after balanced merges (N = ${label})`, async ({ bench }) => {
    await bench.compare(
      bench('objectDisjointSet', () => {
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

        sink[0] = connected
      }),

      bench('structOfArraysDisjointSet', () => {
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

        sink[0] = connected
      }),

      bench('indexedDisjointSet', () => {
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

        sink[0] = connected
      }),

      bench('naive Map<T, Set<T>>', () => {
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

        sink[0] = connected
      }),
      options,
    )
  })

  benchmark(`sets over ${(size / 10).toLocaleString()} sets (N = ${label})`, async ({ bench }) => {
    await bench.compare(
      bench('objectDisjointSet', () => {
        const structure = objectDisjointSet(elements)

        for (let index = 0; index < size - 1; index += 1) {
          if (!isChainBreak(index)) {
            structure.unite(index, index + 1)
          }
        }

        sink[0] = structure.sets().size
      }),

      bench('structOfArraysDisjointSet', () => {
        const structure = structOfArraysDisjointSet(elements)

        for (let index = 0; index < size - 1; index += 1) {
          if (!isChainBreak(index)) {
            structure.unite(index, index + 1)
          }
        }

        sink[0] = structure.sets().size
      }),

      bench('indexedDisjointSet', () => {
        const structure = indexedDisjointSet(size)

        for (let index = 0; index < size - 1; index += 1) {
          if (!isChainBreak(index)) {
            structure.unite(index, index + 1)
          }
        }

        sink[0] = structure.sets().size
      }),

      bench('naive Map<T, Set<T>>', () => {
        const structure = naiveDisjointSet(elements)

        for (let index = 0; index < size - 1; index += 1) {
          if (!isChainBreak(index)) {
            structure.unite(index, index + 1)
          }
        }

        sink[0] = structure.sets().size
      }),
      options,
    )
  })
}

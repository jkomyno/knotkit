import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import { snapshotSet } from '../../src'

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

interface NaiveSnapshotSet<T> {
  readonly size: number
  has(value: T): boolean
  add(value: T): boolean
  delete(value: T): boolean
  values(): IterableIterator<T>
  createSnapshot(): number
  hasAt(id: number, value: T): boolean
  valuesAt(id: number): IterableIterator<T>
}

function naiveSnapshotSet<T>(values?: Iterable<T>): NaiveSnapshotSet<T> {
  const live = new Set<T>(values)
  const snapshots = new Map<number, Set<T>>()

  let version = 0

  function requireSnapshot(id: number): Set<T> {
    const snap = snapshots.get(id)

    if (snap === undefined) {
      throw new Error(`Snapshot id ${id} was never returned by createSnapshot()`)
    }

    return snap
  }

  return {
    get size(): number {
      return live.size
    },

    has(value: T): boolean {
      return live.has(value)
    },

    add(value: T): boolean {
      if (live.has(value)) {
        return false
      }

      live.add(value)

      return true
    },

    delete(value: T): boolean {
      return live.delete(value)
    },

    values(): IterableIterator<T> {
      return live.values()
    },

    createSnapshot(): number {
      version += 1
      snapshots.set(version, new Set(live))

      return version
    },

    hasAt(id: number, value: T): boolean {
      return requireSnapshot(id).has(value)
    },

    valuesAt(id: number): IterableIterator<T> {
      return requireSnapshot(id).values()
    },
  }
}

const range = (size: number): number[] => Array.from({ length: size }, (_, index) => index)

for (const { size, options } of CONFIGS) {
  const label = size.toLocaleString()
  const elements = range(size)

  benchmark(`construct (N = ${label})`, async ({ bench }) => {
    await bench.compare(
      bench('snapshotSet', () => {
        sink[0] = snapshotSet(elements).size
      }),
      bench('naive Set/Map', () => {
        sink[0] = naiveSnapshotSet(elements).size
      }),
      options,
    )
  })

  benchmark(`mutate, no snapshots (N = ${label})`, async ({ bench }) => {
    await bench.compare(
      bench('snapshotSet', () => {
        const structure = snapshotSet(elements)

        for (let index = 0; index < size; index += 1) {
          structure.delete(index)
          structure.add(index)
        }

        sink[0] = structure.size
      }),
      bench('naive Set/Map', () => {
        const structure = naiveSnapshotSet(elements)

        for (let index = 0; index < size; index += 1) {
          structure.delete(index)
          structure.add(index)
        }

        sink[0] = structure.size
      }),
      options,
    )
  })

  const snapshotInterval = Math.max(1, Math.floor(size / 10))

  benchmark(`mutate with a snapshot every ${snapshotInterval} operations (N = ${label})`, async ({ bench }) => {
    await bench.compare(
      bench('snapshotSet', () => {
        const structure = snapshotSet(elements)

        let opCount = 0
        let lastSnapshot = 0

        for (let index = 0; index < size; index += 1) {
          structure.delete(index)
          opCount += 1

          if (opCount % snapshotInterval === 0) {
            lastSnapshot = structure.createSnapshot()
          }

          structure.add(index)
          opCount += 1

          if (opCount % snapshotInterval === 0) {
            lastSnapshot = structure.createSnapshot()
          }
        }

        sink[0] = lastSnapshot
      }),
      bench('naive Set/Map', () => {
        const structure = naiveSnapshotSet(elements)

        let opCount = 0
        let lastSnapshot = 0

        for (let index = 0; index < size; index += 1) {
          structure.delete(index)
          opCount += 1

          if (opCount % snapshotInterval === 0) {
            lastSnapshot = structure.createSnapshot()
          }

          structure.add(index)
          opCount += 1

          if (opCount % snapshotInterval === 0) {
            lastSnapshot = structure.createSnapshot()
          }
        }

        sink[0] = lastSnapshot
      }),
      options,
    )
  })

  const churnCycles = 3

  benchmark(`hasAt against the oldest snapshot after churn (N = ${label})`, async ({ bench }) => {
    await bench.compare(
      bench('snapshotSet', () => {
        const structure = snapshotSet(elements)
        const oldestId = structure.createSnapshot()

        for (let cycle = 0; cycle < churnCycles; cycle += 1) {
          for (let index = 0; index < size; index += 1) {
            structure.delete(index)
            structure.add(index)
          }
        }

        let present = 0

        for (let index = 0; index < size; index += 1) {
          if (structure.hasAt(oldestId, index)) {
            present += 1
          }
        }

        sink[0] = present
      }),
      bench('naive Set/Map', () => {
        const structure = naiveSnapshotSet(elements)
        const oldestId = structure.createSnapshot()

        for (let cycle = 0; cycle < churnCycles; cycle += 1) {
          for (let index = 0; index < size; index += 1) {
            structure.delete(index)
            structure.add(index)
          }
        }

        let present = 0

        for (let index = 0; index < size; index += 1) {
          if (structure.hasAt(oldestId, index)) {
            present += 1
          }
        }

        sink[0] = present
      }),
      options,
    )
  })

  benchmark(`valuesAt on the oldest snapshot after churn (N = ${label})`, async ({ bench }) => {
    await bench.compare(
      bench('snapshotSet', () => {
        const structure = snapshotSet(elements)
        const oldestId = structure.createSnapshot()

        for (let cycle = 0; cycle < churnCycles; cycle += 1) {
          for (let index = 0; index < size; index += 1) {
            structure.delete(index)
            structure.add(index)
          }
        }

        let checksum = 0

        for (const value of structure.valuesAt(oldestId)) {
          checksum += value
        }

        sink[0] = checksum
      }),
      bench('naive Set/Map', () => {
        const structure = naiveSnapshotSet(elements)
        const oldestId = structure.createSnapshot()

        for (let cycle = 0; cycle < churnCycles; cycle += 1) {
          for (let index = 0; index < size; index += 1) {
            structure.delete(index)
            structure.add(index)
          }
        }

        let checksum = 0

        for (const value of structure.valuesAt(oldestId)) {
          checksum += value
        }

        sink[0] = checksum
      }),
      options,
    )
  })
}

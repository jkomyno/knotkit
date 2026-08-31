import { bench, describe } from 'vitest'
import { snapshotSet } from 'src'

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

const CONFIGS: readonly BenchConfig[] = [
  { size: 1_000, options: SMALL_BENCH_OPTIONS },
  { size: 100_000, options: LARGE_BENCH_OPTIONS },
]

/**
 * Naive baseline: a live `Set<T>` for current membership, plus a `Map` from
 * snapshot id to a full clone of that `Set`. Membership updates are as cheap
 * as `Set` gets and a historical lookup is a single hash lookup once the
 * clone exists, but `createSnapshot()` pays for copying every currently-present
 * value on every call — exactly the O(n)-per-snapshot cost the version-chain
 * design in `src/snapshot-set.ts` exists to avoid.
 */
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

  // Construction only: inserting `size` elements with no snapshots. Reading
  // `size` back keeps the structure observable.
  describe(`construct (N = ${label})`, () => {
    bench(
      'snapshotSet',
      () => {
        benchmarkSink[0] = snapshotSet(elements).size
      },
      options,
    )

    bench(
      'naive Set/Map',
      () => {
        benchmarkSink[0] = naiveSnapshotSet(elements).size
      },
      options,
    )
  })

  // Toggle every value once (delete then re-add) with no `createSnapshot()` calls
  // interleaved. Isolates steady-state mutation cost from snapshot cost. The
  // timed body rebuilds the structure every iteration, so it costs
  // construction plus `2 * size` effective mutations.
  describe(`mutate, no snapshots (N = ${label})`, () => {
    bench(
      'snapshotSet',
      () => {
        const structure = snapshotSet(elements)

        for (let index = 0; index < size; index += 1) {
          structure.delete(index)
          structure.add(index)
        }

        benchmarkSink[0] = structure.size
      },
      options,
    )

    bench(
      'naive Set/Map',
      () => {
        const structure = naiveSnapshotSet(elements)

        for (let index = 0; index < size; index += 1) {
          structure.delete(index)
          structure.add(index)
        }

        benchmarkSink[0] = structure.size
      },
      options,
    )
  })

  // Same toggle sequence as above, but a `createSnapshot()` is minted every
  // `snapshotInterval` effective mutations (`2 * size` total, so roughly ten
  // snapshots per run). `snapshotSet.createSnapshot()` is O(1); the naive
  // baseline's `createSnapshot()` clones the whole live `Set`, so this workload is
  // where its O(n)-per-snapshot cost should dominate the total.
  const snapshotInterval = Math.max(1, Math.floor(size / 10))

  describe(`mutate with a snapshot every ${snapshotInterval} operations (N = ${label})`, () => {
    bench(
      'snapshotSet',
      () => {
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

        benchmarkSink[0] = lastSnapshot
      },
      options,
    )

    bench(
      'naive Set/Map',
      () => {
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

        benchmarkSink[0] = lastSnapshot
      },
      options,
    )
  })

  // Number of full delete/re-add passes run over every value between the
  // oldest snapshot and the `hasAt`/`valuesAt` queries below. Each pass
  // appends two entries to a value's toggle history, so three passes leave a
  // history of seven entries (one from construction, six from churn) — enough
  // for `countAtOrBelow`'s binary search to do more than one comparison.
  const churnCycles = 3

  // `hasAt` against the oldest minted id, after every value has toggled
  // several times since that snapshot. Setup (construct, snapshot, churn) is
  // part of the timed body, matching the rest of this suite; the query loop
  // then calls `hasAt` once per value. This exercises `snapshotSet`'s O(log h)
  // binary search against the naive baseline's O(1) hash lookup into an
  // already-cloned `Set`.
  describe(`hasAt against the oldest snapshot after churn (N = ${label})`, () => {
    bench(
      'snapshotSet',
      () => {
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

        benchmarkSink[0] = present
      },
      options,
    )

    bench(
      'naive Set/Map',
      () => {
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

        benchmarkSink[0] = present
      },
      options,
    )
  })

  // Same churned setup as above, but timing `valuesAt` on the oldest minted
  // id instead. `snapshotSet.valuesAt` walks every value registered at or
  // before that snapshot (here, all `size` of them, since the snapshot is
  // minted right after construction) doing an O(log h) parity check per
  // value, rather than only the values the result actually contains — the
  // O(r * log h) cost the version-chain design trades away. The naive
  // baseline just returns the cloned `Set`'s iterator. The iterator is
  // drained into a checksum so the walk cannot be optimised away.
  describe(`valuesAt on the oldest snapshot after churn (N = ${label})`, () => {
    bench(
      'snapshotSet',
      () => {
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

        benchmarkSink[0] = checksum
      },
      options,
    )

    bench(
      'naive Set/Map',
      () => {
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

        benchmarkSink[0] = checksum
      },
      options,
    )
  })
}

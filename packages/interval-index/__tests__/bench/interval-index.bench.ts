import { numberOrder } from 'knotkit/heap'
import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink, layoutRows, benchmarkTest } from 'knotkit/testing'
import { expect, test } from 'bun:test'
import { INTERVAL_INDEX_KINDS, type IntervalInput, __INTERVAL_INDEX_LAYOUTS } from '../../src'

const benchmark = benchmarkTest(test)

const SIZES = [100, 1_000, 10_000] as const
const QUERIES = 1_000
const KEY_SPACE = 1_000_000
const sink = benchmarkSink()
const benchOptions = { iterations: 30, time: 0, warmupIterations: 3, warmupTime: 0 } as const

/**
 * A deterministic level manifest: n tables tile the key space with fence pointers that each overlap their neighbour by
 * a quarter of a table, so a point lands in one or two tables, the shape of an L0 that a few flushes have stacked.
 */
function manifest(size: number): IntervalInput<number, number>[] {
  const width = KEY_SPACE / size

  return Array.from({ length: size }, (_, table) => {
    const start = Math.floor(table * width)

    return [start, Math.floor(start + width * 1.25), table] as const
  })
}

const random = splitmix32(42)
const points = Array.from({ length: QUERIES }, () => Math.floor(random() * KEY_SPACE))
const ranges = points.map((point) => [point, point + KEY_SPACE / 100] as const)

/** The baseline a caller writes without this package: test every table's fences. */
function scanCount(tables: readonly IntervalInput<number, number>[], start: number, end: number): number {
  let count = 0

  for (const [low, high] of tables) {
    if (low <= end && start <= high) {
      count++
    }
  }

  return count
}

for (const size of SIZES) {
  const tables = manifest(size)
  const built = layoutRows(INTERVAL_INDEX_KINDS, __INTERVAL_INDEX_LAYOUTS).map(
    ([kind, create]) => [kind, create<number, number>(numberOrder, tables)] as const,
  )

  benchmark(`atPoint (tables = ${size.toLocaleString()}, queries = ${QUERIES.toLocaleString()})`, async ({ bench }) => {
    const expected = points.reduce((total, point) => total + scanCount(tables, point, point), 0)

    for (const [kind, index] of built) {
      expect(
        points.reduce((total, point) => total + [...index.atPoint(point)].length, 0),
        kind,
      ).toBe(expected)
    }

    await bench.compare(
      ...built.map(([kind, index]) =>
        bench(kind, () => {
          let count = 0

          for (const point of points) {
            for (const entry of index.atPoint(point)) {
              count += entry.value & 1
            }
          }

          sink[0] = count
        }),
      ),
      bench('linear scan of every fence pair', () => {
        let count = 0

        for (const point of points) {
          count += scanCount(tables, point, point)
        }

        sink[0] = count
      }),
      benchOptions,
    )
  })

  benchmark(
    `overlapping 1% range (tables = ${size.toLocaleString()}, queries = ${QUERIES.toLocaleString()})`,
    async ({ bench }) => {
      await bench.compare(
        ...built.map(([kind, index]) =>
          bench(kind, () => {
            let count = 0

            for (const [start, end] of ranges) {
              for (const entry of index.overlapping(start, end)) {
                count += entry.value & 1
              }
            }

            sink[0] = count
          }),
        ),
        bench('linear scan of every fence pair', () => {
          let count = 0

          for (const [start, end] of ranges) {
            count += scanCount(tables, start, end)
          }

          sink[0] = count
        }),
        benchOptions,
      )
    },
  )
}

/**
 * A dynamic L0: start from 1,000 tables, then per round flush one new table, run four point reads, and every fourth
 * round compact the four oldest live tables into one wider table.
 */
const ROUNDS = 1_000
const roundRandom = splitmix32(7)
const flushes = Array.from({ length: ROUNDS }, () => {
  const start = Math.floor(roundRandom() * KEY_SPACE)

  return [start, start + Math.floor(roundRandom() * 5_000)] as const
})
const reads = Array.from({ length: ROUNDS * 4 }, () => Math.floor(roundRandom() * KEY_SPACE))

benchmark(
  `mixed flush, read, and compaction (initial tables = 1,000, rounds = ${ROUNDS.toLocaleString()})`,
  async ({ bench }) => {
    const initial = manifest(1_000)

    await bench.compare(
      ...layoutRows(INTERVAL_INDEX_KINDS, __INTERVAL_INDEX_LAYOUTS).map(([kind, create]) =>
        bench(kind, () => {
          const index = create<number, number>(numberOrder, initial)
          const live: number[] = Array.from({ length: initial.length }, (_, id) => id)

          let oldest = 0
          let count = 0

          for (let round = 0; round < ROUNDS; round++) {
            const [start, end] = flushes[round]

            live.push(index.add(start, end, round))

            for (let read = round * 4; read < round * 4 + 4; read++) {
              for (const entry of index.atPoint(reads[read])) {
                count += entry.value & 1
              }
            }

            if (round % 4 === 3) {
              let low = KEY_SPACE
              let high = 0

              for (let victim = 0; victim < 4; victim++) {
                const id = live[oldest++]
                const entry = index.get(id)!

                low = Math.min(low, entry.start)
                high = Math.max(high, entry.end)
                index.delete(id)
              }

              live.push(index.add(low, high, round))
            }
          }

          sink[0] = count + index.size
        }),
      ),
      benchOptions,
    )
  },
)

import { numberOrder } from 'knotkit/heap'
import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink, layoutRows, benchmarkTest, type BenchmarkContext } from 'knotkit/testing'
import { test } from 'bun:test'
import { ORDERED_MAP_KINDS, __ORDERED_MAP_LAYOUTS, type OrderedMap } from '../../src'

const benchmark = benchmarkTest(test)

// A MemTable-sized map: uint31 keys written in random order, then read by point, range, rank and position.
const SIZE = 16_384
const READS = 1_024
const SCANS = 256
const SCAN_LENGTH = 64
const sink = benchmarkSink()
const benchOptions = { iterations: 30, time: 0, warmupIterations: 3, warmupTime: 0 } as const

const layouts = layoutRows(ORDERED_MAP_KINDS, __ORDERED_MAP_LAYOUTS)
const ascending = Array.from({ length: SIZE }, (_, i) => i)

function workload(size: number) {
  const random = splitmix32(42)
  const keys = Array.from({ length: size }, () => Math.floor(random() * 2 ** 31))
  const sorted = [...new Set(keys)].toSorted((a, b) => a - b)
  const positions = Array.from({ length: READS }, () => Math.floor(random() * sorted.length))
  const probes = positions.map((position) => sorted[position])
  const scans = Array.from({ length: SCANS }, () => {
    const first = Math.floor(random() * (sorted.length - SCAN_LENGTH))

    return [sorted[first], sorted[first + SCAN_LENGTH]] as const
  })
  const filled = layouts.map(([kind, create]) => {
    const map = create<number, number>(numberOrder)

    for (const key of keys) {
      map.set(key, key)
    }

    return [kind, map] as const
  })

  return { keys, sorted, positions, probes, scans, filled }
}

const memtable = workload(SIZE)
const { keys, sorted, positions, probes, scans, filled } = memtable

function compareFilled(body: (map: OrderedMap<number, number>) => number) {
  return async ({ bench }: BenchmarkContext) => {
    await bench.compare(
      ...filled.map(([kind, map]) =>
        bench(kind, () => {
          sink[0] = body(map)
        }),
      ),
      benchOptions,
    )
  }
}

for (const [order, input] of [
  ['random', keys],
  ['ascending', ascending],
] as const) {
  benchmark(`set (size = ${SIZE.toLocaleString()}, keys = ${order})`, async ({ bench }) => {
    await bench.compare(
      ...layouts.map(([kind, create]) =>
        bench(kind, () => {
          const map = create<number, number>(numberOrder)

          for (const key of input) {
            map.set(key, key)
          }

          sink[0] = map.size
        }),
      ),
      benchOptions,
    )
  })
}

benchmark(`delete (size = ${SIZE.toLocaleString()}, keys = random)`, async ({ bench }) => {
  await bench.compare(
    ...layouts.map(([kind, create]) =>
      bench(kind, () => {
        const map = create<number, number>(numberOrder)

        for (const key of keys) {
          map.set(key, key)
        }

        for (const key of keys) {
          map.delete(key)
        }

        sink[0] = map.size
      }),
    ),
    benchOptions,
  )
})

function sumLookups(map: Pick<OrderedMap<number, number>, 'get'>, queries: readonly number[]): number {
  let sum = 0

  for (const key of queries) {
    sum += map.get(key) ?? 0
  }

  return sum
}

function sumArrayRange(entries: readonly (readonly [number, number])[], start: number, end: number): number {
  let low = 0
  let high = entries.length

  while (low < high) {
    const middle = (low + high) >>> 1

    if (entries[middle][0] < start) {
      low = middle + 1
    } else {
      high = middle
    }
  }

  let sum = 0

  for (let i = low; i < entries.length && entries[i][0] < end; i++) {
    sum += entries[i][1]
  }

  return sum
}

for (const size of [256, 4096, SIZE]) {
  const data = size === SIZE ? memtable : workload(size)
  const pairs = data.sorted.map((key) => [key, key] as const)
  const native = new Map(data.keys.map((key) => [key, key]))

  benchmark(`get (size = ${size}, reads = ${READS})`, async ({ bench }) => {
    await bench.compare(
      bench('native Map', () => {
        sink[0] = sumLookups(native, data.probes)
      }),
      ...data.filled.map(([kind, map]) =>
        bench(kind, () => {
          sink[0] = sumLookups(map, data.probes)
        }),
      ),
      benchOptions,
    )
  })

  benchmark(`entries (size = ${size}, scans = ${SCANS}, length = ${SCAN_LENGTH})`, async ({ bench }) => {
    await bench.compare(
      bench('native Map filter', () => {
        let sum = 0

        for (const [start, end] of data.scans) {
          native.forEach((value, key) => {
            if (key >= start && key < end) {
              sum += value
            }
          })
        }

        sink[0] = sum
      }),
      bench('sorted pairs', () => {
        let sum = 0

        for (const [start, end] of data.scans) {
          sum += sumArrayRange(pairs, start, end)
        }

        sink[0] = sum
      }),
      ...data.filled.map(([kind, map]) =>
        bench(kind, () => {
          let sum = 0

          for (const [start, end] of data.scans) {
            for (const [, value] of map.entries(start, end)) {
              sum += value
            }
          }

          sink[0] = sum
        }),
      ),
      benchOptions,
    )
  })
}

benchmark(
  `entriesReverse (size = ${SIZE.toLocaleString()}, scans = ${SCANS}, length = ${SCAN_LENGTH})`,
  compareFilled((map) => {
    let sum = 0

    for (const [start, end] of scans) {
      for (const [key] of map.entriesReverse(start, end)) {
        sum += key
      }
    }

    return sum
  }),
)

benchmark(
  `rank (size = ${SIZE.toLocaleString()}, reads = ${READS.toLocaleString()})`,
  compareFilled((map) => {
    let sum = 0

    for (const key of probes) {
      sum += map.rank(key)
    }

    return sum
  }),
)

benchmark(`at (size = ${SIZE}, reads = ${READS})`, async ({ bench }) => {
  const baseline = bench('sorted array', () => {
    let sum = 0

    for (const position of positions) {
      sum += sorted[position]
    }

    sink[0] = sum
  })
  const rows = filled.map(([kind, map]) =>
    bench(kind, () => {
      let sum = 0

      for (const position of positions) {
        sum += map.at(position)[0]
      }

      sink[0] = sum
    }),
  )

  await bench.compare(baseline, ...rows, benchOptions)
})

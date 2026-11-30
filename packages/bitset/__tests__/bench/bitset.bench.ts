import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { expect, test } from 'bun:test'
import { BITSET_KINDS, __BITSET_LAYOUTS, type Bitset } from '../../src'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()

const BENCH_OPTIONS = {
  iterations: 30,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

const HEAVY_OPTIONS = { ...BENCH_OPTIONS, iterations: 10, warmupIterations: 2 } as const

function ids(length: number, universe: number, seed = 0x5eed): Uint32Array {
  const values = new Uint32Array(length)

  let state = seed

  for (let index = 0; index < length; index += 1) {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0
    values[index] = state % universe
  }

  return values
}

function run(start: number, length: number): Uint32Array {
  const values = new Uint32Array(length)

  for (let index = 0; index < length; index += 1) {
    values[index] = start + index
  }

  return values
}

function asSet(values: Uint32Array): Set<number> {
  const set = new Set<number>()

  for (const value of values) {
    set.add(value)
  }

  return set
}

function countHits(set: Pick<Bitset, 'has'>, probes: Uint32Array): number {
  let hits = 0

  for (const id of probes) {
    if (set.has(id)) {
      hits += 1
    }
  }

  return hits
}

function orderedChecksum(values: Iterable<number>): number {
  let checksum = 0

  for (const id of values) {
    checksum = (Math.imul(checksum, 31) + id) | 0
  }

  return checksum
}

const MEMBERSHIP_UNIVERSE = 4_000_000

benchmark('membership and insertion', async ({ bench }) => {
  for (const size of [1_000, 100_000, 1_000_000]) {
    const scattered = ids(size, MEMBERSHIP_UNIVERSE)
    const platform = asSet(scattered)
    const probes = ids(1_000, MEMBERSHIP_UNIVERSE, 0x2eed)

    for (let index = 0; index < probes.length; index += 2) {
      probes[index] = scattered[index / 2]
      let absent = probes[index + 1]

      while (platform.has(absent)) {
        absent = (absent + 1) % MEMBERSHIP_UNIVERSE
      }

      probes[index + 1] = absent
    }

    const expectedHits = probes.length / 2

    expect(countHits(platform, probes)).toBe(expectedHits)

    const bitsets = BITSET_KINDS.map((kind) => {
      const makeBitset = __BITSET_LAYOUTS[kind]
      const build = (): Bitset => {
        const bitset = makeBitset()

        for (const id of scattered) {
          bitset.add(id)
        }

        return bitset
      }
      const candidate = build()

      expect(candidate.size, kind).toBe(platform.size)
      expect(countHits(candidate, probes), kind).toBe(expectedHits)
      return bench(`kind = ${kind}, n = ${size}`, () => {
        const bitset = build()

        sink[0] = bitset.size + countHits(bitset, probes)
      })
    })

    await bench.compare(
      ...bitsets,
      bench(`Set<number>, n = ${size}`, () => {
        const set = asSet(scattered)

        sink[0] = set.size + countHits(set, probes)
      }),
      BENCH_OPTIONS,
    )
  }
})

benchmark('ascending iteration and rank', async ({ bench }) => {
  for (const size of [100_000, 1_000_000]) {
    const scattered = ids(size, MEMBERSHIP_UNIVERSE * 2)
    const platform = asSet(scattered)
    const bitsets = BITSET_KINDS.map((kind) => [kind, __BITSET_LAYOUTS[kind]({ items: scattered })] as const)
    const step = Math.floor((MEMBERSHIP_UNIVERSE * 2) / 100)
    const options = size > 100_000 ? HEAVY_OPTIONS : BENCH_OPTIONS
    const sortedPlatform = (): number[] => {
      // oxlint-disable-next-line unicorn/no-array-sort -- The array is a fresh sorting buffer.
      return [...platform].sort((left, right) => left - right)
    }
    const expectedChecksum = orderedChecksum(sortedPlatform())

    for (const [kind, bitset] of bitsets) {
      expect(bitset.size, kind).toBe(platform.size)
      expect(orderedChecksum(bitset), kind).toBe(expectedChecksum)
    }

    await bench.compare(
      ...bitsets.map(([kind, bitset]) =>
        bench(`iterate, kind = ${kind}, n = ${size}`, () => {
          sink[0] = orderedChecksum(bitset)
        }),
      ),
      ...bitsets.map(([kind, bitset]) =>
        bench(`rank x 100, kind = ${kind}, n = ${size}`, () => {
          let total = 0

          for (let index = 0; index < 100; index += 1) {
            total += bitset.rank(index * step)
          }

          sink[0] = total
        }),
      ),
      bench(`[...set].sort, n = ${size}`, () => {
        sink[0] = orderedChecksum(sortedPlatform())
      }),
      options,
    )
  }
})

benchmark('set algebra and range writes', async ({ bench }) => {
  const leftRun = run(0, 100_000)
  const rightRun = run(50_000, 100_000)
  const leftSet = asSet(leftRun)
  const rightSet = asSet(rightRun)
  const bitsets = BITSET_KINDS.map((kind) => {
    const makeBitset = __BITSET_LAYOUTS[kind]

    return [kind, makeBitset({ items: leftRun }), makeBitset({ items: rightRun })] as const
  })
  const countShared = (): number => {
    let shared = 0

    for (const id of leftSet) {
      if (rightSet.has(id)) {
        shared += 1
      }
    }

    return shared
  }
  const expected = leftSet.intersection(rightSet).size

  expect(countShared()).toBe(expected)

  for (const [kind, left, right] of bitsets) {
    expect(left.intersectionSize(right), kind).toBe(expected)
  }

  await bench.compare(
    ...bitsets.map(([kind, left, right]) =>
      bench(`intersectionSize, kind = ${kind}`, () => {
        sink[0] = left.intersectionSize(right)
      }),
    ),
    bench('intersectionSize, Set loop', () => {
      sink[0] = countShared()
    }),
    bench('intersectionSize, Set.intersection().size', () => {
      sink[0] = leftSet.intersection(rightSet).size
    }),
    ...BITSET_KINDS.map((kind) =>
      bench(`addRange over 100,000 ids, kind = ${kind}`, () => {
        sink[0] = __BITSET_LAYOUTS[kind]().addRange(0, 100_000)
      }),
    ),
    BENCH_OPTIONS,
  )
})

benchmark('density sweep', async ({ bench }) => {
  const universe = 1 << 24

  for (const density of [0.0001, 0.0625, 0.5]) {
    const count = Math.floor(universe * density)
    const scattered = ids(count, universe)
    const bitsets = BITSET_KINDS.map((kind) => [kind, __BITSET_LAYOUTS[kind]({ items: scattered })] as const)

    await bench.compare(
      ...bitsets.map(([kind, bitset]) =>
        bench(`probe, kind = ${kind}, stored = ${count}`, () => {
          let hits = 0

          for (const id of scattered) {
            if (bitset.has(id)) {
              hits += 1
            }
          }

          sink[0] = hits
        }),
      ),
      density > 0.0625 ? HEAVY_OPTIONS : BENCH_OPTIONS,
    )
  }
})

benchmark('stated-cost guards', async ({ bench }) => {
  const sparse = run(0, 2_000).map((index) => index * 65_536 + 7)
  const large = ids(2_000_000, 1 << 22)
  const keep = Array.from(ids(10, 1 << 22))
  const built = BITSET_KINDS.map((kind) => [kind, __BITSET_LAYOUTS[kind]({ items: large })] as const)
  const sparseSets = BITSET_KINDS.map((kind) => [kind, __BITSET_LAYOUTS[kind]({ items: sparse })] as const)

  await bench.compare(
    ...BITSET_KINDS.map((kind) =>
      bench(`far largest id added and deleted x 200, kind = ${kind}`, () => {
        const bitset = __BITSET_LAYOUTS[kind]({ items: [1] })

        let total = 0

        for (let cycle = 0; cycle < 200; cycle += 1) {
          bitset.add(1 << 26)
          total += bitset.at(-1)
          bitset.delete(1 << 26)
        }

        sink[0] = total
      }),
    ),
    ...sparseSets.map(([kind, bitset]) =>
      bench(`at(-1) x 1,000 over 2,000 sparse chunks, kind = ${kind}`, () => {
        let total = 0

        for (let index = 0; index < 1_000; index += 1) {
          total += bitset.at(-1)
        }

        sink[0] = total
      }),
    ),
    ...built.map(([kind, bitset]) =>
      bench(`intersectionSize against a native Set of 10 ids, kind = ${kind}`, () => {
        sink[0] = bitset.intersectionSize(new Set(keep))
      }),
    ),
    ...BITSET_KINDS.map((kind) =>
      bench(`retainAll of a 10-id array over 2,000,000 ids, kind = ${kind}`, () => {
        sink[0] = __BITSET_LAYOUTS[kind]({ items: large }).retainAll(keep)
      }),
    ),
    HEAVY_OPTIONS,
  )
})

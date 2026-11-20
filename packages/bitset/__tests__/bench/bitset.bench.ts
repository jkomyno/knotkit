import { benchmarkSink } from 'knotkit/testing'
import { test } from 'vitest'
import { BITSET_KINDS, __BITSET_LAYOUTS, type Bitset } from '../../src'

const sink = benchmarkSink()

const BENCH_OPTIONS = {
  iterations: 30,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

const HEAVY_OPTIONS = { ...BENCH_OPTIONS, iterations: 10, warmupIterations: 2 } as const

function ids(length: number, universe: number): Uint32Array {
  const values = new Uint32Array(length)
  let state = 0x5eed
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

const MEMBERSHIP_UNIVERSE = 4_000_000

test('membership and insertion', async ({ bench }) => {
  for (const size of [1_000, 100_000, 1_000_000]) {
    const scattered = ids(size, MEMBERSHIP_UNIVERSE)
    const probes = ids(1_000, MEMBERSHIP_UNIVERSE)

    await bench.compare(
      ...BITSET_KINDS.map((kind) =>
        bench(`kind = ${kind}, n = ${size}`, () => {
          const bitset: Bitset = __BITSET_LAYOUTS[kind]()
          for (const id of scattered) {
            sink[0] = bitset.add(id) ? 1 : 0
          }
          let hits = 0
          for (const id of probes) {
            if (bitset.has(id)) {
              hits += 1
            }
          }
          sink[0] = hits
        }),
      ),
      bench(`Set<number>, n = ${size}`, () => {
        const set = asSet(scattered)
        let hits = 0
        for (const id of probes) {
          if (set.has(id)) {
            hits += 1
          }
        }
        sink[0] = hits
      }),
      BENCH_OPTIONS,
    )
  }
})

test('ascending iteration and rank', async ({ bench }) => {
  for (const size of [100_000, 1_000_000]) {
    const scattered = ids(size, MEMBERSHIP_UNIVERSE * 2)
    const platform = asSet(scattered)
    const bitsets = BITSET_KINDS.map((kind) => [kind, __BITSET_LAYOUTS[kind]({ items: scattered })] as const)
    const step = Math.floor((MEMBERSHIP_UNIVERSE * 2) / 100)
    const options = size > 100_000 ? HEAVY_OPTIONS : BENCH_OPTIONS

    await bench.compare(
      ...bitsets.map(([kind, bitset]) =>
        bench(`iterate, kind = ${kind}, n = ${size}`, () => {
          let walked = 0
          for (const id of bitset) {
            walked += id === -1 ? 0 : 1
          }
          sink[0] = walked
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
        sink[0] = [...platform].toSorted((left, right) => left - right).length
      }),
      options,
    )
  }
})

test('set algebra and range writes', async ({ bench }) => {
  const leftRun = run(0, 100_000)
  const rightRun = run(50_000, 100_000)
  const leftSet = asSet(leftRun)
  const rightSet = asSet(rightRun)

  await bench.compare(
    ...BITSET_KINDS.map((kind) =>
      bench(`intersectionSize, kind = ${kind}`, () => {
        const left = __BITSET_LAYOUTS[kind]({ items: leftRun })
        sink[0] = left.intersectionSize(__BITSET_LAYOUTS[kind]({ items: rightRun }))
      }),
    ),
    bench('intersectionSize, Set loop', () => {
      let shared = 0
      for (const id of leftSet) {
        if (rightSet.has(id)) {
          shared += 1
        }
      }
      sink[0] = shared
    }),
    ...BITSET_KINDS.map((kind) =>
      bench(`addRange over 100,000 ids, kind = ${kind}`, () => {
        sink[0] = __BITSET_LAYOUTS[kind]().addRange(0, 100_000)
      }),
    ),
    BENCH_OPTIONS,
  )
})

test('density sweep', async ({ bench }) => {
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

test('stated-cost guards', async ({ bench }) => {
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

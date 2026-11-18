import { benchmarkSink } from '@knotkit/testing'
import { test } from 'vitest'
import { BITSET_KINDS, BITSET_LAYOUTS, type Bitset } from 'src'

/**
 * Scratch slot every timed body writes a checksum into, so the optimiser cannot
 * drop work whose result is otherwise unobserved.
 */
const sink = benchmarkSink()

/** A few dozen samples keep the suite short while one garbage collection pause cannot move the mean. */
const BENCH_OPTIONS = {
  iterations: 30,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

/**
 * Rows that walk a million or more ids take a visible fraction of a second per
 * sample, so they take fewer samples; the gaps they measure are multiples, far
 * wider than the noise ten samples leave.
 */
const HEAVY_OPTIONS = { ...BENCH_OPTIONS, iterations: 10, warmupIterations: 2 } as const

/** Ids from a fixed linear congruential sequence, built once, so every row measures the same input. */
function ids(length: number, universe: number): Uint32Array {
  const values = new Uint32Array(length)
  let state = 0x5eed
  for (let index = 0; index < length; index += 1) {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0
    values[index] = state % universe
  }

  return values
}

/** A dense run of ids, for the rows that measure a compact range rather than a scattered one. */
function run(start: number, length: number): Uint32Array {
  const values = new Uint32Array(length)
  for (let index = 0; index < length; index += 1) {
    values[index] = start + index
  }
  return values
}

/** A `Set<number>` holding the same ids: the baseline every caller already has. */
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
          const bitset: Bitset = BITSET_LAYOUTS[kind]()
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

/**
 * Ascending ids against `[...set].sort(comparator)`, which is what a caller who
 * wants ordered ids writes with the platform. The ids are scattered and inserted
 * in generation order, so the sort has real work to do. Every structure is built
 * before its row is registered, so the timed body contains only the walk.
 */
test('ascending iteration and rank', async ({ bench }) => {
  for (const size of [100_000, 1_000_000]) {
    const scattered = ids(size, MEMBERSHIP_UNIVERSE * 2)
    const platform = asSet(scattered)
    const bitsets = BITSET_KINDS.map((kind) => [kind, BITSET_LAYOUTS[kind]({ items: scattered })] as const)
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
        const left = BITSET_LAYOUTS[kind]({ items: leftRun })
        sink[0] = left.intersectionSize(BITSET_LAYOUTS[kind]({ items: rightRun }))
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
        sink[0] = BITSET_LAYOUTS[kind]().addRange(0, 100_000)
      }),
    ),
    BENCH_OPTIONS,
  )
})

/**
 * The density sweep both `chooseWhen` predicates rest on: one universe, three
 * fractions of it stored, so `has` throughput can be read at the point where the
 * layouts cross over. Each structure is built before its row is registered.
 */
test('density sweep', async ({ bench }) => {
  const universe = 1 << 24

  for (const density of [0.0001, 0.0625, 0.5]) {
    const count = Math.floor(universe * density)
    const scattered = ids(count, universe)
    const bitsets = BITSET_KINDS.map((kind) => [kind, BITSET_LAYOUTS[kind]({ items: scattered })] as const)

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

/**
 * Workloads whose cost the first review found to contradict the stated
 * complexity: a far largest id that comes and goes on `dense`, `at(-1)` on a
 * sparse `dense` set, and `retainAll` with a short array operand. Each row
 * guards the fix that made it cheap.
 */
test('stated-cost guards', async ({ bench }) => {
  const sparse = run(0, 2_000).map((index) => index * 65_536 + 7)
  const large = ids(2_000_000, 1 << 22)
  const keep = Array.from(ids(10, 1 << 22))
  const built = BITSET_KINDS.map((kind) => [kind, BITSET_LAYOUTS[kind]({ items: large })] as const)
  const sparseSets = BITSET_KINDS.map((kind) => [kind, BITSET_LAYOUTS[kind]({ items: sparse })] as const)

  await bench.compare(
    ...BITSET_KINDS.map((kind) =>
      bench(`far largest id added and deleted x 200, kind = ${kind}`, () => {
        const bitset = BITSET_LAYOUTS[kind]({ items: [1] })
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
        sink[0] = BITSET_LAYOUTS[kind]({ items: large }).retainAll(keep)
      }),
    ),
    HEAVY_OPTIONS,
  )
})

import { bytesSplitBlockBloomFilter } from 'knotkit/scalar-sketch'
import { benchmarkSink } from 'knotkit/testing'
import { test } from 'vitest'
import { STATIC_FILTER_KINDS, type StaticFilter, __STATIC_FILTER_LAYOUTS } from '../../src'
import { serializeStaticFilter } from '../../src/wire'

const KEY_COUNTS = [10_000, 50_000] as const
const PROBES = 10_000
const SEED = 7n
const sink = benchmarkSink()
const benchOptions = { iterations: 30, time: 0, warmupIterations: 3, warmupTime: 0 } as const
const encoder = new TextEncoder()

/** Deterministic 24-byte object keys, the shape of an SSTable's user keys. */
function objectKeys(count: number, prefix: string): Uint8Array[] {
  return Array.from({ length: count }, (_, index) => encoder.encode(`${prefix}:${String(index).padStart(12, '0')}`))
}

/** The baseline a caller reaches for today: a split-block Bloom filter sized for the same keys and target rate. */
function bloomFilter(
  keys: readonly Uint8Array[],
  fingerprintBits: 8 | 16,
): ReturnType<typeof bytesSplitBlockBloomFilter> {
  const filter = bytesSplitBlockBloomFilter({
    expectedEntries: keys.length,
    targetFalsePositiveProbability: 2 ** -fingerprintBits,
    seed: SEED,
  })

  for (const key of keys) {
    filter.update(key)
  }

  return filter
}

/** Bytes a filter's state occupies: fingerprint slots, or 32 bytes per Bloom block. */
function staticBytes(filter: StaticFilter): string {
  return `${filter.byteLength.toLocaleString()} B, ${serializeStaticFilter(filter).byteLength.toLocaleString()} B serialized`
}

for (const count of KEY_COUNTS) {
  const present = objectKeys(count, 'object')
  const absent = objectKeys(PROBES, 'missing')
  const presentProbes = present.slice(0, PROBES)
  const filters = STATIC_FILTER_KINDS.map(
    (kind) => [kind, __STATIC_FILTER_LAYOUTS[kind](present, { seed: SEED })] as const,
  )
  const blooms = ([8, 16] as const).map((bits) => [bits, bloomFilter(present, bits)] as const)
  const labels = [
    ...filters.map(([kind, filter]) => `kind = ${kind} (${staticBytes(filter)})`),
    ...blooms.map(
      ([bits, filter]) =>
        `bytesSplitBlockBloomFilter, target = 2^-${bits} (${(filter.blockCount * 32).toLocaleString()} B)`,
    ),
  ]
  const probeAll = (keys: readonly Uint8Array[]) => [
    ...filters.map(([, filter]) => () => {
      let hits = 0

      for (const key of keys) {
        hits += filter.mightContain(key) ? 1 : 0
      }

      sink[0] = hits
    }),
    ...blooms.map(([, filter]) => () => {
      let hits = 0

      for (const key of keys) {
        hits += filter.mightContain(key) ? 1 : 0
      }

      sink[0] = hits
    }),
  ]

  test(`build (keys = ${count.toLocaleString()})`, async ({ bench }) => {
    await bench.compare(
      ...STATIC_FILTER_KINDS.map((kind, index) =>
        bench(labels[index], () => {
          sink[0] = __STATIC_FILTER_LAYOUTS[kind](present, { seed: SEED }).byteLength
        }),
      ),
      ...([8, 16] as const).map((bits, index) =>
        bench(labels[STATIC_FILTER_KINDS.length + index], () => {
          sink[0] = bloomFilter(present, bits).blockCount
        }),
      ),
      benchOptions,
    )
  })

  test(`mightContain present (keys = ${count.toLocaleString()}, probes = ${PROBES.toLocaleString()})`, async ({
    bench,
    expect,
  }) => {
    for (const [kind, filter] of filters) {
      expect(
        presentProbes.every((key) => filter.mightContain(key)),
        kind,
      ).toBe(true)
    }

    await bench.compare(...probeAll(presentProbes).map((probe, index) => bench(labels[index], probe)), benchOptions)
  })

  test(`mightContain absent (keys = ${count.toLocaleString()}, probes = ${PROBES.toLocaleString()})`, async ({
    bench,
  }) => {
    await bench.compare(...probeAll(absent).map((probe, index) => bench(labels[index], probe)), benchOptions)
  })
}

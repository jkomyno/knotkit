import { compareBytes, encodeKeyTuple } from 'knotkit/key-encoding'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { expect, test } from 'bun:test'
import { SORTED_BLOCK_KINDS, __SORTED_BLOCK_LAYOUTS, type SortedBlock, type SortedBlockEntry } from '../../src'

const benchmark = benchmarkTest(test)

const ENTRIES = 10_000
const PROBES = 1_000
const RESTART_INTERVALS = [1, 16, 64] as const
const sink = benchmarkSink()
const benchOptions = { iterations: 50, time: 0, warmupIterations: 5, warmupTime: 0 } as const

/** Deterministic SSTable-shaped rows: 1,000 user keys with ten versions each, newest first, and 32-byte values. */
const entries: readonly SortedBlockEntry[] = Array.from({ length: ENTRIES }, (_, index) => {
  const user = Math.floor(index / 10)
  const key = encodeKeyTuple([
    { kind: 'string', value: `user:${String(user).padStart(6, '0')}` },
    { kind: 'uint64', value: BigInt(index % 10), direction: 'descending' },
  ])
  const value = new Uint8Array(32).fill(index & 0xff)

  return [key, value] as const
}).toSorted((left, right) => compareBytes(left[0], right[0]))

/** Half the probes hit a stored key; the other half miss by one trailing byte. */
const probes: readonly Uint8Array[] = Array.from({ length: PROBES }, (_, index) => {
  const stored = entries[(index * 7_919) % ENTRIES][0]

  return index % 2 === 0 ? stored : Uint8Array.from([...stored, 0])
})

/** The baseline a caller writes without this package: a sorted array of pairs, binary-searched with compareBytes. */
function arrayGet(sorted: readonly SortedBlockEntry[], key: Uint8Array): Uint8Array | undefined {
  let low = 0
  let high = sorted.length - 1

  while (low <= high) {
    const middle = (low + high) >>> 1
    const order = compareBytes(sorted[middle][0], key)

    if (order === 0) {
      return sorted[middle][1]
    }

    if (order < 0) {
      low = middle + 1
    } else {
      high = middle - 1
    }
  }

  return undefined
}

function blocks(): (readonly [label: string, block: SortedBlock])[] {
  return SORTED_BLOCK_KINDS.flatMap((kind) =>
    RESTART_INTERVALS.map(
      (restartInterval) =>
        [
          `kind = ${kind}, restartInterval = ${restartInterval}`,
          __SORTED_BLOCK_LAYOUTS[kind](entries, { restartInterval }),
        ] as const,
    ),
  )
}

benchmark(`restartPointSortedBlock build (entries = ${ENTRIES.toLocaleString()})`, async ({ bench }) => {
  await bench.compare(
    ...SORTED_BLOCK_KINDS.flatMap((kind) =>
      RESTART_INTERVALS.map((restartInterval) =>
        bench(`kind = ${kind}, restartInterval = ${restartInterval}`, () => {
          sink[0] = __SORTED_BLOCK_LAYOUTS[kind](entries, { restartInterval }).byteLength
        }),
      ),
    ),
    bench('copied sorted array of pairs', () => {
      sink[0] = entries.map(([key, value]) => [key.slice(), value.slice()] as const).length
    }),
    benchOptions,
  )
})

benchmark(
  `get (entries = ${ENTRIES.toLocaleString()}, probes = ${PROBES.toLocaleString()}, hit ratio = 0.5)`,
  async ({ bench }) => {
    const built = blocks()
    const expectedHits = probes.filter((probe) => arrayGet(entries, probe) !== undefined).length

    for (const [label, block] of built) {
      expect(probes.filter((probe) => block.get(probe) !== undefined).length, label).toBe(expectedHits)
    }

    await bench.compare(
      ...built.map(([label, block]) =>
        bench(label, () => {
          let bytes = 0

          for (const probe of probes) {
            bytes += block.get(probe)?.byteLength ?? 0
          }

          sink[0] = bytes
        }),
      ),
      bench('sorted array of pairs, binary search', () => {
        let bytes = 0

        for (const probe of probes) {
          bytes += arrayGet(entries, probe)?.byteLength ?? 0
        }

        sink[0] = bytes
      }),
      benchOptions,
    )
  },
)

benchmark(`entries full scan (entries = ${ENTRIES.toLocaleString()})`, async ({ bench }) => {
  await bench.compare(
    ...blocks().map(([label, block]) =>
      bench(label, () => {
        let bytes = 0

        for (const [key, value] of block) {
          bytes += key.byteLength + value.byteLength
        }

        sink[0] = bytes
      }),
    ),
    bench('sorted array of pairs, copying each pair', () => {
      let bytes = 0

      for (const [key, value] of entries) {
        bytes += key.slice().byteLength + value.slice().byteLength
      }

      sink[0] = bytes
    }),
    benchOptions,
  )
})

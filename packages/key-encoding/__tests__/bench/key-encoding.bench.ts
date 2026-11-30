import type { KeyTuplePart } from '../../src'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import { compareBytes, decodeKeyTuple, encodeKeyTuple, encodeStringKey, encodeUint64Key } from '../../src'

const benchmark = benchmarkTest(test)

const ROWS = 10_000
const sink = benchmarkSink()
const benchOptions = { iterations: 50, time: 0, warmupIterations: 5, warmupTime: 0 } as const

/** Deterministic versioned rows: 1,000 user keys, ten versions each, in a scrambled order. */
const rows: readonly (readonly [userKey: string, sequence: bigint])[] = Array.from({ length: ROWS }, (_, index) => {
  const scrambled = (index * 7_919) % ROWS

  return [`user:${String(scrambled % 1_000).padStart(4, '0')}`, BigInt(scrambled)] as const
})

const tuples: readonly KeyTuplePart[][] = rows.map(([userKey, sequence]) => [
  { kind: 'string', value: userKey },
  { kind: 'uint64', value: sequence, direction: 'descending' },
])
const encoded: readonly Uint8Array[] = tuples.map((parts) => encodeKeyTuple(parts))

benchmark(`encodeKeyTuple (rows = ${ROWS.toLocaleString()}, parts = string + uint64 descending)`, async ({ bench }) => {
  await bench.compare(
    bench('encodeKeyTuple', () => {
      let bytes = 0

      for (const parts of tuples) {
        bytes += encodeKeyTuple(parts).byteLength
      }

      sink[0] = bytes
    }),
    bench('encodeStringKey + encodeUint64Key, concatenated by hand', () => {
      let bytes = 0

      for (const [userKey, sequence] of rows) {
        const head = encodeStringKey(userKey)
        const tail = encodeUint64Key(sequence)
        const key = new Uint8Array(head.byteLength + tail.byteLength)

        key.set(head)
        key.set(tail, head.byteLength)
        bytes += key.byteLength
      }

      sink[0] = bytes
    }),
    benchOptions,
  )
})

benchmark(`decodeKeyTuple (rows = ${ROWS.toLocaleString()}, parts = string + uint64 descending)`, async ({ bench }) => {
  await bench('decodeKeyTuple', () => {
    let parts = 0

    for (const key of encoded) {
      parts += decodeKeyTuple(key).length
    }

    sink[0] = parts
  }).run(benchOptions)
})

benchmark(`compareBytes sort (rows = ${ROWS.toLocaleString()})`, async ({ bench }) => {
  await bench.compare(
    bench('encoded keys sorted with compareBytes', () => {
      sink[0] = encoded.toSorted(compareBytes)[0].byteLength
    }),
    bench('tuples sorted with a structural comparator', () => {
      const sorted = rows.toSorted(([leftKey, leftSequence], [rightKey, rightSequence]) => {
        if (leftKey !== rightKey) {
          return leftKey < rightKey ? -1 : 1
        }

        if (leftSequence === rightSequence) {
          return 0
        }

        return leftSequence > rightSequence ? -1 : 1
      })

      sink[0] = sorted[0][0].length
    }),
    benchOptions,
  )
})

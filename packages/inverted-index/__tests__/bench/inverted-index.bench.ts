import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { describe, test } from 'bun:test'
import { invertedIndex } from '../../src'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()
const records = Array.from({ length: 8192 }, (_, id) => [id % 32, 32 + (id % 409), 512 + id])
const query = [1, 3, 34, 35, 36]
const options = { iterations: 100, time: 0, warmupIterations: 10, warmupTime: 0 } as const

function buildMap(): Map<number, number[]> {
  const index = new Map<number, number[]>()

  for (const [id, keys] of records.entries()) {
    for (const key of keys) {
      const row = index.get(key)

      if (row === undefined) {
        index.set(key, [id])
      } else if (row.at(-1) !== id) {
        row.push(id)
      }
    }
  }

  return index
}

const index = invertedIndex(records, (keys) => keys)
const map = buildMap()

describe('invertedIndex', () => {
  benchmark('build (records = 8192, keys per record = 3)', async ({ bench }) => {
    await bench.compare(
      bench('packed', () => {
        sink[0] = invertedIndex(records, (keys) => keys).size
      }),
      bench('Map of arrays', () => {
        sink[0] = buildMap().size
      }),
      options,
    )
  })

  benchmark('postings (records = 8192, matching records = 256)', async ({ bench }) => {
    await bench.compare(
      bench('packed', () => {
        let sum = 0

        for (const id of index.postings(1)) {
          sum += id
        }

        sink[0] = sum
      }),
      bench('Map of arrays', () => {
        let sum = 0

        for (const id of map.get(1) ?? []) {
          sum += id
        }

        sink[0] = sum
      }),
      options,
    )
  })

  benchmark('forEachAny (records = 8192, query keys = 5)', async ({ bench }) => {
    await bench.compare(
      bench('packed', () => {
        let sum = 0
        index.forEachAny(query, (id) => {
          sum += id
        })
        sink[0] = sum
      }),
      bench('Map of arrays + Set + sort', () => {
        const union = new Set<number>()

        for (const key of query) {
          for (const id of map.get(key) ?? []) {
            union.add(id)
          }
        }

        let sum = 0

        // eslint-disable-next-line unicorn/no-array-sort -- This fresh array is the baseline sorting buffer.
        for (const id of Array.from(union).sort((left, right) => left - right)) {
          sum += id
        }

        sink[0] = sum
      }),
      options,
    )
  })
})

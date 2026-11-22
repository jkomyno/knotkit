import { benchmarkSink } from 'knotkit/testing'
import { describe, test } from 'vitest'
import { termIndex } from '../../src'
import { scanBm25 } from '../helpers/document-scan'

const sink = benchmarkSink()
const documents = Array.from({ length: 8192 }, (_, id) => [
  'manual',
  `topic${id % 32}`,
  `section${id % 47}`,
  `page${id}`,
  ...Array.from({ length: id % 4 }, () => `topic${id % 32}`),
])
const query = ['topic1', 'topic7', 'section13']
const index = termIndex(documents, (tokens) => tokens)
const options = { iterations: 40, time: 0, warmupIterations: 5, warmupTime: 0 } as const

describe('termIndex', () => {
  test('build (documents = 8192)', async ({ bench }) => {
    await bench('counted postings', () => {
      sink[0] = termIndex(documents, (tokens) => tokens).tokenCount
    }).run(options)
  })

  test('search (documents = 8192, query terms = 3, limit = 10)', async ({ bench }) => {
    await bench.compare(
      bench('counted postings', () => {
        sink[0] = index.search(query)[0]?.score ?? 0
      }),
      bench('document scan', () => {
        sink[0] = scanBm25(documents, query, 10)[0]?.score ?? 0
      }),
      options,
    )
  })
})

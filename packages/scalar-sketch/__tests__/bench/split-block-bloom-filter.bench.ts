import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { describe, test } from 'bun:test'
import { stringSplitBlockBloomFilter } from '../../src'
import { createScalarStream, evaluationCase } from '../../evaluation/cases'

const benchmark = benchmarkTest(test)

const publicationCase = evaluationCase('split-block-bloom-filter', 'string')
const VALUES_PER_SAMPLE = publicationCase.batchSize
const values = createScalarStream('string', publicationCase.inputSize) as string[]
const options = { expectedEntries: publicationCase.inputSize, targetFalsePositiveProbability: 0.01, seed: 7n } as const
const updateFilter = stringSplitBlockBloomFilter(options)
const queryFilter = stringSplitBlockBloomFilter(options)
const sink = benchmarkSink()

for (const value of values) {
  queryFilter.update(value)
}

let updateOffset = 0
let queryOffset = 0

const benchOptions = {
  iterations: 200,
  time: 0,
  warmupIterations: 20,
  warmupTime: 0,
} as const

describe(`string split-block Bloom (${VALUES_PER_SAMPLE.toLocaleString()} operations per sample)`, () => {
  benchmark('updates and membership queries', async ({ bench }) => {
    await bench.compare(
      bench('update', () => {
        for (let index = 0; index < VALUES_PER_SAMPLE; index += 1) {
          updateFilter.update(values[(updateOffset + index) & 0xff])
        }

        updateOffset = (updateOffset + VALUES_PER_SAMPLE) & 0xff
        sink[0] = Number(updateFilter.updateCount & 0xffff_ffffn)
      }),
      bench('membership query', () => {
        let positives = 0

        for (let index = 0; index < VALUES_PER_SAMPLE; index += 1) {
          positives += queryFilter.mightContain(values[(queryOffset + index) & 0xff]) ? 1 : 0
        }

        queryOffset = (queryOffset + VALUES_PER_SAMPLE) & 0xff
        sink[0] = positives
      }),
      benchOptions,
    )
  })
})

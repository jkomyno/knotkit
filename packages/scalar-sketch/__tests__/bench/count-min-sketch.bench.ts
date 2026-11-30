import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { describe, test } from 'bun:test'
import { uint32CountMinSketch } from '../../src'
import { createScalarStream, evaluationCase } from '../../evaluation/cases'

const benchmark = benchmarkTest(test)

const publicationCase = evaluationCase('count-min-sketch', 'uint32')
const VALUES_PER_SAMPLE = publicationCase.batchSize
const values = Uint32Array.from(createScalarStream('uint32', publicationCase.inputSize) as number[])
const options = { epsilon: 0.01, confidence: 0.99, seed: 7n } as const
const updateSketch = uint32CountMinSketch(options)
const querySketch = uint32CountMinSketch(options)
const mergeReceiver = uint32CountMinSketch(options)
const mergeSource = uint32CountMinSketch(options)
const sink = benchmarkSink()

for (let index = 0; index < values.length; index += 1) {
  const value = values[index]

  querySketch.update(value)

  if ((index & 1) === 0) {
    mergeReceiver.update(value)
  } else {
    mergeSource.update(value)
  }
}

let updateOffset = 0
let estimateOffset = 0

const benchOptions = {
  iterations: 200,
  time: 0,
  warmupIterations: 20,
  warmupTime: 0,
} as const

describe(`uint32 Count-Min (${VALUES_PER_SAMPLE.toLocaleString()} operations per sample)`, () => {
  benchmark('updates, estimates, merges, and reductions', async ({ bench }) => {
    await bench.compare(
      bench('update weight 1', () => {
        for (let index = 0; index < VALUES_PER_SAMPLE; index += 1) {
          updateSketch.update(values[(updateOffset + index) & 0xff])
        }

        updateOffset = (updateOffset + VALUES_PER_SAMPLE) & 0xff
        sink[0] = updateSketch.totalWeight
      }),
      bench('estimate', () => {
        let sum = 0

        for (let index = 0; index < VALUES_PER_SAMPLE; index += 1) {
          sum += querySketch.estimate(values[(estimateOffset + index) & 0xff])
        }

        estimateOffset = (estimateOffset + VALUES_PER_SAMPLE) & 0xff
        sink[0] = sum
      }),
      bench('merge', () => {
        mergeReceiver.merge(mergeSource)
        sink[0] = mergeReceiver.totalWeight
      }),
      bench('reduce width 512 to 256 and depth 5 to 4', () => {
        sink[0] = querySketch.reduce(256, 4).stateByteLength
      }),
      benchOptions,
    )
  })
})

import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { describe, test } from 'bun:test'
import { uint32HyperLogLog } from '../../src'
import { createScalarStream, evaluationCase } from '../../evaluation/cases'

const benchmark = benchmarkTest(test)

const publicationCase = evaluationCase('hyperloglog', 'uint32')
const VALUES_PER_SAMPLE = publicationCase.batchSize
const values = Uint32Array.from(createScalarStream('uint32', publicationCase.inputSize) as number[])
const options = { precision: 10, seed: 7n } as const
const updateSketch = uint32HyperLogLog(options)
const querySketch = uint32HyperLogLog(options)
const mergeReceiver = uint32HyperLogLog(options)
const mergeSource = uint32HyperLogLog(options)
const sink = benchmarkSink()

for (const value of values) {
  querySketch.update(value)

  if ((value & 1) === 0) {
    mergeReceiver.update(value)
  } else {
    mergeSource.update(value)
  }
}

let updateOffset = 0

const benchOptions = {
  iterations: 200,
  time: 0,
  warmupIterations: 20,
  warmupTime: 0,
} as const

describe(`uint32 HyperLogLog (${VALUES_PER_SAMPLE.toLocaleString()} updates per sample)`, () => {
  benchmark('updates, estimates, merges, and reductions', async ({ bench }) => {
    await bench.compare(
      bench('update', () => {
        for (let index = 0; index < VALUES_PER_SAMPLE; index += 1) {
          updateSketch.update(values[(updateOffset + index) & 0xff])
        }

        updateOffset = (updateOffset + VALUES_PER_SAMPLE) & 0xff
        sink[0] = updateOffset + updateSketch.precision
      }),
      bench('estimate', () => {
        sink[0] = querySketch.estimate()
      }),
      bench('merge', () => {
        mergeReceiver.merge(mergeSource)
        sink[0] = mergeReceiver.precision
      }),
      bench('reduce precision 10 to 9', () => {
        sink[0] = querySketch.reduce(9).precision
      }),
      benchOptions,
    )
  })
})

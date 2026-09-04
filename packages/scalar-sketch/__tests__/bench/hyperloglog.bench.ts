import { describe, test } from 'vitest'
import { uint32HyperLogLog } from 'src'
import { createScalarStream, evaluationCase } from '../../evaluation/cases'

const publicationCase = evaluationCase('hyperloglog', 'uint32')
const VALUES_PER_SAMPLE = publicationCase.batchSize
const values = Uint32Array.from(createScalarStream('uint32', publicationCase.inputSize) as number[])
const options = { precision: 10, seed: 7n } as const
const updateSketch = uint32HyperLogLog(options)
const querySketch = uint32HyperLogLog(options)
const mergeReceiver = uint32HyperLogLog(options)
const mergeSource = uint32HyperLogLog(options)
const benchmarkSink = new Float64Array(1)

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
  test('updates, estimates, merges, and reductions', async ({ bench }) => {
    await bench.compare(
      bench('update', () => {
        for (let index = 0; index < VALUES_PER_SAMPLE; index += 1) {
          updateSketch.update(values[(updateOffset + index) & 0xff])
        }
        updateOffset = (updateOffset + VALUES_PER_SAMPLE) & 0xff
        benchmarkSink[0] = updateOffset + updateSketch.precision
      }),
      bench('estimate', () => {
        benchmarkSink[0] = querySketch.estimate()
      }),
      bench('merge', () => {
        mergeReceiver.merge(mergeSource)
        benchmarkSink[0] = mergeReceiver.precision
      }),
      bench('reduce precision 10 to 9', () => {
        benchmarkSink[0] = querySketch.reduce(9).precision
      }),
      benchOptions,
    )
  })
})

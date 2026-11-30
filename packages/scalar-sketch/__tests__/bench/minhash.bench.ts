import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { describe, test } from 'bun:test'
import { uint32MinHash } from '../../src'
import { createScalarStream, evaluationCase } from '../../evaluation/cases'

const benchmark = benchmarkTest(test)

const publicationCase = evaluationCase('minhash', 'uint32')
const VALUES_PER_SAMPLE = publicationCase.batchSize
const values = Uint32Array.from(createScalarStream('uint32', publicationCase.inputSize) as number[])
const options = { signatureSize: 128, seed: 7n } as const
const updateSketch = uint32MinHash(options)
const similarityLeft = uint32MinHash(options)
const similarityRight = uint32MinHash(options)
const mergeReceiver = uint32MinHash(options)
const mergeSource = uint32MinHash(options)
const sink = benchmarkSink()

for (const value of values) {
  if ((value & 1) === 0) {
    similarityLeft.update(value)
    mergeReceiver.update(value)
  } else {
    similarityRight.update(value)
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

describe(`uint32 MinHash (${VALUES_PER_SAMPLE.toLocaleString()} updates per sample)`, () => {
  benchmark('updates, similarities, merges, and reductions', async ({ bench }) => {
    await bench.compare(
      bench('update', () => {
        for (let index = 0; index < VALUES_PER_SAMPLE; index += 1) {
          updateSketch.update(values[(updateOffset + index) & 0xff])
        }

        updateOffset = (updateOffset + VALUES_PER_SAMPLE) & 0xff
        sink[0] = updateOffset + updateSketch.signatureSize
      }),
      bench('similarity', () => {
        sink[0] = similarityLeft.similarity(similarityRight)
      }),
      bench('merge', () => {
        mergeReceiver.merge(mergeSource)
        sink[0] = mergeReceiver.signatureSize
      }),
      bench('reduce 128 to 64 coordinates', () => {
        sink[0] = similarityLeft.reduce(64).stateByteLength
      }),
      benchOptions,
    )
  })
})

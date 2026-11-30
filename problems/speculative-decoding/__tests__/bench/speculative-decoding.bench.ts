import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { type ProbabilityRows, sampleSpeculative, sampleTarget } from 'src'
import { test } from 'bun:test'

const benchmark = benchmarkTest(test)

const vocabulary = [0, 1, 2]
const targetRows = [
  [0.5, 0.25, 0.25],
  [0.25, 0.625, 0.125],
  [0.125, 0.25, 0.625],
]
const draftRows = [
  [0.625, 0.25, 0.125],
  [0.25, 0.5, 0.25],
  [0.125, 0.375, 0.5],
]
const target: ProbabilityRows = (prefix) => targetRows[prefix[prefix.length - 1] ?? 0]
const draft: ProbabilityRows = (prefix) => draftRows[prefix[prefix.length - 1] ?? 0]
const seed = 20261119
const continuationLimit = 64
const draftLengths = [2, 4, 6]
const sink = benchmarkSink()
const iterations = { iterations: 400, time: 0, warmupIterations: 100, warmupTime: 0 }

benchmark('sampling (vocabulary = 3, continuation = 64)', async ({ bench }) => {
  const targetOptions = { vocabulary, continuationLimit, target, random: splitmix32(seed) }
  const baseline = bench('target only', () => {
    sink[0] = sampleTarget(targetOptions)[continuationLimit - 1]
  })
  const speculative = draftLengths.map((draftLength) => {
    const options = { ...targetOptions, draft, draftLength, random: splitmix32(seed) }

    return bench(`draft length ${draftLength}`, () => {
      sink[0] = sampleSpeculative(options).tokens[continuationLimit - 1]
    })
  })

  await bench.compare(baseline, ...speculative, iterations)
})

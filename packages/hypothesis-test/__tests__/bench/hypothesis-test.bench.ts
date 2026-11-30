import { uniformDistribution } from 'knotkit/distribution'
import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import {
  Probability,
  binomialTest,
  chiSquaredGoodnessOfFitTest,
  fisherExactTest,
  kolmogorovSmirnovTest,
  oneWayAnova,
  twoSampleKolmogorovSmirnovTest,
  welchTTest,
} from '../../src'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()
const law = uniformDistribution({ lowerBound: 0, upperBound: 1 })
const random = splitmix32(20261119)
const sample = Float64Array.from({ length: 2048 }, random)
const small = sample.subarray(0, 50)
const other = sample.subarray(50, 100)
const observed = [98, 101, 88, 113]
const probabilities = [0.25, 0.25, 0.25, 0.25].map(Probability.make)
const options = { iterations: 100, time: 0, warmupIterations: 5, warmupTime: 0 }

benchmark('chiSquaredGoodnessOfFitTest (categories = 4, total = 400)', async ({ bench }) => {
  await bench('chi-squared goodness of fit', () => {
    sink[0] = chiSquaredGoodnessOfFitTest(observed, probabilities).pValue
  }).run(options)
})

benchmark('kolmogorovSmirnovTest (size = 50, method = exact)', async ({ bench }) => {
  await bench('one-sample exact', () => {
    sink[0] = kolmogorovSmirnovTest(small, law).pValue
  }).run(options)
})

benchmark('kolmogorovSmirnovTest (size = 2048, method = asymptotic)', async ({ bench }) => {
  await bench('one-sample asymptotic', () => {
    sink[0] = kolmogorovSmirnovTest(sample, law).pValue
  }).run(options)
})

benchmark('twoSampleKolmogorovSmirnovTest (first size = 50, second size = 50)', async ({ bench }) => {
  await bench('two-sample exact', () => {
    sink[0] = twoSampleKolmogorovSmirnovTest(small, other).pValue
  }).run(options)
})

benchmark('binomialTest (successes = 682, trials = 925)', async ({ bench }) => {
  const binomialOptions = { successProbability: Probability.make(0.75) }

  await bench('binomial exact', () => {
    sink[0] = binomialTest(682, 925, binomialOptions).pValue
  }).run(options)
})

benchmark('fisherExactTest (table = tea tasting)', async ({ bench }) => {
  const table = [
    [3, 1],
    [1, 3],
  ] as const

  await bench('Fisher exact', () => {
    sink[0] = fisherExactTest(table).pValue
  }).run(options)
})

benchmark('welchTTest (size = 2048, 2048)', async ({ bench }) => {
  await bench('welch t', () => {
    sink[0] = welchTTest(
      sample,
      sample.map((value) => value + 0.01),
    ).pValue
  }).run(options)
})

benchmark('oneWayAnova (groups = 4, size = 512 each)', async ({ bench }) => {
  const groups = [0, 1, 2, 3].map((index) => sample.subarray(index * 512, (index + 1) * 512))

  await bench('one-way anova', () => {
    sink[0] = oneWayAnova(groups).pValue
  }).run(options)
})

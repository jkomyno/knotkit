import {
  DISTANCE_KINDS,
  DISTANCE_RULES,
  boundedDamerauLevenshtein,
  boundedLevenshtein,
  damerauLevenshtein,
  levenshtein,
  weightedLevenshtein,
  type LevenshteinCosts,
} from 'knotkit/distance'
import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'

const benchmark = benchmarkTest(test)

const size = 768
const random = splitmix32(26_112_101)
const first = Float64Array.from({ length: size }, () => random() * 2 - 1)
const second = Float64Array.from({ length: size }, () => random() * 2 - 1)
const firstMasses = Float64Array.from({ length: size }, (_, index) => (index % 3 === 0 ? 2 : 1) / 1024)
const secondMasses = Float64Array.from({ length: size }, (_, index) => (index % 3 === 2 ? 2 : 1) / 1024)
const firstSet = new Set(Array.from({ length: size }, (_, index) => index))
const secondSet = new Set(Array.from({ length: size }, (_, index) => index + size / 2))
const firstText = 'wireless noise cancelling headphones replacement ear cushions'
const secondText = 'wireless noise cancelling haedphones replacement ear cushions'
const unrelatedText = 'adjustable standing desk with a bamboo top and two steel legs'
const sink = benchmarkSink()
const options = { time: 100, warmupTime: 50 }

for (const kind of DISTANCE_KINDS) {
  const rule = DISTANCE_RULES[kind]
  const inputSize = rule.inputDomain === 'string' ? firstText.length : size

  benchmark(`${kind} (input size = ${inputSize})`, async ({ bench }) => {
    if (rule.inputDomain === 'set') {
      await bench(kind, () => {
        sink[0] = rule.compare(firstSet, secondSet)
      }).run(options)
    } else if (rule.inputDomain === 'string') {
      await bench(kind, () => {
        sink[0] = rule.compare(firstText, secondText)
      }).run(options)
    } else {
      const a = rule.inputDomain === 'probability-vector' ? firstMasses : first
      const b = rule.inputDomain === 'probability-vector' ? secondMasses : second

      await bench(kind, () => {
        sink[0] = rule.compare(a, b)
      }).run(options)
    }
  })
}

benchmark('bounded Levenshtein (max distance = 3, candidates = 2)', async ({ bench }) => {
  await bench.compare(
    bench('exact distance with a cutoff', () => {
      const nearby = levenshtein(firstText, secondText)
      const unrelated = levenshtein(firstText, unrelatedText)

      sink[0] = nearby <= 3 ? nearby : -1
      sink[1] = unrelated <= 3 ? unrelated : -1
    }),
    bench('bounded distance', () => {
      sink[0] = boundedLevenshtein(firstText, secondText, 3) ?? -1
      sink[1] = boundedLevenshtein(firstText, unrelatedText, 3) ?? -1
    }),
    options,
  )
})

benchmark('bounded Damerau–Levenshtein (max distance = 3, candidates = 2)', async ({ bench }) => {
  await bench.compare(
    bench('exact distance with a cutoff', () => {
      const nearby = damerauLevenshtein(firstText, secondText)
      const unrelated = damerauLevenshtein(firstText, unrelatedText)

      sink[0] = nearby <= 3 ? nearby : -1
      sink[1] = unrelated <= 3 ? unrelated : -1
    }),
    bench('bounded distance', () => {
      sink[0] = boundedDamerauLevenshtein(firstText, secondText, 3) ?? -1
      sink[1] = boundedDamerauLevenshtein(firstText, unrelatedText, 3) ?? -1
    }),
    options,
  )
})

benchmark('weighted Levenshtein (candidates = 2)', async ({ bench }) => {
  const costs: LevenshteinCosts = { insertion: 1, deletion: 1.25, substitution: 1.75 }
  const directional: LevenshteinCosts = {
    ...costs,
    substitution: (from, to) => (from === 'a' && to === 'e' ? 0.25 : 1.75),
  }

  await bench.compare(
    bench('uniform substitution', () => {
      sink[0] = weightedLevenshtein(firstText, secondText, costs)
      sink[1] = weightedLevenshtein(firstText, unrelatedText, costs)
    }),
    bench('directional substitution', () => {
      sink[0] = weightedLevenshtein(firstText, secondText, directional)
      sink[1] = weightedLevenshtein(firstText, unrelatedText, directional)
    }),
    options,
  )
})

benchmark(`Math.hypot baseline (input size = ${size})`, async ({ bench }) => {
  await bench('Math.hypot with a difference array', () => {
    sink[0] = Math.hypot(...first.map((value, index) => value - second[index]))
  }).run(options)
})

benchmark(`materialized Jaccard baseline (input size = ${size})`, async ({ bench }) => {
  await bench('Jaccard with materialized set operations', () => {
    sink[0] = 1 - firstSet.intersection(secondSet).size / firstSet.union(secondSet).size
  }).run(options)
})

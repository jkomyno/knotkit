import { DISTANCE_KINDS, DISTANCE_RULES } from 'knotkit/distance'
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
const sink = benchmarkSink()
const options = { time: 100, warmupTime: 50 }

for (const kind of DISTANCE_KINDS) {
  const rule = DISTANCE_RULES[kind]

  benchmark(`${kind} (input size = ${size})`, async ({ bench }) => {
    if (rule.inputDomain === 'set') {
      await bench(kind, () => {
        sink[0] = rule.compare(firstSet, secondSet)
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

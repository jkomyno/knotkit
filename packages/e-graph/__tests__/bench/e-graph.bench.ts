import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import { eGraph } from '../../src'

const benchmark = benchmarkTest(test)

const graph = eGraph()
const depth = 32
let root = graph.add('x')

for (let level = 0; level < depth; level++) {
  const twice = graph.add('double', [root])

  graph.unite(twice, graph.add('add', [root, root]))
  root = twice
}

const price = (op: string) => (op === 'double' ? 4 : 1)
const sink = benchmarkSink()

benchmark('eGraph (workload = extract nested doubles, depth = 32)', async ({ bench }) => {
  await bench.compare(
    bench('extract expression', () => {
      sink[0] = graph.extract(root, price).cost
    }),
    bench('specialized minimum cost recurrence', () => {
      let cost = price('x')

      for (let level = 0; level < depth; level++) {
        cost = Math.min(price('double') + cost, price('add') + cost * 2)
      }

      sink[0] = cost
    }),
    { iterations: 100, time: 0, warmupIterations: 10, warmupTime: 0 },
  )
})

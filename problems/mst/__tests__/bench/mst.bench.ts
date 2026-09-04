import { describe, test } from 'vitest'
import { DISJOINT_SET_PRESETS, PRIORITY_QUEUE_PRESETS, kruskal, kruskalNaive, prim } from 'src'
import { type BenchGraph, NAIVE_BENCH_VERTEX_LIMIT, benchmarkSink, loadBenchGraphs } from './bench-support'

const benchGraphs = loadBenchGraphs()

/** `input_random_65_100000.txt (n = 100,000, m = 133,127)`, enough to identify the graph in a bench row. */
function describeGraph({ name, vertexCount, graph }: BenchGraph): string {
  return `${name} (n = ${vertexCount.toLocaleString()}, m = ${graph.edgeCount.toLocaleString()})`
}

for (const benchGraph of benchGraphs) {
  const { graph, options } = benchGraph

  describe(`Prim by priority-queue layout: ${describeGraph(benchGraph)}`, () => {
    test('all priority-queue presets', async ({ bench }) => {
      const presets = Object.entries(PRIORITY_QUEUE_PRESETS).map(([preset, priorityQueue]) =>
        bench(`prim / ${preset}`, () => {
          benchmarkSink[0] = prim(graph, { priorityQueue }).weight
        }),
      )

      await bench.compare(...presets, options)
    })
  })

  describe(`Kruskal by disjoint-set layout: ${describeGraph(benchGraph)}`, () => {
    test('all disjoint-set presets', async ({ bench }) => {
      const presets = Object.entries(DISJOINT_SET_PRESETS).map(([preset, disjointSet]) =>
        bench(`kruskal / ${preset}`, () => {
          benchmarkSink[0] = kruskal(graph, { disjointSet }).weight
        }),
      )

      await bench.compare(...presets, options)
    })
  })
}

// The naive baseline is O(m · n), so it is timed only at the smallest size,
// where it is an algorithmic reference point rather than a competitor.
for (const benchGraph of benchGraphs.filter((candidate) => candidate.vertexCount <= NAIVE_BENCH_VERTEX_LIMIT)) {
  const { graph, options } = benchGraph

  describe(`Naive Kruskal baseline (not comparable at scale): ${describeGraph(benchGraph)}`, () => {
    test('naive baseline', async ({ bench }) => {
      await bench('kruskal / naive', () => {
        benchmarkSink[0] = kruskalNaive(graph).weight
      }).run(options)
    })
  })
}

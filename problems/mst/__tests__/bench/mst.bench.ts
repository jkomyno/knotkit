import { BUILD_INVOCATIONS_PER_SAMPLE, buildBatch } from '../../../../scripts/benchmarks/tax-build.mjs'
import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink } from 'knotkit/testing'
import { assert, describe, test, type TestContext } from 'vitest'
import {
  baselineHeap,
  baselineUnionFind,
  boruvka,
  certificateMst,
  DISJOINT_SET_PRESETS,
  priorityQueuePresets,
  kruskal,
  kruskalNaive,
  prim,
  weightOrder,
} from 'src'
import { seedEntries } from 'src/prim'
import { type BenchGraph, NAIVE_BENCH_VERTEX_LIMIT, denseBenchGraphs, loadBenchGraphs } from './bench-support'

const benchGraphs = loadBenchGraphs()
const sink = benchmarkSink()
const emit = (value: number): void => {
  sink[0] = value
}

function describeGraph({ name, vertexCount, graph }: BenchGraph): string {
  return `${name} (n = ${vertexCount.toLocaleString()}, m = ${graph.edgeCount.toLocaleString()})`
}

function queryRow<State>(
  bench: TestContext['bench'],
  name: string,
  build: () => State,
  query: (state: State) => number,
) {
  let state: State
  return bench(
    name,
    {
      async: false,
      beforeEach: () => {
        state = build()
      },
    },
    () => {
      emit(query(state))
    },
  )
}

for (const benchGraph of benchGraphs) {
  const { name: fixture, graph, vertexCount: vertices, options } = benchGraph
  const shape = { fixture, vertices, edges: graph.edgeCount, queries: 1, options, order: 'baseline-last' }
  const label = describeGraph(benchGraph)
  const priorityQueues = Object.entries(priorityQueuePresets(vertices)).map(([preset, factory]) => {
    const build = () => factory(weightOrder, seedEntries(vertices, 0))
    const empty = factory(weightOrder)

    return { preset, kind: empty.kind, arity: 'arity' in empty ? empty.arity : undefined, build }
  })
  const disjointSets = Object.entries(DISJOINT_SET_PRESETS).map(([kind, factory]) => ({
    preset: kind,
    kind,
    build: () => factory(vertices),
  }))
  const compareStructures = <State extends { readonly size: number }>(
    workload: string,
    rows: ReadonlyArray<{
      readonly preset: string
      readonly kind: string
      readonly arity?: number
      readonly build: () => State
    }>,
    buildBaseline: () => State,
    query: (state: State) => number,
  ): void => {
    test(`interface tax / ${workload} build (${label})`, async ({ bench, task }) => {
      for (const { preset, build } of rows) {
        assert.strictEqual(build().size, vertices, preset)
      }

      assert.strictEqual(buildBaseline().size, vertices)
      Object.assign(task.meta, {
        interfaceTax: {
          ...shape,
          phase: 'build',
          invocationsPerSample: BUILD_INVOCATIONS_PER_SAMPLE,
          workload,
          rows: rows.map(({ preset, kind, arity }) => ({ preset, kind, arity })),
        },
      })
      const buildRow = (name: string, build: () => State) =>
        bench(
          name,
          buildBatch(() => build().size, emit),
        )

      await bench.compare(
        ...rows.map(({ preset, build }) => buildRow(preset, build)),
        buildRow('baseline', buildBaseline),
        options,
      )
    })

    test(`interface tax / ${workload} query (${label})`, async ({ bench, task }) => {
      const expected = query(buildBaseline())

      for (const { preset, build } of rows) {
        assert.strictEqual(query(build()), expected, preset)
      }

      Object.assign(task.meta, { interfaceTax: { ...shape, phase: 'query', invocationsPerSample: 1, workload } })
      await bench.compare(
        ...rows.map(({ preset, build }) => queryRow(bench, preset, build, query)),
        queryRow(bench, 'baseline', buildBaseline, query),
        options,
      )
    })
  }

  compareStructures(
    'prim',
    priorityQueues,
    () => baselineHeap(weightOrder, seedEntries(vertices, 0)),
    (queue) => prim(graph, { priorityQueue: () => queue }).weight,
  )

  compareStructures(
    'kruskal',
    disjointSets,
    () => baselineUnionFind(vertices),
    (set) => kruskal(graph, { disjointSet: () => set }).weight,
  )
}

for (const benchGraph of benchGraphs.filter((candidate) => candidate.vertexCount <= NAIVE_BENCH_VERTEX_LIMIT)) {
  const { graph, options } = benchGraph

  describe(`Naive Kruskal baseline (not comparable at scale): ${describeGraph(benchGraph)}`, () => {
    test('naive baseline', async ({ bench }) => {
      await bench('kruskal / naive', () => emit(kruskalNaive(graph).weight)).run(options)
    })
  })
}

for (const benchGraph of [...benchGraphs, ...denseBenchGraphs()]) {
  const { graph, options } = benchGraph

  describe(`Comparison-model algorithms: ${describeGraph(benchGraph)}`, () => {
    test(`kruskal, boruvka, certificate (n = ${graph.vertexCount}, m = ${graph.edgeCount})`, async ({ bench }) => {
      const expected = kruskal(graph, { disjointSet: DISJOINT_SET_PRESETS.indexed }).weight

      assert.strictEqual(boruvka(graph).weight, expected)
      assert.strictEqual(certificateMst(graph, { random: splitmix32(1) }).weight, expected)

      await bench.compare(
        bench('kruskal / indexed', () => emit(kruskal(graph, { disjointSet: DISJOINT_SET_PRESETS.indexed }).weight)),
        bench('boruvka', () => emit(boruvka(graph).weight)),
        bench('certificate', () => emit(certificateMst(graph, { random: splitmix32(1) }).weight)),
        options,
      )
    })
  })
}

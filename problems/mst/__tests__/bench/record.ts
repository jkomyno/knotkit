import { cpus, platform, release, arch } from 'node:os'
import { splitmix32 } from 'knotkit/prng'
import {
  DISJOINT_SET_PRESETS,
  PRIORITY_QUEUE_PRESETS,
  boruvka,
  certificateMst,
  kruskal,
  kruskalNaive,
  prim,
  type Graph,
} from '../../src'
import { type BenchGraph, NAIVE_BENCH_VERTEX_LIMIT, denseBenchGraphs, loadBenchGraphs } from './bench-support'
import { RESULTS_URL, type BenchmarkResults, type Measurement, benchmarkTables } from './results'

const ROUNDS = 7
const WARMUP_RUNS = 3
const SMALL_ITERATIONS = 15
const LARGE_ITERATIONS = 3

let sink = 0

function rowsFor({ graph, vertexCount }: BenchGraph, dense: boolean): ReadonlyMap<string, () => number> {
  const rows = new Map<string, () => number>()

  if (!dense) {
    for (const [preset, priorityQueue] of Object.entries(PRIORITY_QUEUE_PRESETS)) {
      rows.set(`prim/${preset}`, () => prim(graph, { priorityQueue }).weight)
    }

    for (const [kind, disjointSet] of Object.entries(DISJOINT_SET_PRESETS)) {
      rows.set(`kruskal/${kind}`, () => kruskal(graph, { disjointSet }).weight)
    }
  } else {
    rows.set('kruskal/indexed', () => kruskal(graph, { disjointSet: DISJOINT_SET_PRESETS.indexed }).weight)
  }

  rows.set('boruvka', () => boruvka(graph).weight)
  rows.set('certificate', () => certificateMst(graph, { random: splitmix32(1) }).weight)

  if (!dense && vertexCount <= NAIVE_BENCH_VERTEX_LIMIT) {
    rows.set('naive', () => kruskalNaive(graph).weight)
  }

  return rows
}

function time(run: () => number): number {
  const start = performance.now()

  sink += run()
  return performance.now() - start
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((left, right) => left - right)
  const middle = sorted.length >> 1

  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

const round4 = (value: number): number => Math.round(value * 10_000) / 10_000

function measure(rows: ReadonlyMap<string, () => number>, iterations: number): Record<string, Measurement> {
  const names = [...rows.keys()]
  const roundMedians = new Map(names.map((name) => [name, [] as number[]]))

  for (const name of names) {
    for (let run = 0; run < WARMUP_RUNS; run += 1) {
      time(rows.get(name)!)
    }
  }

  for (let round = 0; round < ROUNDS; round += 1) {
    const order = names.map((_name, index) => names[(index + round) % names.length])

    for (const name of order) {
      const run = rows.get(name)!

      roundMedians.get(name)!.push(median(Array.from({ length: iterations }, () => time(run))))
    }
  }

  return Object.fromEntries(
    names.map((name) => {
      const samples = roundMedians.get(name)!

      return [
        name,
        { median: round4(median(samples)), low: round4(Math.min(...samples)), high: round4(Math.max(...samples)) },
      ]
    }),
  )
}

function describe(graph: Graph): string {
  return `n = ${graph.vertexCount}, m = ${graph.edgeCount}`
}

const macos =
  platform() === 'darwin' ? Bun.spawnSync(['sw_vers', '-productVersion']).stdout.toString().trim() : undefined
const graphs = [
  ...loadBenchGraphs().map((benchGraph) => ({ benchGraph, dense: false })),
  ...denseBenchGraphs().map((benchGraph) => ({ benchGraph, dense: true })),
]
const results: BenchmarkResults = {
  command: 'bun run --filter @knotkit/problem-mst bench:record',
  machine: {
    cpu: cpus()[0]?.model ?? 'unknown',
    os: macos === undefined ? `${platform()} ${release()}` : `macOS ${macos}`,
    arch: arch(),
    runtime: `bun ${Bun.version}`,
  },
  statistic: `Each row runs ${WARMUP_RUNS} warmups, then ${ROUNDS} rounds with rows interleaved. median is the median of the per-round medians; low and high are the fastest and slowest per-round medians. Milliseconds.`,
  rounds: ROUNDS,
  graphs: graphs.map(({ benchGraph, dense }) => {
    const iterations = benchGraph.options.iterations > 10 ? SMALL_ITERATIONS : LARGE_ITERATIONS

    console.error(`measuring ${benchGraph.name} (${describe(benchGraph.graph)})`)
    return {
      name: benchGraph.name,
      source: dense ? 'randomGraph' : 'fixture',
      vertexCount: benchGraph.graph.vertexCount,
      edgeCount: benchGraph.graph.edgeCount,
      iterationsPerRound: iterations,
      rows: measure(rowsFor(benchGraph, dense), iterations),
    }
  }),
}

await Bun.write(RESULTS_URL, `${JSON.stringify(results, null, 2)}\n`)
console.log(benchmarkTables(results).join('\n\n'))
console.error(`sink ${sink}`)

import { arch, cpus, platform, release } from 'node:os'
import { splitmix32 } from 'knotkit/prng'
import { DISJOINT_SET_PRESETS, type Graph, TrialCount, karger, kargerStein } from '../../src'
import { loadFixtures } from '../support/fixtures'
import { type BenchmarkResults, type Measurement, RESULTS_URL } from './results'

const LAYOUT_FIXTURE_INDEX = 20
const MIN_VERTICES = 25
const KARGER_ROUNDS = 7
const KARGER_STEIN_ROUNDS = 5
const KARGER_ITERATIONS = 10
const KARGER_TRIALS_PER_CALL = 20
const WARMUP_CALLS = 5
const KARGER_STEIN_WARMUP_RUNS = 20
const ONE = TrialCount.make(1)
const KARGER_TRIALS = TrialCount.make(KARGER_TRIALS_PER_CALL)

let sink = 0

function median(values: readonly number[]): number {
  const sorted = values.toSorted((left, right) => left - right)
  const middle = sorted.length >> 1

  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

const round5 = (value: number): number => Math.round(value * 100_000) / 100_000

interface Plan {
  readonly rounds: number
  readonly iterations: number
  readonly warmupCalls: number
  readonly trialsPerCall: number
}

const KARGER_PLAN: Plan = {
  rounds: KARGER_ROUNDS,
  iterations: KARGER_ITERATIONS,
  warmupCalls: WARMUP_CALLS,
  trialsPerCall: KARGER_TRIALS_PER_CALL,
}

function measure(rows: ReadonlyMap<string, (seed: number) => number>, plan: Plan): Map<string, Measurement> {
  const roundMedians = new Map<string, number[]>()

  for (const [name, run] of rows) {
    roundMedians.set(name, [])

    for (let call = 0; call < plan.warmupCalls; call += 1) {
      sink += run(call)
    }
  }

  const names = [...rows.keys()]

  let seed = 1

  for (let round = 0; round < plan.rounds; round += 1) {
    const order = names.map((_name, index) => names[(index + round) % names.length])

    for (const name of order) {
      const run = rows.get(name)
      const samples = roundMedians.get(name)

      if (run === undefined || samples === undefined) {
        throw new Error(`unknown row ${name}`)
      }

      const times = []

      for (let iteration = 0; iteration < plan.iterations; iteration += 1) {
        const start = performance.now()

        sink += run(seed)
        times.push((performance.now() - start) / plan.trialsPerCall)
        seed += 1
      }

      samples.push(median(times))
    }
  }

  return new Map(
    [...roundMedians].map(([name, samples]) => [
      name,
      { median: round5(median(samples)), low: round5(Math.min(...samples)), high: round5(Math.max(...samples)) },
    ]),
  )
}

function only(measurements: Map<string, Measurement>, name: string): Measurement {
  const value = measurements.get(name)

  if (value === undefined) {
    throw new Error(`missing measurement ${name}`)
  }

  return value
}

const fixtures = loadFixtures()
const lastPerSize = [...new Map(fixtures.map((fixture) => [fixture.vertexCount, fixture])).values()].filter(
  ({ vertexCount }) => vertexCount >= MIN_VERTICES,
)
const layoutFixture = fixtures.find(({ index }) => index === LAYOUT_FIXTURE_INDEX)

if (layoutFixture === undefined) {
  throw new Error(`No vendored fixture has upstream index ${LAYOUT_FIXTURE_INDEX}`)
}

const classic = (graph: Graph) => (seed: number) =>
  karger(graph, { trials: KARGER_TRIALS, random: splitmix32(seed) }).cutSize
const recursive = (graph: Graph) => (seed: number) =>
  kargerStein(graph, { trials: ONE, random: splitmix32(seed) }).cutSize

const layoutGraph = layoutFixture.load()
console.error(`measuring layouts on ${layoutFixture.name}`)
const layouts = measure(
  new Map(
    Object.entries(DISJOINT_SET_PRESETS).map(([layout, disjointSet]) => [
      layout,
      (seed: number) => karger(layoutGraph, { trials: KARGER_TRIALS, random: splitmix32(seed), disjointSet }).cutSize,
    ]),
  ),
  KARGER_PLAN,
)

const sizes = lastPerSize.map((fixture, position) => {
  const graph = fixture === layoutFixture ? layoutGraph : fixture.load()

  console.error(`measuring ${fixture.name}`)
  const classicCost =
    fixture === layoutFixture
      ? only(layouts, 'indexed')
      : only(measure(new Map([['karger', classic(graph)]]), KARGER_PLAN), 'karger')
  const steinRows = measure(new Map([['kargerStein', recursive(graph)]]), {
    rounds: KARGER_STEIN_ROUNDS,
    iterations: 1,
    warmupCalls: position === 0 ? KARGER_STEIN_WARMUP_RUNS : 0,
    trialsPerCall: 1,
  })

  return {
    fixture: fixture.name,
    vertexCount: graph.vertexCount,
    edgeCount: graph.edgeCount,
    karger: classicCost,
    kargerStein: only(steinRows, 'kargerStein'),
  }
})

const macos =
  platform() === 'darwin' ? Bun.spawnSync(['sw_vers', '-productVersion']).stdout.toString().trim() : undefined
const results: BenchmarkResults = {
  command: 'bun run --filter @knotkit/problem-min-cut bench:record',
  machine: {
    cpu: cpus()[0]?.model ?? 'unknown',
    os: macos === undefined ? `${platform()} ${release()}` : `macOS ${macos}`,
    arch: arch(),
    runtime: `bun ${Bun.version}`,
  },
  statistic: `Classic Karger: ${WARMUP_CALLS} warmup calls, then ${KARGER_ROUNDS} rounds of ${KARGER_ITERATIONS} calls, each call running ${KARGER_TRIALS_PER_CALL} trials and timed per trial. Karger–Stein: ${KARGER_STEIN_WARMUP_RUNS} warmup runs on the smallest fixture only, then ${KARGER_STEIN_ROUNDS} rounds of one run. Every call has its own seed. median is the median of the per-round medians; low and high are the fastest and slowest per-round medians. Milliseconds per trial or run.`,
  layouts: {
    fixture: layoutFixture.name,
    vertexCount: layoutGraph.vertexCount,
    edgeCount: layoutGraph.edgeCount,
    rows: Object.fromEntries(layouts),
  },
  sizes,
}

await Bun.write(RESULTS_URL, `${JSON.stringify(results, null, 2)}\n`)
console.log(JSON.stringify(results, null, 2))
console.error(`sink ${sink}`)

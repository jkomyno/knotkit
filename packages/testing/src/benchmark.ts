/** How long one task is sampled. Each phase runs until both its iteration count and its time in milliseconds are met. */
export interface BenchmarkOptions {
  readonly iterations?: number
  readonly time?: number
  readonly warmupIterations?: number
  readonly warmupTime?: number
}

/** Untimed work around every sample of one task, such as rebuilding the state a destructive body consumes. */
export interface BenchmarkTaskOptions {
  readonly beforeEach?: () => unknown
  readonly afterEach?: () => unknown
}

/** One timed body, created by {@link Bench}; `run` measures it alone, `bench.compare` beside others. */
export interface BenchmarkTask {
  readonly name: string
  readonly body: () => unknown
  readonly options: BenchmarkTaskOptions
  readonly run: (options?: BenchmarkOptions) => Promise<BenchmarkComparison>
}

/** The samples of one task, in milliseconds, and the statistics derived from them. */
export interface BenchmarkTaskResult {
  readonly name: string
  readonly samples: readonly number[]
  readonly p50: number
  readonly mean: number
  readonly min: number
  readonly max: number
}

/** What one `bench.compare` call measured, in task order, with the metadata the benchmark attached. */
export interface BenchmarkComparison {
  readonly title: string
  readonly options: Required<BenchmarkOptions>
  readonly meta: Readonly<Record<string, unknown>>
  readonly tasks: readonly BenchmarkTaskResult[]
}

/** Creates tasks, and runs a set of them one after another under the same options. */
export interface Bench {
  (name: string, body: () => unknown): BenchmarkTask
  (name: string, options: BenchmarkTaskOptions, body: () => unknown): BenchmarkTask
  readonly compare: (...entries: readonly (BenchmarkTask | BenchmarkOptions)[]) => Promise<BenchmarkComparison>
}

/** What a benchmark body receives: the task factory, and a record whose fields every comparison reports. */
export interface BenchmarkContext {
  readonly bench: Bench
  readonly meta: Record<string, unknown>
}

/** Registers one benchmark with the injected test runner. */
export type BenchmarkTest = (title: string, body: (context: BenchmarkContext) => Promise<void>) => void

/** The registration function a test runner exposes, such as `test` from `bun:test`. */
export type TestRegistrar = (title: string, body: () => Promise<void>, timeout: number) => unknown

interface Console {
  readonly log: (line: string) => void
}

interface Clock {
  readonly now: () => number
}

interface Environment {
  readonly env?: Readonly<Record<string, string | undefined>>
}

const platform = globalThis as unknown as {
  readonly console: Console
  readonly performance: Clock
  readonly process?: Environment
}

/** A benchmark may run for minutes; the runner's per-test deadline is for correctness tests. */
const BENCHMARK_TIMEOUT_MILLISECONDS = 30 * 60 * 1000

/**
 * The prefix of the JSON record each comparison prints. The collectors under
 * `scripts/benchmarks` read it, so they import this name rather than
 * repeating the literal.
 */
export const BENCHMARK_RECORD_PREFIX = 'knotkit-benchmark '

/** Set to `1` to print every raw sample in the JSON record, as the evidence collectors do. */
const RETAIN_SAMPLES_VARIABLE = 'KNOTKIT_BENCH_SAMPLES'

const DEFAULT_OPTIONS: Required<BenchmarkOptions> = Object.freeze({
  iterations: 10,
  time: 500,
  warmupIterations: 5,
  warmupTime: 100,
})

/**
 * Turn a test runner's `test` into a benchmark registrar. Each benchmark is
 * one test; inside it, `bench` creates tasks and `bench.compare` samples
 * them one after another, prints a table, and prints one JSON line prefixed
 * `BENCHMARK_RECORD_PREFIX` that the collectors under `scripts/benchmarks` read.
 * The line carries each task's statistics and sample count, and its raw
 * samples when `KNOTKIT_BENCH_SAMPLES=1`.
 *
 * Every sample times one call of a task's body with `performance.now()`,
 * awaiting the body only when it returns a promise. Warmup samples are taken
 * the same way and discarded. Run a benchmark file twice or more, for example
 * with `bun test --rerun-each`, to collect repeated groups.
 *
 * @example
 * ```ts
 * import { test } from 'bun:test'
 * import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
 *
 * const benchmark = benchmarkTest(test)
 * const sink = benchmarkSink()
 *
 * benchmark('sort (n = 1,000)', async ({ bench }) => {
 *   await bench.compare(
 *     bench('toSorted', () => {
 *       sink[0] = values.toSorted((a, b) => a - b).length
 *     }),
 *     { iterations: 100, time: 0 },
 *   )
 * })
 * ```
 */
export function benchmarkTest(test: TestRegistrar): BenchmarkTest {
  return (title, body) => {
    test(
      title,
      () => {
        const meta: Record<string, unknown> = {}

        return body({ bench: createBench(title, meta), meta })
      },
      BENCHMARK_TIMEOUT_MILLISECONDS,
    )
  }
}

function createBench(title: string, meta: Readonly<Record<string, unknown>>): Bench {
  function bench(
    name: string,
    optionsOrBody: BenchmarkTaskOptions | (() => unknown),
    body?: () => unknown,
  ): BenchmarkTask {
    const task: BenchmarkTask =
      typeof optionsOrBody === 'function'
        ? { name, body: optionsOrBody, options: {}, run: (options) => compare(task, options ?? {}) }
        : {
            name,
            body: body ?? (() => undefined),
            options: optionsOrBody,
            run: (options) => compare(task, options ?? {}),
          }

    return task
  }

  async function compare(...entries: readonly (BenchmarkTask | BenchmarkOptions)[]): Promise<BenchmarkComparison> {
    const tasks = entries.filter(isTask)
    const options = { ...DEFAULT_OPTIONS, ...entries.find((entry): entry is BenchmarkOptions => !isTask(entry)) }
    const results: BenchmarkTaskResult[] = []

    for (const task of tasks) {
      results.push(await runTask(task, options))
    }

    const comparison: BenchmarkComparison = { title, options, meta: { ...meta }, tasks: results }

    platform.console.log(formatComparison(comparison))
    platform.console.log(`${BENCHMARK_RECORD_PREFIX}${JSON.stringify(reportRecord(comparison))}`)

    return comparison
  }

  bench.compare = compare

  return bench
}

function reportRecord(comparison: BenchmarkComparison): unknown {
  const retainSamples = platform.process?.env?.[RETAIN_SAMPLES_VARIABLE] === '1'

  return {
    ...comparison,
    tasks: comparison.tasks.map(({ samples, ...statistics }) => ({
      ...statistics,
      samplesCount: samples.length,
      ...(retainSamples ? { samples } : {}),
    })),
  }
}

function isTask(entry: BenchmarkTask | BenchmarkOptions): entry is BenchmarkTask {
  return 'body' in entry
}

async function runTask(task: BenchmarkTask, options: Required<BenchmarkOptions>): Promise<BenchmarkTaskResult> {
  await samplePhase(task, options.warmupIterations, options.warmupTime)

  const samples = await samplePhase(task, options.iterations, options.time)
  const sorted = samples.toSorted((left, right) => left - right)
  const total = samples.reduce((sum, sample) => sum + sample, 0)

  return {
    name: task.name,
    samples,
    p50: median(sorted),
    mean: samples.length === 0 ? Number.NaN : total / samples.length,
    min: sorted[0] ?? Number.NaN,
    max: sorted.at(-1) ?? Number.NaN,
  }
}

async function samplePhase(task: BenchmarkTask, iterations: number, time: number): Promise<number[]> {
  const samples: number[] = []

  let elapsed = 0

  while (samples.length < iterations || elapsed < time) {
    await task.options.beforeEach?.()

    const start = platform.performance.now()
    const result = task.body()

    if (isPromiseLike(result)) {
      await result
    }

    const sample = platform.performance.now() - start

    await task.options.afterEach?.()
    samples.push(sample)
    elapsed += sample
  }

  return samples
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return typeof value === 'object' && value !== null && typeof (value as { then?: unknown }).then === 'function'
}

function median(sorted: readonly number[]): number {
  if (sorted.length === 0) {
    return Number.NaN
  }

  const middle = sorted.length >>> 1

  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function cell(value: number): string {
  return value.toPrecision(4).padStart(11)
}

function formatComparison({ title, tasks }: BenchmarkComparison): string {
  const width = Math.max(4, ...tasks.map((task) => task.name.length))
  const rows = tasks.map(
    (task) =>
      `  ${task.name.padEnd(width)} ${cell(task.p50)} ${cell(task.mean)} ${cell(task.min)} ${cell(task.max)} ${String(task.samples.length).padStart(8)}`,
  )

  return [
    title,
    `  ${'task'.padEnd(width)} ${'p50 ms'.padStart(11)} ${'mean ms'.padStart(11)} ${'min ms'.padStart(11)} ${'max ms'.padStart(11)} ${'samples'.padStart(8)}`,
    ...rows,
  ].join('\n')
}

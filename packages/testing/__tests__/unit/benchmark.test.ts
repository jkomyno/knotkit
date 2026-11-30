import { afterEach, describe, expect, it } from 'bun:test'
import { BENCHMARK_RECORD_PREFIX, type BenchmarkComparison, type BenchmarkOptions, benchmarkTest } from '../../src'

interface Registered {
  readonly title: string
  readonly body: () => Promise<void>
  readonly timeout: number
}

/** Stand in for `test` from `bun:test`: each benchmark registers one test, which this file runs by hand. */
function registrar(): {
  readonly registered: Registered[]
  readonly test: (title: string, body: () => Promise<void>, timeout: number) => void
} {
  const registered: Registered[] = []

  return {
    registered,
    test: (title, body, timeout) => {
      registered.push({ title, body, timeout })
    },
  }
}

/** A clock whose reads the timed body advances, so every sample is a known number of milliseconds. */
function scriptedClock(): {
  readonly advance: (milliseconds: number) => void
  readonly clock: { readonly now: () => number }
} {
  let elapsed = 0

  return {
    advance: (milliseconds) => {
      elapsed += milliseconds
    },
    clock: { now: () => elapsed },
  }
}

let restorePerformance: (() => void) | undefined
let restoreConsole: (() => void) | undefined

function substituteClock(clock: { readonly now: () => number }): void {
  const original = globalThis.performance

  restorePerformance = () => {
    Object.defineProperty(globalThis, 'performance', { configurable: true, writable: true, value: original })
  }

  Object.defineProperty(globalThis, 'performance', { configurable: true, writable: true, value: clock })
}

function captureConsole(): string[] {
  const original = console.log
  const lines: string[] = []

  restoreConsole = () => {
    console.log = original
  }

  console.log = (line: unknown) => {
    lines.push(String(line))
  }

  return lines
}

function recordLine(lines: readonly string[]): unknown {
  const line = lines.find((candidate) => candidate.startsWith(BENCHMARK_RECORD_PREFIX))

  if (line === undefined) {
    throw new Error(`no ${BENCHMARK_RECORD_PREFIX.trim()} record was printed`)
  }

  return JSON.parse(line.slice(BENCHMARK_RECORD_PREFIX.length))
}

afterEach(() => {
  restorePerformance?.()
  restoreConsole?.()
  restorePerformance = undefined
  restoreConsole = undefined
  delete process.env.KNOTKIT_BENCH_SAMPLES
})

describe('benchmarkTest', () => {
  it('registers one test per benchmark with the long benchmark deadline', () => {
    const { registered, test } = registrar()
    const benchmark = benchmarkTest(test)

    benchmark('sizes', async () => undefined)

    expect(registered).toHaveLength(1)
    expect(registered[0].title).toBe('sizes')
    expect(registered[0].timeout).toBe(30 * 60 * 1000)
  })

  it('takes exactly `iterations` samples of one body call each', async () => {
    const { registered, test } = registrar()
    const benchmark = benchmarkTest(test)
    const { advance, clock } = scriptedClock()

    let calls = 0

    substituteClock(clock)

    benchmark('sizes', async ({ bench }) => {
      await bench('body', () => {
        calls += 1
        advance(5)
      }).run({ iterations: 3, time: 0, warmupIterations: 0, warmupTime: 0 })
    })

    await registered[0].body()

    expect(calls).toBe(3)
  })

  it('runs beforeEach outside the timed window and afterEach once per sample', async () => {
    const { registered, test } = registrar()
    const benchmark = benchmarkTest(test)
    const { advance, clock } = scriptedClock()
    const phases: string[] = []

    substituteClock(clock)

    benchmark('sizes', async ({ bench }) => {
      await bench(
        'body',
        {
          beforeEach: () => {
            advance(100)
            phases.push('before')
          },
          afterEach: () => {
            advance(100)
            phases.push('after')
          },
        },
        () => {
          advance(2)
        },
      ).run({ iterations: 2, time: 0, warmupIterations: 0, warmupTime: 0 })
    })

    const lines = captureConsole()

    await registered[0].body()

    expect(phases).toEqual(['before', 'after', 'before', 'after'])
    // Each sample is the body alone: the 100 ms the hooks advance never lands inside one.
    expect((recordLine(lines) as { tasks: { samples?: number[]; p50: number }[] }).tasks[0].p50).toBe(2)
  })

  it('reports the middle sample for an odd count and the mean of the two middle samples for an even count', async () => {
    const { registered, test } = registrar()
    const benchmark = benchmarkTest(test)
    const { advance, clock } = scriptedClock()
    const steps = [4, 1, 3, 2]

    let index = 0

    substituteClock(clock)

    benchmark('sizes', async ({ bench }) => {
      await bench('body', () => {
        advance(steps[index])
        index += 1
      }).run({ iterations: steps.length, time: 0, warmupIterations: 0, warmupTime: 0 })
    })

    const lines = captureConsole()

    await registered[0].body()
    const even = (recordLine(lines) as { tasks: { p50: number; min: number; max: number; mean: number }[] }).tasks[0]

    expect(even.p50).toBe(2.5)
    expect(even.mean).toBe(2.5)
    expect(even.min).toBe(1)
    expect(even.max).toBe(4)

    index = 0
    const oddBenchmark = benchmarkTest(test)

    oddBenchmark('alone', async ({ bench }) => {
      await bench('body', () => {
        advance([4, 1, 3][index])
        index += 1
      }).run({ iterations: 3, time: 0, warmupIterations: 0, warmupTime: 0 })
    })

    const oddLines = captureConsole()

    await registered[1].body()

    expect((recordLine(oddLines) as { tasks: { p50: number }[] }).tasks[0].p50).toBe(3)
  })

  it('reports NaN rather than a number when a task takes no samples, and the record carries null', async () => {
    const { registered, test } = registrar()
    const benchmark = benchmarkTest(test)

    let comparison: BenchmarkComparison | undefined

    substituteClock(scriptedClock().clock)

    benchmark('sizes', async ({ bench }) => {
      comparison = await bench('body', () => undefined).run({
        iterations: 0,
        time: 0,
        warmupIterations: 0,
        warmupTime: 0,
      })
    })

    const lines = captureConsole()

    await registered[0].body()
    const task = comparison?.tasks[0]

    expect(Number.isNaN(task?.p50 ?? 0)).toBe(true)
    expect(Number.isNaN(task?.mean ?? 0)).toBe(true)
    expect(Number.isNaN(task?.min ?? 0)).toBe(true)
    expect(Number.isNaN(task?.max ?? 0)).toBe(true)
    // JSON cannot carry NaN, so a reader of the record must reject `null` rather than treat it as a timing.
    expect((recordLine(lines) as { tasks: { p50: unknown }[] }).tasks[0].p50).toBeNull()
  })

  it('awaits a promise body before it stops the clock', async () => {
    const { registered, test } = registrar()
    const benchmark = benchmarkTest(test)
    const { advance, clock } = scriptedClock()

    substituteClock(clock)

    benchmark('sizes', async ({ bench }) => {
      await bench('body', async () => {
        await Promise.resolve()
        advance(7)
      }).run({ iterations: 2, time: 0, warmupIterations: 0, warmupTime: 0 })
    })

    const lines = captureConsole()

    await registered[0].body()
    const task = (recordLine(lines) as { tasks: { p50: number }[] }).tasks[0]

    expect(task.p50).toBe(7)
  })

  it('prints one record carrying the title, options, meta, statistics, and sample count', async () => {
    const { registered, test } = registrar()
    const benchmark = benchmarkTest(test)
    const { advance, clock } = scriptedClock()
    const options: BenchmarkOptions = { iterations: 2, time: 0, warmupIterations: 0, warmupTime: 0 }

    substituteClock(clock)

    benchmark('pair', async ({ bench, meta }) => {
      meta.size = 4
      await bench.compare(
        bench('first', () => {
          advance(1)
        }),
        bench('second', () => {
          advance(2)
        }),
        options,
      )
    })

    const lines = captureConsole()

    await registered[0].body()
    const record = recordLine(lines) as {
      title: string
      options: BenchmarkOptions
      meta: Record<string, unknown>
      tasks: { name: string; p50: number; samplesCount: number; samples?: unknown }[]
    }

    expect(lines.filter((line) => line.startsWith(BENCHMARK_RECORD_PREFIX))).toHaveLength(1)
    expect(record.title).toBe('pair')
    expect(record.options).toEqual({ ...options })
    expect(record.meta).toEqual({ size: 4 })
    expect(record.tasks.map((task) => task.name)).toEqual(['first', 'second'])
    expect(record.tasks.map((task) => task.p50)).toEqual([1, 2])
    expect(record.tasks.map((task) => task.samplesCount)).toEqual([2, 2])
    expect(record.tasks.some((task) => task.samples !== undefined)).toBe(false)
  })

  it('adds the raw samples when KNOTKIT_BENCH_SAMPLES is 1', async () => {
    const { registered, test } = registrar()
    const benchmark = benchmarkTest(test)
    const { advance, clock } = scriptedClock()

    process.env.KNOTKIT_BENCH_SAMPLES = '1'
    substituteClock(clock)

    benchmark('sizes', async ({ bench }) => {
      await bench('body', () => {
        advance(3)
      }).run({ iterations: 2, time: 0, warmupIterations: 0, warmupTime: 0 })
    })

    const lines = captureConsole()

    await registered[0].body()
    const task = (recordLine(lines) as { tasks: { samples?: number[] }[] }).tasks[0]

    expect(task.samples).toEqual([3, 3])
  })
})

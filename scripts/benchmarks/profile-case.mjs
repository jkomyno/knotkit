// Run in an isolated Bun process. Reuse the benchmark's fixture, closures and assertions.
import { profile } from 'bun:jsc'
import { expect, mock } from 'bun:test'
import assert from 'node:assert/strict'
import { cpus, release } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [selection, moduleName, output] = process.argv.slice(2)
const workload = (await Bun.file(selection).json()).find((row) => row.module === moduleName)
assert.ok(workload, `Missing benchmark selection for ${moduleName}`)
const { benchmarkSink, ...testing } = await import('knotkit/testing')
const sinks = []
mock.module('knotkit/testing', () => ({
  ...testing,
  benchmarkSink() {
    const sink = benchmarkSink()

    sinks.push(sink)
    return sink
  },
}))
const tests = []
mock.module('vitest', () => ({
  test(name, ...args) {
    if (name === workload.workload) {
      tests.push(args.find((arg) => typeof arg === 'function'))
    }
  },
  describe: (_name, register) => register(),
  expect,
  assert,
}))
await import(pathToFileURL(resolve(workload.file)).href)
assert.equal(tests.length, 1, workload.workload)
const names = [workload.candidate, workload.reference]
const bodies = new Map()

function bench(name, run) {
  return { name, run }
}

bench.compare = (...rows) => {
  for (const { name, run } of rows) {
    if (names.includes(name)) {
      assert.ok(!bodies.has(name), `Duplicate benchmark: ${name}`)
      bodies.set(name, run)
    }
  }
}
await tests[0]({ bench, expect })

for (const name of names) {
  assert.ok(bodies.has(name), `Missing benchmark: ${name}`)
}

assert.equal(sinks.length, 1, 'Expected one shared sink for the selected pair')

function resultOf(name) {
  sinks[0][0] = NaN
  assert.equal(bodies.get(name)(), undefined, 'Expected a synchronous benchmark writing to the sink')
  const value = sinks[0][0]

  assert.ok(Number.isFinite(value), `No finite result from ${name}`)
  return value
}

const checksum = resultOf(workload.candidate)
assert.equal(checksum, resultOf(workload.reference), workload.workload)

function batch(run, count) {
  const start = performance.now()

  for (let i = 0; i < count; i++) {
    run()
  }

  return performance.now() - start
}

// Calibrate once, then alternate series order to spread machine drift across the pair.
const series = names.map((name) => {
  const run = bodies.get(name)

  let count = 1

  while (batch(run, count) < 8) {
    count *= 2
  }

  return { name, run, count, milliseconds: [] }
})

for (let round = 0; round < 12; round++) {
  for (const row of round % 2 ? series.toReversed() : series) {
    row.milliseconds.push(batch(row.run, row.count) / row.count)
  }
}

function collectStacks(run, count) {
  function sample() {
    const start = performance.now()

    do {
      batch(run, count)
    } while (performance.now() - start < 800)
  }

  const { traces } = profile(sample).stackTraces
  const stacks = new Map()

  for (const { frames } of traces) {
    const end = frames.findIndex((frame) => frame.name === 'sample')

    if (end < 0) {
      continue
    }

    const stack = frames
      .slice(0, end + 1)
      .toReversed()
      .map((frame) => {
        const source = frame.sourceURL?.split('/').pop()

        return frame.name || `(anonymous in ${source ?? 'runtime'})`
      })
    const key = JSON.stringify(stack)

    stacks.set(key, (stacks.get(key) ?? 0) + 1)
  }

  assert.ok(stacks.size > 0, 'No samples from the benchmark body')
  return [...stacks].map(([key, weight]) => ({ stack: JSON.parse(key), weight }))
}

const results = series.map(({ name, run, count, milliseconds }) => ({
  name,
  count,
  milliseconds,
  stacks: collectStacks(run, count),
}))
const runtime = `Bun ${Bun.version}`
const machine = `${cpus()[0].model} / ${process.platform} ${release()} ${process.arch}`
await Bun.write(
  output,
  JSON.stringify({
    module: moduleName,
    workload: workload.workload,
    chartLabel: workload.chartLabel,
    runtime,
    machine,
    checksum,
    results,
  }) + '\n',
)

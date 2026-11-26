/// <reference lib="dom" />
import { benchmarkSink } from 'knotkit/testing'
import { WindowWidth } from '../../src/window-width'
import { sortedArrayMedians } from '../../src/sliding-window-median'
import spec from '../../fixtures/workloads.json'
import { boundedScans, boundedWindow } from '../support/bounded-scans'
import { boundedFixtures } from '../support/fixtures'
import bytes from '../wasm/median.wat'

const BATCH_TARGET_MS = 2
const MAX_BATCH = 8192
const WARMUP_ROUNDS = 3
const MEASURED_ROUNDS = 9

const compileStart = performance.now()
const module = new WebAssembly.Module(bytes)
const compileMs = performance.now() - compileStart
const sink = benchmarkSink()
const results = []

function batch(run: () => void, count: number): number {
  const start = performance.now()

  for (let i = 0; i < count; i++) {
    run()
  }

  return performance.now() - start
}

function median(samples: readonly number[]): number {
  return samples.toSorted((a, b) => a - b)[Math.floor(samples.length / 2)]
}

for (const { load, keyCount } of boundedFixtures()) {
  const keys = Uint32Array.from(load())
  const cases = spec.boundedScanLengths.map((length) => ({ length, width: WindowWidth.make(spec.boundedScanWidth) }))

  cases.push({ length: keys.length, width: WindowWidth.make(spec.boundedWideWidth) })

  for (const { length, width } of cases) {
    const sample = boundedWindow(keys.subarray(0, length), keyCount, width)
    const expected: number[] = []

    sortedArrayMedians(Array.from(sample.keys), width, (value) => expected.push(value))
    const factories = boundedScans(module, sample)

    for (const mode of ['reuse', 'fresh'] as const) {
      const rows = factories.map(([algorithm, create]) => {
        const scan = mode === 'reuse' ? create() : () => create()()
        const run = () => {
          scan()
          sink[0] = sample.output[sample.output.length - 1]
        }

        let count = 1

        while (batch(run, count) < BATCH_TARGET_MS && count < MAX_BATCH) {
          count *= 2
        }

        return { algorithm, count, run, samples: [] as number[] }
      })

      for (let round = 0; round < WARMUP_ROUNDS + MEASURED_ROUNDS; round++) {
        for (let j = 0; j < rows.length; j++) {
          const row = rows[(round + j) % rows.length]
          const elapsed = batch(row.run, row.count)

          if (round >= WARMUP_ROUNDS) {
            row.samples.push(elapsed / row.count)
          }
        }
      }

      for (const row of rows) {
        sample.output.fill(0xffff_ffff)
        row.run()
        const mismatch = sample.output.findIndex((value, i) => value !== expected[i])

        if (sample.output.length !== expected.length || mismatch >= 0) {
          throw new Error(
            `Incorrect ${row.algorithm} median (keys=${keyCount}, length=${length}, width=${width}, mode=${mode}, index=${mismatch})`,
          )
        }
      }

      results.push({
        keyCount,
        length,
        width,
        mode,
        ms: Object.fromEntries(rows.map((row) => [row.algorithm, median(row.samples)])),
      })
    }
  }
}

const report = JSON.stringify({ compileMs, results })
console.log(report)
const element = globalThis.document?.getElementById('results')

if (element) {
  element.textContent = report
}

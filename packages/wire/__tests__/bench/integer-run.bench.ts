import { benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'

import { readIntegerRun, writeIntegerRun } from '../../src'
import type { IntegerWidth } from '../../src'

import { failureFactories } from '../test-support'

const benchmark = benchmarkTest(test)

const COUNT = 100_000
let sink = 0

for (const width of [1, 2, 4, 8] as const satisfies readonly IntegerWidth[]) {
  const maximum = width === 8 ? Number.MAX_SAFE_INTEGER : 2 ** (8 * width) - 1
  const values = Array.from({ length: COUNT }, (_unused, index) => (index * 2_654_435_761) % (maximum + 1))
  const encoded = writeIntegerRun(values, width)

  benchmark(`integer run (width = ${width}, values = ${COUNT})`, async ({ bench }) => {
    await bench.compare(
      bench('writeIntegerRun', () => {
        sink ^= writeIntegerRun(values, width).byteLength
      }),
      bench('readIntegerRun', () => {
        sink ^= readIntegerRun(encoded, width, COUNT, failureFactories).length
      }),
    )
  })
}

void sink

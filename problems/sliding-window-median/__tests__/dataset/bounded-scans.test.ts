import { expect, it } from 'bun:test'
import fc from 'fast-check'
import { WindowWidth, sortedArrayMedians, sortWindowMedians } from 'src'
import spec from '../../fixtures/workloads.json'
import { boundedScans, boundedWindow } from '../support/bounded-scans'
import { boundedFixtures } from '../support/fixtures'
import { collect } from '../support/scans'
import { assembleMedian } from '../wasm/assemble'

const module = new WebAssembly.Module(await assembleMedian())

function check(values: number[], keyCount: number, width: number, reference = sortWindowMedians): void {
  const sample = boundedWindow(Uint32Array.from(values), keyCount, width)
  const expected = Uint32Array.from(collect(reference, values, WindowWidth.make(width)))

  expect(sample.output.length).toBe(expected.length)

  for (const [algorithm, create] of boundedScans(module, sample)) {
    const scan = create()

    for (let repeat = 0; repeat < 2; repeat++) {
      sample.output.fill(0xffff_ffff)
      scan()
      const mismatch = sample.output.findIndex((median, index) => median !== expected[index])

      expect(mismatch, `${algorithm} scan, pass ${repeat + 1}, width ${width}, first differing median`).toBe(-1)
    }
  }
}

it('matches the sorted-window oracle after expiry, across padded domains and on repeated scans', () => {
  expect.hasAssertions()
  fc.assert(
    fc.property(
      fc.constantFrom(1, 3, 4, 5, 16, 17, 257, 1000),
      fc.array(fc.nat(999), { maxLength: 90 }),
      fc.integer({ min: 1, max: 35 }),
      (keyCount, keys, width) => {
        check(
          keys.map((key) => key % keyCount),
          keyCount,
          width,
        )
      },
    ),
    { seed: spec.seed, numRuns: 150 },
  )
})

for (const { name, load, keyCount } of boundedFixtures()) {
  it(`matches all bounded benchmark outputs on ${name}`, () => {
    expect.hasAssertions()
    const values = load()

    for (const length of spec.boundedScanLengths) {
      check(values.slice(0, length), keyCount, spec.boundedScanWidth)
    }

    check(values, keyCount, spec.boundedWideWidth, sortedArrayMedians)
  })
}

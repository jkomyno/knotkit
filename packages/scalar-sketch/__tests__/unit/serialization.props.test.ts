import fc from 'fast-check'
import { describe, test } from 'bun:test'
import { uint32CountMinSketch, uint32HyperLogLog, uint32MinHash, uint32SplitBlockBloomFilter } from '../../src'
import {
  serializeScalarSketchJson,
  deserializeScalarSketch,
  deserializeScalarSketchJson,
  serializeScalarSketch,
} from '../../src/wire'
import type {
  ScalarSketch,
  Uint32CountMinSketch,
  Uint32HyperLogLog,
  Uint32MinHash,
  Uint32SplitBlockBloomFilter,
} from '../../src'

const testOptions = { numRuns: 50 } as const
const traces = fc.array(fc.integer({ min: 0, max: 0xffff_ffff }), { maxLength: 40 })

function restoreBoth(sketch: ScalarSketch): ScalarSketch[] {
  return [
    deserializeScalarSketch(serializeScalarSketch(sketch)),
    deserializeScalarSketchJson(serializeScalarSketchJson(sketch)),
  ]
}

describe('serialization properties', () => {
  test('Bloom fold/restore preserves members, exact state, and future updates', () => {
    fc.assert(
      fc.property(traces, fc.integer({ min: 0, max: 0xffff_ffff }), (values, continuation) => {
        const control = uint32SplitBlockBloomFilter({ expectedEntries: 1_000, seed: 19n })

        for (const value of values) {
          control.update(value)
        }

        const reduced = control.reduce(control.blockCount / 2)
        const restored = restoreBoth(reduced) as Uint32SplitBlockBloomFilter[]

        for (const candidate of restored) {
          if (!values.every((value) => candidate.mightContain(value))) {
            return false
          }

          candidate.update(continuation)
        }

        reduced.update(continuation)
        const expected = serializeScalarSketch(reduced)

        return restored.every(
          (candidate) =>
            serializeScalarSketch(candidate).every((byte, index) => byte === expected[index]) &&
            candidate.mightContain(continuation),
        )
      }),
      testOptions,
    )
  })

  test('HyperLogLog reduce/restore is an exact fixed point with future behavior', () => {
    fc.assert(
      fc.property(traces, fc.integer({ min: 0, max: 0xffff_ffff }), (values, continuation) => {
        const control = uint32HyperLogLog({ precision: 8, seed: 19n })

        for (const value of values) {
          control.update(value)
        }

        const reduced = control.reduce(6)
        const restored = restoreBoth(reduced) as Uint32HyperLogLog[]

        for (const candidate of restored) {
          candidate.update(continuation)
        }

        reduced.update(continuation)
        const expected = serializeScalarSketch(reduced)

        return restored.every(
          (candidate) =>
            serializeScalarSketch(candidate).every((byte, index) => byte === expected[index]) &&
            candidate.estimate() === reduced.estimate(),
        )
      }),
      testOptions,
    )
  })

  test('Count-Min reduce/restore preserves exact counters and future one-sided estimates', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({ value: fc.integer({ min: 0, max: 0xffff_ffff }), weight: fc.integer({ min: 0, max: 1_000 }) }),
          { maxLength: 40 },
        ),
        fc.integer({ min: 0, max: 0xffff_ffff }),
        (trace, continuation) => {
          const control = uint32CountMinSketch({ epsilon: 0.05, confidence: 0.99, seed: 19n })

          for (const { value, weight } of trace) {
            control.update(value, weight)
          }

          const reduced = control.reduce(16, 3)
          const restored = restoreBoth(reduced) as Uint32CountMinSketch[]

          for (const candidate of restored) {
            candidate.update(continuation, 7)
          }

          reduced.update(continuation, 7)
          const expected = serializeScalarSketch(reduced)

          return restored.every(
            (candidate) =>
              serializeScalarSketch(candidate).every((byte, index) => byte === expected[index]) &&
              candidate.estimate(continuation) >= 7,
          )
        },
      ),
      testOptions,
    )
  })

  test('MinHash prefix/restore preserves exact observation and future updates', () => {
    fc.assert(
      fc.property(traces, fc.integer({ min: 0, max: 0xffff_ffff }), (values, continuation) => {
        const control = uint32MinHash({ signatureSize: 32, seed: 19n })

        for (const value of values) {
          control.update(value)
        }

        const reduced = control.reduce(16)
        const restored = restoreBoth(reduced) as Uint32MinHash[]

        for (const candidate of restored) {
          candidate.update(continuation)
        }

        reduced.update(continuation)
        const expected = serializeScalarSketch(reduced)

        return restored.every(
          (candidate) =>
            serializeScalarSketch(candidate).every((byte, index) => byte === expected[index]) &&
            candidate.similarity(reduced) === 1,
        )
      }),
      testOptions,
    )
  })

  test('generated rejected Count-Min updates preserve canonical bytes', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.integer({ min: -0x8000_0000, max: -1 }), fc.double({ min: 0.1, max: 100, noNaN: true })),
        (invalidWeight) => {
          fc.pre(!Number.isInteger(invalidWeight))
          const sketch = uint32CountMinSketch({ epsilon: 0.2, confidence: 0.9, seed: 23n })

          sketch.update(7, 3)
          const before = serializeScalarSketch(sketch)

          try {
            sketch.update(7, invalidWeight)
            return false
          } catch {
            return serializeScalarSketch(sketch).every((byte, index) => byte === before[index])
          }
        },
      ),
      testOptions,
    )
  })

  test('generated rejected reductions preserve every family source byte', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100 }), (offset) => {
        const bloom = uint32SplitBlockBloomFilter({ expectedEntries: 100, seed: 29n })
        const hll = uint32HyperLogLog({ precision: 6, seed: 29n })
        const cms = uint32CountMinSketch({ epsilon: 0.2, confidence: 0.9, seed: 29n })
        const minhash = uint32MinHash({ signatureSize: 16, seed: 29n })

        bloom.update(1)
        hll.update(1)
        cms.update(1, 2)
        minhash.update(1)
        const cases = [
          [bloom, () => bloom.reduce(bloom.blockCount + offset)],
          [hll, () => hll.reduce(hll.precision + offset)],
          [cms, () => cms.reduce(cms.width + offset, cms.depth)],
          [minhash, () => minhash.reduce(minhash.signatureSize + offset)],
        ] as const

        return cases.every(([sketch, reject]) => {
          const before = serializeScalarSketch(sketch)

          try {
            reject()
            return false
          } catch {
            return serializeScalarSketch(sketch).every((byte, index) => byte === before[index])
          }
        })
      }),
      testOptions,
    )
  })
})

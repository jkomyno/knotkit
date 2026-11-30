import { describe, expect, it } from 'bun:test'
import { HASH_IDENTITY_VERSION, HashInvalidInputError, xxh64 } from 'knotkit/hash'
import {
  bytesHyperLogLog,
  stringSplitBlockBloomFilter,
  stringHyperLogLog,
  uint32HyperLogLog,
  uint64HyperLogLog,
} from '../../src'
import type { HyperLogLogData } from '../../src/internal/hyperloglog'
import { readInternalState } from '../../src/internal/state'
import { modelHyperLogLogDigest, modelHyperLogLogEstimate, hyperLogLogModel } from './helpers/hyperloglog-model'

function hyperLogLogData(sketch: object): HyperLogLogData {
  return readInternalState<'hyperloglog', HyperLogLogData>(sketch, 'hyperloglog').data
}

function registers(sketch: object): Uint8Array {
  return hyperLogLogData(sketch).registers
}

function snapshot(sketch: object): Uint8Array {
  return registers(sketch).slice()
}

describe('HyperLogLog', () => {
  it('uses the documented default precision, state layout, estimator, and error metadata', () => {
    const sketch = stringHyperLogLog()

    expect(sketch).toMatchObject({
      kind: 'hyperloglog',
      scalarKind: 'string',
      precision: 14,
      registerCount: 16_384,
      stateByteLength: 16_384,
      estimator: 'ertl-improved-raw',
      relativeStandardError: 1.04 / Math.sqrt(16_384),
      seed: 0n,
    })
    expect(sketch.estimate()).toBe(0)
  })

  it('rejects unsupported precision and invalid seeds through their owning errors', () => {
    for (const precision of [3, 19, 4.5, Number.NaN]) {
      expect(() => stringHyperLogLog({ precision })).toThrow(expect.objectContaining({ code: 'INVALID_PRECISION' }))
    }

    let thrown: unknown

    try {
      stringHyperLogLog({ seed: -1n })
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(HashInvalidInputError)
    expect(thrown).toMatchObject({ moduleName: 'knotkit/hash', code: 'INVALID_SEED' })
  })

  it('matches deterministic single-register transitions and estimates', () => {
    const sketch = uint32HyperLogLog({ precision: 4, seed: 17n })
    const model = hyperLogLogModel(4)
    const hash = xxh64(17n)
    const digest = new Uint32Array(2)

    for (const value of [0, 1, 2, 3, 0xffff_ffff]) {
      sketch.update(value)
      hash.uint32Into(value, digest)
      modelHyperLogLogDigest(model, digest[0], digest[1])

      expect(registers(sketch)).toEqual(Uint8Array.from(model.registers))
      expect(sketch.estimate()).toBe(modelHyperLogLogEstimate(model))
    }
  })

  it('supports all four scalar-specialized update paths', () => {
    const strings = stringHyperLogLog({ precision: 6, seed: 7n })
    const bytes = bytesHyperLogLog({ precision: 6, seed: 7n })
    const uint32 = uint32HyperLogLog({ precision: 6, seed: 7n })
    const uint64 = uint64HyperLogLog({ precision: 6, seed: 7n })

    strings.update('Knotkit')
    bytes.update(Uint8Array.of(0, 127, 255))
    uint32.update(0xffff_ffff)
    uint64.update(0xffff_ffff_ffff_ffffn)

    expect([strings.scalarKind, bytes.scalarKind, uint32.scalarKind, uint64.scalarKind]).toEqual([
      'string',
      'bytes',
      'uint32',
      'uint64',
    ])

    for (const sketch of [strings, bytes, uint32, uint64]) {
      expect(registers(sketch).filter((rank) => rank > 0)).toHaveLength(1)
      expect(sketch.estimate()).toBeGreaterThan(0)
    }
  })

  it('refreshes repeated estimates after updates and merges without changing the source', () => {
    const left = uint32HyperLogLog({ precision: 8, seed: 7n })
    const right = uint32HyperLogLog({ precision: 8, seed: 7n })
    const model = hyperLogLogModel(8)
    const hash = xxh64(7n)
    const digest = new Uint32Array(2)

    expect(left.estimate()).toBe(0)
    expect(left.estimate()).toBe(0)

    for (let value = 0; value < 128; value += 1) {
      left.update(value)
      hash.uint32Into(value, digest)
      modelHyperLogLogDigest(model, digest[0], digest[1])
      expect(left.estimate()).toBe(modelHyperLogLogEstimate(model))
      expect(left.estimate()).toBe(modelHyperLogLogEstimate(model))
    }

    const beforeMerge = left.estimate()

    for (let value = 128; value < 1024; value += 1) {
      right.update(value)
      hash.uint32Into(value, digest)
      modelHyperLogLogDigest(model, digest[0], digest[1])
    }

    const sourceEstimate = right.estimate()

    left.merge(right)
    expect(left.estimate()).toBe(modelHyperLogLogEstimate(model))
    expect(left.estimate()).toBeGreaterThan(beforeMerge)
    expect(right.estimate()).toBe(sourceEstimate)
    left.merge(left)
    expect(left.estimate()).toBe(modelHyperLogLogEstimate(model))
  })

  it('lets every public hash domain error surface unchanged and atomically', () => {
    const cases = [
      [stringHyperLogLog({ precision: 4 }), 7],
      [bytesHyperLogLog({ precision: 4 }), [1, 2, 3]],
      [uint32HyperLogLog({ precision: 4 }), -1],
      [uint64HyperLogLog({ precision: 4 }), -1n],
    ] as const

    for (const [sketch, invalid] of cases) {
      const before = snapshot(sketch)

      let thrown: unknown

      try {
        ;(sketch.update as (value: unknown) => void)(invalid)
      } catch (error) {
        thrown = error
      }

      expect(thrown).toBeInstanceOf(HashInvalidInputError)
      expect(thrown).toMatchObject({ moduleName: 'knotkit/hash' })
      expect(snapshot(sketch)).toEqual(before)
    }
  })

  it('merges by register maximum, leaves the source unchanged, and is self-merge idempotent', () => {
    const left = stringHyperLogLog({ precision: 8, seed: 11n })
    const right = stringHyperLogLog({ precision: 8, seed: 11n })
    const union = stringHyperLogLog({ precision: 8, seed: 11n })

    for (const value of ['a', 'b', 'c']) {
      left.update(value)
      union.update(value)
    }

    for (const value of ['c', 'd', 'e']) {
      right.update(value)
      union.update(value)
    }

    const rightBefore = snapshot(right)

    left.merge(right)

    expect(registers(left)).toEqual(registers(union))
    expect(snapshot(right)).toEqual(rightBefore)

    const selfBefore = snapshot(left)

    left.merge(left)
    expect(snapshot(left)).toEqual(selfBefore)
  })

  it('reduces populated state exactly and merges with an independently created target', () => {
    const source = uint32HyperLogLog({ precision: 12, seed: 13n })
    const freshTarget = uint32HyperLogLog({ precision: 8, seed: 13n })
    const values = Array.from({ length: 20_000 }, (_, index) => index)

    for (const value of values) {
      source.update(value)
      freshTarget.update(value)
    }

    const sourceBefore = snapshot(source)
    const reduced = source.reduce(8)

    expect(registers(reduced)).toEqual(registers(freshTarget))

    const independentTarget = uint32HyperLogLog({ precision: 8, seed: 13n })

    for (let value = 20_000; value < 21_000; value += 1) {
      independentTarget.update(value)
      freshTarget.update(value)
    }

    const independentBefore = snapshot(independentTarget)

    reduced.merge(independentTarget)

    expect(snapshot(source)).toEqual(sourceBefore)
    expect(snapshot(independentTarget)).toEqual(independentBefore)
    expect(reduced).not.toBe(source)
    expect(registers(reduced)).toEqual(registers(freshTarget))
    expect(reduced.relativeStandardError).toBeGreaterThan(source.relativeStandardError)
  })

  it.each([
    { suffix: '0000', suffixValue: 0b0000, sourceRank: 7, expectedRank: 11 },
    { suffix: '1000', suffixValue: 0b1000, sourceRank: 7, expectedRank: 1 },
    { suffix: '0100', suffixValue: 0b0100, sourceRank: 7, expectedRank: 2 },
    { suffix: '0010', suffixValue: 0b0010, sourceRank: 7, expectedRank: 3 },
    { suffix: '0001', suffixValue: 0b0001, sourceRank: 7, expectedRank: 4 },
    { suffix: '1111', suffixValue: 0b1111, sourceRank: 0, expectedRank: 0 },
  ])(
    'reconstructs discarded suffix $suffix and source rank $sourceRank as rank $expectedRank',
    ({ suffixValue, sourceRank, expectedRank }) => {
      const source = uint32HyperLogLog({ precision: 8 })
      const sourceIndex = (3 << 4) | suffixValue

      registers(source)[sourceIndex] = sourceRank

      const reduced = source.reduce(4)

      expect(registers(reduced)[3]).toBe(expectedRank)
      expect(registers(reduced).filter((rank) => rank > 0)).toHaveLength(expectedRank === 0 ? 0 : 1)
    },
  )

  it('returns a new exact copy at the same precision and rejects growth or invalid reductions', () => {
    const source = stringHyperLogLog({ precision: 8 })

    source.update('value')
    const before = snapshot(source)
    const copy = source.reduce(8)

    expect(copy).not.toBe(source)
    expect(registers(copy)).toEqual(before)

    for (const targetPrecision of [3, 9, 4.5]) {
      expect(() => source.reduce(targetPrecision)).toThrow(expect.objectContaining({ code: 'INVALID_REDUCTION' }))
      expect(snapshot(source)).toEqual(before)
    }
  })

  it('rejects foreign, wrong-family, scalar, precision, and seed merge mismatches atomically', () => {
    const receiver = stringHyperLogLog({ precision: 8, seed: 1n })

    receiver.update('receiver')
    const before = snapshot(receiver)
    const candidates = [
      {},
      stringSplitBlockBloomFilter({ expectedEntries: 8, seed: 1n }),
      stringHyperLogLog({ precision: 7, seed: 1n }),
      stringHyperLogLog({ precision: 8, seed: 2n }),
      bytesHyperLogLog({ precision: 8, seed: 1n }),
    ]

    expect(() => receiver.merge(candidates[0] as typeof receiver)).toThrow(
      expect.objectContaining({ code: 'FOREIGN_STRUCTURE' }),
    )
    expect(() => receiver.merge(candidates[1] as unknown as typeof receiver)).toThrow(
      expect.objectContaining({ code: 'WRONG_FAMILY' }),
    )

    for (const candidate of candidates.slice(2)) {
      const candidateBefore = snapshot(candidate)

      expect(() => receiver.merge(candidate as typeof receiver)).toThrow(
        expect.objectContaining({ code: 'INCOMPATIBLE_SKETCH' }),
      )
      expect(snapshot(candidate)).toEqual(candidateBefore)
    }

    expect(snapshot(receiver)).toEqual(before)
  })

  it('keeps the fixed digest allocation and complete hash identity in compatibility metadata', () => {
    const sketch = uint32HyperLogLog({ precision: 9, seed: 19n })
    const state = readInternalState(sketch, 'hyperloglog')

    expect(state.identity).toEqual({
      kind: 'hyperloglog',
      scalarKind: 'uint32',
      hash: { kind: 'xxh64', version: HASH_IDENTITY_VERSION, seed: 19n },
      seedSchedule: { kind: 'single', version: 1 },
      config: { precision: 9, indexBits: 'high', rankBits: 'remaining' },
    })
  })

  it.each([100, 4_096, 100_000])('admits the deterministic estimator trial at cardinality %i', (cardinality) => {
    const sketch = uint32HyperLogLog({ precision: 12 })

    for (let value = 0; value < cardinality; value += 1) {
      sketch.update(value)
    }

    const relativeError = Math.abs(sketch.estimate() - cardinality) / cardinality

    expect(relativeError).toBeLessThanOrEqual(5 * sketch.relativeStandardError)
  })
})

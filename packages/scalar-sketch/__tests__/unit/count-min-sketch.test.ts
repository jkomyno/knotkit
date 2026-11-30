import { describe, expect, it } from 'bun:test'
import { HASH_IDENTITY_VERSION, HashInvalidInputError } from 'knotkit/hash'
import {
  bytesCountMinSketch,
  bytesHyperLogLog,
  stringCountMinSketch,
  uint32CountMinSketch,
  uint64CountMinSketch,
} from '../../src'
import type { CountMinSketchData } from '../../src/internal/count-min-sketch'
import { readInternalState } from '../../src/internal/state'
import {
  countMinSketchModel,
  modelCountMinRowSeeds,
  modelEstimateUint32,
  modelReduceCountMin,
  modelUpdateUint32,
} from './helpers/count-min-sketch-model'

const UINT32_MAX = 0xffff_ffff

function countMinData(sketch: object): CountMinSketchData {
  return readInternalState<'count-min-sketch', CountMinSketchData>(sketch, 'count-min-sketch').data
}

function snapshot(sketch: object): { readonly counters: Uint32Array; readonly totalWeight: number } {
  const data = countMinData(sketch)

  return { counters: data.counters.slice(), totalWeight: data.totalWeight }
}

describe('Count-Min sketch', () => {
  it('selects effective default dimensions and reports the model bounds', () => {
    const sketch = stringCountMinSketch()

    expect(sketch).toMatchObject({
      kind: 'count-min-sketch',
      scalarKind: 'string',
      width: 4_096,
      depth: 5,
      counterBits: 32,
      stateByteLength: 81_920,
      totalWeight: 0,
      seed: 0n,
      seedSchedule: { kind: 'splitmix64', version: 1 },
    })
    expect(sketch.epsilon).toBe(Math.E / sketch.width)
    expect(sketch.confidence).toBe(1 - Math.exp(-sketch.depth))

    const depthSeven = stringCountMinSketch({ epsilon: Math.E / 64, confidence: 1 - Math.exp(-7) })

    expect(depthSeven).toMatchObject({ width: 64, depth: 7 })
  })

  it('rejects invalid sizing options, unsupported confidence, and state above the cap', () => {
    for (const epsilon of [0, 1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => stringCountMinSketch({ epsilon })).toThrow(expect.objectContaining({ code: 'INVALID_PROBABILITY' }))
    }

    for (const confidence of [0, 1, Number.NaN]) {
      expect(() => stringCountMinSketch({ confidence })).toThrow(
        expect.objectContaining({ code: 'INVALID_PROBABILITY' }),
      )
    }

    expect(() => stringCountMinSketch({ confidence: 1 - Math.exp(-33) })).toThrow(
      expect.objectContaining({ code: 'INVALID_DIMENSION' }),
    )
    expect(() => stringCountMinSketch({ epsilon: Number.MIN_VALUE })).toThrow(
      expect.objectContaining({ code: 'STATE_TOO_LARGE' }),
    )
    expect(() => stringCountMinSketch({ seed: -1n })).toThrow(HashInvalidInputError)
  })

  it('matches an independent SplitMix64 and exact-counter model', () => {
    const seed = 0x0123_4567_89ab_cdefn
    const sketch = uint32CountMinSketch({ epsilon: 0.05, confidence: 0.99, seed })
    const model = countMinSketchModel(sketch.width, sketch.depth)

    for (const [value, weight] of [
      [0, 1],
      [7, 3],
      [0xffff_ffff, 5],
      [7, 2],
    ] as const) {
      sketch.update(value, weight)
      modelUpdateUint32(model, value, weight, seed)
    }

    expect(countMinData(sketch).counters).toEqual(Uint32Array.from(model.counters))
    expect(sketch.totalWeight).toBe(model.totalWeight)

    for (const value of [0, 7, 11, 0xffff_ffff]) {
      expect(sketch.estimate(value)).toBe(modelEstimateUint32(model, value, seed))
    }
  })

  it('freezes the v1 seed-zero SplitMix64 row prefix', () => {
    expect(modelCountMinRowSeeds(0n, 5)).toEqual([
      0xf478_5939_2c5f_5b1dn,
      0x4f91_b1e8_dd6f_37b1n,
      0xc385_a4cd_d307_fa2bn,
      0xe362_3fbc_f386_e0a6n,
      0x7e61_6a3c_0da9_0223n,
    ])
  })

  it('supports all four scalar-specialized update and estimate paths', () => {
    const strings = stringCountMinSketch({ epsilon: 0.1, seed: 7n })
    const bytes = bytesCountMinSketch({ epsilon: 0.1, seed: 7n })
    const uint32 = uint32CountMinSketch({ epsilon: 0.1, seed: 7n })
    const uint64 = uint64CountMinSketch({ epsilon: 0.1, seed: 7n })

    strings.update('Knotkit', 2)
    bytes.update(Uint8Array.of(0, 127, 255), 3)
    uint32.update(0xffff_ffff, 4)
    uint64.update(0xffff_ffff_ffff_ffffn, 5)

    expect(strings.estimate('Knotkit')).toBeGreaterThanOrEqual(2)
    expect(bytes.estimate(Uint8Array.of(0, 127, 255))).toBeGreaterThanOrEqual(3)
    expect(uint32.estimate(0xffff_ffff)).toBeGreaterThanOrEqual(4)
    expect(uint64.estimate(0xffff_ffff_ffff_ffffn)).toBeGreaterThanOrEqual(5)
    expect([strings.scalarKind, bytes.scalarKind, uint32.scalarKind, uint64.scalarKind]).toEqual([
      'string',
      'bytes',
      'uint32',
      'uint64',
    ])
  })

  it('validates weights before hashing and treats zero as a hash-free no-op', () => {
    const sketch = uint32CountMinSketch({ epsilon: 0.1 })
    const before = snapshot(sketch)

    expect(() => sketch.update(-1, 0)).not.toThrow()

    for (const weight of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 0x1_0000_0000, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => sketch.update(-1, weight)).toThrow(expect.objectContaining({ code: 'INVALID_WEIGHT' }))
      expect(snapshot(sketch)).toEqual(before)
    }

    expect(snapshot(sketch)).toEqual(before)
  })

  it('accepts the maximum unsigned 32-bit weight exactly once', () => {
    const sketch = uint32CountMinSketch({ epsilon: 0.1 })

    sketch.update(7, UINT32_MAX)

    expect(sketch.totalWeight).toBe(UINT32_MAX)
    expect(sketch.estimate(7)).toBe(UINT32_MAX)
    const before = snapshot(sketch)

    expect(() => sketch.update(7)).toThrow(expect.objectContaining({ code: 'CAPACITY_EXCEEDED' }))
    expect(snapshot(sketch)).toEqual(before)
  })

  it('lets public hash-domain errors surface unchanged and atomically', () => {
    const cases = [
      [stringCountMinSketch({ epsilon: 0.1 }), 7],
      [bytesCountMinSketch({ epsilon: 0.1 }), [1, 2, 3]],
      [uint32CountMinSketch({ epsilon: 0.1 }), -1],
      [uint64CountMinSketch({ epsilon: 0.1 }), -1n],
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

  it('merges additively, preserves the source, and applies additive self-merge semantics', () => {
    const left = stringCountMinSketch({ epsilon: 0.05, confidence: 0.99, seed: 11n })
    const right = stringCountMinSketch({ epsilon: 0.05, confidence: 0.99, seed: 11n })
    const fresh = stringCountMinSketch({ epsilon: 0.05, confidence: 0.99, seed: 11n })

    for (const [value, weight] of [
      ['a', 2],
      ['b', 3],
    ] as const) {
      left.update(value, weight)
      fresh.update(value, weight)
    }

    for (const [value, weight] of [
      ['b', 5],
      ['c', 7],
    ] as const) {
      right.update(value, weight)
      fresh.update(value, weight)
    }

    const rightBefore = snapshot(right)

    left.merge(right)
    expect(snapshot(left)).toEqual(snapshot(fresh))
    expect(snapshot(right)).toEqual(rightBefore)

    const beforeSelfMerge = snapshot(left)

    left.merge(left)
    expect(left.totalWeight).toBe(beforeSelfMerge.totalWeight * 2)
    expect(countMinData(left).counters).toEqual(Uint32Array.from(beforeSelfMerge.counters, (value) => value * 2))
  })

  it('reduces divisor width and prefix depth exactly without changing the source', () => {
    const seed = 13n
    const source = uint32CountMinSketch({ epsilon: 0.05, confidence: 0.99, seed })
    const freshTarget = uint32CountMinSketch({ epsilon: 0.2, confidence: 0.9, seed })
    const model = countMinSketchModel(source.width, source.depth)

    for (let value = 0; value < 500; value += 1) {
      const weight = (value % 7) + 1

      source.update(value, weight)
      freshTarget.update(value, weight)
      modelUpdateUint32(model, value, weight, seed)
    }

    const sourceBefore = snapshot(source)
    const reduced = source.reduce(freshTarget.width, freshTarget.depth)
    const reducedModel = modelReduceCountMin(model, freshTarget.width, freshTarget.depth)

    expect(snapshot(source)).toEqual(sourceBefore)
    expect(reduced).not.toBe(source)
    expect(snapshot(reduced)).toEqual(snapshot(freshTarget))
    expect(countMinData(reduced).counters).toEqual(Uint32Array.from(reducedModel.counters))
    expect(reduced.epsilon).toBeGreaterThan(source.epsilon)
    expect(reduced.confidence).toBeLessThan(source.confidence)
    expect(Array.from(countMinData(reduced).counters).every((counter) => counter <= reduced.totalWeight)).toBe(true)

    const independentTarget = uint32CountMinSketch({ epsilon: 0.2, confidence: 0.9, seed })

    expect(() => reduced.merge(independentTarget)).not.toThrow()
  })

  it('rejects invalid reductions and compatibility mismatches atomically', () => {
    const receiver = stringCountMinSketch({ epsilon: 0.05, confidence: 0.99, seed: 1n })

    receiver.update('receiver', 3)
    const before = snapshot(receiver)
    const scheduleMismatch = stringCountMinSketch({ epsilon: 0.05, confidence: 0.99, seed: 1n })
    const scheduleMismatchState = readInternalState(scheduleMismatch, 'count-min-sketch')

    ;(scheduleMismatchState as { identity: typeof scheduleMismatchState.identity }).identity = Object.freeze({
      ...scheduleMismatchState.identity,
      seedSchedule: Object.freeze({ kind: 'single', version: 1 }),
    })

    for (const [width, depth] of [
      [12, receiver.depth],
      [receiver.width * 2, receiver.depth],
      [receiver.width, receiver.depth + 1],
      [receiver.width, 0],
    ] as const) {
      expect(() => receiver.reduce(width, depth)).toThrow(expect.objectContaining({ code: 'INVALID_REDUCTION' }))
      expect(snapshot(receiver)).toEqual(before)
    }

    const candidates = [
      {},
      bytesHyperLogLog({ precision: 4 }),
      stringCountMinSketch({ epsilon: 0.1, confidence: 0.99, seed: 1n }),
      stringCountMinSketch({ epsilon: 0.05, confidence: 0.9, seed: 1n }),
      stringCountMinSketch({ epsilon: 0.05, confidence: 0.99, seed: 2n }),
      bytesCountMinSketch({ epsilon: 0.05, confidence: 0.99, seed: 1n }),
      scheduleMismatch,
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

  it('rejects total, destination-counter, merge, and self-merge overflow atomically', () => {
    const updateTotal = uint32CountMinSketch({ epsilon: 0.1 })

    countMinData(updateTotal).totalWeight = UINT32_MAX
    const updateTotalBefore = snapshot(updateTotal)

    expect(() => updateTotal.update(1)).toThrow(expect.objectContaining({ code: 'CAPACITY_EXCEEDED' }))
    expect(snapshot(updateTotal)).toEqual(updateTotalBefore)

    const updateCounter = uint32CountMinSketch({ epsilon: 0.1 })

    countMinData(updateCounter).counters.fill(UINT32_MAX)
    const updateCounterBefore = snapshot(updateCounter)

    expect(() => updateCounter.update(1)).toThrow(expect.objectContaining({ code: 'COUNTER_OVERFLOW' }))
    expect(snapshot(updateCounter)).toEqual(updateCounterBefore)

    const mergeReceiver = uint32CountMinSketch({ epsilon: 0.1 })
    const mergeSource = uint32CountMinSketch({ epsilon: 0.1 })

    mergeSource.update(1)
    countMinData(mergeReceiver).totalWeight = UINT32_MAX
    const mergeReceiverBefore = snapshot(mergeReceiver)
    const mergeSourceBefore = snapshot(mergeSource)

    expect(() => mergeReceiver.merge(mergeSource)).toThrow(expect.objectContaining({ code: 'CAPACITY_EXCEEDED' }))
    expect(snapshot(mergeReceiver)).toEqual(mergeReceiverBefore)
    expect(snapshot(mergeSource)).toEqual(mergeSourceBefore)

    const mergeCounter = uint32CountMinSketch({ epsilon: 0.1 })

    countMinData(mergeCounter).counters.fill(UINT32_MAX)
    const mergeCounterBefore = snapshot(mergeCounter)

    expect(() => mergeCounter.merge(mergeSource)).toThrow(expect.objectContaining({ code: 'COUNTER_OVERFLOW' }))
    expect(snapshot(mergeCounter)).toEqual(mergeCounterBefore)
    expect(snapshot(mergeSource)).toEqual(mergeSourceBefore)

    const self = uint32CountMinSketch({ epsilon: 0.1 })

    self.update(1)
    countMinData(self).totalWeight = Math.floor(UINT32_MAX / 2) + 1
    const selfBefore = snapshot(self)

    expect(() => self.merge(self)).toThrow(expect.objectContaining({ code: 'CAPACITY_EXCEEDED' }))
    expect(snapshot(self)).toEqual(selfBefore)
  })

  it('keeps the complete base hash and schedule identity in compatibility metadata', () => {
    const sketch = uint32CountMinSketch({ epsilon: 0.05, confidence: 0.99, seed: 19n })
    const state = readInternalState(sketch, 'count-min-sketch')

    expect(state.identity).toEqual({
      kind: 'count-min-sketch',
      scalarKind: 'uint32',
      hash: { kind: 'xxh64', version: HASH_IDENTITY_VERSION, seed: 19n },
      seedSchedule: { kind: 'splitmix64', version: 1 },
      config: { width: 64, depth: 5, counterBits: 32 },
    })
  })

  it.each(['skewed', 'uniform'] as const)('admits the fixed %s overestimate trial', (distribution) => {
    const sketch = uint32CountMinSketch({ epsilon: 0.01, confidence: 0.999 })
    const exact = new Map<number, number>()

    for (let index = 0; index < 20_000; index += 1) {
      const value = distribution === 'skewed' ? (index % 10 === 0 ? index % 1_000 : index % 8) : index % 1_000

      sketch.update(value)
      exact.set(value, (exact.get(value) ?? 0) + 1)
    }

    let observedMaximum = 0

    for (const [value, frequency] of exact) {
      const overestimate = sketch.estimate(value) - frequency

      expect(overestimate).toBeGreaterThanOrEqual(0)
      observedMaximum = Math.max(observedMaximum, overestimate)
    }

    expect(observedMaximum).toBeLessThanOrEqual(Math.ceil(sketch.epsilon * sketch.totalWeight))
  })
})

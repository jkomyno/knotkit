import { describe, expect, it } from 'bun:test'
import { HASH_IDENTITY_VERSION, HashInvalidInputError } from 'knotkit/hash'
import {
  bytesSplitBlockBloomFilter,
  stringSplitBlockBloomFilter,
  uint32SplitBlockBloomFilter,
  uint64SplitBlockBloomFilter,
} from '../../src'
import type { SplitBlockBloomFilterData } from '../../src/internal/split-block-bloom-filter'
import { readInternalState } from '../../src/internal/state'
import { modelFalsePositiveProbability } from './helpers/split-block-bloom-filter-model'

const UINT64_MAX = 0xffff_ffff_ffff_ffffn

function bloomData(filter: object): SplitBlockBloomFilterData {
  return readInternalState<'split-block-bloom-filter', SplitBlockBloomFilterData>(filter, 'split-block-bloom-filter')
    .data
}

function snapshot(filter: object): { readonly words: Uint32Array; readonly updateAttempts: bigint } {
  const data = bloomData(filter)

  return { words: data.words.slice(), updateAttempts: data.updateAttempts }
}

describe('split-block Bloom filter', () => {
  it('selects the smallest power-of-two state that satisfies the default model', () => {
    const filter = stringSplitBlockBloomFilter({ expectedEntries: 500 })

    expect(filter).toMatchObject({
      kind: 'split-block-bloom-filter',
      scalarKind: 'string',
      blockCount: 32,
      stateByteLength: 1_024,
      updateCount: 0n,
      estimatedFalsePositiveProbability: 0,
      seed: 0n,
    })
  })

  it('rejects invalid sizing options and state above the package cap', () => {
    for (const expectedEntries of [0, -1, 1.5, Number.POSITIVE_INFINITY]) {
      expect(() => stringSplitBlockBloomFilter({ expectedEntries })).toThrow(
        expect.objectContaining({ code: 'INVALID_DIMENSION' }),
      )
    }

    for (const targetFalsePositiveProbability of [0, 1, Number.NaN]) {
      expect(() => stringSplitBlockBloomFilter({ expectedEntries: 8, targetFalsePositiveProbability })).toThrow(
        expect.objectContaining({ code: 'INVALID_PROBABILITY' }),
      )
    }

    expect(() => stringSplitBlockBloomFilter({ expectedEntries: Number.MAX_SAFE_INTEGER })).toThrow(
      expect.objectContaining({ code: 'STATE_TOO_LARGE' }),
    )
    expect(() => stringSplitBlockBloomFilter({ expectedEntries: 8, seed: -1n })).toThrow(HashInvalidInputError)
  })

  it('matches the official Apache Parquet seed-zero algorithm-state vector', () => {
    const filter = stringSplitBlockBloomFilter({ expectedEntries: 500 })
    const expected = new Uint32Array(32 * 8)

    expected.set(
      [0x0010_0000, 0x0000_0200, 0x0000_0400, 0x0000_0080, 0x0000_0200, 0x8000_0000, 0x1000_0000, 0x0800_0000],
      4 * 8,
    )
    expected.set(
      [0x0080_0000, 0x1000_0000, 0x0000_0001, 0x1000_0000, 0x0000_0020, 0x0020_0000, 0x4000_0000, 0x0008_0000],
      5 * 8,
    )
    expected.set(
      [0x0000_0004, 0x0040_0000, 0x0040_0000, 0x0008_0000, 0x0400_0000, 0x0000_2000, 0x0000_0010, 0x0000_0002],
      7 * 8,
    )
    expected.set(
      [0x0020_0000, 0x0000_0800, 0x0000_0100, 0x2000_0000, 0x0080_0000, 0x0800_0000, 0x0000_0100, 0x0000_1000],
      10 * 8,
    )

    for (const value of ['hello', 'parquet', 'bloom', 'filter']) {
      filter.update(value)
    }

    // Source: apache/parquet-testing data/bloom_filter.xxhash.bin. This is only
    // the 1,024-byte algorithm state after its 16-byte Thrift header; it makes
    // no scalar-sketch envelope claim.
    expect(bloomData(filter).words).toEqual(expected)
  })

  it('supports all four scalar-specialized update and query paths', () => {
    const strings = stringSplitBlockBloomFilter({ expectedEntries: 8, seed: 7n })
    const bytes = bytesSplitBlockBloomFilter({ expectedEntries: 8, seed: 7n })
    const uint32 = uint32SplitBlockBloomFilter({ expectedEntries: 8, seed: 7n })
    const uint64 = uint64SplitBlockBloomFilter({ expectedEntries: 8, seed: 7n })

    strings.update('Knotkit')
    bytes.update(Uint8Array.of(0, 127, 255))
    uint32.update(0xffff_ffff)
    uint64.update(0xffff_ffff_ffff_ffffn)

    expect(strings.mightContain('Knotkit')).toBe(true)
    expect(bytes.mightContain(Uint8Array.of(0, 127, 255))).toBe(true)
    expect(uint32.mightContain(0xffff_ffff)).toBe(true)
    expect(uint64.mightContain(0xffff_ffff_ffff_ffffn)).toBe(true)
    expect([strings.scalarKind, bytes.scalarKind, uint32.scalarKind, uint64.scalarKind]).toEqual([
      'string',
      'bytes',
      'uint32',
      'uint64',
    ])
  })

  it('lets unsigned-domain hash errors surface without changing state', () => {
    const uint32 = uint32SplitBlockBloomFilter({ expectedEntries: 8 })
    const uint64 = uint64SplitBlockBloomFilter({ expectedEntries: 8 })
    const uint32Before = snapshot(uint32)
    const uint64Before = snapshot(uint64)

    for (const value of [-1, 1.5, 0x1_0000_0000]) {
      expect(() => uint32.update(value)).toThrow(HashInvalidInputError)
    }

    for (const value of [-1n, 0x1_0000_0000_0000_0000n]) {
      expect(() => uint64.update(value)).toThrow(HashInvalidInputError)
    }

    expect(snapshot(uint32)).toEqual(uint32Before)
    expect(snapshot(uint64)).toEqual(uint64Before)
  })

  it('merges a compatible union, leaves the source unchanged, and is self-merge idempotent', () => {
    const left = stringSplitBlockBloomFilter({ expectedEntries: 500, seed: 11n })
    const right = stringSplitBlockBloomFilter({ expectedEntries: 500, seed: 11n })
    const fresh = stringSplitBlockBloomFilter({ expectedEntries: 500, seed: 11n })

    for (const value of ['a', 'b', 'c']) {
      left.update(value)
      fresh.update(value)
    }

    for (const value of ['c', 'd', 'e']) {
      right.update(value)
      fresh.update(value)
    }

    const rightBefore = snapshot(right)

    left.merge(right)

    expect(snapshot(left)).toEqual(snapshot(fresh))
    expect(snapshot(right)).toEqual(rightBefore)

    for (const value of ['a', 'b', 'c', 'd', 'e']) {
      expect(left.mightContain(value)).toBe(true)
    }

    const selfBefore = snapshot(left)

    left.merge(left)
    expect(snapshot(left)).toEqual(selfBefore)
  })

  it('folds repeatedly into a new compatible effective identity without changing the source', () => {
    const source = stringSplitBlockBloomFilter({ expectedEntries: 1_000, seed: 13n })
    const values = Array.from({ length: 200 }, (_, index) => `value-${index}`)

    for (const value of values) {
      source.update(value)
    }

    const before = snapshot(source)
    const sameSizeCopy = source.reduce(source.blockCount)
    const half = source.reduce(source.blockCount / 2)
    const quarter = half.reduce(half.blockCount / 2)

    expect(snapshot(source)).toEqual(before)
    expect(sameSizeCopy).not.toBe(source)
    expect(snapshot(sameSizeCopy)).toEqual(before)
    expect(half.blockCount).toBe(source.blockCount / 2)
    expect(quarter.blockCount).toBe(source.blockCount / 4)
    expect(quarter.estimatedFalsePositiveProbability).toBeCloseTo(
      modelFalsePositiveProbability(quarter.updateCount, quarter.blockCount),
      13,
    )

    for (const value of values) {
      expect(quarter.mightContain(value)).toBe(true)
    }

    const freshTarget = stringSplitBlockBloomFilter({ expectedEntries: 250, seed: 13n })

    expect(freshTarget.blockCount).toBe(quarter.blockCount)
    expect(() => quarter.merge(freshTarget)).not.toThrow()
  })

  it('rejects unsound reductions and incompatible merges atomically', () => {
    const receiver = stringSplitBlockBloomFilter({ expectedEntries: 500, seed: 1n })
    const wrongSeed = stringSplitBlockBloomFilter({ expectedEntries: 500, seed: 2n })
    const wrongSize = stringSplitBlockBloomFilter({ expectedEntries: 1_000, seed: 1n })
    const wrongScalar = bytesSplitBlockBloomFilter({ expectedEntries: 500, seed: 1n })

    receiver.update('receiver')
    wrongSeed.update('wrong-seed')
    wrongSize.update('wrong-size')

    const receiverBefore = snapshot(receiver)
    const wrongSeedBefore = snapshot(wrongSeed)
    const wrongSizeBefore = snapshot(wrongSize)
    const wrongScalarBefore = snapshot(wrongScalar)

    expect(() => receiver.reduce(3)).toThrow(expect.objectContaining({ code: 'INVALID_REDUCTION' }))
    expect(() => receiver.reduce(receiver.blockCount * 2)).toThrow(
      expect.objectContaining({ code: 'INVALID_REDUCTION' }),
    )
    expect(() => receiver.merge(wrongSeed)).toThrow(expect.objectContaining({ code: 'INCOMPATIBLE_SKETCH' }))
    expect(() => receiver.merge(wrongSize)).toThrow(expect.objectContaining({ code: 'INCOMPATIBLE_SKETCH' }))
    expect(() => receiver.merge(wrongScalar as unknown as typeof receiver)).toThrow(
      expect.objectContaining({ code: 'INCOMPATIBLE_SKETCH' }),
    )

    expect(snapshot(receiver)).toEqual(receiverBefore)
    expect(snapshot(wrongSeed)).toEqual(wrongSeedBefore)
    expect(snapshot(wrongSize)).toEqual(wrongSizeBefore)
    expect(snapshot(wrongScalar)).toEqual(wrongScalarBefore)
  })

  it('rejects update-count overflow before changing either operand', () => {
    const receiver = stringSplitBlockBloomFilter({ expectedEntries: 8 })
    const source = stringSplitBlockBloomFilter({ expectedEntries: 8 })

    bloomData(receiver).updateAttempts = UINT64_MAX
    const updateBefore = snapshot(receiver)

    expect(() => receiver.update('overflow')).toThrow(expect.objectContaining({ code: 'CAPACITY_EXCEEDED' }))
    expect(snapshot(receiver)).toEqual(updateBefore)

    bloomData(receiver).updateAttempts = UINT64_MAX - 1n
    bloomData(source).updateAttempts = 2n
    const receiverBefore = snapshot(receiver)
    const sourceBefore = snapshot(source)

    expect(() => receiver.merge(source)).toThrow(expect.objectContaining({ code: 'CAPACITY_EXCEEDED' }))
    expect(snapshot(receiver)).toEqual(receiverBefore)
    expect(snapshot(source)).toEqual(sourceBefore)
  })

  it('keeps the complete hash identity in compatibility checks', () => {
    const filter = uint32SplitBlockBloomFilter({ expectedEntries: 8, seed: 19n })
    const state = readInternalState(filter, 'split-block-bloom-filter')

    expect(state.identity).toEqual({
      kind: 'split-block-bloom-filter',
      scalarKind: 'uint32',
      hash: { kind: 'xxh64', version: HASH_IDENTITY_VERSION, seed: 19n },
      seedSchedule: { kind: 'single', version: 1 },
      config: { blockCount: filter.blockCount },
    })
  })

  it('admits a fixed seed-zero false-positive trial before and after folding', () => {
    const filter = uint32SplitBlockBloomFilter({ expectedEntries: 1_000 })

    for (let value = 0; value < 1_000; value += 1) {
      filter.update(value)
    }

    const folded = filter.reduce(filter.blockCount / 2)
    const trials = 50_000

    for (const candidate of [filter, folded]) {
      let positives = 0

      for (let offset = 0; offset < trials; offset += 1) {
        positives += candidate.mightContain(0x8000_0000 + offset) ? 1 : 0
      }

      const reported = candidate.estimatedFalsePositiveProbability
      const samplingAllowance = 8 * Math.sqrt((reported * (1 - reported)) / trials) + 8 / trials

      expect(positives / trials).toBeLessThanOrEqual(reported + samplingAllowance)
    }
  })
})

import fc from 'fast-check'
import { describe, test } from 'bun:test'
import { xxh64 } from 'knotkit/hash'
import {
  bytesSplitBlockBloomFilter,
  stringSplitBlockBloomFilter,
  uint32SplitBlockBloomFilter,
  uint64SplitBlockBloomFilter,
} from '../../src'
import type { SplitBlockBloomFilterData } from '../../src/internal/split-block-bloom-filter'
import { readInternalState } from '../../src/internal/state'
import {
  modelBlockCount,
  modelFold,
  modelUpdateDigest,
  modelWords,
  splitBlockBloomFilterModel,
} from './helpers/split-block-bloom-filter-model'

interface TestFilter<Value> {
  readonly blockCount: number
  readonly updateCount: bigint
  update(value: Value): void
  mightContain(value: Value): boolean
  merge(other: TestFilter<Value>): void
  reduce(targetBlockCount: number): TestFilter<Value>
}

function words(filter: object): Uint32Array {
  return readInternalState<'split-block-bloom-filter', SplitBlockBloomFilterData>(filter, 'split-block-bloom-filter')
    .data.words
}

function agreesWithModel<Value>(
  values: readonly Value[],
  create: () => TestFilter<Value>,
  hashInto: (value: Value, output: Uint32Array) => void,
): boolean {
  const filter = create()
  const model = splitBlockBloomFilterModel(filter.blockCount)
  const digest = new Uint32Array(2)

  for (const value of values) {
    filter.update(value)
    hashInto(value, digest)
    modelUpdateDigest(model, digest[0], digest[1])
  }

  const expectedWords = modelWords(model)

  return (
    filter.updateCount === BigInt(values.length) && words(filter).every((word, index) => word === expectedWords[index])
  )
}

const seed = 0x0123_4567_89ab_cdefn
const create = (): TestFilter<string> => stringSplitBlockBloomFilter({ expectedEntries: 500, seed })
const hash = xxh64(seed)
const testOptions = { numRuns: 80 } as const

describe('split-block Bloom filter properties', () => {
  test('the string factory matches the independent block model', () => {
    fc.assert(
      fc.property(fc.array(fc.string({ maxLength: 32 }), { maxLength: 40 }), (values) =>
        agreesWithModel(
          values,
          () => stringSplitBlockBloomFilter({ expectedEntries: 200, seed }),
          hash.stringInto.bind(hash),
        ),
      ),
      testOptions,
    )
  })

  test('the bytes factory matches the independent block model', () => {
    fc.assert(
      fc.property(fc.array(fc.uint8Array({ maxLength: 32 }), { maxLength: 40 }), (values) =>
        agreesWithModel(
          values,
          () => bytesSplitBlockBloomFilter({ expectedEntries: 200, seed }),
          hash.bytesInto.bind(hash),
        ),
      ),
      testOptions,
    )
  })

  test('the uint32 factory matches the independent block model', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 0xffff_ffff }), { maxLength: 40 }), (values) =>
        agreesWithModel(
          values,
          () => uint32SplitBlockBloomFilter({ expectedEntries: 200, seed }),
          hash.uint32Into.bind(hash),
        ),
      ),
      testOptions,
    )
  })

  test('the uint64 factory matches the independent block model', () => {
    fc.assert(
      fc.property(fc.array(fc.bigInt({ min: 0n, max: 0xffff_ffff_ffff_ffffn }), { maxLength: 40 }), (values) =>
        agreesWithModel(
          values,
          () => uint64SplitBlockBloomFilter({ expectedEntries: 200, seed }),
          hash.uint64Into.bind(hash),
        ),
      ),
      testOptions,
    )
  })

  const initialBlockCount = modelBlockCount(1_000)
  const maxTargetExponent = Math.log2(initialBlockCount)

  test('preserves every inserted member and the replay state across generated folds', () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ maxLength: 24 }), { maxLength: 80 }),
        fc.integer({ min: 0, max: maxTargetExponent }),
        (values, targetExponent) => {
          const source = stringSplitBlockBloomFilter({ expectedEntries: 1_000, seed })
          const digest = new Uint32Array(2)
          const replay = splitBlockBloomFilterModel(2 ** targetExponent)

          for (const value of values) {
            source.update(value)
            hash.stringInto(value, digest)
            modelUpdateDigest(replay, digest[0], digest[1])
          }

          const sourceBefore = words(source).slice()
          const direct = source.reduce(2 ** targetExponent)

          let repeated: TestFilter<string> = source

          while (repeated.blockCount > 2 ** targetExponent) {
            repeated = repeated.reduce(repeated.blockCount / 2)
          }

          const expectedWords = modelWords(replay)

          return (
            words(source).every((word, index) => word === sourceBefore[index]) &&
            words(direct).every((word, index) => word === expectedWords[index]) &&
            words(repeated).every((word, index) => word === expectedWords[index]) &&
            values.every((value) => direct.mightContain(value) && repeated.mightContain(value))
          )
        },
      ),
      testOptions,
    )
  })

  test('folds each model block group by word-wise union', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 0xffff_ffff }), { maxLength: 50 }),
        fc.integer({ min: 0, max: maxTargetExponent }),
        (values, targetExponent) => {
          const source = uint32SplitBlockBloomFilter({ expectedEntries: 1_000, seed })
          const model = splitBlockBloomFilterModel(source.blockCount)
          const digest = new Uint32Array(2)

          for (const value of values) {
            source.update(value)
            hash.uint32Into(value, digest)
            modelUpdateDigest(model, digest[0], digest[1])
          }

          const targetBlockCount = 2 ** targetExponent
          const folded = source.reduce(targetBlockCount)
          const foldedModel = modelFold(model, targetBlockCount)
          const expectedWords = modelWords(foldedModel)

          return words(folded).every((word, index) => word === expectedWords[index])
        },
      ),
      testOptions,
    )
  })

  test('generated compatible merges equal fresh construction from the combined trace', () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ maxLength: 24 }), { maxLength: 40 }),
        fc.array(fc.string({ maxLength: 24 }), { maxLength: 40 }),
        (leftValues, rightValues) => {
          const left = create()
          const right = create()
          const fresh = create()

          for (const value of leftValues) {
            left.update(value)
            fresh.update(value)
          }

          for (const value of rightValues) {
            right.update(value)
            fresh.update(value)
          }

          const rightBefore = words(right).slice()

          left.merge(right)

          return (
            left.updateCount === BigInt(leftValues.length + rightValues.length) &&
            words(left).every((word, index) => word === words(fresh)[index]) &&
            words(right).every((word, index) => word === rightBefore[index])
          )
        },
      ),
      testOptions,
    )
  })
})

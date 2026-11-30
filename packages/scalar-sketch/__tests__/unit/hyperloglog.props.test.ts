import fc from 'fast-check'
import { describe, test } from 'bun:test'
import { xxh64 } from 'knotkit/hash'
import { bytesHyperLogLog, stringHyperLogLog, uint32HyperLogLog, uint64HyperLogLog } from '../../src'
import type { HyperLogLogData } from '../../src/internal/hyperloglog'
import { readInternalState } from '../../src/internal/state'
import {
  hyperLogLogModel,
  modelHyperLogLogDigest,
  modelMergeHyperLogLog,
  modelReduceHyperLogLog,
} from './helpers/hyperloglog-model'

interface TestHyperLogLog<Value> {
  readonly precision: number
  update(value: Value): void
  merge(other: TestHyperLogLog<Value>): void
  reduce(targetPrecision: number): TestHyperLogLog<Value>
}

function registers(sketch: object): Uint8Array {
  return readInternalState<'hyperloglog', HyperLogLogData>(sketch, 'hyperloglog').data.registers
}

function agreesWithDigestReplay<Value>(
  values: readonly Value[],
  create: () => TestHyperLogLog<Value>,
  hashInto: (value: Value, output: Uint32Array) => void,
): boolean {
  const sketch = create()
  const model = hyperLogLogModel(sketch.precision)
  const digest = new Uint32Array(2)

  for (const value of values) {
    sketch.update(value)
    hashInto(value, digest)
    modelHyperLogLogDigest(model, digest[0], digest[1])
  }

  return registers(sketch).every((rank, index) => rank === model.registers[index])
}

const seed = 0x0123_4567_89ab_cdefn
const hash = xxh64(seed)
const testOptions = { numRuns: 80 } as const

describe('HyperLogLog properties', () => {
  test('the string factory matches independent digest replay', () => {
    fc.assert(
      fc.property(fc.array(fc.string({ maxLength: 32 }), { maxLength: 80 }), (values) =>
        agreesWithDigestReplay(values, () => stringHyperLogLog({ precision: 8, seed }), hash.stringInto.bind(hash)),
      ),
      testOptions,
    )
  })

  test('the bytes factory matches independent digest replay', () => {
    fc.assert(
      fc.property(fc.array(fc.uint8Array({ maxLength: 32 }), { maxLength: 80 }), (values) =>
        agreesWithDigestReplay(values, () => bytesHyperLogLog({ precision: 8, seed }), hash.bytesInto.bind(hash)),
      ),
      testOptions,
    )
  })

  test('the uint32 factory matches independent digest replay', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 0xffff_ffff }), { maxLength: 80 }), (values) =>
        agreesWithDigestReplay(values, () => uint32HyperLogLog({ precision: 8, seed }), hash.uint32Into.bind(hash)),
      ),
      testOptions,
    )
  })

  test('the uint64 factory matches independent digest replay', () => {
    fc.assert(
      fc.property(fc.array(fc.bigInt({ min: 0n, max: 0xffff_ffff_ffff_ffffn }), { maxLength: 80 }), (values) =>
        agreesWithDigestReplay(values, () => uint64HyperLogLog({ precision: 8, seed }), hash.uint64Into.bind(hash)),
      ),
      testOptions,
    )
  })

  test('exact precision reduction equals both register reduction and fresh target replay', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 0xffff_ffff }), { maxLength: 200 }),
        fc.integer({ min: 4, max: 10 }),
        (values, targetPrecision) => {
          const source = uint32HyperLogLog({ precision: 10, seed })
          const fresh = uint32HyperLogLog({ precision: targetPrecision, seed })
          const sourceModel = hyperLogLogModel(10)
          const digest = new Uint32Array(2)

          for (const value of values) {
            source.update(value)
            fresh.update(value)
            hash.uint32Into(value, digest)
            modelHyperLogLogDigest(sourceModel, digest[0], digest[1])
          }

          const sourceBefore = registers(source).slice()
          const reduced = source.reduce(targetPrecision)
          const reducedModel = modelReduceHyperLogLog(sourceModel, targetPrecision)

          return (
            registers(source).every((rank, index) => rank === sourceBefore[index]) &&
            registers(reduced).every((rank, index) => rank === reducedModel.registers[index]) &&
            registers(reduced).every((rank, index) => rank === registers(fresh)[index])
          )
        },
      ),
      testOptions,
    )
  })

  test('generated compatible merges equal model maximum and fresh union replay', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 0xffff_ffff }), { maxLength: 100 }),
        fc.array(fc.integer({ min: 0, max: 0xffff_ffff }), { maxLength: 100 }),
        (leftValues, rightValues) => {
          const left = uint32HyperLogLog({ precision: 8, seed })
          const right = uint32HyperLogLog({ precision: 8, seed })
          const fresh = uint32HyperLogLog({ precision: 8, seed })
          const leftModel = hyperLogLogModel(8)
          const rightModel = hyperLogLogModel(8)
          const digest = new Uint32Array(2)

          for (const value of leftValues) {
            left.update(value)
            fresh.update(value)
            hash.uint32Into(value, digest)
            modelHyperLogLogDigest(leftModel, digest[0], digest[1])
          }

          for (const value of rightValues) {
            right.update(value)
            fresh.update(value)
            hash.uint32Into(value, digest)
            modelHyperLogLogDigest(rightModel, digest[0], digest[1])
          }

          const rightBefore = registers(right).slice()

          modelMergeHyperLogLog(leftModel, rightModel)
          left.merge(right)

          return (
            registers(left).every((rank, index) => rank === leftModel.registers[index]) &&
            registers(left).every((rank, index) => rank === registers(fresh)[index]) &&
            registers(right).every((rank, index) => rank === rightBefore[index])
          )
        },
      ),
      testOptions,
    )
  })

  const operationArbitrary = fc.array(
    fc.oneof(
      fc.record({ kind: fc.constant('update' as const), values: fc.array(fc.nat(10_000), { maxLength: 20 }) }),
      fc.record({ kind: fc.constant('merge' as const), values: fc.array(fc.nat(10_000), { maxLength: 20 }) }),
      fc.record({ kind: fc.constant('reduce' as const), precision: fc.integer({ min: 4, max: 8 }) }),
    ),
    { maxLength: 30 },
  )

  test('generated update, merge, and reduction sequences preserve the register model', () => {
    fc.assert(
      fc.property(operationArbitrary, (operations) => {
        let sketch: TestHyperLogLog<number> = uint32HyperLogLog({ precision: 8, seed })
        let model = hyperLogLogModel(8)
        const digest = new Uint32Array(2)

        for (const operation of operations) {
          if (operation.kind === 'reduce') {
            if (operation.precision <= sketch.precision) {
              sketch = sketch.reduce(operation.precision)
              model = modelReduceHyperLogLog(model, operation.precision)
            }

            continue
          }

          if (operation.kind === 'update') {
            for (const value of operation.values) {
              sketch.update(value)
              hash.uint32Into(value, digest)
              modelHyperLogLogDigest(model, digest[0], digest[1])
            }

            continue
          }

          const source = uint32HyperLogLog({ precision: sketch.precision, seed })
          const sourceModel = hyperLogLogModel(sketch.precision)

          for (const value of operation.values) {
            source.update(value)
            hash.uint32Into(value, digest)
            modelHyperLogLogDigest(sourceModel, digest[0], digest[1])
          }

          sketch.merge(source)
          modelMergeHyperLogLog(model, sourceModel)
        }

        return registers(sketch).every((rank, index) => rank === model.registers[index])
      }),
      { numRuns: 60 },
    )
  })
})

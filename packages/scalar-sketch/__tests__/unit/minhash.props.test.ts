import fc from 'fast-check'
import { describe, test } from 'bun:test'
import { type Uint32MinHash, uint32MinHash } from '../../src'
import type { MinHashData } from '../../src/internal/minhash'
import { readInternalState } from '../../src/internal/state'
import {
  minHashModel,
  modelMergeMinHash,
  modelMinHashSimilarity,
  modelReduceMinHash,
  modelUpdateUint32,
} from './helpers/minhash-model'

const seed = 0x0123_4567_89ab_cdefn
const testOptions = { numRuns: 80 } as const

function data(sketch: object): MinHashData {
  return readInternalState<'minhash', MinHashData>(sketch, 'minhash').data
}

function matchesModel(sketch: Uint32MinHash, model: ReturnType<typeof minHashModel>): boolean {
  const words = sketch.snapshot()

  return (
    data(sketch).observed === model.observed &&
    words.length === model.signatureWords.length &&
    words.every((word, index) => word === model.signatureWords[index])
  )
}

const values = fc.array(fc.integer({ min: 0, max: 1_000 }), { maxLength: 80 })
const action = fc.oneof(
  fc.record({ kind: fc.constant('update' as const), value: fc.integer({ min: 0, max: 1_000 }) }),
  fc.record({
    kind: fc.constant('merge' as const),
    values: fc.array(fc.integer({ min: 0, max: 1_000 }), { maxLength: 12 }),
  }),
  fc.record({ kind: fc.constant('reduce' as const) }),
)

describe('MinHash properties', () => {
  test('generated update, merge, and reduction sequences match the independent model', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 60 }), (actions) => {
        let sketch = uint32MinHash({ signatureSize: 64, seed })
        let model = minHashModel(64)

        for (const current of actions) {
          switch (current.kind) {
            case 'update':
              sketch.update(current.value)
              modelUpdateUint32(model, current.value, seed)
              break
            case 'merge': {
              const source = uint32MinHash({ signatureSize: sketch.signatureSize, seed })
              const sourceModel = minHashModel(model.signatureSize)

              for (const value of current.values) {
                source.update(value)
                modelUpdateUint32(sourceModel, value, seed)
              }

              sketch.merge(source)
              modelMergeMinHash(model, sourceModel)
              break
            }
            case 'reduce':
              if (sketch.signatureSize > 16) {
                sketch = sketch.reduce(sketch.signatureSize / 2)
                model = modelReduceMinHash(model, model.signatureSize / 2)
              }

              break
          }

          if (!matchesModel(sketch, model)) {
            return false
          }
        }

        return true
      }),
      testOptions,
    )
  })

  test('prefix reduction exactly equals fresh target construction', () => {
    fc.assert(
      fc.property(values, (trace) => {
        const source = uint32MinHash({ signatureSize: 128, seed })
        const fresh = uint32MinHash({ signatureSize: 32, seed })

        for (const value of trace) {
          source.update(value)
          fresh.update(value)
        }

        const sourceBefore = data(source).signatureWords.slice()
        const reduced = source.reduce(32)

        return (
          data(source).signatureWords.every((word, index) => word === sourceBefore[index]) &&
          data(reduced).signatureWords.every((word, index) => word === data(fresh).signatureWords[index]) &&
          data(reduced).observed === data(fresh).observed
        )
      }),
      testOptions,
    )
  })

  test('componentwise-min union and reduction commute and preserve model similarity', () => {
    fc.assert(
      fc.property(values, values, (leftTrace, rightTrace) => {
        const left = uint32MinHash({ signatureSize: 64, seed })
        const right = uint32MinHash({ signatureSize: 64, seed })
        const leftModel = minHashModel(64)
        const rightModel = minHashModel(64)

        for (const value of leftTrace) {
          left.update(value)
          modelUpdateUint32(leftModel, value, seed)
        }

        for (const value of rightTrace) {
          right.update(value)
          modelUpdateUint32(rightModel, value, seed)
        }

        const directSimilarity = left.similarity(right)
        const mergeThenReduce = left.reduce(64)

        mergeThenReduce.merge(right)
        const mergedModel = modelReduceMinHash(leftModel, 64)

        modelMergeMinHash(mergedModel, rightModel)
        const reducedUnion = mergeThenReduce.reduce(16)
        const reduceThenMerge = left.reduce(16)

        reduceThenMerge.merge(right.reduce(16))

        return (
          directSimilarity === modelMinHashSimilarity(leftModel, rightModel) &&
          matchesModel(mergeThenReduce, mergedModel) &&
          data(reducedUnion).signatureWords.every(
            (word, index) => word === data(reduceThenMerge).signatureWords[index],
          ) &&
          data(reducedUnion).observed === data(reduceThenMerge).observed
        )
      }),
      testOptions,
    )
  })
})

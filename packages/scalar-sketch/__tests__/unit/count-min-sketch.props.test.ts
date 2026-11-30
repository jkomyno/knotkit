import fc from 'fast-check'
import { describe, test } from 'bun:test'
import { uint32CountMinSketch } from '../../src'
import type { CountMinSketchData } from '../../src/internal/count-min-sketch'
import { readInternalState } from '../../src/internal/state'
import {
  countMinSketchModel,
  modelEstimateUint32,
  modelMergeCountMin,
  modelReduceCountMin,
  modelUpdateUint32,
} from './helpers/count-min-sketch-model'

const seed = 0x0123_4567_89ab_cdefn
const testOptions = { numRuns: 80 } as const

function data(sketch: object): CountMinSketchData {
  return readInternalState<'count-min-sketch', CountMinSketchData>(sketch, 'count-min-sketch').data
}

const weightedTrace = fc.array(
  fc.record({ value: fc.integer({ min: 0, max: 100 }), weight: fc.integer({ min: 0, max: 1_000 }) }),
  { maxLength: 120 },
)

describe('Count-Min sketch properties', () => {
  test('generated weighted traces match the counter model and never underestimate before or after reduction', () => {
    fc.assert(
      fc.property(weightedTrace, (trace) => {
        const source = uint32CountMinSketch({ epsilon: 0.05, confidence: 0.99, seed })
        const model = countMinSketchModel(source.width, source.depth)
        const exact = new Map<number, number>()

        for (const { value, weight } of trace) {
          source.update(value, weight)
          modelUpdateUint32(model, value, weight, seed)
          exact.set(value, (exact.get(value) ?? 0) + weight)
        }

        const reduced = source.reduce(16, 3)
        const reducedModel = modelReduceCountMin(model, 16, 3)

        return (
          data(source).counters.every((counter, index) => counter === model.counters[index]) &&
          data(reduced).counters.every((counter, index) => counter === reducedModel.counters[index]) &&
          [...exact].every(
            ([value, frequency]) =>
              source.estimate(value) === modelEstimateUint32(model, value, seed) &&
              reduced.estimate(value) === modelEstimateUint32(reducedModel, value, seed) &&
              source.estimate(value) >= frequency &&
              reduced.estimate(value) >= frequency,
          )
        )
      }),
      testOptions,
    )
  })

  test('valid reduction exactly equals direct target construction', () => {
    fc.assert(
      fc.property(weightedTrace, (trace) => {
        const source = uint32CountMinSketch({ epsilon: 0.05, confidence: 0.99, seed })
        const fresh = uint32CountMinSketch({ epsilon: 0.2, confidence: 0.9, seed })

        for (const { value, weight } of trace) {
          source.update(value, weight)
          fresh.update(value, weight)
        }

        const sourceBefore = data(source).counters.slice()
        const reduced = source.reduce(fresh.width, fresh.depth)

        return (
          data(source).counters.every((counter, index) => counter === sourceBefore[index]) &&
          data(reduced).counters.every((counter, index) => counter === data(fresh).counters[index]) &&
          reduced.totalWeight === fresh.totalWeight
        )
      }),
      testOptions,
    )
  })

  test('compatible merge equals the independent model and fresh combined construction', () => {
    fc.assert(
      fc.property(weightedTrace, weightedTrace, (leftTrace, rightTrace) => {
        const left = uint32CountMinSketch({ epsilon: 0.05, confidence: 0.99, seed })
        const right = uint32CountMinSketch({ epsilon: 0.05, confidence: 0.99, seed })
        const fresh = uint32CountMinSketch({ epsilon: 0.05, confidence: 0.99, seed })
        const leftModel = countMinSketchModel(left.width, left.depth)
        const rightModel = countMinSketchModel(right.width, right.depth)

        for (const { value, weight } of leftTrace) {
          left.update(value, weight)
          fresh.update(value, weight)
          modelUpdateUint32(leftModel, value, weight, seed)
        }

        for (const { value, weight } of rightTrace) {
          right.update(value, weight)
          fresh.update(value, weight)
          modelUpdateUint32(rightModel, value, weight, seed)
        }

        const rightBefore = data(right).counters.slice()

        modelMergeCountMin(leftModel, rightModel)
        left.merge(right)

        return (
          data(left).counters.every((counter, index) => counter === leftModel.counters[index]) &&
          data(left).counters.every((counter, index) => counter === data(fresh).counters[index]) &&
          data(right).counters.every((counter, index) => counter === rightBefore[index])
        )
      }),
      testOptions,
    )
  })
})

import fc from 'fast-check'
import { describe, expect, it, test } from 'bun:test'
import { SamplingInvalidInputError, sampleIndices } from '../../src'
import { splitmix32 } from 'knotkit/prng'
import { sourceFromDraws } from './helpers/scripted-source'

function samplesMatch(seed: number, populationSize: number, sampleSize: number): boolean {
  const left = sampleIndices(splitmix32(seed), populationSize, sampleSize)
  const right = sampleIndices(splitmix32(seed), populationSize, sampleSize)

  return left.length === right.length && left.every((value, index) => value === right[index])
}

function combinations(populationSize: number, sampleSize: number): string[] {
  const result: string[] = []

  function visit(start: number, selected: number[]): void {
    if (selected.length === sampleSize) {
      result.push(selected.join(','))
      return
    }

    for (let index = start; index < populationSize; index += 1) {
      visit(index + 1, [...selected, index])
    }
  }

  visit(0, [])
  return result
}

describe('sampleIndices', () => {
  test('returns a canonical subset of the requested size', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.integer({ min: 0, max: 128 }).chain((populationSize) =>
          fc.record({
            populationSize: fc.constant(populationSize),
            sampleSize: fc.integer({ min: 0, max: populationSize }),
          }),
        ),
        (seed, { populationSize, sampleSize }) => {
          const result = sampleIndices(splitmix32(seed), populationSize, sampleSize)

          return (
            result.length === sampleSize &&
            new Set(result).size === sampleSize &&
            result.every((value) => Number.isInteger(value) && value >= 0 && value < populationSize) &&
            result.every((value, index) => index === 0 || (result[index - 1] ?? value) < value)
          )
        },
      ),
    )
  })

  test('replays a seeded sample', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.integer({ min: 0, max: 128 }).chain((populationSize) =>
          fc.record({
            populationSize: fc.constant(populationSize),
            sampleSize: fc.integer({ min: 0, max: populationSize }),
          }),
        ),
        (seed, { populationSize, sampleSize }) => samplesMatch(seed, populationSize, sampleSize),
      ),
    )
  })

  it('returns the empty and full-domain edges canonically', () => {
    expect(sampleIndices(() => 0, 0, 0)).toEqual([])
    expect(sampleIndices(() => 0, 5, 0)).toEqual([])
    expect(sampleIndices(() => 0, 5, 5)).toEqual([0, 1, 2, 3, 4])
  })

  it('matches the exact uniform subset counts for a small domain', () => {
    const observed = new Map<string, number>()

    for (let first = 0; first < 3; first += 1) {
      for (let second = 0; second < 4; second += 1) {
        const sample = sampleIndices(sourceFromDraws([first, second]), 4, 2).join(',')

        observed.set(sample, (observed.get(sample) ?? 0) + 1)
      }
    }

    expect([...observed.keys()].toSorted()).toEqual(combinations(4, 2).toSorted())
    expect([...observed.values()]).toEqual(combinations(4, 2).map(() => 2))
  })

  it.each([
    [-1, 0, 'INVALID_POPULATION_SIZE'],
    [1.5, 0, 'INVALID_POPULATION_SIZE'],
    [0x1_0000_0001, 0, 'INVALID_POPULATION_SIZE'],
    [2, -1, 'INVALID_SAMPLE_SIZE'],
    [2, 3, 'INVALID_SAMPLE_SIZE'],
    [2, 1.5, 'INVALID_SAMPLE_SIZE'],
  ])('rejects population %s and sample size %s before drawing', (populationSize, sampleSize, code) => {
    let calls = 0

    expect(() => sampleIndices(() => (calls += 1), populationSize, sampleSize)).toThrowError(
      expect.objectContaining({ moduleName: 'knotkit/sampling', _tag: 'InvalidInputError', code }),
    )
    expect(calls).toBe(0)
  })

  it('exports its concrete invalid-input error', () => {
    expect(() => sampleIndices(() => 0, -1, 0)).toThrow(SamplingInvalidInputError)
  })
})

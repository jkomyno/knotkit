import fc from 'fast-check'
import { describe, expect, it, test } from 'bun:test'
import { exponentialRankLogWeights, exponentialRankWeights, rankSelection, tournamentSelection } from '../../src'
import type { Objective } from '../../src'
import { splitmix32 } from 'knotkit/prng'
import { sourceFromDraws } from './helpers/scripted-source'

interface TournamentCase {
  readonly scores: number[]
  readonly selectionSize: number
  readonly tournamentSize: number
}

const tournamentCaseArb = fc
  .array(fc.integer({ min: -10_000, max: 10_000 }), { minLength: 1, maxLength: 32 })
  .chain((scores) =>
    fc.record({
      scores: fc.constant(scores),
      selectionSize: fc.integer({ min: 0, max: 32 }),
      tournamentSize: fc.integer({ min: 1, max: scores.length }),
    }),
  )

function tournamentInvariant(seed: number, input: TournamentCase): boolean {
  const original = [...input.scores]
  const left = tournamentSelection(
    splitmix32(seed),
    input.scores,
    input.selectionSize,
    input.tournamentSize,
    'minimize',
  )
  const right = tournamentSelection(
    splitmix32(seed),
    input.scores,
    input.selectionSize,
    input.tournamentSize,
    'minimize',
  )

  return (
    left.length === input.selectionSize &&
    left.every((index) => index >= 0 && index < input.scores.length) &&
    left.every((index, position) => index === right[position]) &&
    input.scores.every((score, index) => score === original[index])
  )
}

describe('tournamentSelection', () => {
  it('selects scripted tournaments for both objectives', () => {
    const scores = [10, 5, 5, 8]
    const draws = [0, 3, 1, 2]

    expect(tournamentSelection(sourceFromDraws(draws), scores, 2, 2, 'minimize')).toEqual([3, 1])
    expect(tournamentSelection(sourceFromDraws(draws), scores, 2, 2, 'maximize')).toEqual([0, 1])
  })

  it('keeps the first source index when every tournament score ties', () => {
    expect(tournamentSelection(() => 0, [4, 4, 4], 2, 3, 'minimize')).toEqual([0, 0])
  })

  test('preserves length, index bounds, replay, and score-array immutability', () => {
    fc.assert(fc.property(fc.integer(), tournamentCaseArb, tournamentInvariant))
  })

  it.each([
    { scores: [], selectionSize: 1, tournamentSize: 1, code: 'EMPTY_POPULATION' },
    { scores: [0, Number.NaN], selectionSize: 1, tournamentSize: 1, code: 'INVALID_SCORE' },
    { scores: [0], selectionSize: -1, tournamentSize: 1, code: 'INVALID_SELECTION_SIZE' },
    { scores: [0], selectionSize: 1, tournamentSize: 0, code: 'INVALID_TOURNAMENT_SIZE' },
    { scores: [0], selectionSize: 1, tournamentSize: 2, code: 'INVALID_TOURNAMENT_SIZE' },
  ])('rejects invalid inputs before drawing: $code', ({ scores, selectionSize, tournamentSize, code }) => {
    let calls = 0
    expect(() =>
      tournamentSelection(() => (calls += 1), scores, selectionSize, tournamentSize, 'minimize'),
    ).toThrowError(expect.objectContaining({ moduleName: 'knotkit/evolution', _tag: 'InvalidInputError', code }))
    expect(calls).toBe(0)
  })
})

describe('exponentialRankWeights', () => {
  it('aligns competition ranks to original indices for both objectives', () => {
    const scores = [30, 10, 20, 20]

    expect(exponentialRankWeights(scores, 'minimize')).toEqual([Math.exp(-3), 1, Math.exp(-1), Math.exp(-1)])
    expect(exponentialRankWeights(scores, 'maximize')).toEqual([1, Math.exp(-3), Math.exp(-1), Math.exp(-1)])
    expect(scores).toEqual([30, 10, 20, 20])
  })

  it('returns a finite unit weight for a one-candidate population', () => {
    expect(exponentialRankWeights([42], 'minimize')).toEqual([1])
  })

  it('matches Math.exp(-rank), including numeric underflow', () => {
    const weights = exponentialRankWeights(
      Array.from({ length: 800 }, (_, index) => index),
      'minimize',
    )

    expect(weights.every((weight, rank) => weight === Math.exp(-rank))).toBe(true)
    expect(weights.at(-1)).toBe(0)
  })
})

describe('exponentialRankLogWeights', () => {
  it('aligns competition ranks to original indices for both objectives', () => {
    const scores = [30, 10, 20, 20]

    expect(exponentialRankLogWeights(scores, 'minimize')).toEqual([-3, 0, -1, -1])
    expect(exponentialRankLogWeights(scores, 'maximize')).toEqual([0, -3, -1, -1])
    expect(scores).toEqual([30, 10, 20, 20])
  })

  it('reports the best rank as positive zero for both objectives and a lone candidate', () => {
    expect(Object.is(exponentialRankLogWeights([30, 10, 20, 20], 'minimize')[1], 0)).toBe(true)
    expect(Object.is(exponentialRankLogWeights([30, 10, 20, 20], 'maximize')[0], 0)).toBe(true)
    expect(Object.is(exponentialRankLogWeights([42], 'minimize')[0], 0)).toBe(true)
  })

  it('returns a zero log-weight for a one-candidate population', () => {
    expect(exponentialRankLogWeights([42], 'minimize')).toEqual([0])
  })

  it('stays finite where the weight form underflows', () => {
    const logWeights = exponentialRankLogWeights(
      Array.from({ length: 800 }, (_unused, index) => index),
      'minimize',
    )

    expect(logWeights.every((logWeight) => Number.isFinite(logWeight))).toBe(true)
    expect(logWeights.at(-1)).toBe(-799)
  })

  test('exponentiates to the matching rank weight without mutating the scores', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -10_000, max: 10_000 }), { minLength: 1, maxLength: 64 }),
        fc.constantFrom('minimize', 'maximize'),
        (scores, objective) => {
          const original = [...scores]
          const logWeights = exponentialRankLogWeights(scores, objective)
          const weights = exponentialRankWeights(scores, objective)

          return (
            logWeights.length === scores.length &&
            logWeights.every((logWeight, index) => Math.exp(logWeight) === weights[index]) &&
            scores.every((score, index) => score === original[index])
          )
        },
      ),
    )
  })

  it.each([
    { scores: [], objective: 'minimize', code: 'EMPTY_POPULATION' },
    { scores: [0, Number.NaN], objective: 'minimize', code: 'INVALID_SCORE' },
    { scores: [0], objective: 'sideways', code: 'INVALID_OBJECTIVE' },
  ])('rejects the same inputs as the weight form: $code', ({ scores, objective, code }) => {
    const expected = expect.objectContaining({ moduleName: 'knotkit/evolution', _tag: 'InvalidInputError', code })
    const unsupported = objective as unknown as Objective

    expect(() => exponentialRankLogWeights(scores, unsupported)).toThrowError(expected)
    expect(() => exponentialRankWeights(scores, unsupported)).toThrowError(expected)
  })
})

describe('rankSelection', () => {
  it('uses weighted choice repeatedly with replacement', () => {
    const selected = rankSelection(sourceFromDraws([0xffff_ffff, 0xffff_ffff, 0xffff_ffff]), [2, 1], 3, 'minimize')

    expect(selected).toEqual([1, 1, 1])
  })

  it('allows a zero-length selection without drawing', () => {
    let calls = 0
    expect(rankSelection(() => (calls += 1), [3, 1, 2], 0, 'minimize')).toEqual([])
    expect(calls).toBe(0)
  })

  it.each([
    { scores: [], selectionSize: 1, code: 'EMPTY_POPULATION' },
    { scores: [Number.POSITIVE_INFINITY], selectionSize: 1, code: 'INVALID_SCORE' },
    { scores: [0], selectionSize: 1.5, code: 'INVALID_SELECTION_SIZE' },
  ])('rejects invalid inputs before drawing: $code', ({ scores, selectionSize, code }) => {
    let calls = 0
    expect(() => rankSelection(() => (calls += 1), scores, selectionSize, 'maximize')).toThrowError(
      expect.objectContaining({ moduleName: 'knotkit/evolution', _tag: 'InvalidInputError', code }),
    )
    expect(calls).toBe(0)
  })
})

import { fc, test } from '@fast-check/vitest'
import { exponentialRankWeights, rankSelection, tournamentSelection } from 'src'
import { splitmix32 } from '@knotkit/prng'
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

  test.prop([fc.integer(), tournamentCaseArb])(
    'preserves length, index bounds, replay, and score-array immutability',
    tournamentInvariant,
  )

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
    ).toThrowError(expect.objectContaining({ packageName: '@knotkit/evolution', _tag: 'InvalidInputError', code }))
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
      expect.objectContaining({ packageName: '@knotkit/evolution', _tag: 'InvalidInputError', code }),
    )
    expect(calls).toBe(0)
  })
})

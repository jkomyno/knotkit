import { splitmix32 } from 'knotkit/prng'
import { captureError, scriptedRandomSource } from 'knotkit/testing'
import fc from 'fast-check'
import { describe, expect, it, vi } from 'bun:test'
import {
  type ProbabilityRows,
  SpeculativeDecodingInvalidInputError,
  type SpeculativeDecodingInvalidInputErrorCode,
  sampleSpeculative,
  sampleTarget,
} from 'src'

const vocabulary = [10, 20, 30]
const first = [1, 0, 0]
const second = [0, 1, 0]
const third = [0, 0, 1]
const bonusRows: ProbabilityRows = (prefix) => (prefix.length < 2 ? first : second)

function rowsFromWeights(weights: readonly (readonly number[])[]): ProbabilityRows {
  return (prefix) => {
    const hash = prefix.reduce((sum, token) => sum * 3 + token, 0)
    const row = weights[hash % weights.length]
    const total = row.reduce((sum, weight) => sum + weight, 0)

    return row.map((weight) => weight / total)
  }
}

function assertInputError(probe: () => unknown, code: SpeculativeDecodingInvalidInputErrorCode): void {
  const error = captureError(probe)

  expect(error).toBeInstanceOf(SpeculativeDecodingInvalidInputError)
  expect(error).toMatchObject({ code })
}

describe('sampleTarget', () => {
  it('uses token IDs in the given order and returns a continuation after the prompt', () => {
    const random = scriptedRandomSource([0, 0, 0, 0])
    const prefixes: (readonly number[])[] = []
    const tokens = sampleTarget({
      vocabulary: [30, 10, 20],
      prefix: [10],
      continuationLimit: 2,
      random: random.source,
      target: (prefix) => {
        prefixes.push(prefix)
        return prefix.length === 1 ? first : third
      },
    })

    expect(tokens).toEqual([30, 20])
    expect(prefixes).toEqual([[10], [10, 30]])
    expect(random.drawsConsumed()).toBe(4)
  })

  it.each([{ vocabulary: [] }, { vocabulary: [10, 10, 30] }, { vocabulary: [10, 20, -1] }, { prefix: [99] }])(
    'rejects unknown or invalid token IDs ($vocabulary, $prefix)',
    (override) => {
      assertInputError(
        () => sampleTarget({ vocabulary, continuationLimit: 1, random: () => 0, target: () => first, ...override }),
        'INVALID_TOKEN_ID',
      )
    },
  )

  it.each([
    { row: [0.5, 0.5] },
    { row: [0, 0, 0] },
    { row: [0.5, 0.5, 0.5] },
    { row: [1, -0.5, 0.5] },
    { row: [NaN, 0, 1] },
    { row: [0, Infinity, 1] },
    { row: Array<number>(3) },
  ])('rejects malformed rows ($row)', ({ row }) => {
    assertInputError(
      () => sampleTarget({ vocabulary, continuationLimit: 1, random: () => 0, target: () => row }),
      'INVALID_PROBABILITY_ROW',
    )
  })

  it.each([NaN, Infinity, -0.25, 1])('rejects invalid source draws (%s)', (value) => {
    const random = scriptedRandomSource([0])

    assertInputError(
      () =>
        sampleTarget({
          vocabulary,
          continuationLimit: 1,
          random: () => (random.drawsConsumed() === 0 ? random.source() : value),
          target: () => first,
        }),
      'INVALID_SOURCE_VALUE',
    )
  })
})

describe('sampleSpeculative', () => {
  it('rejects zero target mass even on draw zero and discards the draft suffix before the next round', () => {
    const random = scriptedRandomSource(Array<number>(13).fill(0))
    const targetPrefixes: (readonly number[])[] = []
    const draftPrefixes: (readonly number[])[] = []
    const result = sampleSpeculative({
      vocabulary,
      continuationLimit: 3,
      draftLength: 2,
      random: random.source,
      target: (prefix) => {
        targetPrefixes.push(prefix)
        return prefix.length === 0 ? third : prefix.length === 1 ? second : first
      },
      draft: (prefix) => {
        draftPrefixes.push(prefix)
        return prefix.length === 1 ? second : first
      },
    })

    expect(result).toEqual({
      tokens: [30, 20, 10],
      rounds: [
        { proposedTokens: [10, 20], acceptedCount: 0, targetToken: 30 },
        { proposedTokens: [20, 10], acceptedCount: 2 },
      ],
    })
    expect(targetPrefixes).toEqual([[], [30], [30, 20]])
    expect(draftPrefixes).toEqual([[], [10], [30], [30, 20]])
    expect(random.drawsConsumed()).toBe(13)
  })

  it('keeps accepted proposals and rejects when the next acceptance draw equals its threshold', () => {
    const random = scriptedRandomSource([0, 0, 0x4000_0000, 0, 0x4000_0000, 0x8000_0000, 0, 0])
    const result = sampleSpeculative({
      vocabulary,
      continuationLimit: 2,
      draftLength: 2,
      random: random.source,
      target: (prefix) => (prefix.length === 0 ? [0.5, 0.5, 0] : [0, 0.375, 0.625]),
      draft: (prefix) => (prefix.length === 0 ? first : [0, 0.75, 0.25]),
    })

    expect(result).toEqual({
      tokens: [10, 30],
      rounds: [{ proposedTokens: [10, 20], acceptedCount: 1, targetToken: 30 }],
    })
    expect(random.drawsConsumed()).toBe(8)
  })

  it('accepts every proposal when the draft and target rows agree and fills the remaining slot with a bonus', () => {
    const random = scriptedRandomSource([0, 0, 0, 0, 0xffff_ffff, 0xffff_ffff, 0, 0])
    const result = sampleSpeculative({
      vocabulary,
      continuationLimit: 3,
      draftLength: 2,
      random: random.source,
      target: bonusRows,
      draft: bonusRows,
    })

    expect(result).toEqual({
      tokens: [10, 10, 20],
      rounds: [{ proposedTokens: [10, 10], acceptedCount: 2, targetToken: 20 }],
    })
    expect(random.drawsConsumed()).toBe(8)
  })

  it('clips proposals to the remaining budget and consumes no bonus draw when they fill it', () => {
    const random = scriptedRandomSource([0, 0, 0])

    expect(
      sampleSpeculative({
        vocabulary,
        continuationLimit: 1,
        draftLength: 4,
        random: random.source,
        target: () => first,
        draft: () => first,
      }),
    ).toEqual({ tokens: [10], rounds: [{ proposedTokens: [10], acceptedCount: 1 }] })
    expect(random.drawsConsumed()).toBe(3)
  })

  it('rejects an invalid target row at verification before the acceptance draw', () => {
    const random = scriptedRandomSource([0, 0])

    assertInputError(
      () =>
        sampleSpeculative({
          vocabulary,
          continuationLimit: 1,
          draftLength: 1,
          random: random.source,
          target: () => [0.5, 0.5],
          draft: () => first,
        }),
      'INVALID_PROBABILITY_ROW',
    )
    expect(random.drawsConsumed()).toBe(2)
  })

  it('rejects a reached correction with zero positive residual mass', () => {
    const proposals = scriptedRandomSource([0, 0])

    assertInputError(
      () =>
        sampleSpeculative({
          vocabulary,
          continuationLimit: 1,
          draftLength: 1,
          random: () => (proposals.drawsConsumed() < 2 ? proposals.source() : 1 - 2 ** -45),
          target: () => [1 - 2 ** -44, 0, 0],
          draft: () => first,
        }),
      'INVALID_RESIDUAL',
    )
  })

  it('uses no rows or draws for a zero continuation limit', () => {
    const random = scriptedRandomSource([])
    const rows = vi.fn<ProbabilityRows>(() => first)

    expect(
      sampleSpeculative({
        vocabulary,
        continuationLimit: 0,
        draftLength: 2,
        random: random.source,
        target: rows,
        draft: rows,
      }),
    ).toEqual({ tokens: [], rounds: [] })
    expect(rows).not.toHaveBeenCalled()
    expect(random.drawsConsumed()).toBe(0)
  })

  it.each([
    { continuationLimit: -1, draftLength: 2 },
    { continuationLimit: 1.5, draftLength: 2 },
    { continuationLimit: 2, draftLength: 0 },
    { continuationLimit: 2, draftLength: Infinity },
  ])('rejects invalid continuation or draft lengths ($continuationLimit, $draftLength)', (lengths) => {
    assertInputError(
      () => sampleSpeculative({ vocabulary, random: () => 0, target: () => first, draft: () => first, ...lengths }),
      'INVALID_OPTIONS',
    )
  })

  it('rejects an invalid draft row before drawing a proposal', () => {
    const random = scriptedRandomSource([])

    assertInputError(
      () =>
        sampleSpeculative({
          vocabulary,
          continuationLimit: 1,
          draftLength: 1,
          random: random.source,
          target: () => first,
          draft: () => [1, 1, 1],
        }),
      'INVALID_PROBABILITY_ROW',
    )
    expect(random.drawsConsumed()).toBe(0)
  })

  it('validates the acceptance draw after the two proposal draws', () => {
    const random = scriptedRandomSource([0, 0, 0x1_0000_0000])

    assertInputError(
      () =>
        sampleSpeculative({
          vocabulary,
          continuationLimit: 1,
          draftLength: 1,
          random: random.source,
          target: () => first,
          draft: () => first,
        }),
      'INVALID_SOURCE_VALUE',
    )
    expect(random.drawsConsumed()).toBe(3)
  })

  it('emits the exact budget and stays within target support at every committed prefix', () => {
    const mass = fc.integer({ min: 0, max: 8 })
    const rows = fc.array(
      fc.tuple(mass, mass, mass).filter((weights) => weights.some((weight) => weight > 0)),
      {
        minLength: 4,
        maxLength: 4,
      },
    )

    fc.assert(
      fc.property(
        rows,
        rows,
        fc.integer({ min: 0, max: 8 }),
        fc.integer({ min: 1, max: 5 }),
        fc.integer(),
        (targetRows, draftRows, continuationLimit, draftLength, seed) => {
          const target = rowsFromWeights(targetRows)
          const result = sampleSpeculative({
            vocabulary,
            continuationLimit,
            draftLength,
            random: splitmix32(seed),
            target,
            draft: rowsFromWeights(draftRows),
          })

          expect(result.tokens).toHaveLength(continuationLimit)
          expect(
            result.tokens.every((token, index) => target(result.tokens.slice(0, index))[vocabulary.indexOf(token)] > 0),
          ).toBe(true)
        },
      ),
      { seed: 20261119, numRuns: 200 },
    )
  })
})

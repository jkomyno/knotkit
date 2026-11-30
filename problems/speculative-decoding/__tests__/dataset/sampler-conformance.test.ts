import { scriptedRandomSource } from 'knotkit/testing'
import { sampleSpeculative } from 'src/sampler'
import { describe, expect, it } from 'bun:test'
import { loadFixtures, sequenceKey } from '../support/fixtures'
import { exactRoundTransitions } from '../support/rational-oracle'

const [fixture] = loadFixtures()
const model = fixture.load()

const paths = [
  {
    name: 'a first rejection onto a token with zero draft mass followed by a later rejection',
    draftLength: 2,
    drawsByRound: [
      [0x2000_0000, 0, 0x4000_0000, 0, 0xc000_0000, 0x7000_0000, 0],
      [0x1000_0000, 0, 0x8000_0000, 0, 0xc000_0000, 0xc000_0000, 0x2000_0000, 0],
    ],
    rounds: [
      { proposedTokens: [0, 1], acceptedCount: 0, targetToken: 2 },
      { proposedTokens: [0, 1], acceptedCount: 1, targetToken: 0 },
    ],
    roundProbabilities: [
      { numerator: 7n, denominator: 16n },
      { numerator: 1n, denominator: 32n },
    ],
    tokens: [2, 0, 0],
  },
  {
    name: 'a fully accepted draft plus bonus',
    draftLength: 2,
    drawsByRound: [[0xf000_0000, 0, 0x2000_0000, 0, 0xc000_0000, 0xc000_0000, 0xe000_0000, 0]],
    rounds: [{ proposedTokens: [1, 1], acceptedCount: 2, targetToken: 2 }],
    roundProbabilities: [{ numerator: 1n, denominator: 128n }],
    tokens: [1, 1, 2],
  },
  {
    name: 'a fully accepted draft that exhausts the budget',
    draftLength: 3,
    drawsByRound: [[0xf000_0000, 0, 0x2000_0000, 0, 0xe000_0000, 0, 0xc000_0000, 0xc000_0000, 0x4000_0000]],
    rounds: [{ proposedTokens: [1, 1, 2], acceptedCount: 3 }],
    roundProbabilities: [{ numerator: 1n, denominator: 128n }],
    tokens: [1, 1, 2],
  },
] as const

describe('sampleSpeculative', () => {
  it.each(paths)('replays $name', ({ draftLength, drawsByRound, roundProbabilities, rounds, tokens }) => {
    const draws = drawsByRound.flat()
    const scripted = scriptedRandomSource(draws)
    const actual = sampleSpeculative({
      vocabulary: model.vocabulary,
      continuationLimit: model.continuationLimit,
      target: model.target,
      draft: model.draft,
      draftLength,
      random: scripted.source,
    })

    expect(actual).toEqual({ tokens, rounds })
    expect(scripted.drawsConsumed()).toBe(draws.length)

    let prefix: readonly number[] = []

    for (const [index, round] of rounds.entries()) {
      const transitions = exactRoundTransitions(model, prefix, draftLength, 'residual')
      const matches = [...transitions].filter(
        (transition) =>
          transition.acceptedCount === round.acceptedCount &&
          transition.targetToken === ('targetToken' in round ? round.targetToken : undefined) &&
          sequenceKey(transition.proposedTokens) === sequenceKey(round.proposedTokens),
      )

      expect(matches).toHaveLength(1)
      expect(matches[0].probability).toEqual(roundProbabilities[index])
      prefix = [...prefix, ...matches[0].committedTokens]
    }

    expect(prefix).toEqual(tokens)
  })
})

import { splitmix32 } from 'knotkit/prng'
import type { Demo } from '../../scripts/demos/types'
import { sampleSpeculative } from './src'

const target = [0.5, 0.25, 0.25]
const continuationLimit = 2048
const biasedDraft = [0.75, 0.125, 0.125]

function acceptanceRate(verifier: readonly number[], draft: readonly number[]): number {
  return verifier.reduce((total, probability, index) => total + Math.min(probability, draft[index]), 0)
}

function decode(draft: readonly number[], draftLength: number) {
  const sample = sampleSpeculative({
    vocabulary: [10, 20, 30],
    continuationLimit,
    draftLength,
    target: () => target,
    draft: () => draft,
    random: splitmix32(1729),
  })
  const proposed = sample.rounds.reduce((total, round) => total + round.proposedTokens.length, 0)
  const accepted = sample.rounds.reduce((total, round) => total + round.acceptedCount, 0)

  return { acceptance: (100 * accepted) / proposed, rounds: sample.rounds.length }
}

export const demo: Demo = {
  title: 'Speculative decoding',
  context:
    'A draft model guesses several next tokens for the target language model. The first rejection discards the remaining guesses.',
  build: () => {
    const draftLengths = [1, 2, 4, 8, 16]
    const drafts = [
      { label: 'Draft matches target', results: draftLengths.map((length) => decode(target, length)) },
      {
        label: 'Draft overpredicts one token',
        results: draftLengths.map((length) => decode(biasedDraft, length)),
      },
    ]
    const xTicks = draftLengths.map((value) => ({ value, label: String(value) }))
    const matched = drafts[0].results[draftLengths.length - 1]
    const shifted = drafts[1].results[draftLengths.length - 1]
    const perCheck = (rounds: number): number => continuationLimit / rounds
    const alpha = acceptanceRate(target, biasedDraft)
    const longest = draftLengths[draftLengths.length - 1]
    const curve = Array.from({ length: 61 }, (_, index) => longest ** (index / 60))
    // Expected tokens per round with k guesses accepted independently with probability α (Leviathan et al. 2023).
    const expected = (guesses: number): number => (1 - alpha ** (guesses + 1)) / (1 - alpha)

    return {
      summary: [
        `With up to 16 guesses per batch, a matching draft needs ${matched.rounds} rounds for 2,048 output tokens.`,
        `A biased draft needs ${shifted.rounds} rounds and keeps only ${shifted.acceptance.toFixed(1)}% of its guesses.`,
        'CPU simulation with three possible tokens and seed 1729. Each round represents one verification batch.',
      ],
      figures: [
        {
          id: 'draft-acceptance',
          plots: [
            {
              title: `A matching draft reaches ${perCheck(matched.rounds).toFixed(1)} tokens per check; a biased one stalls at ${perCheck(shifted.rounds).toFixed(1)}`,
              xLabel: 'Maximum guesses per round (k)',
              yLabel: `Output tokens per target check (${continuationLimit.toLocaleString('en-US')} / rounds)`,
              xScale: 'log',
              xTicks,
              yTicks: [4, 8, 12, 16].map((value) => ({ value, label: String(value) })),
              references: [
                { axis: 'y', value: 1 / (1 - alpha), label: `ceiling 1/(1 − ${alpha}) = ${1 / (1 - alpha)}` },
              ],
              series: [
                { label: 'Ideal, k + 1', x: curve, y: curve.map((guesses) => guesses + 1), colorIndex: 5 },
                {
                  label: 'Matching draft',
                  kind: 'scatter',
                  x: draftLengths,
                  y: drafts[0].results.map(({ rounds }) => perCheck(rounds)),
                  colorIndex: 0,
                },
                {
                  label: `Expected at acceptance ${alpha}`,
                  x: curve,
                  y: curve.map(expected),
                  colorIndex: 5,
                },
                {
                  label: 'Biased draft',
                  kind: 'scatter',
                  x: draftLengths,
                  y: drafts[1].results.map(({ rounds }) => perCheck(rounds)),
                  colorIndex: 1,
                },
              ],
            },
          ],
        },
      ],
    }
  },
}

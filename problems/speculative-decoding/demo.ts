import { splitmix32 } from 'knotkit/prng'
import type { Demo } from '../../scripts/demos/types'
import { sampleSpeculative } from './src'

const target = [0.5, 0.25, 0.25]
const continuationLimit = 2048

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
        results: draftLengths.map((length) => decode([0.75, 0.125, 0.125], length)),
      },
    ]
    const xTicks = draftLengths.map((value) => ({ value, label: String(value) }))
    const matched = drafts[0].results[draftLengths.length - 1]
    const shifted = drafts[1].results[draftLengths.length - 1]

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
              title: 'How many guesses survive?',
              xLabel: 'Maximum guesses per round',
              yLabel: 'Draft tokens kept (%)',
              xTicks,
              yLimits: [0, 106],
              series: drafts.map(({ label, results }) => ({
                label,
                x: draftLengths,
                y: results.map(({ acceptance }) => acceptance),
              })),
            },
            {
              title: 'How many batches does the target check?',
              xLabel: 'Maximum guesses per round',
              yLabel: 'Rounds per 2,048 output tokens',
              xTicks,
              legend: false,
              series: drafts.map(({ label, results }) => ({
                label,
                x: draftLengths,
                y: results.map(({ rounds }) => rounds),
              })),
            },
          ],
        },
      ],
    }
  },
}

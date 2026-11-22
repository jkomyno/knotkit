import { splitmix32, uniformInt, uniformInt64, xoroshiro128StarStar } from 'knotkit/prng'
import type { Demo, DemoResult } from '../../scripts/demos/types'

const FACES = [1, 2, 3, 4, 5, 6]
const DRAWS = 6_000

interface Generator {
  readonly name: string
  readonly seeds: readonly [string, string]
  readonly roller: (seed: string) => () => number
}

function counts(roll: () => number): number[] {
  const tally = FACES.map(() => 0)
  for (let index = 0; index < DRAWS; index += 1) {
    tally[roll()] += 1
  }
  return tally
}

function dice({ name, seeds: [seed, other], roller }: Generator): DemoResult {
  const first = counts(roller(seed))
  const replay = counts(roller(seed))
  const second = counts(roller(other))
  const replayed = first.every((count, face) => count === replay[face])
  const expected = DRAWS / FACES.length
  const sigma = Math.sqrt(DRAWS * (1 / FACES.length) * (1 - 1 / FACES.length))
  const inside = [...first, ...second].filter((count) => Math.abs(count - expected) <= 2 * sigma).length
  const label = `${name}, ${seed}`
  return {
    summary: [
      `${label}: ${DRAWS.toLocaleString('en-US')} six-sided die rolls.`,
      `Counts for faces 1 to 6: ${first.join(', ')}. Expectation: ${expected} each.`,
      replayed
        ? `Replaying ${seed} reproduced every count. Counts for ${other}: ${second.join(', ')}.`
        : `Replaying ${seed} changed the counts. Counts for ${other}: ${second.join(', ')}.`,
    ],
    figures: [
      {
        id: 'seeded-die-rolls',
        plots: [
          {
            title: `${replayed ? 'Replaying a seed repeats every count' : 'Replay diverged'}; ${inside} of ${2 * FACES.length} counts lie within 2 SD of ${expected.toLocaleString('en-US')}`,
            xLabel: 'Die face',
            yLabel: `Rolls minus the expected ${expected.toLocaleString('en-US')}`,
            xTicks: FACES.map((value) => ({ value, label: String(value) })),
            bands: [
              {
                label: `±2 SD of a fair die`,
                x: [FACES[0] - 0.4, FACES[FACES.length - 1] + 0.4],
                lower: [-2 * sigma, -2 * sigma],
                upper: [2 * sigma, 2 * sigma],
                colorIndex: 5,
              },
            ],
            yLimits: [-2.5 * sigma, 2.5 * sigma],
            yTicks: [-2 * sigma, 0, 2 * sigma].map((value) => ({
              value,
              label: value === 0 ? '0' : `${value > 0 ? '+' : '−'}${Math.round(Math.abs(value))}`,
            })),
            series: [
              {
                label: replayed ? `${seed}, run twice` : seed,
                x: FACES.map((face) => face - 0.08),
                y: first.map((count) => count - expected),
                kind: 'scatter',
              },
              {
                label: other,
                x: FACES.map((face) => face + 0.08),
                y: second.map((count) => count - expected),
                kind: 'scatter',
                colorIndex: 1,
              },
            ],
          },
        ],
      },
    ],
  }
}

const rolls32 = (): DemoResult =>
  dice({
    name: 'SplitMix32',
    seeds: ['seed 42', 'seed 43'],
    roller: (seed) => {
      const random = splitmix32(Number(seed.slice('seed '.length)))
      return () => uniformInt(random, FACES.length)
    },
  })

const rolls64 = (): DemoResult =>
  dice({
    name: 'Xoroshiro128**',
    seeds: ['state [1, 2]', 'state [1, 3]'],
    roller: (seed) => {
      const [high, low] = seed.slice('state ['.length, -1).split(', ').map(BigInt)
      const random = xoroshiro128StarStar([high, low])
      return () => Number(uniformInt64(random.next, BigInt(FACES.length)))
    },
  })

export const demo: Demo = {
  title: 'Seeded random numbers',
  context: 'Replay seeded draws into a fixed number of outcomes and compare counts with uniform expectation.',
  build: rolls32,
  choices: [{ label: 'Roll with Xoroshiro128**', build: rolls64 }],
}

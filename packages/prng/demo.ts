import { splitmix32, uniformInt, uniformInt64, xoroshiro128StarStar } from 'knotkit/prng'
import { readRange } from '../../scripts/demos/types'
import type { Demo, DemoResult, RangeInput } from '../../scripts/demos/types'

const FACES = [1, 2, 3, 4, 5, 6]
const drawsInput: RangeInput = {
  kind: 'range',
  id: 'draws',
  label: 'Rolls',
  min: 60,
  max: 60_000,
  step: 60,
  value: 6_000,
}
const seedInput: RangeInput = { kind: 'range', id: 'seed', label: 'Seed', min: 1, max: 1000, step: 1, value: 42 }

interface Generator {
  readonly name: string
  readonly seeds: readonly [string, string]
  readonly roller: (seed: string) => () => number
}

function counts(roll: () => number, draws: number): number[] {
  const tally = FACES.map(() => 0)

  for (let index = 0; index < draws; index += 1) {
    tally[roll()] += 1
  }

  return tally
}

function dice({ name, seeds: [seed, other], roller }: Generator, draws = drawsInput.value): DemoResult {
  const first = counts(roller(seed), draws)
  const replay = counts(roller(seed), draws)
  const second = counts(roller(other), draws)
  const replayed = first.every((count, face) => count === replay[face])
  const expected = draws / FACES.length
  const sigma = Math.sqrt(draws * (1 / FACES.length) * (1 - 1 / FACES.length))
  const inside = [...first, ...second].filter((count) => Math.abs(count - expected) <= 2 * sigma).length
  const label = `${name}, ${seed}`

  return {
    summary: [
      `${label}: ${draws.toLocaleString('en-US')} six-sided die rolls.`,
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

const rolls32 = (start = seedInput.value, draws = drawsInput.value): DemoResult =>
  dice(
    {
      name: 'SplitMix32',
      seeds: [`seed ${start}`, `seed ${start + 1}`],
      roller: (seed) => {
        const random = splitmix32(Number(seed.slice('seed '.length)))

        return () => uniformInt(random, FACES.length)
      },
    },
    draws,
  )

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
  inputs: [seedInput, drawsInput],
  build: (values) => rolls32(readRange(seedInput, values), readRange(drawsInput, values)),
  choices: [{ label: 'Roll with Xoroshiro128**', build: rolls64 }],
}

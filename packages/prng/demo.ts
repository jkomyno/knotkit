import { splitmix32, uniformInt, uniformInt64, xoroshiro128StarStar } from 'knotkit/prng'
import type { Demo, DemoResult } from '../../scripts/demos/types'

function dice(label: string, roll: () => number): DemoResult {
  const faces = [1, 2, 3, 4, 5, 6]
  const counts = faces.map(() => 0)
  const draws = 6_000
  for (let index = 0; index < draws; index += 1) {
    counts[roll()] += 1
  }
  return {
    summary: [
      `${label}: ${draws.toLocaleString('en-US')} six-sided die rolls.`,
      `Counts for faces 1 to 6: ${counts.join(', ')}. Expectation: ${draws / faces.length} each.`,
      'A seed reproduces the sequence. The histogram illustrates a single run.',
    ],
    figures: [
      {
        id: 'seeded-die-rolls',
        plots: [
          {
            title: 'A seeded die roll can be replayed',
            xLabel: 'Die face',
            yLabel: 'Rolls',
            xTicks: faces.map((value) => ({ value, label: String(value) })),
            series: [
              { label, x: faces, y: counts, kind: 'bar' },
              { label: 'Uniform expectation', x: faces, y: faces.map(() => draws / faces.length) },
            ],
          },
        ],
      },
    ],
  }
}

function rolls32(): DemoResult {
  const random = splitmix32(42)
  return dice('SplitMix32, seed 42', () => uniformInt(random, 6))
}

function rolls64(): DemoResult {
  const random = xoroshiro128StarStar([1n, 2n])
  return dice('Xoroshiro128**, state [1, 2]', () => Number(uniformInt64(random.next, 6n)))
}

export const demo: Demo = {
  title: 'Seeded random numbers',
  context: 'Replay seeded draws into a fixed number of outcomes and compare counts with uniform expectation.',
  build: rolls32,
  choices: [{ label: 'Roll with Xoroshiro128**', build: rolls64 }],
}

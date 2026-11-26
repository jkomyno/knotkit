import { splitmix32 } from 'knotkit/prng'
import { reservoirSampler, weightedChoice } from 'knotkit/sampling'
import { readRange } from '../../scripts/demos/types'
import type { Demo, DemoResult, RangeInput } from '../../scripts/demos/types'

const seedInput: RangeInput = { kind: 'range', id: 'seed', label: 'Seed', min: 1, max: 1000, step: 1, value: 42 }
const drawsInput: RangeInput = {
  kind: 'range',
  id: 'draws',
  label: 'Draws',
  min: 100,
  max: 40_000,
  step: 100,
  value: 4_000,
}

function weightedDraws(seed: number, repetitions: number): DemoResult {
  const weights = [1, 2, 7, 0]
  const counts = weights.map(() => 0)
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const random = splitmix32(seed)

  for (let repeat = 0; repeat < repetitions; repeat += 1) {
    counts[weightedChoice(random, weights)] += 1
  }

  const expected = weights.map((weight) => (100 * weight) / total)
  const observed = counts.map((count) => (100 * count) / repetitions)
  const largestMiss = Math.max(...observed.map((share, index) => Math.abs(share - expected[index])))
  const zeroWeight = weights.indexOf(0)
  const zeroWeightNote =
    counts[zeroWeight] === 0 ? 'weight 0 is never drawn' : `weight 0 drawn ${counts[zeroWeight]} times`
  const top = Math.max(...expected)
  const diagonal = Array.from({ length: 21 }, (_, index) => (top * index) / 20)

  return {
    summary: [
      `${repetitions.toLocaleString('en-US')} weighted choices with seed ${seed} and weights [${weights.join(', ')}].`,
      `Observed picks per item: ${counts.join(', ')}.`,
      'The zero-weight item is ineligible. Each call draws one item independently.',
    ],
    figures: [
      {
        id: 'weighted-draws',
        plots: [
          {
            title: `Draw shares follow the weights within ${largestMiss.toFixed(1)} pp; ${zeroWeightNote}`,
            xLabel: 'Share expected from the weights (%)',
            yLabel: 'Share of seeded draws (%)',
            xTicks: expected.map((value) => ({ value, label: String(value) })),
            yTicks: expected.map((value) => ({ value, label: String(value) })),
            series: [
              {
                label: 'observed = expected',
                x: diagonal,
                y: diagonal,
                colorIndex: 5,
              },
              { label: 'Seeded draws', x: expected, y: observed, kind: 'scatter' },
            ],
            notes: weights.map((weight, index) => ({
              x: expected[index],
              y: observed[index],
              text: `weight ${weight}: ${observed[index].toFixed(1)}%`,
              placement: weight === 0 ? 'right' : expected[index] === top ? 'below' : 'left',
            })),
            legend: false,
          },
        ],
      },
    ],
  }
}

function reservoirDraws(seed = seedInput.value, repetitions = drawsInput.value): DemoResult {
  const capacity = 3
  const stream = Array.from({ length: 12 }, (_, index) => index + 1)
  const counts = stream.map(() => 0)
  const random = splitmix32(seed)

  for (let repeat = 0; repeat < repetitions; repeat += 1) {
    const sampler = reservoirSampler<number>(random, capacity)

    sampler.addAll(stream)

    for (const item of sampler.snapshot()) {
      counts[item - 1] += 1
    }
  }

  const share = capacity / stream.length
  const expected = share * 100
  const sigma = 100 * Math.sqrt((share * (1 - share)) / repetitions)
  const deviations = counts.map((count) => (100 * count) / repetitions - expected)
  const inside = deviations.filter((deviation) => Math.abs(deviation) <= 2 * sigma).length

  return {
    summary: [
      `${repetitions.toLocaleString('en-US')} streams of ${stream.length} items with seed ${seed} and ${capacity} reservoir slots.`,
      `Expected retention for every arrival position: ${expected}%.`,
      'Use a reservoir when you need a bounded sample and the stream length is unknown.',
    ],
    figures: [
      {
        id: 'reservoir-draws',
        plots: [
          {
            title: `${inside} of ${stream.length} arrival positions are kept within 2 SD of the ${expected}% target`,
            xLabel: 'Arrival position in a stream of 12',
            yLabel: `Retention minus the expected ${expected}% (percentage points)`,
            xTicks: stream.map((value) => ({ value, label: String(value) })),
            yLimits: [-2.5 * sigma, 2.5 * sigma],
            yTicks: [-2 * sigma, 0, 2 * sigma].map((value) => ({
              value,
              label: value === 0 ? '0' : `${value > 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}`,
            })),
            bands: [
              {
                label: `±2 SD over ${repetitions.toLocaleString('en-US')} streams`,
                x: [stream[0] - 0.4, stream[stream.length - 1] + 0.4],
                lower: [-2 * sigma, -2 * sigma],
                upper: [2 * sigma, 2 * sigma],
                colorIndex: 5,
              },
            ],
            series: [{ label: 'Seeded streams', x: stream, y: deviations, kind: 'scatter' }],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Reproducible sampling',
  context: 'Draw weighted choices from a seeded source and compare observed shares with input weights.',
  inputs: [seedInput, drawsInput],
  build: (values) => {
    const seed = readRange(seedInput, values)
    const repetitions = readRange(drawsInput, values)
    const weighted = weightedDraws(seed, repetitions)

    return { summary: weighted.summary, figures: [...weighted.figures, ...reservoirDraws(seed, repetitions).figures] }
  },
  choices: [{ label: 'Keep a bounded sample of a stream', build: () => reservoirDraws() }],
}

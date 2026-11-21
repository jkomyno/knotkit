import { splitmix32 } from 'knotkit/prng'
import { reservoirSampler, weightedChoice } from 'knotkit/sampling'
import type { Demo, DemoResult } from '../../scripts/demos/types'

const seed = 42
const repetitions = 4_000

function weightedDraws(): DemoResult {
  const weights = [1, 2, 7, 0]
  const indexes = weights.map((_, index) => index)
  const counts = weights.map(() => 0)
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const random = splitmix32(seed)
  for (let repeat = 0; repeat < repetitions; repeat += 1) {
    counts[weightedChoice(random, weights)] += 1
  }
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
            title: 'Weighted choices follow relative weights',
            xLabel: 'Item index',
            yLabel: 'Share of draws (%)',
            xTicks: indexes.map((value) => ({ value, label: String(value) })),
            series: [
              { label: 'Seeded draws', x: indexes, y: counts.map((count) => (100 * count) / repetitions), kind: 'bar' },
              {
                label: 'Expected from weights',
                x: indexes,
                y: weights.map((weight) => (100 * weight) / total),
                kind: 'scatter',
              },
            ],
          },
        ],
      },
    ],
  }
}

function reservoirDraws(): DemoResult {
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
  const expected = (capacity / stream.length) * 100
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
            title: 'Every arrival position has equal retention probability',
            xLabel: 'Arrival position',
            yLabel: 'Retained across streams (%)',
            series: [
              {
                label: 'Seeded streams',
                x: stream,
                y: counts.map((count) => (100 * count) / repetitions),
                kind: 'bar',
              },
              { label: 'Expected retention', x: stream, y: stream.map(() => expected) },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Reproducible sampling',
  context: 'Draw weighted choices from a seeded source and compare observed shares with input weights.',
  build: () => {
    const weighted = weightedDraws()
    return { summary: weighted.summary, figures: [...weighted.figures, ...reservoirDraws().figures] }
  },
  choices: [{ label: 'Keep a bounded sample of a stream', build: reservoirDraws }],
}

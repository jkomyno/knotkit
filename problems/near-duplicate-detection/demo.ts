import type { Demo, DemoResult, Plot } from '../../scripts/demos/types'
import {
  BAND_SETTINGS,
  type BandMeasurement,
  candidateProbability,
  measureBanding,
  PINNED_OPTIONS,
  prepareEvaluation,
} from './__tests__/support/curve'
import { loadFixtures } from './__tests__/support/fixtures'
import type { BandingOptions } from './src'

const formatCount = new Intl.NumberFormat('en-US').format
const SIMILARITY_GRID = Array.from({ length: 101 }, (_, step) => step / 100)

function settingLabel({ bandCount, rowsPerBand }: BandingOptions): string {
  return `${bandCount} bands × ${rowsPerBand} rows`
}

function halfScoreSimilarity(setting: BandingOptions): number {
  return (1 - 0.5 ** (1 / setting.bandCount)) ** (1 / setting.rowsPerBand)
}

function sCurve(
  measured: readonly (readonly [BandingOptions, BandMeasurement])[],
  similarities: readonly ReadonlyMap<number, number>[],
  chosen: BandingOptions,
): Plot {
  const { similarityThreshold } = PINNED_OPTIONS
  const chosenIndex = measured.findIndex(([setting]) => setting === chosen)
  const [, pinned] = measured[chosenIndex]
  const populated = pinned.bins.flatMap(({ total, candidates }, bin) => {
    if (total === 0) {
      return []
    }

    let weighted = 0

    for (const [similarity, count] of similarities[bin]) {
      weighted += similarity * count
    }

    return [{ similarity: weighted / total, rate: (100 * candidates) / total, pairCount: total }]
  })
  const matched = pinned.pairs.length
  const total = Math.round(matched / pinned.recall)

  return {
    title: `${chosen.bandCount} × ${chosen.rowsPerBand} banding scores ${formatCount(pinned.candidateCount)} pairs, keeps ${matched}/${total} matches`,
    xLabel: 'Exact Jaccard similarity of a document pair',
    yLabel: 'Pairs that share a band and get scored; dots are 0.1 bins of n pairs',
    yLimits: [0, 100],
    legend: false,
    yTicks: [0, 25, 50, 75, 100].map((value) => ({ value, label: `${value}%` })),
    xTicks: [0, 0.2, 0.4, similarityThreshold, 0.8, 1].map((value) => ({ value, label: String(value) })),
    references: [
      { axis: 'x', value: similarityThreshold, label: `match threshold ${similarityThreshold}`, labelPosition: 'low' },
    ],
    series: [
      ...measured.map(([setting], index) => ({
        label: settingLabel(setting),
        x: SIMILARITY_GRID,
        y: SIMILARITY_GRID.map((similarity) => 100 * candidateProbability(similarity, setting)),
        colorIndex: index,
      })),
      {
        label: 'measured',
        kind: 'scatter' as const,
        x: populated.map(({ similarity }) => similarity),
        y: populated.map(({ rate }) => rate),
        colorIndex: chosenIndex,
      },
    ],
    notes: [
      ...measured.map(([setting], index) => ({
        x: halfScoreSimilarity(setting),
        y: 50,
        text: `${setting.bandCount} × ${setting.rowsPerBand}`,
        placement: 'right' as const,
        colorIndex: index,
      })),
      ...populated.map(({ similarity, rate, pairCount }, index) => ({
        x: similarity,
        y: rate,
        text: `n=${formatCount(pairCount)}`,
        placement:
          rate < 5
            ? ('above-right' as const)
            : rate < 50
              ? ('right' as const)
              : index % 2 === 0
                ? ('below-left' as const)
                : ('below-right' as const),
        colorIndex: chosenIndex,
      })),
    ],
  }
}

function compareBands(bandCount: number, rowsPerBand: number): DemoResult {
  const { documents } = loadFixtures()[0].load()
  const evaluation = prepareEvaluation(documents)
  const chosen = BAND_SETTINGS.find((setting) => setting.bandCount === bandCount && setting.rowsPerBand === rowsPerBand)
  const settings = chosen === undefined ? [...BAND_SETTINGS, { bandCount, rowsPerBand }] : BAND_SETTINGS
  const measured = settings.map((setting) => [setting, measureBanding(evaluation, setting)] as const)
  const target = chosen ?? settings[settings.length - 1]
  const [, banded] = measured.find(([setting]) => setting === target) ?? measured[0]
  const total = evaluation.baseline.verifiedCount
  const possiblePairs = evaluation.baseline.candidateCount
  const matched = banded.pairs.length

  return {
    summary: [
      `MinHash banding scored ${formatCount(banded.candidateCount)} of ${formatCount(possiblePairs)} pairs.`,
      `${matched}/${total} reference matches recovered at Jaccard >= ${PINNED_OPTIONS.similarityThreshold}.`,
      `${documents.length} simulated documents | ${bandCount} bands x ${rowsPerBand} rows | MinHash seed ${PINNED_OPTIONS.seed}`,
    ],
    figures: [
      {
        id: 'banding-tradeoff',
        metrics: [
          { title: 'Matches found', plot: sCurve(measured, evaluation.similarities, target) },
          {
            title: 'Pairs scored',
            unit: 'Candidate pairs scored (log scale)',
            ticks: [10, 100, 1_000, 10_000, 100_000],
            scale: 'log',
          },
        ],
        rows: [
          ...measured.map(([setting, measurement]) => ({
            method: setting === target ? `${settingLabel(setting)} (pinned)` : settingLabel(setting),
            values: [
              { value: 100 * measurement.recall, label: `${measurement.pairs.length}/${total}` },
              { value: measurement.candidateCount, label: formatCount(measurement.candidateCount) },
            ] as const,
          })),
          {
            method: 'Score every pair',
            values: [
              { value: 100, label: `${total}/${total}` },
              { value: possiblePairs, label: formatCount(possiblePairs) },
            ] as const,
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Near-duplicate detection',
  context: 'MinHash finds document pairs worth comparing, then exact similarity checks which ones match.',
  build: () => compareBands(PINNED_OPTIONS.bandCount, PINNED_OPTIONS.rowsPerBand),
  choices: BAND_SETTINGS.map(({ bandCount, rowsPerBand }) => ({
    label: `${bandCount} bands x ${rowsPerBand} rows`,
    build: () => compareBands(bandCount, rowsPerBand),
  })),
}

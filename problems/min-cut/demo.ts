import { splitmix32 } from 'knotkit/prng'
import type { Demo, Tick } from '../../scripts/demos/types'
import results from './__tests__/bench/results.json' with { type: 'json' }
import { FailureProbability, estimateKargerSteinTrials, estimateKargerTrials, graphFromEdges, kargerStein } from './src'

const count = new Intl.NumberFormat('en-US').format
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 }).format

function logTicks(values: readonly number[]): Tick[] {
  const low = Math.min(...values)
  const high = Math.max(...values)
  const clearance = 0.22 * Math.max(1, Math.log10(high / low) / 4)
  const decades = []

  for (let power = Math.ceil(Math.log10(low)); power <= Math.floor(Math.log10(high)); power += 1) {
    const value = 10 ** power

    if (Math.log10(value / low) >= clearance && Math.log10(high / value) >= clearance) {
      decades.push(value)
    }
  }

  return [low, ...decades, high].map((value) => ({ value, label: value >= 10_000 ? compact(value) : count(value) }))
}

function seconds(trials: readonly number[], cost: (index: number) => number): number[] {
  return trials.map((trialCount, index) => (trialCount * cost(index)) / 1000)
}

/** Least-squares slope of log(time) against log(n): the measured growth exponent. */
function growthExponent(sizes: readonly number[], times: readonly number[]): number {
  const xs = sizes.map(Math.log)
  const ys = times.map(Math.log)
  const meanX = xs.reduce((sum, value) => sum + value, 0) / xs.length
  const meanY = ys.reduce((sum, value) => sum + value, 0) / ys.length

  let covariance = 0
  let variance = 0

  for (const [index, x] of xs.entries()) {
    covariance += (x - meanX) * (ys[index] - meanY)
    variance += (x - meanX) ** 2
  }

  return covariance / variance
}

export const demo: Demo = {
  title: 'Global minimum cut',
  context:
    'A minimum cut removes the fewest edges needed to split a connected graph. Random contraction looks for that cut.',
  build: () => {
    const sizes = [4, 8, 16, 32, 64, 128, 256, 512]
    const failure = FailureProbability.make(0.001)
    const graph = graphFromEdges(4, [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
    ])
    const result = kargerStein(graph, { trials: estimateKargerSteinTrials(4, failure), random: splitmix32(42) })
    const karger = sizes.map((size) => estimateKargerTrials(size, failure))
    const recursive = sizes.map((size) => estimateKargerSteinTrials(size, failure))
    const last = sizes.length - 1
    const trialRatio = count(Math.round(karger[last] / recursive[last]))
    const increments = recursive.slice(1).map((trials, index) => trials - recursive[index])
    const middle = Math.floor(sizes.length / 2)
    const measured = results.sizes
    const measuredSizes = measured.map(({ vertexCount }) => vertexCount)
    const classicTrials = measuredSizes.map((size) => estimateKargerTrials(size, failure))
    const recursiveRuns = measuredSizes.map((size) => estimateKargerSteinTrials(size, failure))
    const classicTime = seconds(classicTrials, (index) => measured[index].karger.median)
    const recursiveTime = seconds(recursiveRuns, (index) => measured[index].kargerStein.median)
    const timeRatios = classicTime.map((time, index) => recursiveTime[index] / time)
    const lowRatio = count(Math.round(Math.min(...timeRatios)))
    const highRatio = count(Math.round(Math.max(...timeRatios)))
    const crossing = timeRatios.findIndex((ratio) => ratio < 1)
    const largest = measured.length - 1
    const classicExponent = growthExponent(
      measuredSizes,
      measured.map(({ karger: cost }) => cost.median),
    ).toFixed(1)
    const recursiveExponent = growthExponent(
      measuredSizes,
      measured.map(({ kargerStein: cost }) => cost.median),
    ).toFixed(1)
    const duration = (value: number) =>
      value >= 10 ? `${count(Math.round(value))} s` : `${Number(value.toPrecision(2))} s`

    return {
      summary: [
        `The four-cycle has a cut of ${result.cutSize} edges (Karger–Stein with seed 42).`,
        `At ${sizes[last]} vertices the documented bounds give ${karger[last]} classic trials`,
        `and ${recursive[last]} Karger–Stein runs for at most 0.1% failure.`,
        `Measured on ${results.machine.cpu}, one classic trial grows as n^${classicExponent} and one recursive run as n^${recursiveExponent}`,
        `over ${measuredSizes[0]} to ${measuredSizes[largest]} vertices, so reaching 0.1% failure takes ${lowRatio}–${highRatio}× longer with Karger–Stein.`,
      ],
      figures: [
        {
          id: 'trial-bounds',
          plots: [
            {
              title: `Trials for 0.1% failure: ${trialRatio}× apart at ${sizes[last]}`,
              xLabel: 'Vertices (log scale)',
              yLabel: 'Independent trials (upper bound)',
              xScale: 'log',
              yScale: 'log',
              yTicks: logTicks([...karger, ...recursive]),
              series: [
                { label: 'Karger', x: sizes, y: karger },
                { label: 'Karger–Stein', x: sizes, y: recursive },
              ],
              notes: [
                { x: sizes[middle], y: karger[middle], text: 'slope 2: grows as n²', placement: 'left' },
                {
                  x: sizes[middle],
                  y: recursive[middle],
                  text: `+${Math.min(...increments)} to +${Math.max(...increments)} per doubling: grows as log n`,
                  placement: 'above',
                },
              ],
            },
            {
              title:
                crossing === -1
                  ? `Measured time to 0.1% failure: Karger ${lowRatio}–${highRatio}× faster`
                  : `Measured time to 0.1% failure: Karger–Stein faster from ${measuredSizes[crossing]}`,
              xLabel: `Vertices in a vendored fixture (log scale), ${results.machine.cpu}, ${results.machine.runtime}`,
              yLabel: 'Trials × measured median time per trial (s)',
              xScale: 'log',
              yScale: 'log',
              yTicks: logTicks([...classicTime, ...recursiveTime]).map(({ value }) => ({
                value,
                label: duration(value),
              })),
              series: [
                { label: 'Karger', x: measuredSizes, y: classicTime },
                { label: 'Karger–Stein', x: measuredSizes, y: recursiveTime },
              ],
              bands: [
                {
                  x: measuredSizes,
                  lower: seconds(classicTrials, (index) => measured[index].karger.low),
                  upper: seconds(classicTrials, (index) => measured[index].karger.high),
                  colorIndex: 0,
                },
                {
                  x: measuredSizes,
                  lower: seconds(recursiveRuns, (index) => measured[index].kargerStein.low),
                  upper: seconds(recursiveRuns, (index) => measured[index].kargerStein.high),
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

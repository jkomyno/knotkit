import type { Demo } from '../../scripts/demos/types'
import { type ContextItem, type PrefixCacheCost, densityGreedyContextSelection } from './src'

interface Evidence extends ContextItem {
  readonly id: string
  readonly gain: number
  readonly cached: boolean
}

const budget = 600
const notes: Evidence = { id: 'Session notes', tokens: 600, gain: 6, cached: false }
const search: Evidence = { id: 'Search result', tokens: 300, gain: 9, cached: false }
const testLog: Evidence = { id: 'Earlier test log', tokens: 600, gain: 4, cached: true }
const cachedTokenPrice = 0.1
const cacheModel: PrefixCacheCost<Evidence> = {
  cachedTokenPrice,
  hitProbability: (item) => Number(item.cached),
}

function run(prefixCache?: PrefixCacheCost<Evidence>) {
  const selection = densityGreedyContextSelection<Evidence>({
    budget,
    windowWidth: 8,
    marginalGain: (item) => item.gain,
    ...(prefixCache && { prefixCache }),
  })
  selection.insert(notes)
  selection.insert(search)
  const afterSearch = Array.from(selection, (item) => item.id).join(', ')
  selection.insert(testLog)
  const kept = [...selection]
  const tokens = selection.tokens
  const gain = kept.reduce((total, item) => total + item.gain, 0)
  const inputCost = kept.reduce((total, item) => total + item.tokens * (item.cached ? cachedTokenPrice : 1), 0)
  selection.remove(testLog.id)

  return {
    afterSearch,
    kept: kept.map((item) => item.id).join(', '),
    tokens,
    gain,
    inputCost,
    afterRemoval: Array.from(selection, (item) => item.id).join(', '),
  }
}

export const demo: Demo = {
  title: 'Streaming context selection',
  context: 'While debugging a failing test, choose what to keep in a 600-token prompt.',
  build: () => {
    const raw = run()
    const adjusted = run(cacheModel)
    const runs = [
      { method: 'Ignore cache', result: raw },
      { method: 'Use cache', result: adjusted },
    ]
    const bestGain = Math.max(raw.gain, adjusted.gain)
    const costRatio = Math.max(raw.inputCost, adjusted.inputCost) / Math.min(raw.inputCost, adjusted.inputCost)

    return {
      summary: [
        `${raw.afterSearch} replaces the session notes in both runs.`,
        'The earlier test log was sent before. This demo assumes its cached text costs one-tenth the usual price.',
        `Ignoring cache prices keeps ${raw.kept}. Using them keeps ${adjusted.kept}.`,
        `That trades marginal gain ${raw.gain} for ${adjusted.gain} and cuts the input cost from ${raw.inputCost} to ${adjusted.inputCost}.`,
        `Removing the test log brings back ${adjusted.afterRemoval}.`,
        'Costs below are expressed in tokens at the usual price.',
      ],
      figures: [
        {
          id: 'context-selection',
          title: `Using the cache keeps gain ${adjusted.gain} instead of ${raw.gain} for ${costRatio}× lower input cost`,
          highlight: `Use cache → ${adjusted.kept}, ${adjusted.tokens} tokens`,
          metrics: [
            {
              title: 'Marginal gain kept',
              unit: 'Sum of the kept items’ marginal gains',
              ticks: Array.from({ length: bestGain + 1 }, (_, index) => index).filter(
                (tick) => tick % 3 === 0 || tick === bestGain,
              ),
            },
            {
              title: 'Input cost',
              unit: `Full-price tokens (cached text at ${cachedTokenPrice} per token)`,
              ticks: [0, 100, 200, 300].filter((tick) => tick <= Math.max(raw.inputCost, adjusted.inputCost)),
            },
          ],
          rows: runs.map(({ method, result }) => ({
            method: `${method} → ${result.kept}, ${result.tokens} tokens`,
            values: [
              { value: result.gain, label: String(result.gain) },
              { value: result.inputCost, label: String(result.inputCost) },
            ],
          })),
        },
      ],
    }
  },
}

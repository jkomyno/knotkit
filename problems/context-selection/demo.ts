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
  const inputCost = kept.reduce((total, item) => total + item.tokens * (item.cached ? cachedTokenPrice : 1), 0)
  selection.remove(testLog.id)

  return {
    afterSearch,
    kept: kept.map((item) => item.id).join(', '),
    tokens,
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

    return {
      summary: [
        `${raw.afterSearch} replaces the session notes in both runs.`,
        'The earlier test log was sent before. This demo assumes its cached text costs one-tenth the usual price.',
        `Ignoring cache prices keeps ${raw.kept}. Using them keeps ${adjusted.kept}.`,
        `Removing the test log brings back ${adjusted.afterRemoval}.`,
        'Costs below are expressed in tokens at the usual price.',
      ],
      figures: [
        {
          id: 'context-selection',
          metrics: [
            { title: 'Prompt tokens', unit: 'Tokens in the prompt', ticks: [0, 150, 300, 450, budget] },
            { title: 'Estimated input cost', unit: 'Cost in full-price tokens', ticks: [0, 60, 120, 180, 240, 300] },
          ],
          rows: [
            {
              method: `Ignore cache prices → ${raw.kept}`,
              values: [
                { value: raw.tokens, label: `${raw.tokens}/${budget}` },
                { value: raw.inputCost, label: String(raw.inputCost) },
              ],
            },
            {
              method: `Use cache prices → ${adjusted.kept}`,
              values: [
                { value: adjusted.tokens, label: `${adjusted.tokens}/${budget}` },
                { value: adjusted.inputCost, label: String(adjusted.inputCost) },
              ],
            },
          ],
        },
      ],
    }
  },
}

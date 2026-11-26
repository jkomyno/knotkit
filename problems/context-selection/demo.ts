import type { ComparisonFigure, Demo, DemoResult } from '../../scripts/demos/types'
import { evidencePackingComparison } from './evidence-packing-demo'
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
  selection.insert(testLog)
  const kept = [...selection]

  return {
    kept: kept.map((item) => item.id.toLowerCase()).join(' and '),
    tokens: selection.tokens,
    gain: kept.reduce((total, item) => total + item.gain, 0),
    price: kept.reduce((total, item) => total + item.tokens * (item.cached ? cachedTokenPrice : 1), 0),
  }
}

function streamingComparison(): { readonly summary: readonly string[]; readonly figure: ComparisonFigure } {
  const raw = run()
  const adjusted = run(cacheModel)
  const bestGain = Math.max(raw.gain, adjusted.gain)
  const highestPrice = Math.max(raw.price, adjusted.price)
  const cachedLabel = `Keep ${adjusted.kept} · ${adjusted.tokens} prompt tokens`

  return {
    summary: [
      `At ${cachedTokenPrice}× input price, the cached log replaces the search result in a ${budget}-token prompt.`,
      `Prompt ${raw.tokens} → ${adjusted.tokens} tokens. Gain ${raw.gain} → ${adjusted.gain}. Estimated cost ${raw.price} → ${adjusted.price} full-price tokens.`,
    ],
    figure: {
      id: 'context-selection',
      title: `Cache pricing cuts estimated cost from ${raw.price} to ${adjusted.price} full-price tokens`,
      highlight: cachedLabel,
      metrics: [
        {
          title: 'Marginal gain kept',
          unit: 'Gain assigned to the kept evidence',
          ticks: Array.from({ length: bestGain + 1 }, (_, index) => index).filter(
            (tick) => tick % 3 === 0 || tick === bestGain,
          ),
        },
        {
          title: 'Estimated price',
          unit: `Full-price tokens, with cached tokens at ${cachedTokenPrice}×`,
          ticks: [0, 100, 200, 300].filter((tick) => tick <= highestPrice),
        },
      ],
      rows: [
        { method: `Keep ${raw.kept} · ${raw.tokens} prompt tokens`, result: raw },
        { method: cachedLabel, result: adjusted },
      ].map(({ method, result }) => ({
        method,
        values: [
          { value: result.gain, label: String(result.gain) },
          { value: result.price, label: `${result.price} tokens` },
        ],
      })),
    },
  }
}

function preview({ summary, figure }: ReturnType<typeof streamingComparison>): DemoResult {
  return { summary, figures: [figure] }
}

function build(): DemoResult {
  const allHits = evidencePackingComparison()
  const topTwo = evidencePackingComparison(2)
  const streaming = streamingComparison()

  return {
    summary: [...allHits.summary, ...topTwo.summary, '', ...streaming.summary],
    figures: [allHits.figure, topTwo.figure, streaming.figure],
  }
}

export const demo: Demo = {
  title: 'Context selection',
  context: 'Pick which evidence survives a hard context budget.',
  build,
  choices: [
    { label: 'Only the top two search hits', build: () => preview(evidencePackingComparison(2)) },
    { label: 'Streaming with cache prices', build: () => preview(streamingComparison()) },
  ],
}

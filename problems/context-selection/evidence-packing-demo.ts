import { termIndex } from 'knotkit/term-index'
import type { ComparisonFigure, Note, Series } from '../../scripts/demos/types'
import { compareEvidencePacking, evidenceTerms, evidenceWordCount } from './src/compare-evidence-packing'

interface Snippet {
  readonly source: string
  readonly text: string
}

const snippets: readonly Snippet[] = [
  { source: 'Setup', text: 'Enable the cache in config by setting cache.enabled to true.' },
  { source: 'Overview', text: 'Enable cache from config to store results across requests.' },
  { source: 'Release notes', text: 'Version 4.2 or later is required.' },
]
const query = ['enable', 'cache', 'config', 'version']
const budget = 21
const rankMethod = 'Rank and truncate'
const coverageMethod = 'New query terms first'
const densityMethod = 'Gain per word'
const supportingPassages = [
  { source: 'Setup', text: 'setting cache.enabled to true', name: 'setup rule', colorIndex: 0 },
  { source: 'Release notes', text: 'Version 4.2 or later is required', name: 'version caveat', colorIndex: 1 },
]
const otherColor = 5

function containsPassage(context: string, passage: string): boolean {
  const normalizedContext = ` ${evidenceTerms(context).join(' ')} `

  return normalizedContext.includes(` ${evidenceTerms(passage).join(' ')} `)
}

/** Mirrors the packer's rendering so the figure can place each snippet's words. */
function rendered({ source, text }: Snippet): string {
  return `[${source}] ${text}`
}

interface Segment {
  readonly source: string
  readonly words: number
  readonly inContext: boolean
}

function segmentsOf(context: string, candidates: readonly Snippet[], truncated: boolean): Segment[] {
  let segments: Segment[]

  if (truncated) {
    let room = evidenceWordCount(context)
    segments = candidates.flatMap((candidate) => {
      const words = evidenceWordCount(rendered(candidate))
      const kept = Math.min(words, room)

      room -= kept
      return [
        ...(kept > 0 ? [{ source: candidate.source, words: kept, inContext: true }] : []),
        ...(kept < words ? [{ source: candidate.source, words: words - kept, inContext: false }] : []),
      ]
    })
  } else {
    const kept = (context === '' ? [] : context.split('\n')).map((line) => {
      const candidate = candidates.find((snippet) => rendered(snippet) === line)

      if (candidate === undefined) {
        throw new Error(`Packed line ${line} matches no candidate.`)
      }

      return candidate
    })

    segments = [
      ...kept.map((candidate) => ({
        source: candidate.source,
        words: evidenceWordCount(rendered(candidate)),
        inContext: true,
      })),
      ...candidates
        .filter((candidate) => !kept.includes(candidate))
        .map((candidate) => ({
          source: candidate.source,
          words: evidenceWordCount(rendered(candidate)),
          inContext: false,
        })),
    ]
  }

  const placed = segments.filter(({ inContext }) => inContext).reduce((total, { words }) => total + words, 0)

  if (placed !== evidenceWordCount(context)) {
    throw new Error(`Placed ${placed} words for a ${evidenceWordCount(context)}-word context.`)
  }

  return segments
}

function joinNames(names: readonly string[]): string {
  return names.map((name) => `the ${name}`).join(' and ')
}

interface Scenario {
  readonly summary: readonly string[]
  readonly figure: ComparisonFigure
}

export function evidencePackingComparison(limit = snippets.length): Scenario {
  const index = termIndex(snippets, ({ text }) => evidenceTerms(text))
  const candidates = index.search(query, { limit }).map(({ id, score }) => ({ ...snippets[id], relevance: score }))
  const missing = supportingPassages.filter(
    (passage) =>
      !candidates.some(({ source, text }) => source === passage.source && containsPassage(text, passage.text)),
  )
  const { ranked, coverage, density } = compareEvidencePacking(candidates, new Set(query), budget)
  const methods = [
    { method: rankMethod, context: ranked, truncated: true },
    { method: coverageMethod, context: coverage, truncated: false },
    { method: densityMethod, context: density, truncated: false },
  ].map(({ method, context, truncated }) => {
    const kept = supportingPassages.filter(({ text }) => containsPassage(context, text))

    return {
      method,
      kept,
      lost: supportingPassages.filter((passage) => !kept.includes(passage)),
      used: evidenceWordCount(context),
      segments: segmentsOf(context, candidates, truncated),
    }
  })
  const required = supportingPassages.length
  const top = limit === 2 ? 'two' : String(limit)
  const series: Series[] = []
  const notes: Note[] = []

  for (const [row, { method, kept, segments }] of methods.entries()) {
    const y = methods.length - 1 - row
    const points = new Map<number, number[]>()

    let inside = 1
    let outside = budget + 1

    for (const { source, words, inContext } of segments) {
      const passage = supportingPassages.find((candidate) => candidate.source === source)
      const counted = inContext && passage !== undefined && kept.includes(passage)
      const colorIndex = counted ? passage.colorIndex : otherColor
      const start = inContext ? inside : outside
      const xs = points.get(colorIndex) ?? []

      xs.push(...Array.from({ length: words }, (_, offset) => start + offset))
      points.set(colorIndex, xs)
      const name = passage?.name ?? source.toLowerCase()

      notes.push({
        x: start + (words - 1) / 2,
        y,
        text: inContext && passage !== undefined && !counted ? `part of ${name}` : name,
        placement: 'above',
        leader: false,
        colorIndex: passage?.colorIndex ?? otherColor,
      })

      if (inContext) {
        inside += words
      } else {
        outside += words
      }
    }

    for (const [colorIndex, x] of points) {
      series.push({ label: `${method} ${colorIndex}`, x, y: x.map(() => y), kind: 'scatter', colorIndex })
    }
  }

  const winners = methods.filter(({ kept }) => kept.length === required)
  const best = Math.max(...methods.map(({ kept }) => kept.length))

  let title = `${winners.length} of ${methods.length} policies keep every required passage in ${budget} words`

  if (missing.length > 0) {
    title = `With the top ${top} hits, ${joinNames(missing.map(({ name }) => name))} is gone before packing starts`
  } else if (winners.length === 1) {
    title = `Only one policy keeps both facts in ${winners[0].used} of ${budget} words`
  }

  const summary =
    missing.length > 0
      ? [
          `With only the top ${top} hits, ${joinNames(missing.map(({ name }) => name))} never arrives. At most ${best} of ${required} facts survive.`,
        ]
      : [
          `${candidates.length} search hits, ${budget} words. Keep the setup rule and the version caveat.`,
          ...methods
            .toSorted((left, right) => left.kept.length - right.kept.length)
            .map(({ method, lost, used }) =>
              lost.length === 0
                ? `${method} keeps both in ${used} words.`
                : `${method} uses ${used} words and loses ${joinNames(lost.map(({ name }) => name))}.`,
            ),
        ]

  return {
    summary,
    figure: {
      id: limit === snippets.length ? 'evidence-packing' : 'evidence-packing-top-two',
      title,
      ...(winners.length === 1 && missing.length === 0 ? { highlight: winners[0].method } : {}),
      metrics: [
        { title: 'Required passages kept', unit: 'Setup rule and version caveat', ticks: [0, 1, 2] },
        {
          title: 'Words used',
          plot: {
            title: 'Where the words go',
            xLabel: `Words past the dashed ${budget}-word budget were left out`,
            yLabel: 'One dot per word, source labels included',
            series,
            notes,
            references: [{ axis: 'x', value: budget + 0.5 }],
            legend: false,
            yLimits: [-0.65, methods.length - 0.35],
            xTicks: [1, budget].map((value) => ({ value, label: String(value) })),
            yTicks: [],
          },
        },
      ],
      rows: methods.map(({ method, kept, used }) => ({
        method,
        values: [
          { value: kept.length, label: `${kept.length}/${required}` },
          { value: used, label: `${used} of ${budget} words` },
        ],
      })),
    },
  }
}

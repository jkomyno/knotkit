export interface EvidenceSnippet {
  readonly source: string
  readonly text: string
  readonly relevance: number
}

function words(text: string): string[] {
  return text.match(/\S+/gu) ?? []
}

/** A model-free budget counts whitespace-delimited words, including source labels. */
export function evidenceWordCount(text: string): number {
  return words(text).length
}

export function evidenceTerms(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

interface Candidate {
  readonly rendered: string
  readonly cost: number
  readonly relevance: number
  readonly terms: ReadonlySet<string>
}

function pack(candidates: readonly Candidate[], budget: number, byDensity: boolean): string {
  const selected = new Set<Candidate>()
  const covered = new Set<string>()

  let remaining = budget
  let value = 0

  while (remaining > 0) {
    let best: Candidate | undefined
    let bestScore = Number.NEGATIVE_INFINITY
    let bestGain = 0

    for (const candidate of candidates) {
      if (candidate.cost > remaining || selected.has(candidate)) {
        continue
      }

      let newTerms = 0

      for (const term of candidate.terms) {
        if (!covered.has(term)) {
          newTerms += 1
        }
      }

      const gain = candidate.relevance + newTerms
      const score = byDensity ? gain / candidate.cost : newTerms

      if (score > bestScore) {
        best = candidate
        bestScore = score
        bestGain = gain
      }
    }

    if (best === undefined) {
      break
    }

    selected.add(best)
    remaining -= best.cost
    value += bestGain

    for (const term of best.terms) {
      covered.add(term)
    }
  }

  if (byDensity) {
    let singleton: Candidate | undefined

    for (const candidate of candidates) {
      const gain = candidate.relevance + candidate.terms.size

      if (candidate.cost <= budget && gain > value) {
        singleton = candidate
        value = gain
      }
    }

    if (singleton !== undefined) {
      return singleton.rendered
    }
  }

  return Array.from(selected, ({ rendered }) => rendered).join('\n')
}

/** Compare three policies over snippets in descending relevance order under the same word budget. */
export function compareEvidencePacking(
  snippets: readonly EvidenceSnippet[],
  queryTerms: ReadonlySet<string>,
  budget: number,
): { readonly ranked: string; readonly coverage: string; readonly density: string } {
  const candidates = snippets.map(({ source, text, relevance }): Candidate => {
    const rendered = `[${source}] ${text}`

    return {
      rendered,
      cost: evidenceWordCount(rendered),
      relevance,
      terms: new Set(evidenceTerms(text).filter((term) => queryTerms.has(term))),
    }
  })
  const rankedWords = candidates.flatMap(({ rendered }) => words(rendered))

  return {
    ranked: rankedWords.slice(0, budget).join(' '),
    coverage: pack(candidates, budget, false),
    density: pack(candidates, budget, true),
  }
}

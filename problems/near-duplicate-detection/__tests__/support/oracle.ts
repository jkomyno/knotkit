/** Set-based verification and graph traversal independent of the packed scoring and grouping code. */
export function oracle(
  documents: readonly string[],
  wordWindowLength: number,
  similarityThreshold: number,
): {
  readonly pairs: readonly {
    readonly left: number
    readonly right: number
    readonly intersection: number
    readonly union: number
  }[]
  readonly groups: readonly (readonly number[])[]
} {
  const sets = documents.map((document) => {
    const words = document.match(/[^ \t\n\v\f\r]+/g) ?? []
    return new Set(
      words.slice(wordWindowLength - 1).map((_, start) => words.slice(start, start + wordWindowLength).join(' ')),
    )
  })
  const neighbors: number[][] = sets.map(() => [])
  const pairs = []
  for (let left = 0; left < sets.length; left += 1) {
    for (let right = left + 1; right < sets.length; right += 1) {
      const intersection = [...sets[left]].filter((value) => sets[right].has(value)).length
      const union = new Set([...sets[left], ...sets[right]]).size
      if (intersection / union >= similarityThreshold) {
        pairs.push({ left, right, intersection, union })
        neighbors[left].push(right)
        neighbors[right].push(left)
      }
    }
  }

  const seen = new Set<number>()
  const groups: number[][] = []
  for (let start = 0; start < sets.length; start += 1) {
    if (seen.has(start) || neighbors[start].length === 0) {
      continue
    }
    const group = [start]
    seen.add(start)
    for (const node of group) {
      for (const next of neighbors[node]) {
        if (!seen.has(next)) {
          group.push(next)
          seen.add(next)
        }
      }
    }
    group.sort((left, right) => left - right)
    groups.push(group)
  }
  return { pairs, groups }
}

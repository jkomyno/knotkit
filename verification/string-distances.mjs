import { boundedDamerauLevenshtein, indel, jaroWinklerSimilarity, weightedLevenshtein } from 'knotkit/distance'

// This vocabulary matches StringDistances.tla. Astral characters exercise code-point indexing.
const words = [
  '',
  'a',
  'b',
  'aa',
  'ab',
  'ba',
  'bb',
  'aaa',
  'aab',
  'aba',
  'abb',
  'baa',
  'bab',
  'bba',
  'bbb',
  'ca',
  'abc',
  '😀a',
  'a😀',
  'caabcd',
  'abcabcd',
]
const costs = { insertion: 1, deletion: 1.25, substitution: 1.75 }
const directional = { ...costs, substitution: (from, to) => (from === 'a' && to === 'b' ? 0.25 : 1.75) }
const limits = [0, 1, 2, 3]

// Breadth-first enumeration of actual edits is independent of the production prefix matrix.
function shortestEditScript(first, second, budget) {
  const targetLength = [...second].length
  const alphabet = [...new Set([...first, ...second])]
  const visited = new Set([first])

  let frontier = [first]

  for (let depth = 0; depth <= budget; depth += 1) {
    if (frontier.includes(second)) {
      return depth
    }

    if (depth === budget) {
      break
    }

    const next = []
    const add = (points) => {
      if (Math.abs(points.length - targetLength) <= budget - depth - 1) {
        const word = points.join('')

        if (!visited.has(word)) {
          visited.add(word)
          next.push(word)
        }
      }
    }

    for (const word of frontier) {
      const points = [...word]

      for (let index = 0; index <= points.length; index += 1) {
        const prefix = points.slice(0, index)
        const suffix = points.slice(index)

        for (const point of alphabet) {
          add([...prefix, point, ...suffix])

          if (index < points.length && point !== points[index]) {
            add([...prefix, point, ...suffix.slice(1)])
          }
        }

        if (index < points.length) {
          add([...prefix, ...suffix.slice(1)])
        }

        if (index + 1 < points.length) {
          add([...prefix, suffix[1], suffix[0], ...suffix.slice(2)])
        }
      }
    }

    frontier = next
  }

  return -1
}

export const stringDistances = {
  pkg: 'distance',
  kinds: [],
  factory: 'boundedDamerauLevenshtein',
  scenario: 'string-comparisons',
  model: 'StringDistances',
  actions: words.map((word) => `compare against ${JSON.stringify(word)}`),
  depth: 2,
  replay: (history) => {
    const [first, second] = [0, 0, ...history].slice(-2).map((index) => (index === 0 ? '' : words[index - 1]))

    return [
      shortestEditScript(first, second, limits.at(-1)),
      limits.map((limit) => boundedDamerauLevenshtein(first, second, limit) ?? -1),
      indel(first, second),
      Math.round(jaroWinklerSimilarity(first, second) * 100_000),
      4 * weightedLevenshtein(first, second, costs),
      4 * weightedLevenshtein(first, second, directional),
    ]
  },
}

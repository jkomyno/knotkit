import type { WordDictionary } from 'src'

/** The published shape of a word graph, recomputed by counting every pair. */
export interface OracleFacts {
  /** Undirected edges, each counted once. */
  readonly edgeCount: number
  /** Connected components, counting an isolated word as one. */
  readonly componentCount: number
  /** Words in the largest component. */
  readonly largestComponent: number
  /** Words with no neighbour at all, equal to the number of components of size one. */
  readonly isolated: number
}

/** Breadth-first search output: `-1` marks a vertex the search never reached. */
interface OracleSearch {
  readonly distances: Int32Array
  readonly parents: Int32Array
}

/** Whether both words have the same length and differ at exactly one position. */
function differsInOnePosition(left: string, right: string): boolean {
  if (left.length !== right.length) {
    return false
  }

  let mismatches = 0

  for (let position = 0; position < left.length; position += 1) {
    if (left[position] !== right[position]) {
      mismatches += 1

      if (mismatches > 1) {
        return false
      }
    }
  }

  return mismatches === 1
}

/** The dictionary's words, after confirming the advertised size matches what it holds. */
function requireWords(dictionary: WordDictionary): readonly string[] {
  if (dictionary.words.length !== dictionary.size) {
    throw new Error(`WordDictionary advertises ${dictionary.size} words but holds ${dictionary.words.length}`)
  }

  return dictionary.words
}

/** The word at `vertex`, assuming the caller has already bounded the id. */
function wordAt(dictionary: WordDictionary, vertex: number): string {
  const word = requireWords(dictionary)[vertex]

  if (word === undefined) {
    throw new Error(`WordDictionary has no word at vertex ${vertex}`)
  }

  return word
}

/** The vertex id of `word`, by asking the dictionary instead of trusting the caller. */
function requireWord(dictionary: WordDictionary, word: string): number {
  const vertex = dictionary.indexOf(word)

  if (vertex < 0) {
    throw new Error(`WordDictionary has no word "${word}"`)
  }

  return vertex
}

/** Every vertex adjacent to `word`, found by comparing it against every word in turn. */
function scanNeighbors(dictionary: WordDictionary, word: string): number[] {
  const words = requireWords(dictionary)
  const neighbors: number[] = []

  for (let vertex = 0; vertex < words.length; vertex += 1) {
    if (differsInOnePosition(word, words[vertex]!)) {
      neighbors.push(vertex)
    }
  }

  return neighbors
}

/** Count undirected edges in one pairwise scan, handing each edge to `visit`. */
function scanEdges(dictionary: WordDictionary, visit?: (left: number, right: number) => void): number {
  const words = requireWords(dictionary)
  let edgeCount = 0

  for (let left = 0; left < words.length; left += 1) {
    const leftWord = words[left]!

    for (let right = left + 1; right < words.length; right += 1) {
      if (!differsInOnePosition(leftWord, words[right]!)) {
        continue
      }

      edgeCount += 1
      visit?.(left, right)
    }
  }

  return edgeCount
}

/** Plain breadth-first search from `source`, scanning the words of one vertex at a time. */
function breadthFirstSearch(dictionary: WordDictionary, source: number): OracleSearch {
  const size = requireWords(dictionary).length
  const distances = new Int32Array(size).fill(-1)
  const parents = new Int32Array(size).fill(-1)

  distances[source] = 0
  let frontier: number[] = [source]
  let depth = 0

  while (frontier.length > 0) {
    const next: number[] = []
    depth += 1

    for (const vertex of frontier) {
      for (const neighbor of scanNeighbors(dictionary, wordAt(dictionary, vertex))) {
        if (distances[neighbor] !== -1) {
          continue
        }

        distances[neighbor] = depth
        parents[neighbor] = vertex
        next.push(neighbor)
      }
    }

    frontier = next
  }

  return { distances, parents }
}

/**
 * The neighbours of `vertex`, in ascending vertex id, by scanning every word.
 * Costs one full scan per call.
 */
export function oracleNeighbors(dictionary: WordDictionary, vertex: number): readonly number[] {
  oracleRequireVertex(dictionary, 'oracleNeighbors', vertex)

  return scanNeighbors(dictionary, wordAt(dictionary, vertex))
}

/**
 * The number of undirected edges, by counting every unordered pair once.
 * Costs one O(n²) character-comparison scan.
 */
export function oracleEdgeCount(dictionary: WordDictionary): number {
  return scanEdges(dictionary)
}

/**
 * Every component's size, in no particular order, and the edge count, from one
 * pairwise scan feeding a union-find over the words.
 */
function scanComponents(dictionary: WordDictionary): { readonly edgeCount: number; readonly sizes: number[] } {
  const words = requireWords(dictionary)
  const parents = new Int32Array(words.length)
  const sizes = new Int32Array(words.length)

  for (let vertex = 0; vertex < words.length; vertex += 1) {
    parents[vertex] = vertex
    sizes[vertex] = 1
  }

  const root = (vertex: number): number => {
    let current = vertex

    for (;;) {
      const parent = parents[current]!

      if (parent === current) {
        return current
      }

      current = parent
    }
  }

  const edgeCount = scanEdges(dictionary, (left, right) => {
    const leftRoot = root(left)
    const rightRoot = root(right)

    if (leftRoot === rightRoot) {
      return
    }

    // Hang the smaller component off the larger one, which keeps the forest shallow.
    const smaller = sizes[leftRoot]! <= sizes[rightRoot]! ? leftRoot : rightRoot
    const larger = smaller === leftRoot ? rightRoot : leftRoot

    parents[smaller] = larger
    sizes[larger] = sizes[larger]! + sizes[smaller]!
  })

  const componentSizes: number[] = []

  for (let vertex = 0; vertex < words.length; vertex += 1) {
    if (parents[vertex] === vertex) {
      componentSizes.push(sizes[vertex]!)
    }
  }

  return { edgeCount, sizes: componentSizes }
}

/**
 * Edge count, component count, largest component size, and isolated word count.
 * Costs one pairwise scan plus one union-find walk over the words.
 */
export function oracleFacts(dictionary: WordDictionary): OracleFacts {
  const { edgeCount, sizes } = scanComponents(dictionary)

  return {
    edgeCount,
    componentCount: sizes.length,
    largestComponent: Math.max(0, ...sizes),
    isolated: sizes.filter((size) => size === 1).length,
  }
}

/**
 * The size of every connected component, largest first, an isolated word
 * counting as a component of one. Costs one pairwise scan plus one union-find
 * walk over the words.
 */
export function oracleComponentSizes(dictionary: WordDictionary): readonly number[] {
  return scanComponents(dictionary).sizes.toSorted((left, right) => right - left)
}

/**
 * Fewest hops between two words, or `-1` when no ladder joins them. Plain breadth-first search.
 * Costs one search that compares every newly reached word against every word.
 */
export function oracleDistance(dictionary: WordDictionary, from: string, to: string): number {
  const source = requireWord(dictionary, from)
  const target = requireWord(dictionary, to)

  return breadthFirstSearch(dictionary, source).distances[target]!
}

/**
 * One shortest ladder from `from` to `to` including both ends, or `undefined` when none exists.
 * Deterministic for a given dictionary, and as expensive as `oracleDistance`.
 */
export function oracleLadder(dictionary: WordDictionary, from: string, to: string): readonly string[] | undefined {
  const source = requireWord(dictionary, from)
  const target = requireWord(dictionary, to)
  const { distances, parents } = breadthFirstSearch(dictionary, source)

  if (distances[target]! < 0) {
    return undefined
  }

  const ladder: string[] = []
  let vertex = target

  while (vertex !== source) {
    const parent = parents[vertex]!

    if (parent < 0) {
      throw new Error(`Breadth-first search left vertex ${vertex} without a parent`)
    }

    ladder.push(wordAt(dictionary, vertex))
    vertex = parent
  }

  ladder.push(wordAt(dictionary, source))

  return ladder.toReversed()
}

/**
 * How many words sit at each distance from `source`, and how many are unreachable from it.
 * `counts[d]` is the number of words at distance `d`, and `maxDistance` is `counts.length - 1`.
 */
export function oracleDistribution(
  dictionary: WordDictionary,
  source: string,
): { readonly counts: Int32Array; readonly unreachable: number; readonly maxDistance: number } {
  const { distances } = breadthFirstSearch(dictionary, requireWord(dictionary, source))
  const tally: number[] = []
  let unreachable = 0

  for (let vertex = 0; vertex < distances.length; vertex += 1) {
    const distance = distances[vertex]!

    if (distance < 0) {
      unreachable += 1
      continue
    }

    tally[distance] = (tally[distance] ?? 0) + 1
  }

  const counts = Int32Array.from(tally)

  return { counts, unreachable, maxDistance: counts.length - 1 }
}

/** Throw unless `vertex` is a vertex of the dictionary. */
export function oracleRequireVertex(dictionary: WordDictionary, verb: string, vertex: number): number {
  if (!Number.isInteger(vertex) || vertex < 0 || vertex >= dictionary.size) {
    throw new Error(`${verb} received vertex ${vertex} outside 0 … ${dictionary.size - 1}`)
  }

  return vertex
}

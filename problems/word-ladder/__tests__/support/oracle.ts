import type { WordDictionary } from 'src'

export interface OracleFacts {
  readonly edgeCount: number
  readonly componentCount: number
  readonly largestComponent: number
  readonly isolated: number
}

interface OracleSearch {
  readonly distances: Int32Array
  readonly parents: Int32Array
}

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

function requireWords(dictionary: WordDictionary): readonly string[] {
  if (dictionary.words.length !== dictionary.size) {
    throw new Error(`WordDictionary advertises ${dictionary.size} words but holds ${dictionary.words.length}`)
  }

  return dictionary.words
}

function wordAt(dictionary: WordDictionary, vertex: number): string {
  const word = requireWords(dictionary)[vertex]

  if (word === undefined) {
    throw new Error(`WordDictionary has no word at vertex ${vertex}`)
  }

  return word
}

function requireWord(dictionary: WordDictionary, word: string): number {
  const vertex = dictionary.indexOf(word)

  if (vertex < 0) {
    throw new Error(`WordDictionary has no word "${word}"`)
  }

  return vertex
}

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

export function oracleNeighbors(dictionary: WordDictionary, vertex: number): readonly number[] {
  oracleRequireVertex(dictionary, 'oracleNeighbors', vertex)

  return scanNeighbors(dictionary, wordAt(dictionary, vertex))
}

export function oracleEdgeCount(dictionary: WordDictionary): number {
  return scanEdges(dictionary)
}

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

export function oracleFacts(dictionary: WordDictionary): OracleFacts {
  const { edgeCount, sizes } = scanComponents(dictionary)

  return {
    edgeCount,
    componentCount: sizes.length,
    largestComponent: Math.max(0, ...sizes),
    isolated: sizes.filter((size) => size === 1).length,
  }
}

export function oracleComponentSizes(dictionary: WordDictionary): readonly number[] {
  return scanComponents(dictionary).sizes.toSorted((left, right) => right - left)
}

export function oracleDistance(dictionary: WordDictionary, from: string, to: string): number {
  const source = requireWord(dictionary, from)
  const target = requireWord(dictionary, to)

  return breadthFirstSearch(dictionary, source).distances[target]!
}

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

export function oracleRequireVertex(dictionary: WordDictionary, verb: string, vertex: number): number {
  if (!Number.isInteger(vertex) || vertex < 0 || vertex >= dictionary.size) {
    throw new Error(`${verb} received vertex ${vertex} outside 0 … ${dictionary.size - 1}`)
  }

  return vertex
}

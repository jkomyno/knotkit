import type { NeighborCount } from './neighbor-count'
import { invalidOptions } from './errors'
import { compareNeighbors, nearestNeighborHeap, neighborHeap, seededIntegers, visitedPositions } from './injectables'
import {
  ENTRY_ID_BYTES,
  type Neighbor,
  type SearchResult,
  type Vector,
  snapshotCoordinates,
  squaredDistance,
} from './search'
import { assertVector, corpusDimensions, defaultSearchWidth, isSeed, minimumSearchWidth } from './validation'

export interface HnswOptions {
  /** Connections M selected on insertion. Existing lists allow 2M connections at level zero and M above. Defaults to 16. */
  readonly degree?: number
  /** efConstruction. Must be at least M. Defaults to the larger of 64 and M. */
  readonly buildWidth?: number
  /** Unsigned 32-bit seed used to sample levels. Insertion follows input order. Defaults to zero. */
  readonly seed?: number
}

export interface HnswSearchOptions {
  readonly k: NeighborCount
  /** efSearch. Must cover the requested neighbors up to corpus size. Defaults to at least 32. */
  readonly searchWidth?: number
}

export interface HnswIndex {
  readonly size: number
  /** Full Float64 coordinates, Uint32 graph arrays and a four-byte entry ID. Excludes build and query scratch. */
  readonly residentBytes: number
  /**
   * Rank discovered base-layer vectors by exact squared distance, breaking ties by input ID.
   * candidates counts distinct vectors scored across all layers.
   * @throws {NearestNeighborsInvalidInputError} With INVALID_QUERY or INVALID_OPTIONS.
   */
  readonly search: (query: Vector, options: HnswSearchOptions) => SearchResult
}

type Links = (id: number, level: number) => ArrayLike<number>
type Score = (id: number) => number

/** Malkov and Yashunin, SEARCH-LAYER with ef = 1. */
function descend(entry: Neighbor, level: number, links: Links, score: Score): Neighbor {
  let nearest = entry

  for (;;) {
    const current = nearest
    const row = links(current.id, level)

    for (let i = 0; i < row.length; i += 1) {
      const id = row[i]
      const distance = score(id)

      if (distance < nearest.squaredDistance || (distance === nearest.squaredDistance && id < nearest.id)) {
        nearest = { id, squaredDistance: distance }
      }
    }

    if (nearest.id === current.id) {
      return nearest
    }
  }
}

/** Malkov and Yashunin, Algorithm 2. */
function searchLayer(
  entries: readonly Neighbor[],
  level: number,
  width: number,
  links: Links,
  score: Score,
): Neighbor[] {
  const pending = nearestNeighborHeap()
  const best = neighborHeap()
  const seen = visitedPositions()

  for (const entry of entries) {
    seen.add(entry.id)
    pending.push(entry)
    best.push(entry)
  }

  while (pending.size > 0) {
    const current = pending.pop()

    if (current.squaredDistance > best.peek().squaredDistance) {
      break
    }

    const row = links(current.id, level)

    for (let i = 0; i < row.length; i += 1) {
      const id = row[i]

      if (!seen.add(id)) {
        continue
      }

      const candidate = { id, squaredDistance: score(id) }

      if (best.size === width && compareNeighbors(candidate, best.peek()) >= 0) {
        continue
      }

      pending.push(candidate)

      if (best.size === width) {
        best.replaceRoot(candidate)
      } else {
        best.push(candidate)
      }
    }
  }

  const ordered: Neighbor[] = []

  for (let i = best.size - 1; i >= 0; i -= 1) {
    ordered[i] = best.pop()
  }

  return ordered
}

/** Malkov and Yashunin, Algorithm 4 with extendCandidates off and keepPrunedConnections on. */
function selectNeighbors(ordered: readonly Neighbor[], limit: number, vectors: readonly Vector[]): number[] {
  if (ordered.length <= limit) {
    return ordered.map((hit) => hit.id)
  }

  const selected: number[] = []
  const discarded: number[] = []

  for (const candidate of ordered) {
    if (selected.every((id) => squaredDistance(vectors[id], vectors[candidate.id]) > candidate.squaredDistance)) {
      selected.push(candidate.id)

      if (selected.length === limit) {
        return selected
      }
    } else {
      discarded.push(candidate.id)
    }
  }

  return selected.concat(discarded.slice(0, limit - selected.length))
}

function pack(
  graph: number[][][],
  entry: number,
): { links: Links; topLevel: number; byteLength: number; entry: number } {
  const rowOffsets = new Uint32Array(graph.length + 1)

  let rows = 0
  let edges = 0

  for (let id = 0; id < graph.length; id += 1) {
    rows += graph[id].length

    for (const row of graph[id]) {
      edges += row.length
    }

    if (rows > 0xffff_ffff || edges > 0xffff_ffff) {
      throw invalidOptions('HNSW graph offsets must fit into 32 bits')
    }

    rowOffsets[id + 1] = rows
  }

  const edgeOffsets = new Uint32Array(rows + 1)
  const neighbors = new Uint32Array(edges)

  let offset = 0
  let row = 0

  for (const layers of graph) {
    for (const ids of layers) {
      neighbors.set(ids, offset)
      offset += ids.length
      edgeOffsets[++row] = offset
    }
  }

  return {
    entry,
    topLevel: graph[entry].length - 1,
    byteLength: rowOffsets.byteLength + edgeOffsets.byteLength + neighbors.byteLength + ENTRY_ID_BYTES,
    links: (id, level) => {
      const index = rowOffsets[id] + level

      return neighbors.subarray(edgeOffsets[index], edgeOffsets[index + 1])
    },
  }
}

function build(vectors: readonly Vector[], degree: number, buildWidth: number, seed: number): ReturnType<typeof pack> {
  const graph: number[][][] = []
  const links: Links = (id, level) => graph[id][level]
  const draw = seededIntegers(seed)
  const logDegree = Math.log(degree)

  let entry = 0

  for (let id = 0; id < vectors.length; id += 1) {
    const uniform = (draw(2 ** 32) + 1) / 2 ** 32
    const level = Math.floor(-Math.log(uniform) / logDegree)

    graph.push(Array.from({ length: level + 1 }, () => []))

    if (id === 0) {
      continue
    }

    const topLevel = graph[entry].length - 1
    const score: Score = (other) => squaredDistance(vectors[id], vectors[other])

    let nearest = { id: entry, squaredDistance: score(entry) }

    for (let l = topLevel; l > level; l -= 1) {
      nearest = descend(nearest, l, links, score)
    }

    let entries = [nearest]

    for (let l = Math.min(topLevel, level); l >= 0; l -= 1) {
      entries = searchLayer(entries, l, buildWidth, links, score)
      const selected = selectNeighbors(entries, degree, vectors)

      graph[id][l] = selected
      const limit = l === 0 ? 2 * degree : degree

      for (const other of selected) {
        const reverse = graph[other][l]

        reverse.push(id)

        if (reverse.length > limit) {
          const ordered = reverse
            .map((v) => ({ id: v, squaredDistance: squaredDistance(vectors[other], vectors[v]) }))
            .toSorted(compareNeighbors)

          graph[other][l] = selectNeighbors(ordered, limit, vectors)
        }
      }
    }

    if (level > topLevel) {
      entry = id
    }
  }

  return pack(graph, entry)
}

/**
 * Build a static hierarchical navigable small-world graph on full-precision coordinates.
 * Upper layers perform greedy descent, then a best-first base-layer search returns up to k reachable records.
 * Shrinking an outgoing neighborhood may leave a directed edge, so graph reachability can limit full-width recall.
 * See Malkov and Yashunin, Algorithms 1, 2, 4 and 5 (https://arxiv.org/abs/1603.09320).
 * @throws {NearestNeighborsInvalidInputError} With INVALID_VECTORS for an invalid corpus or INVALID_OPTIONS for invalid geometry, seed, or graph offsets.
 */
export function hnsw(vectors: readonly Vector[], options: HnswOptions = {}): HnswIndex {
  const dimensions = corpusDimensions(vectors)
  const size = vectors.length
  const { degree = 16, buildWidth = Math.max(64, degree), seed = 0 } = options

  if (!Number.isSafeInteger(degree) || degree < 2 || !Number.isSafeInteger(buildWidth) || buildWidth < degree) {
    throw invalidOptions('degree must be an integer of at least two and buildWidth must be an integer at least degree')
  }

  if (!isSeed(seed)) {
    throw invalidOptions('seed must be an unsigned 32-bit integer')
  }

  const graph = build(vectors, degree, buildWidth, seed)
  const coordinates = snapshotCoordinates(vectors, dimensions)

  function search(query: Vector, { k, searchWidth = defaultSearchWidth(k, size) }: HnswSearchOptions): SearchResult {
    assertVector(query, dimensions, 'INVALID_QUERY')

    if (!Number.isSafeInteger(searchWidth) || searchWidth < minimumSearchWidth(k, size)) {
      throw invalidOptions('searchWidth must be a positive integer covering k up to the corpus size')
    }

    if (k === 0) {
      return { neighbors: [], candidates: 0 }
    }

    const distances = new Map<number, number>()

    function score(id: number): number {
      const known = distances.get(id)

      if (known !== undefined) {
        return known
      }

      const distance = squaredDistance(query, coordinates, id * dimensions)

      distances.set(id, distance)
      return distance
    }

    let nearest = { id: graph.entry, squaredDistance: score(graph.entry) }

    for (let l = graph.topLevel; l > 0; l -= 1) {
      nearest = descend(nearest, l, graph.links, score)
    }

    const neighbors = searchLayer([nearest], 0, searchWidth, graph.links, score).slice(0, k)

    return { neighbors, candidates: distances.size }
  }

  return Object.freeze({ size, residentBytes: graph.byteLength + coordinates.byteLength, search })
}

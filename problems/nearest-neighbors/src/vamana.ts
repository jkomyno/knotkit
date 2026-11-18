import { invalidOptions } from './errors'
import { seededIntegers, visitedPositions } from './injectables'
import { squaredDistance, type Vector } from './search'

export interface VamanaOptions {
  /** Outgoing degree bound R, capped at the number of other vertices. */
  readonly degree: number
  /** Search list size during construction. At least degree. */
  readonly buildWidth: number
  /** RobustPrune's multiplier on Euclidean distance in the second pass. */
  readonly alpha: number
  /** Unsigned 32-bit seed for initial edges and both traversals. */
  readonly seed: number
}

interface Candidate {
  readonly id: number
  readonly distance: number
  expanded: boolean
}

/** The best L discovered nodes, including ones already expanded. Each ID is scored once per traversal. */
export function frontier(
  width: number,
  score: (id: number) => number,
): {
  add: (id: number) => void
  take: (limit: number) => number[]
} {
  const seen = visitedPositions()
  const pool: Candidate[] = []
  function add(id: number): void {
    if (!seen.add(id)) return
    const distance = score(id)
    let lo = 0
    let hi = pool.length
    while (lo < hi) {
      const m = Math.floor((lo + hi) / 2)
      const other = pool[m]
      if (other.distance < distance || (other.distance === distance && other.id < id)) lo = m + 1
      else hi = m
    }
    if (lo >= width) return
    pool.splice(lo, 0, { id, distance, expanded: false })
    if (pool.length > width) pool.pop()
  }
  function take(limit: number): number[] {
    const next: number[] = []
    for (const node of pool) {
      if (node.expanded) continue
      node.expanded = true
      next.push(node.id)
      if (next.length === limit) break
    }
    return next
  }
  return { add, take }
}

function prune(
  vectors: readonly Vector[],
  id: number,
  candidates: Set<number>,
  degree: number,
  alpha: number,
): number[] {
  candidates.delete(id)
  const ordered = Array.from(candidates, (other) => ({
    id: other,
    distance: squaredDistance(vectors[id], vectors[other]),
  })).toSorted((a, b) => a.distance - b.distance || a.id - b.id)
  const kept: number[] = []
  for (const candidate of ordered) {
    // Comparing squared distances requires squaring the Euclidean multiplier.
    const threshold = candidate.distance / alpha / alpha
    if (kept.some((selected) => squaredDistance(vectors[selected], vectors[candidate.id]) <= threshold)) continue
    kept.push(candidate.id)
    if (kept.length === degree) break
  }
  return kept
}

/** Construct a two-pass directed Vamana graph for a validated nonempty corpus. */
export function buildVamana(vectors: readonly Vector[], options: VamanaOptions): { entry: number; graph: number[][] } {
  const { degree, buildWidth, alpha, seed } = options
  if (!Number.isSafeInteger(degree) || degree < 1 || !Number.isSafeInteger(buildWidth) || buildWidth < degree) {
    throw invalidOptions('degree must be positive and buildWidth must be an integer at least degree')
  }
  if (!Number.isFinite(alpha) || alpha < 1 || !Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
    throw invalidOptions('alpha must be finite and at least one, and seed must be an unsigned 32-bit integer')
  }
  const draw = seededIntegers(seed)
  const n = vectors.length
  const r = Math.min(degree, n - 1)
  const graph = vectors.map((_, id) => {
    const sample = new Set<number>()
    // Floyd sampling on the n - 1 possible non-self neighbors.
    for (let j = n - 1 - r; j < n - 1; j += 1) {
      const v = draw(j + 1)
      sample.add(sample.has(v) ? j : v)
    }
    return Array.from(sample, (i) => (i < id ? i : i + 1))
  })
  const mean = new Float64Array(vectors[0].length)
  for (const v of vectors) for (let d = 0; d < mean.length; d += 1) mean[d] += v[d] / n
  let entry = 0
  let min = Infinity
  for (let i = 0; i < n; i += 1) {
    const distance = squaredDistance(mean, vectors[i])
    if (distance < min) {
      min = distance
      entry = i
    }
  }
  const order = Array.from({ length: n }, (_, i) => i)
  for (const multiplier of [1, alpha]) {
    for (let i = n - 1; i > 0; i -= 1) {
      const j = draw(i + 1)
      const first = order[i]
      order[i] = order[j]
      order[j] = first
    }
    for (const id of order) {
      const queue = frontier(buildWidth, (other) => squaredDistance(vectors[id], vectors[other]))
      queue.add(entry)
      const candidates = new Set(graph[id])
      for (let nodes = queue.take(1); nodes.length; nodes = queue.take(1)) {
        const node = nodes[0]
        candidates.add(node)
        for (const neighbor of graph[node]) queue.add(neighbor)
      }
      graph[id] = prune(vectors, id, candidates, r, multiplier)
      for (const other of graph[id]) {
        const reverse = graph[other]
        if (reverse.includes(id)) continue
        reverse.push(id)
        if (reverse.length > r) graph[other] = prune(vectors, other, new Set(reverse), r, multiplier)
      }
    }
  }
  connectComponents(graph, entry, r)
  return { entry, graph }
}

// Ties (especially duplicate vectors) can leave parts of a pruned graph unreachable from its entry.
// The last node of each BFS has no BFS-tree children. Replacing one of its edges preserves every
// already-discovered tree path and gives the next component a path from the entry, even at degree one.
function connectComponents(graph: number[][], entry: number, degree: number): void {
  const reached = new Uint8Array(graph.length)
  const queue = [entry]
  reached[entry] = 1
  let next = 0
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const links = graph[queue[cursor]]
    for (const id of links) {
      if (reached[id]) continue
      reached[id] = 1
      queue.push(id)
    }
    if (cursor + 1 < queue.length || queue.length === graph.length) continue
    while (reached[next]) next += 1
    if (links.length === degree) links.pop()
    links.push(next)
    reached[next] = 1
    queue.push(next)
  }
}

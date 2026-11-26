import { type RandomSource, uniformInt } from 'knotkit/prng'
import { boruvkaStep, withoutSelfLoops } from './boruvka-step'
import { type EdgeList, inducedEdgeList, touchedVertexCount } from './edge-list'
import type { EdgeOrder } from './edge-order'
import { connectsWithin, forestPathMaxima } from './forest-paths'
import { lightestRepresentatives } from './representatives'

/** The constants Algorithm 2 and the certificate procedure leave to the implementer. */
export interface CertificateParameters {
  /**
   * Borůvka phases run, at least one, until the contracted graph has this many
   * edges per non-isolated vertex. Algorithm 2 fixes its phase count `k` only
   * so that `C·√(m·n′) ≤ 3m/8`, a condition on `m / n′`; this states it directly.
   */
  readonly density: number
  /** Blocks `t` in a certificate call at recursion depth `depth` (from 1); the call runs `t` rounds per block. */
  readonly blocks: (depth: number) => number
  /** Covering threshold `r` at `depth`; each vertex declares up to `r²` edges per batch. */
  readonly portalThreshold: (depth: number) => number
}

/** What one {@link certificateForest} run did, for the demo and the benchmark. */
export interface CertificateStats {
  /** Weight comparisons across the whole run. */
  readonly comparisons: number
  /** Borůvka phases run, across every exact call. */
  readonly boruvkaPhases: number
  /** Certificate calls, at every recursion depth. */
  readonly certificateCalls: number
  /** Deepest certificate recursion level reached. */
  readonly deepestLevel: number
  /** Edges that took the project action into a child certificate call. */
  readonly projectedEdges: number
  /** Edges a certificate forest proved redundant and the recursion dropped. */
  readonly filteredEdges: number
  /**
   * For each level of the outermost recursion that ran a certificate, the
   * edges every recursive call receives, `|F| + |U(F)| + Σ|Eᵢ|`, over the
   * contracted graph's edge count. Theorem 4.1 needs each to be at most 1/2.
   */
  readonly shrink: readonly number[]
}

interface Context {
  readonly order: EdgeOrder
  readonly parameters: CertificateParameters
  readonly random: RandomSource
  boruvkaPhases: number
  certificateCalls: number
  deepestLevel: number
  projectedEdges: number
  filteredEdges: number
}

/** Edges handed to exact MSF calls by one certificate recursion, the `Σ|Eᵢ|` of Lemma 3.1. */
interface ExactCallTally {
  edges: number
}

/** An edge list whose edges carry their projection records: the heavier spoke id used at each earlier level. */
interface Instance extends EdgeList {
  readonly record: readonly (readonly number[])[]
}

interface Certificate {
  /** Local edges of the certificate forest F. */
  readonly forest: number[]
  /** Local edges that failed an admissibility test, with the level of their first invalid projection. */
  readonly rejected: number[]
  readonly rejectedLevel: number[]
}

const NO_PROJECTIONS: readonly number[] = []

/**
 * Algorithm 2 of Khanna, Putterman and Song, "A Deterministic Linear Time
 * Algorithm for Minimum Spanning Tree" (2026): contract with Borůvka phases,
 * build a certificate forest F, drop every edge F supports, and recurse on
 * what is left. Returns the minimum spanning forest as input edge ids, and
 * appends the shrink of each outer level to `shrink` when given.
 */
function minimumSpanningForest(input: EdgeList, context: Context, shrink?: number[]): number[] {
  const spanning: number[] = []

  let graph = withoutSelfLoops(input)

  do {
    graph = boruvkaStep(graph, context.order, spanning)
    context.boruvkaPhases += 1
  } while (graph.u.length > 0 && touchedVertexCount(graph) * context.parameters.density > graph.u.length)

  if (graph.u.length === 0) {
    return spanning
  }

  const contracted = inducedEdgeList(
    graph,
    Array.from(graph.u, (_vertex, edge) => edge),
  )
  const tally: ExactCallTally = { edges: 0 }
  const { forest } = certify(
    { ...contracted, record: Array.from(contracted.u, () => NO_PROJECTIONS) },
    1,
    context,
    tally,
  )
  const inForest = new Uint8Array(contracted.u.length)

  for (const edge of forest) {
    inForest[edge] = 1
  }

  const outside = Array.from(contracted.u, (_vertex, edge) => edge).filter((edge) => inForest[edge] === 0)
  const maxima = forestPathMaxima(
    contracted.vertexCount,
    contracted.u,
    contracted.v,
    contracted.id,
    forest,
    Int32Array.from(outside, (edge) => contracted.u[edge]),
    Int32Array.from(outside, (edge) => contracted.v[edge]),
    context.order,
  )
  const kept: number[] = [...forest]

  outside.forEach((edge, query) => {
    if (!connectsWithin(maxima[query], contracted.id[edge], context.order)) {
      kept.push(edge)
    }
  })

  context.filteredEdges += contracted.u.length - kept.length
  shrink?.push((kept.length + tally.edges) / contracted.u.length)
  spanning.push(...minimumSpanningForest(inducedEdgeList(contracted, kept), context, shrink))

  return spanning
}

/** An exact MSF call on a subset of the instance's edges, mapped back to local edges. */
function exactForest(instance: Instance, edges: readonly number[], context: Context, tally: ExactCallTally): number[] {
  const local = new Map<number, number>()

  for (const edge of edges) {
    local.set(instance.id[edge], edge)
  }

  tally.edges += edges.length

  return minimumSpanningForest(inducedEdgeList(instance, edges), context).map((id) => local.get(id)!)
}

/**
 * The `quota` lightest group representatives of one vertex in a single scan,
 * for depth 1, where no edge has a projection record and an admissibility
 * test costs nothing. Lemma 3.3's halving exists only to save tests; with
 * none to save, a scan spends `O(deg · log quota)` comparisons instead of the
 * selection's larger constant.
 */
function lightestByScan(
  edges: Int32Array,
  start: number,
  end: number,
  vertex: number,
  quota: number,
  instance: Instance,
  groupBest: Int32Array,
  order: EdgeOrder,
): number[] {
  const { u, v, id } = instance
  const groups: number[] = []

  for (let slot = start; slot < end; slot += 1) {
    const edge = edges[slot]
    const group = u[edge] === vertex ? v[edge] : u[edge]
    const best = groupBest[group]

    if (best === -1) {
      groupBest[group] = edge
      groups.push(group)
    } else if (order.before(id[edge], id[best])) {
      groupBest[group] = edge
    }
  }

  const chosen: number[] = []

  for (const group of groups) {
    const edge = groupBest[group]

    groupBest[group] = -1

    if (chosen.length === quota && !order.before(id[edge], id[chosen[quota - 1]])) {
      continue
    }

    if (chosen.length === quota) {
      chosen.pop()
    }

    let low = 0
    let high = chosen.length

    while (low < high) {
      const middle = (low + high) >> 1

      if (order.before(id[edge], id[chosen[middle]])) {
        high = middle
      } else {
        low = middle + 1
      }
    }

    chosen.splice(low, 0, edge)
  }

  return chosen
}

/** Algorithm 1: the certificate procedure at recursion level `depth`. */
function certify(instance: Instance, depth: number, context: Context, tally: ExactCallTally): Certificate {
  const { vertexCount, u, v, id, record } = instance
  const { order, parameters } = context
  const edgeCount = u.length
  const rejected: number[] = []
  const rejectedLevel: number[] = []

  let forest: number[] = []

  context.certificateCalls += 1
  context.deepestLevel = Math.max(context.deepestLevel, depth)

  if (edgeCount === 0) {
    return { forest, rejected, rejectedLevel }
  }

  const blocks = Math.max(1, parameters.blocks(depth))
  const threshold = Math.max(1, parameters.portalThreshold(depth))
  const quota = threshold * threshold
  const rounds = blocks * blocks
  const roundOf = new Int32Array(edgeCount)
  const roundStart = new Int32Array(rounds + 1)

  // Lemma 3.11 proves a schedule exists by averaging over uniform random ones; this draws one.
  for (let edge = 0; edge < edgeCount; edge += 1) {
    roundOf[edge] = rounds === 1 ? 0 : uniformInt(context.random, rounds)
    roundStart[roundOf[edge] + 1] += 1
  }

  for (let round = 0; round < rounds; round += 1) {
    roundStart[round + 1] += roundStart[round]
  }

  const schedule = new Int32Array(edgeCount)
  const roundCursor = roundStart.slice(0, rounds)

  for (let edge = 0; edge < edgeCount; edge += 1) {
    schedule[roundCursor[roundOf[edge]]] = edge
    roundCursor[roundOf[edge]] += 1
  }

  const spoke = new Int32Array(vertexCount).fill(-1)
  const portalOf = new Int32Array(vertexCount).fill(-1)
  const tested = new Int8Array(edgeCount)
  const groupBest = new Int32Array(vertexCount).fill(-1)
  const incidentStart = new Int32Array(vertexCount + 1)
  const uncovered = new Int32Array(vertexCount)
  const selectedAt = new Int32Array(vertexCount).fill(-1)
  const replaceForest = (edges: readonly number[]): void => {
    forest = exactForest(instance, edges, context, tally)
  }
  const admissible = (edge: number): boolean => {
    if (tested[edge] === 0) {
      tested[edge] = 1
      const projections = record[edge]

      for (let level = 0; level < projections.length; level += 1) {
        if (order.before(id[edge], projections[level])) {
          tested[edge] = 2
          rejected.push(edge)
          rejectedLevel.push(level + 1)
          break
        }
      }
    }

    return tested[edge] === 1
  }
  const project = (edges: readonly number[], bounds: readonly number[]): void => {
    const label = new Int32Array(vertexCount).fill(-1)

    let childVertices = 0
    const relabel = (vertex: number): number => {
      if (label[vertex] === -1) {
        label[vertex] = childVertices
        childVertices += 1
      }

      return label[vertex]
    }
    const childU = Int32Array.from(edges, (edge) => relabel(portalOf[u[edge]]))
    const childV = Int32Array.from(edges, (edge) => relabel(portalOf[v[edge]]))
    const child: Instance = {
      vertexCount: childVertices,
      u: childU,
      v: childV,
      id: Int32Array.from(edges, (edge) => id[edge]),
      record: edges.map((edge, index) => [...record[edge], bounds[index]]),
    }

    context.projectedEdges += edges.length
    const outcome = certify(child, depth + 1, context, tally)
    const merged = [...forest, ...outcome.forest.map((edge) => edges[edge])]

    outcome.rejected.forEach((edge, index) => {
      if (outcome.rejectedLevel[index] === depth) {
        merged.push(edges[edge])
      } else {
        rejected.push(edges[edge])
        rejectedLevel.push(outcome.rejectedLevel[index])
      }
    })

    replaceForest(merged)
  }
  const processBatch = (batch: readonly number[]): void => {
    incidentStart.fill(0)

    for (const edge of batch) {
      incidentStart[u[edge] + 1] += 1
      incidentStart[v[edge] + 1] += 1
    }

    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      incidentStart[vertex + 1] += incidentStart[vertex]
    }

    const incident = new Int32Array(incidentStart[vertexCount])
    const cursor = incidentStart.slice(0, vertexCount)

    for (const edge of batch) {
      incident[cursor[u[edge]]] = edge
      cursor[u[edge]] += 1
      incident[cursor[v[edge]]] = edge
      cursor[v[edge]] += 1
    }

    const declared: number[] = []
    const isDeclared = new Uint8Array(edgeCount)
    const fullVertices: number[] = []
    const fullEdges: number[][] = []

    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      const start = incidentStart[vertex]
      const end = incidentStart[vertex + 1]

      if (start === end) {
        continue
      }

      const other = (edge: number): number => (u[edge] === vertex ? v[edge] : u[edge])
      const chosen =
        depth === 1
          ? lightestByScan(incident, start, end, vertex, quota, instance, groupBest, order)
          : lightestRepresentatives(incident.subarray(start, end), quota, other, admissible, id, order)

      for (const edge of chosen) {
        if (isDeclared[edge] === 0) {
          isDeclared[edge] = 1
          declared.push(edge)
        }
      }

      if (chosen.length === quota) {
        fullVertices.push(vertex)
        fullEdges.push(chosen)
      }
    }

    replaceForest([...forest, ...declared])

    const neighbourOf = (set: number, index: number): number => {
      const edge = fullEdges[set][index]

      return u[edge] === fullVertices[set] ? v[edge] : u[edge]
    }
    const memberStart = new Int32Array(vertexCount + 1)

    for (let set = 0; set < fullVertices.length; set += 1) {
      for (let index = 0; index < quota; index += 1) {
        memberStart[neighbourOf(set, index) + 1] += 1
      }
    }

    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      memberStart[vertex + 1] += memberStart[vertex]
      uncovered[vertex] = memberStart[vertex + 1] - memberStart[vertex]
    }

    const memberOf = new Int32Array(memberStart[vertexCount])
    const memberCursor = memberStart.slice(0, vertexCount)

    for (let set = 0; set < fullVertices.length; set += 1) {
      for (let index = 0; index < quota; index += 1) {
        const neighbour = neighbourOf(set, index)

        memberOf[memberCursor[neighbour]] = set
        memberCursor[neighbour] += 1
      }
    }

    const covered = new Uint8Array(fullVertices.length)

    let selected = 0
    const selectPortal = (portal: number): void => {
      selectedAt[portal] = selected
      selected += 1

      for (let slot = memberStart[portal]; slot < memberStart[portal + 1]; slot += 1) {
        const set = memberOf[slot]

        if (covered[set] === 0) {
          covered[set] = 1

          for (let index = 0; index < quota; index += 1) {
            uncovered[neighbourOf(set, index)] -= 1
          }
        }
      }
    }

    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      if (uncovered[vertex] >= threshold && selectedAt[vertex] === -1) {
        selectPortal(vertex)
      }
    }

    for (let set = 0; set < fullVertices.length; set += 1) {
      if (covered[set] === 0) {
        selectPortal(neighbourOf(set, 0))
      }
    }

    for (let set = 0; set < fullVertices.length; set += 1) {
      const vertex = fullVertices[set]

      let earliest = -1

      for (let index = 0; index < quota; index += 1) {
        const at = selectedAt[neighbourOf(set, index)]

        if (at !== -1 && (earliest === -1 || at < selectedAt[neighbourOf(set, earliest)])) {
          earliest = index
        }
      }

      const candidate = fullEdges[set][earliest]

      if (spoke[vertex] === -1 || order.before(id[candidate], id[spoke[vertex]])) {
        spoke[vertex] = candidate
        portalOf[vertex] = neighbourOf(set, earliest)
      }
    }

    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      selectedAt[vertex] = -1
    }
  }

  for (let block = 0; block < blocks; block += 1) {
    const batch: number[] = []

    for (let round = 0; round < blocks; round += 1) {
      const candidates: number[] = []
      const candidateBounds: number[] = []
      const scheduled = block * blocks + round

      for (let slot = roundStart[scheduled]; slot < roundStart[scheduled + 1]; slot += 1) {
        const edge = schedule[slot]
        const left = u[edge]
        const right = v[edge]

        if (spoke[left] === -1 || spoke[right] === -1 || portalOf[left] === portalOf[right]) {
          batch.push(edge)
        } else {
          candidates.push(edge)
          candidateBounds.push(order.heavier(id[spoke[left]], id[spoke[right]]))
        }
      }

      const projected: number[] = []
      const bounds: number[] = []

      if (candidates.length > 0) {
        const maxima = forestPathMaxima(
          vertexCount,
          u,
          v,
          id,
          forest,
          Int32Array.from(candidates, (edge) => u[edge]),
          Int32Array.from(candidates, (edge) => v[edge]),
          order,
        )

        candidates.forEach((edge, query) => {
          if (connectsWithin(maxima[query], candidateBounds[query], order)) {
            batch.push(edge)
          } else {
            projected.push(edge)
            bounds.push(candidateBounds[query])
          }
        })
      }

      if (projected.length > 0) {
        project(projected, bounds)
      }
    }

    if (batch.length > 0) {
      processBatch(batch)
    }
  }

  return { forest, rejected, rejectedLevel }
}

/** Run Algorithm 2 over `graph` and return its minimum spanning forest as input edge ids. */
export function certificateForest(
  graph: EdgeList,
  order: EdgeOrder,
  parameters: CertificateParameters,
  random: RandomSource,
): { readonly forest: number[]; readonly stats: CertificateStats } {
  const context: Context = {
    order,
    parameters,
    random,
    boruvkaPhases: 0,
    certificateCalls: 0,
    deepestLevel: 0,
    projectedEdges: 0,
    filteredEdges: 0,
  }
  const shrink: number[] = []
  const forest = minimumSpanningForest(graph, context, shrink)
  const { boruvkaPhases, certificateCalls, deepestLevel, projectedEdges, filteredEdges } = context

  return {
    forest,
    stats: {
      comparisons: order.comparisons(),
      boruvkaPhases,
      certificateCalls,
      deepestLevel,
      projectedEdges,
      filteredEdges,
      shrink,
    },
  }
}

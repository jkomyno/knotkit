import type { RandomSource } from 'knotkit/prng'
import { uniformInt } from 'knotkit/prng'
import type { Graph } from '../graph'
import type { DisjointSetFactory } from '../injection'
import type { CutPartitions } from '../min-cut-result'

/** A multigraph whose vertices each retain their original-vertex membership. */
export interface ContractedGraph {
  readonly vertexCount: number
  readonly edgeU: Int32Array
  readonly edgeV: Int32Array
  readonly members: readonly (readonly number[])[]
}

/** Cut candidate internal to one top-level trial. */
export interface CutCandidate {
  readonly cutSize: number
  readonly partitions: CutPartitions
}

/** Add singleton original-vertex memberships to a public graph. */
export function initialContractedGraph(graph: Graph): ContractedGraph {
  return {
    vertexCount: graph.vertexCount,
    edgeU: graph.edgeU,
    edgeV: graph.edgeV,
    members: Array.from({ length: graph.vertexCount }, (_unused, vertex) => [vertex]),
  }
}

function normalizePartitions(leftMembers: readonly number[], rightMembers: readonly number[]): CutPartitions {
  let left = leftMembers.toSorted((a, b) => a - b)
  let right = rightMembers.toSorted((a, b) => a - b)

  if (right[0] === 0) {
    ;[left, right] = [right, left]
  }

  return Object.freeze([Object.freeze(left), Object.freeze(right)])
}

/**
 * Contract uniformly selected surviving multiedges until `targetVertexCount`
 * supervertices remain, and materialize the result as a fresh graph.
 *
 * Sampling draws from the static edge list and lets the disjoint set reject
 * edges already internal to one component, so every surviving parallel edge
 * keeps an equal chance of selection. The expected number of draws is
 * `O(m)` per contraction and the materialization pass is `O(n + m)`.
 *
 * Does not mutate `graph`. The returned graph shares nothing with it, so a
 * caller can contract the same source repeatedly, which is what the
 * Karger-Stein branches do.
 */
export function contractTo(
  graph: ContractedGraph,
  targetVertexCount: number,
  random: RandomSource,
  disjointSet: DisjointSetFactory,
): ContractedGraph {
  const components = disjointSet(graph.vertexCount)

  while (components.setCount > targetVertexCount) {
    const edge = uniformInt(random, graph.edgeU.length)

    components.unite(graph.edgeU[edge], graph.edgeV[edge])
  }

  // Number the surviving components in first-seen vertex order, and record
  // every original vertex's new id so the edge pass below is a plain array
  // read rather than a map lookup that could in principle miss.
  const contractedOf = new Int32Array(graph.vertexCount)
  const rootToVertex = new Map<number, number>()
  const contractedMembers: number[][] = []

  for (let vertex = 0; vertex < graph.vertexCount; vertex += 1) {
    const root = components.find(vertex)

    let contractedVertex = rootToVertex.get(root)

    if (contractedVertex === undefined) {
      contractedVertex = contractedMembers.length
      rootToVertex.set(root, contractedVertex)
      contractedMembers.push([])
    }

    contractedOf[vertex] = contractedVertex
    contractedMembers[contractedVertex].push(...graph.members[vertex])
  }

  const edgeU = new Int32Array(graph.edgeU.length)
  const edgeV = new Int32Array(graph.edgeV.length)

  let survivingEdges = 0

  for (let edge = 0; edge < graph.edgeU.length; edge += 1) {
    const u = contractedOf[graph.edgeU[edge]]
    const v = contractedOf[graph.edgeV[edge]]

    if (u !== v) {
      edgeU[survivingEdges] = u
      edgeV[survivingEdges] = v
      survivingEdges += 1
    }
  }

  return {
    vertexCount: contractedMembers.length,
    edgeU: edgeU.slice(0, survivingEdges),
    edgeV: edgeV.slice(0, survivingEdges),
    members: contractedMembers,
  }
}

/** Materialize a cut from a Boolean right-side marker over current supervertices. */
export function cutFromSides(graph: ContractedGraph, rightSide: readonly boolean[], cutSize: number): CutCandidate {
  const left: number[] = []
  const right: number[] = []

  for (let vertex = 0; vertex < graph.vertexCount; vertex += 1) {
    ;(rightSide[vertex] ? right : left).push(...graph.members[vertex])
  }

  return { cutSize, partitions: normalizePartitions(left, right) }
}

/** Read the only cut remaining in a graph contracted to two supervertices. */
export function remainingCut(graph: ContractedGraph): CutCandidate {
  return cutFromSides(graph, [false, true], graph.edgeU.length)
}

function compareNumbers(left: readonly number[], right: readonly number[]): number {
  const commonLength = Math.min(left.length, right.length)

  for (let index = 0; index < commonLength; index += 1) {
    if (left[index] !== right[index]) {
      return left[index] - right[index]
    }
  }

  return left.length - right.length
}

/** Deterministically choose between equal-size cuts. */
export function betterCut(left: CutCandidate, right: CutCandidate): CutCandidate {
  if (left.cutSize !== right.cutSize) {
    return left.cutSize < right.cutSize ? left : right
  }

  const leftOrder = compareNumbers(left.partitions[0], right.partitions[0])

  if (leftOrder !== 0) {
    return leftOrder < 0 ? left : right
  }

  return compareNumbers(left.partitions[1], right.partitions[1]) <= 0 ? left : right
}

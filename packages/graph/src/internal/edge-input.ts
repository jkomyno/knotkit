import type { GraphEdges, GraphOptions } from '../graph'
import { allocate, assertEdge, failCapacity, failEdge, failParallelEdge, type GraphShape } from './validation'

/**
 * Edges in canonical order: ascending by source, then by target, with parallel
 * copies in insertion order. An undirected edge is stored once with
 * `source <= target`, and a simple graph holds one copy per pair.
 *
 * Every layout builds from this one shape, so the validation, ordering, and
 * all-or-nothing rules of construction hold once for all three.
 */
export interface EdgeColumns {
  readonly sources: Int32Array
  readonly targets: Int32Array
  readonly weights: Float64Array | undefined
  readonly count: number
}

const INITIAL_CAPACITY = 16

/**
 * A counting sort is linear but allocates a bucket per vertex, so it runs only
 * while the vertex count stays within twice the edge count plus this slack.
 */
const COUNTING_SORT_SLACK = 1024

/** Columns staged in insertion order, before sorting. */
interface Staging {
  sources: Int32Array
  targets: Int32Array
  weights: Float64Array | undefined
  count: number
}

/**
 * Validate `edges` against `shape` and return them in canonical order.
 *
 * Behaves as if each edge were added in order: the first edge that a sequence
 * of `addEdge` calls would reject decides the error, and no graph is built.
 * `O(n + m)` through a counting sort, or `O(m log m)` when the vertex count
 * dwarfs the edge count.
 */
export function normalizeEdges(shape: GraphShape, edges: GraphOptions['edges'], operation: string): EdgeColumns {
  const staging: Staging = {
    sources: new Int32Array(0),
    targets: new Int32Array(0),
    weights: shape.weighted ? new Float64Array(0) : undefined,
    count: 0,
  }

  try {
    stage(shape, edges, staging, operation)
  } catch (error) {
    // The staged prefix holds every edge before the rejected one. On a simple
    // graph a conflicting repeat among them wins, because a sequence of
    // `addEdge` calls would have stopped there first.
    if (!shape.parallelEdges) {
      canonicalizeOrFail(shape, staging, operation)
    }

    throw error
  }

  return canonicalizeOrFail(shape, staging, operation)
}

/**
 * Order the staged edges, surfacing a refused allocation as
 * `MAX_CAPACITY_EXCEEDED`. No caller code runs here, so every `RangeError` is
 * the runtime's; an error a caller's iterable throws surfaces from `stage`
 * unchanged.
 */
function canonicalizeOrFail(shape: GraphShape, staging: Staging, operation: string): EdgeColumns {
  return allocate(() => canonicalize(shape, staging, operation), operation)
}

function stage(shape: GraphShape, edges: GraphOptions['edges'], staging: Staging, operation: string): void {
  if (edges === undefined) {
    return
  }

  // A function can implement `[Symbol.iterator]` too, so a callable iterable is still an iterable.
  if (edges === null || (typeof edges !== 'object' && typeof edges !== 'function')) {
    failEdges(operation)
  }

  if (isColumns(edges)) {
    stageColumns(shape, edges, staging, operation)
    return
  }

  if (typeof (edges as Partial<Iterable<unknown>>)[Symbol.iterator] !== 'function') {
    failEdges(operation)
  }

  grow(staging, INITIAL_CAPACITY, operation)
  let index = 0

  for (const tuple of edges) {
    if (!Array.isArray(tuple) || (tuple.length !== 2 && tuple.length !== 3)) {
      failEdge(`requires edge ${index} to be a [from, to] or [from, to, weight] tuple`, operation)
    }

    push(shape, staging, tuple[0], tuple[1], tuple.length === 3, tuple[2], operation)
    index += 1
  }
}

function failEdges(operation: string): never {
  failEdge(
    'requires edges to be an iterable of [from, to] or [from, to, weight] tuples, or a columns record',
    operation,
  )
}

function stageColumns(shape: GraphShape, columns: GraphEdges, staging: Staging, operation: string): void {
  const { sources, targets, weights } = columns
  const count = sources?.length

  if (typeof count !== 'number' || targets?.length !== count) {
    failEdge('requires edge columns of equal length', operation)
  }

  const hasWeights = weights !== undefined && weights !== null

  if (hasWeights && weights.length !== count) {
    failEdge('requires the weights column to match the edge columns in length', operation)
  }

  grow(staging, count, operation)

  for (let index = 0; index < count; index += 1) {
    push(shape, staging, sources[index], targets[index], hasWeights, hasWeights ? weights[index] : undefined, operation)
  }
}

function push(
  shape: GraphShape,
  staging: Staging,
  rawFrom: unknown,
  rawTo: unknown,
  hasWeight: boolean,
  rawWeight: unknown,
  operation: string,
): void {
  const weight = assertEdge(shape, rawFrom, rawTo, hasWeight, rawWeight, operation)

  let from = rawFrom as number
  let to = rawTo as number

  if (!shape.directed && from > to) {
    const swap = from

    from = to
    to = swap
  }

  if (staging.count === staging.sources.length) {
    grow(staging, staging.count * 2, operation)
  }

  staging.sources[staging.count] = from
  staging.targets[staging.count] = to

  if (staging.weights !== undefined) {
    staging.weights[staging.count] = weight
  }

  staging.count += 1
}

function grow(staging: Staging, capacity: number, operation: string): void {
  if (capacity >= 2 ** 31) {
    failCapacity(operation, `${capacity} edges exceed the 2 ** 31 - 1 arc limit`)
  }

  const next = Math.max(capacity, INITIAL_CAPACITY)

  allocate(() => {
    const sources = new Int32Array(next)
    const targets = new Int32Array(next)

    sources.set(staging.sources.subarray(0, staging.count))
    targets.set(staging.targets.subarray(0, staging.count))
    staging.sources = sources
    staging.targets = targets

    if (staging.weights !== undefined) {
      const weights = new Float64Array(next)

      weights.set(staging.weights.subarray(0, staging.count))
      staging.weights = weights
    }
  }, operation)
}

function canonicalize(shape: GraphShape, staging: Staging, operation: string): EdgeColumns {
  const { sources, targets, weights, count } = staging
  const order = sortedOrder(sources, targets, count, shape.vertexCount)

  if (shape.parallelEdges) {
    return gather(staging, order, count)
  }

  const keep = new Int32Array(count)

  let kept = 0
  let conflict = -1

  for (let position = 0; position < count; position += 1) {
    const index = order === undefined ? position : order[position]

    if (kept > 0) {
      const previous = keep[kept - 1]

      if (sources[previous] === sources[index] && targets[previous] === targets[index]) {
        if (weights !== undefined && weights[previous] !== weights[index] && (conflict === -1 || index < conflict)) {
          conflict = index
        }

        continue
      }
    }

    keep[kept] = index
    kept += 1
  }

  if (conflict !== -1) {
    failParallelEdge(sources[conflict], targets[conflict], operation)
  }

  return gather(staging, order === undefined && kept === count ? undefined : keep, kept)
}

/**
 * The insertion indices in canonical order, or `undefined` when the staged
 * edges are already canonical, which is what a layout conversion or a decoded
 * artifact hands in.
 */
function sortedOrder(
  sources: Int32Array,
  targets: Int32Array,
  count: number,
  vertexCount: number,
): Int32Array | undefined {
  let sorted = true

  for (let index = 1; index < count && sorted; index += 1) {
    const delta = sources[index] - sources[index - 1]

    sorted = delta > 0 || (delta === 0 && targets[index] >= targets[index - 1])
  }

  if (sorted) {
    return undefined
  }

  const bucketsFit = vertexCount <= 2 * count + COUNTING_SORT_SLACK

  if (!bucketsFit) {
    return Int32Array.from({ length: count }, (_, index) => index).toSorted(
      (left, right) => sources[left] - sources[right] || targets[left] - targets[right] || left - right,
    )
  }

  const byTarget = bucketSort(targets, count, vertexCount, undefined)

  return bucketSort(sources, count, vertexCount, byTarget)
}

/** One stable counting-sort pass of `within` (or of `0 … count - 1`) by `keys`. */
function bucketSort(keys: Int32Array, count: number, vertexCount: number, within: Int32Array | undefined): Int32Array {
  const starts = new Int32Array(vertexCount + 1)

  for (let index = 0; index < count; index += 1) {
    starts[keys[index] + 1] += 1
  }

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    starts[vertex + 1] += starts[vertex]
  }

  const order = new Int32Array(count)

  for (let position = 0; position < count; position += 1) {
    const index = within === undefined ? position : within[position]

    order[starts[keys[index]]] = index
    starts[keys[index]] += 1
  }

  return order
}

/** Copy the staged edges at `picks` (or the whole staged prefix) into exact-length columns. */
function gather(staging: Staging, picks: Int32Array | undefined, kept: number): EdgeColumns {
  const { sources, targets, weights } = staging
  const outSources = new Int32Array(kept)
  const outTargets = new Int32Array(kept)
  const outWeights = weights === undefined ? undefined : new Float64Array(kept)

  if (picks === undefined) {
    outSources.set(sources.subarray(0, kept))
    outTargets.set(targets.subarray(0, kept))

    if (weights !== undefined) {
      outWeights?.set(weights.subarray(0, kept))
    }
  } else {
    for (let position = 0; position < kept; position += 1) {
      const index = picks[position]

      outSources[position] = sources[index]
      outTargets[position] = targets[index]

      if (outWeights !== undefined && weights !== undefined) {
        outWeights[position] = weights[index]
      }
    }
  }

  return { sources: outSources, targets: outTargets, weights: outWeights, count: kept }
}

function isColumns(edges: object): edges is GraphEdges {
  return (
    typeof (edges as Partial<Iterable<unknown>>)[Symbol.iterator] !== 'function' &&
    'sources' in edges &&
    'targets' in edges
  )
}

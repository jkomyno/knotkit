import type { Bitset, BitsetFactory } from 'knotkit/bitset'
import type { DequeFactory } from 'knotkit/deque'
import type { Graph } from 'knotkit/graph'
import { LIVENESS_STORAGE } from './injectables'
import type { LivenessStorage } from './injection'

export interface BasicBlock {
  /** Variables read before their first assignment in this block. */
  readonly uses: readonly number[]
  /** All variables assigned in this block, including those used before assignment. */
  readonly defines: readonly number[]
  readonly successors: readonly number[]
}

export interface ControlFlow {
  readonly graph: Pick<Graph, 'vertexCount' | 'forEachNeighbor' | 'forEachPredecessor'>
  readonly uses: readonly Bitset[]
  readonly defines: readonly Bitset[]
  readonly bitset: BitsetFactory
  readonly deque: DequeFactory
}

/** Prepare a directed CFG with one vertex per block, including disconnected blocks.
 * @throws {GraphInvalidInputError} INVALID_VERTEX for an out-of-range successor.
 * @throws {BitsetInvalidInputError} INVALID_ID for a variable outside the unsigned 32-bit domain.
 */
export function prepareControlFlow(
  blocks: readonly BasicBlock[],
  storage: LivenessStorage = LIVENESS_STORAGE,
): ControlFlow {
  return {
    graph: storage.graph({
      vertexCount: blocks.length,
      directed: true,
      weighted: false,
      selfLoops: true,
      edges: blocks.flatMap((block, from) => block.successors.map((to) => [from, to] as const)),
    }),
    uses: blocks.map(({ uses }) => storage.bitset({ items: uses })),
    defines: blocks.map(({ defines }) => storage.bitset({ items: defines })),
    bitset: storage.bitset,
    deque: storage.deque,
  }
}

export interface LivenessResult {
  readonly liveIn: readonly Bitset[]
  readonly liveOut: readonly Bitset[]
  /** Number of block transfer evaluations, including evaluations that added no facts. */
  readonly evaluations: number
}

// Both schedules use in-place updates and the same initial order. Only IN
// is read by predecessors, but OUT can grow even if this block kills every new fact.
function analysis(flow: ControlFlow) {
  const liveIn = flow.uses.map(() => flow.bitset())
  const liveOut = flow.uses.map(() => flow.bitset())
  let evaluations = 0
  function evaluate(block: number): boolean {
    evaluations++
    const out = liveOut[block]
    flow.graph.forEachNeighbor(block, (next) => {
      out.addAll(liveIn[next])
    })
    const input = flow.bitset({ items: out })
    input.deleteAll(flow.defines[block])
    input.addAll(flow.uses[block])
    const changed = input.size > liveIn[block].size
    liveIn[block] = input
    return changed
  }
  const result = (): LivenessResult => ({ liveIn, liveOut, evaluations })
  return { evaluate, result }
}

/** Sweep all blocks in descending ID order until one complete pass adds no IN facts. */
export function fullSweepLiveness(flow: ControlFlow): LivenessResult {
  const { evaluate, result } = analysis(flow)
  let changed: boolean
  do {
    changed = false
    for (let block = flow.graph.vertexCount - 1; block >= 0; block--) {
      changed = evaluate(block) || changed
    }
  } while (changed)
  return result()
}

/** Seed every block once. On an IN change, enqueue its predecessors that are not already pending. */
export function worklistLiveness(flow: ControlFlow): LivenessResult {
  const { evaluate, result } = analysis(flow)
  const queue = flow.deque()
  const pending = new Uint8Array(flow.graph.vertexCount)
  function enqueue(block: number): void {
    if (pending[block] === 0) {
      queue.pushBack(block)
      pending[block] = 1
    }
  }
  for (let block = flow.graph.vertexCount - 1; block >= 0; block--) {
    enqueue(block)
  }
  while (queue.size > 0) {
    const block = queue.popFront()
    pending[block] = 0
    if (evaluate(block)) {
      flow.graph.forEachPredecessor(block, enqueue)
    }
  }
  return result()
}

export const LIVENESS_SOLVERS: Readonly<Record<'full-sweep' | 'worklist', (flow: ControlFlow) => LivenessResult>> =
  Object.freeze({ 'full-sweep': fullSweepLiveness, worklist: worklistLiveness })

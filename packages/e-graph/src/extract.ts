import { minBinaryHeap } from 'knotkit/heap'
import { EGraphInvalidInputError } from './errors'

/** A finite expression. Repeated children can share the same result object. */
export interface EGraphExpression<Op extends string> {
  readonly operator: Op
  readonly children: readonly EGraphExpression<Op>[]
  /** Local operator cost plus the cost of each child occurrence in order. */
  readonly cost: number
}

export interface Alternative<Op extends string> {
  readonly owner: number
  readonly operator: Op
  readonly children: readonly number[]
}

interface Candidate<Op extends string> {
  readonly node: number
  readonly expression: EGraphExpression<Op>
}

// A class settles once. An alternative enters the heap once all its children
// have settled, so even a zero-cost cycle can only produce a finite witness.
export function extractExpression<Op extends string>(
  root: number,
  alternatives: readonly Alternative<Op>[],
  price: (operator: Op) => number,
): EGraphExpression<Op> {
  const groups: number[][] = []
  for (const [index, node] of alternatives.entries()) {
    ;(groups[node.owner] ??= []).push(index)
  }

  const settled = new Map<number, EGraphExpression<Op>>()
  const waiting: number[][] = []
  const pending: number[] = []
  const weights: number[] = []
  const frontier = minBinaryHeap<Candidate<Op>>((a, b) => a.expression.cost - b.expression.cost || a.node - b.node)

  function enqueue(index: number): void {
    const node = alternatives[index]
    const children = node.children.map((id) => settled.get(id)!)
    const cost = children.reduce((sum, child) => sum + child.cost, weights[index])
    if (Number.isFinite(cost)) {
      frontier.push({ node: index, expression: { operator: node.operator, children, cost } })
    }
  }

  const reachable = new Set([root])
  for (const owner of reachable) {
    for (const index of groups[owner]) {
      const { operator, children } = alternatives[index]
      const weight = price(operator)
      if (!Number.isFinite(weight) || weight < 0) {
        throw new EGraphInvalidInputError('INVALID_COST', 'Operator cost must be finite and nonnegative.')
      }
      weights[index] = weight
      pending[index] = children.length
      for (const child of children) {
        reachable.add(child)
        ;(waiting[child] ??= []).push(index)
      }
      if (children.length === 0) {
        enqueue(index)
      }
    }
  }

  while (frontier.size > 0) {
    const { node, expression } = frontier.pop()
    const { owner } = alternatives[node]
    if (settled.has(owner)) {
      continue
    }
    if (owner === root) {
      return expression
    }
    settled.set(owner, expression)
    for (const parent of waiting[owner] ?? []) {
      pending[parent] -= 1
      if (pending[parent] === 0) {
        enqueue(parent)
      }
    }
  }
  // Each add starts with existing children, so a finite tree always exists.
  throw new EGraphInvalidInputError(
    'COST_OVERFLOW',
    'Every represented tree for this class exceeds the finite cost range.',
  )
}

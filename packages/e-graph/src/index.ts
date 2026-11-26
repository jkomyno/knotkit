import { objectDisjointSet } from 'knotkit/disjoint-set'
import { EGraphInvalidInputError } from './errors'
import { type Alternative, type EGraphExpression, extractExpression } from './extract'

export * from './errors'
export type { EGraphExpression } from './extract'

const slot: unique symbol = Symbol('EClass')

/** An opaque handle minted by one graph. Its identity survives class merges. */
export interface EClass {
  readonly [slot]: number
}

export const E_GRAPH_KINDS: readonly ['hash-consed'] = Object.freeze(['hash-consed'])
export type EGraphKind = (typeof E_GRAPH_KINDS)[number]

export interface EGraph<Op extends string> {
  readonly kind: EGraphKind
  /** Current number of equivalence classes. */
  readonly size: number
  /** Intern an operator applied to its ordered children. One class lookup per child.
   * @throws {EGraphInvalidInputError} FOREIGN_CLASS for a child from another graph.
   */
  readonly add: (operator: Op, children?: readonly EClass[]) => EClass
  /** Merge two classes and propagate congruence to a fixed point. Returns whether the partition changed.
   * @throws {EGraphInvalidInputError} FOREIGN_CLASS for an unknown handle.
   */
  readonly unite: (left: EClass, right: EClass) => boolean
  /** Check equivalence under all equalities supplied so far.
   * @throws {EGraphInvalidInputError} FOREIGN_CLASS for an unknown handle.
   */
  readonly equivalent: (left: EClass, right: EClass) => boolean
  /** Extract a minimum-cost finite tree. Supply a pure, finite, nonnegative local price per operator.
   * @throws {EGraphInvalidInputError} FOREIGN_CLASS for an unknown handle, INVALID_COST for an invalid price,
   * or COST_OVERFLOW when all equivalent trees exceed the finite number range. Callback exceptions propagate.
   */
  readonly extract: (root: EClass, price: (operator: Op) => number) => EGraphExpression<Op>
}

/** Create an empty congruence relation over terms with string operators and ordered children. */
export function eGraph<Op extends string = string>(): EGraph<Op> {
  const classes = objectDisjointSet<number>()
  const nodes: Alternative<Op>[] = []
  const handles: EClass[] = []
  const signatures = new Map<string, number>()

  function indexOf(handle: EClass): number {
    if (!handle || handles[handle[slot]] !== handle) {
      throw new EGraphInvalidInputError('FOREIGN_CLASS', 'The e-class handle belongs to a different graph.')
    }

    return handle[slot]
  }

  function signature(operator: Op, children: readonly number[]): string {
    return JSON.stringify([operator, children.map(classes.find)])
  }

  function rebuild(): void {
    let changed: boolean

    do {
      changed = false
      signatures.clear()

      for (const node of nodes) {
        const key = signature(node.operator, node.children)
        const prior = signatures.get(key)

        if (prior === undefined) {
          signatures.set(key, node.owner)
        } else if (classes.unite(prior, node.owner)) {
          changed = true
        }
      }
    } while (changed)
  }

  return {
    kind: 'hash-consed',
    get size(): number {
      return classes.setCount
    },
    add(operator, children = []) {
      const ids = Array.from(children, indexOf)
      const key = signature(operator, ids)
      const existing = signatures.get(key)

      if (existing !== undefined) {
        return handles[existing]
      }

      const index = nodes.length
      const handle: EClass = { [slot]: index }

      classes.add(index)
      nodes.push({ owner: index, operator, children: ids })
      handles.push(handle)
      signatures.set(key, index)
      return handle
    },
    unite(left, right) {
      if (!classes.unite(indexOf(left), indexOf(right))) {
        return false
      }

      rebuild()
      return true
    },
    equivalent(left, right) {
      return classes.areConnected(indexOf(left), indexOf(right))
    },
    extract(root, price) {
      const owner = classes.find(indexOf(root))
      const alternatives = nodes.map((node) => ({
        owner: classes.find(node.owner),
        operator: node.operator,
        children: node.children.map(classes.find),
      }))

      return extractExpression(owner, alternatives, price)
    },
  }
}

export const __E_GRAPH_LAYOUTS: Readonly<Record<EGraphKind, typeof eGraph>> = Object.freeze({ 'hash-consed': eGraph })

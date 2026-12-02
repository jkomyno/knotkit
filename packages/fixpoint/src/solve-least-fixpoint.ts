import { FixpointInvalidInputError } from './errors'

/** One equation for a fact in the system. */
export interface Equation<Id extends string | number, Fact> {
  /** Unique within the system. IDs use the same equality as Map keys. */
  readonly id: Id
  /** Every ID that the equation may read. Repeated IDs count as one dependency. */
  readonly dependencies: readonly Id[]
  /** A synchronous, pure, monotone function of the declared facts. Read them during this call. */
  readonly evaluate: (read: (id: Id) => Fact) => Fact
}

/** A completed equation evaluation, in execution order. */
export interface FixpointStep<Id extends string | number> {
  readonly id: Id
  readonly changed: boolean
  /** IDs newly appended to the queue, in the order they were appended. */
  readonly enqueued: readonly Id[]
}

/** A root query, its equation system, and the ordered domain of its facts. */
export interface FixpointOptions<Id extends string | number, Fact> {
  /** Query these equations and all their transitive dependencies. */
  readonly roots: readonly Id[]
  readonly equations: readonly Equation<Id, Fact>[]
  /** The least fact in the order. Treat this and every computed fact as immutable. */
  readonly bottom: Fact
  /** A pure partial order, or a preorder whose equivalent facts are interchangeable in every equation. */
  readonly lessThanOrEqual: (left: Fact, right: Fact) => boolean
  /** Nonnegative safe integer. Counts every evaluation, including those that leave the fact unchanged. */
  readonly maxEvaluations: number
  /** Observe evaluations. The solver allocates step records only when a sink is supplied. */
  readonly trace?: { readonly push: (step: FixpointStep<Id>) => unknown }
}

/** The least fixed point on convergence or the number of evaluations spent before stopping. */
export type FixpointResult<Id extends string | number, Fact> =
  | {
      readonly status: 'converged'
      readonly evaluations: number
      /** Facts for the reached equations, in root and dependency discovery order. */
      readonly facts: ReadonlyMap<Id, Fact>
    }
  | { readonly status: 'budget-exhausted'; readonly evaluations: number }

interface EquationState<Id extends string | number, Fact> {
  readonly equation: Equation<Id, Fact>
  readonly inputs: Map<Id, EquationState<Id, Fact>>
  readonly dependents: EquationState<Id, Fact>[]
  fact: Fact
}

/**
 * Solve the monotone equations reachable from the roots. The initial queue is
 * breadth-first in the supplied root and dependency order. A changed fact
 * queues its dependents in discovery order, once per pending equation.
 *
 * Order and evaluate callbacks must obey the domain contract. An observed
 * decrease or incomparable update is rejected. Caller exceptions propagate.
 *
 * @throws {FixpointInvalidInputError} `INVALID_EVALUATION_BUDGET` for an invalid
 * budget, `DUPLICATE_EQUATION` for a repeated ID, `UNKNOWN_ROOT` or
 * `UNKNOWN_DEPENDENCY` for an unresolved root or a reachable dependency,
 * `UNDECLARED_DEPENDENCY` for a read absent from the equation's dependencies,
 * and `NON_ASCENDING_FACT` when an evaluation moves outside the ascending chain.
 */
export function solveLeastFixpoint<Id extends string | number, Fact>(
  options: FixpointOptions<Id, Fact>,
): FixpointResult<Id, Fact> {
  const { roots, equations, bottom, lessThanOrEqual, maxEvaluations, trace } = options

  if (!Number.isSafeInteger(maxEvaluations) || maxEvaluations < 0) {
    throw new FixpointInvalidInputError(
      'INVALID_EVALUATION_BUDGET',
      'maxEvaluations must be a nonnegative safe integer',
    )
  }

  const definitions = new Map<Id, Equation<Id, Fact>>()

  for (const equation of equations) {
    if (definitions.has(equation.id)) {
      throw new FixpointInvalidInputError('DUPLICATE_EQUATION', `Equation ${equation.id} is defined twice`)
    }

    definitions.set(equation.id, equation)
  }

  const reached = new Map<Id, EquationState<Id, Fact>>()

  function reach(id: Id, reader?: Id): EquationState<Id, Fact> {
    const seen = reached.get(id)

    if (seen !== undefined) {
      return seen
    }

    const equation = definitions.get(id)

    if (equation === undefined) {
      if (reader === undefined) {
        throw new FixpointInvalidInputError('UNKNOWN_ROOT', `Root ${id} has no equation`)
      }

      throw new FixpointInvalidInputError('UNKNOWN_DEPENDENCY', `Equation ${reader} depends on unknown equation ${id}`)
    }

    const node: EquationState<Id, Fact> = {
      equation,
      fact: bottom,
      inputs: new Map(),
      dependents: [],
    }

    reached.set(id, node)

    return node
  }

  for (const root of roots) {
    reach(root)
  }

  // The Map iterator visits dependencies discovered while walking earlier entries.
  for (const [id, node] of reached) {
    for (const dependency of node.equation.dependencies) {
      if (!node.inputs.has(dependency)) {
        const input = reach(dependency, id)

        node.inputs.set(dependency, input)
        input.dependents.push(node)
      }
    }
  }

  // Insertion order makes this a FIFO queue. Deleting before evaluation lets
  // a change schedule the same equation again when it depends on itself.
  const pending = new Set(reached.values())

  let evaluations = 0

  for (const node of pending) {
    if (evaluations === maxEvaluations) {
      return { status: 'budget-exhausted', evaluations }
    }

    pending.delete(node)

    const { equation, inputs, fact } = node
    const next = equation.evaluate((id) => {
      const input = inputs.get(id)

      if (input === undefined) {
        throw new FixpointInvalidInputError(
          'UNDECLARED_DEPENDENCY',
          `Equation ${equation.id} cannot read equation ${id}`,
        )
      }

      return input.fact
    })

    evaluations += 1

    if (!lessThanOrEqual(fact, next)) {
      throw new FixpointInvalidInputError('NON_ASCENDING_FACT', `Equation ${equation.id} produced a non-ascending fact`)
    }

    const changed = !lessThanOrEqual(next, fact)
    const enqueued: Id[] | undefined = trace === undefined ? undefined : []

    if (changed) {
      node.fact = next

      for (const dependent of node.dependents) {
        if (!pending.has(dependent)) {
          pending.add(dependent)
          enqueued?.push(dependent.equation.id)
        }
      }
    }

    if (enqueued !== undefined) {
      trace?.push({ id: equation.id, changed, enqueued })
    }
  }

  const facts = new Map<Id, Fact>()

  for (const [id, node] of reached) {
    facts.set(id, node.fact)
  }

  return { status: 'converged', evaluations, facts }
}

import { FixpointInvalidInputError } from './errors'

const LINEAR_DEPENDENT_LIMIT = 64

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

  const definitions: Equation<Id, Fact>[] = []
  const definitionIds: Id[] = []
  const positions = new Map<Id, number>()

  for (const equation of equations) {
    const { id } = equation

    positions.set(id, definitions.length)
    definitions.push(equation)
    definitionIds.push(id)

    if (positions.size !== definitions.length) {
      throw new FixpointInvalidInputError('DUPLICATE_EQUATION', `Equation ${id} is defined twice`)
    }
  }

  const reached: number[] = []
  const pending: boolean[] = []
  const dependents: (number[] | Set<number> | undefined)[] = []
  const facts: Fact[] = []

  function reach(id: Id, reader?: Id): number {
    const index = positions.get(id)

    if (index === undefined) {
      if (reader === undefined) {
        throw new FixpointInvalidInputError('UNKNOWN_ROOT', `Root ${id} has no equation`)
      }

      throw new FixpointInvalidInputError('UNKNOWN_DEPENDENCY', `Equation ${reader} depends on unknown equation ${id}`)
    }

    if (!pending[index]) {
      pending[index] = true
      facts[index] = bottom
      reached.push(index)
    }

    return index
  }

  for (const id of roots) {
    reach(id)
  }

  for (let cursor = 0; cursor < reached.length; cursor += 1) {
    const index = reached[cursor]
    const { id, dependencies } = definitions[index]

    for (const dependency of dependencies) {
      const input = reach(dependency, id)
      const readers = (dependents[input] ??= [])

      if (!Array.isArray(readers)) {
        readers.add(index)
        continue
      }

      if (readers[readers.length - 1] === index) {
        continue
      }

      if (readers.push(index) > LINEAR_DEPENDENT_LIMIT) {
        dependents[input] = new Set(readers)
      }
    }
  }

  // Each equation is pending at most once. Keep one spare slot so the read
  // and write positions coincide only when the queue is empty.
  const queue = new Uint32Array(reached.length + 1)

  queue.set(reached)

  let head = 0
  let tail = reached.length
  let evaluations = 0
  let active = reached[0]

  function read(id: Id): Fact {
    const index = positions.get(id)

    if (index !== undefined) {
      const readers = dependents[index]

      if (Array.isArray(readers) ? readers.includes(active) : readers?.has(active)) {
        return facts[index]
      }
    }

    throw new FixpointInvalidInputError(
      'UNDECLARED_DEPENDENCY',
      `Equation ${definitions[active].id} cannot read equation ${id}`,
    )
  }

  while (head !== tail) {
    if (evaluations === maxEvaluations) {
      return { status: 'budget-exhausted', evaluations }
    }

    active = queue[head]
    head += 1

    if (head === queue.length) {
      head = 0
    }

    pending[active] = false

    const equation = definitions[active]
    const previous = facts[active]
    const next = equation.evaluate(read)

    evaluations += 1

    if (!lessThanOrEqual(previous, next)) {
      throw new FixpointInvalidInputError('NON_ASCENDING_FACT', `Equation ${equation.id} produced a non-ascending fact`)
    }

    const changed = !lessThanOrEqual(next, previous)
    const enqueued: Id[] | undefined = trace === undefined ? undefined : []

    if (changed) {
      facts[active] = next

      for (const dependent of dependents[active] ?? []) {
        if (pending[dependent]) {
          continue
        }

        pending[dependent] = true
        queue[tail] = dependent
        tail += 1

        if (tail === queue.length) {
          tail = 0
        }

        enqueued?.push(definitions[dependent].id)
      }
    }

    if (enqueued !== undefined) {
      trace?.push({ id: equation.id, changed, enqueued })
    }
  }

  const result = new Map<Id, Fact>()

  for (const index of reached) {
    result.set(definitionIds[index], facts[index])
  }

  return { status: 'converged', evaluations, facts: result }
}

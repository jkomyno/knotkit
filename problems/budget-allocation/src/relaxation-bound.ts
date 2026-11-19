import type { BudgetAllocationInstance } from './instance'
import { frankWolfe } from './internal/frank-wolfe'
import { assertBudget, assertLimit, assertTolerance } from './internal/validation'

/** A certified upper bound on the optimum, from the concave relaxation. */
export interface RelaxationBound {
  /** At least the value of every allocation within the bounds and the budget. */
  readonly upperBound: number
  /** The relaxed objective at `point`, a lower bound on the relaxation's own optimum. */
  readonly value: number
  /** The fractional allocation the ascent ended at. */
  readonly point: Float64Array
  readonly iterations: number
  /** Gradient passes over one channel's edges, comparable to marginal-gain evaluations. */
  readonly evaluations: number
}

export interface RelaxationBoundOptions {
  /** Frank–Wolfe iterations before stopping. Defaults to 1000. */
  readonly iterations?: number
  /** Stop once the certified gap is at most this fraction of the relaxed value. Defaults to `1e-9`. */
  readonly tolerance?: number
}

/**
 * Bound the optimum from above by maximizing the concave relaxation of the objective over fractional allocations
 * with Frank–Wolfe. Every iteration certifies a bound, so stopping early gives a looser bound, never a wrong one. A
 * solver's value divided by `upperBound` is a lower bound on its true approximation ratio on this instance.
 *
 * O(n + m + T + n log n) per iteration for n channels, m edges, and T customers.
 *
 * @throws {BudgetAllocationInvalidInputError} With `INVALID_BUDGET` unless `budget` is a nonnegative safe integer,
 * or `INVALID_OPTIONS` for an iteration count that is not a positive integer or a tolerance outside [0, 1).
 */
export function relaxationBound(
  instance: BudgetAllocationInstance,
  budget: number,
  options: RelaxationBoundOptions = {},
): RelaxationBound {
  assertBudget(budget)
  const { iterations = 1000, tolerance = 1e-9 } = options
  assertLimit('iterations', iterations)
  assertTolerance(tolerance)
  const { channelCount, bounds } = instance
  const box = {
    lower: new Int32Array(channelCount),
    upper: bounds.map((bound) => Math.min(bound, budget)),
    budget,
  }
  const relaxed = frankWolfe(instance, box, new Float64Array(channelCount), {
    iterations,
    tolerance,
    stopAt: Number.NEGATIVE_INFINITY,
  })
  return Object.freeze({
    upperBound: relaxed.upperBound,
    value: relaxed.value,
    point: relaxed.point,
    iterations: relaxed.iterations,
    evaluations: relaxed.evaluations,
  })
}

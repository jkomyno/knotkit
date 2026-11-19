import { GRAPH_MAX_VERTEX_COUNT } from '@knotkit/graph'
import { BudgetAllocationInvalidInputError } from '../errors'

/** Units per channel are stored in an `Int32Array`. */
const MAX_BOUND = 0x7fff_ffff

/**
 * The package's one place for caller-input bounds and their messages, so a count, a bound, a probability, or a budget
 * rule is written once and cannot drift between the instance builder and the three solvers.
 */

function invalidInstance(message: string): BudgetAllocationInvalidInputError {
  return new BudgetAllocationInvalidInputError('INVALID_INSTANCE', message)
}

function isCount(value: number, minimum: number): boolean {
  return Number.isSafeInteger(value) && value >= minimum
}

/** Reject channel and customer counts, and a bound list, that do not describe a lattice. */
export function assertShape(channelCount: number, customerCount: number, bounds: readonly number[]): void {
  if (!isCount(channelCount, 1)) {
    throw invalidInstance(`channelCount must be a positive integer, received ${String(channelCount)}`)
  }
  if (!isCount(customerCount, 0)) {
    throw invalidInstance(`customerCount must be a nonnegative integer, received ${String(customerCount)}`)
  }
  if (channelCount + customerCount > GRAPH_MAX_VERTEX_COUNT) {
    throw invalidInstance(`channelCount + customerCount must be at most ${GRAPH_MAX_VERTEX_COUNT}`)
  }
  if (bounds.length !== channelCount) {
    throw invalidInstance(`Expected ${channelCount} bounds, received ${bounds.length}`)
  }
  for (let channel = 0; channel < channelCount; channel += 1) {
    if (!isCount(bounds[channel], 0) || bounds[channel] > MAX_BOUND) {
      throw invalidInstance(
        `The bound of channel ${channel} must be an integer in 0 … ${MAX_BOUND}, received ${String(bounds[channel])}`,
      )
    }
  }
}

/** Reject an influence edge whose endpoints are outside the instance or whose probability is outside (0, 1]. */
export function assertEdge(edge: readonly [number, number, number], channelCount: number, customerCount: number): void {
  const [channel, customer, probability] = edge
  if (!Number.isInteger(channel) || channel < 0 || channel >= channelCount) {
    throw invalidInstance(`An edge names channel ${String(channel)}, outside 0 … ${channelCount - 1}`)
  }
  if (!Number.isInteger(customer) || customer < 0 || customer >= customerCount) {
    throw invalidInstance(`An edge names customer ${String(customer)}, outside the ${customerCount} customers`)
  }
  if (typeof probability !== 'number' || !(probability > 0 && probability <= 1)) {
    throw invalidInstance(
      `The edge from channel ${channel} to customer ${customer} needs a probability in (0, 1], received ${String(probability)}`,
    )
  }
}

/** Reject a budget that is not a nonnegative safe integer. */
export function assertBudget(budget: number): void {
  if (!isCount(budget, 0)) {
    throw new BudgetAllocationInvalidInputError(
      'INVALID_BUDGET',
      `budget must be a nonnegative integer, received ${String(budget)}`,
    )
  }
}

function invalidOptions(message: string): BudgetAllocationInvalidInputError {
  return new BudgetAllocationInvalidInputError('INVALID_OPTIONS', message)
}

/** Reject an iteration or node limit that is not a positive safe integer. */
export function assertLimit(name: string, limit: number): void {
  if (!isCount(limit, 1)) {
    throw invalidOptions(`${name} must be a positive integer, received ${String(limit)}`)
  }
}

/** Reject a relative tolerance outside [0, 1). */
export function assertTolerance(tolerance: number): void {
  if (typeof tolerance !== 'number' || !(tolerance >= 0 && tolerance < 1)) {
    throw invalidOptions(`tolerance must be a number in [0, 1), received ${String(tolerance)}`)
  }
}

/** Reject a stochastic-greedy error threshold outside the open unit interval. */
export function assertEpsilon(epsilon: number): void {
  if (typeof epsilon !== 'number' || !(epsilon > 0 && epsilon < 1)) {
    throw invalidOptions(`epsilon must be a number in the open interval (0, 1), received ${String(epsilon)}`)
  }
}

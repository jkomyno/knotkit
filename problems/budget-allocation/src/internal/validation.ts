import { type GraphEdgeTuple, GRAPH_MAX_VERTEX_COUNT } from 'knotkit/graph'
import { BudgetAllocationInvalidInputError } from '../errors'

/** Units per channel are stored in an `Int32Array`. */
const MAX_BOUND = 0x7fff_ffff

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

/** Convert a channel/customer edge to the graph’s vertex numbering. */
export function graphEdge(
  edge: readonly [number, number, number],
  channelCount: number,
  customerCount: number,
): GraphEdgeTuple {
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

  return [channel, channelCount + customer, probability]
}

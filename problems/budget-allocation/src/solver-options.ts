import { BudgetAllocationInvalidInputError } from './errors'

declare const solverOption: unique symbol

/** SGL-I approximation parameter, strictly between zero and one. */
// oxlint-disable-next-line no-redeclare -- The type and its constructor share one public name.
export type Epsilon = number & { readonly [solverOption]: 'epsilon' }

/** @throws {BudgetAllocationInvalidInputError} With `INVALID_OPTIONS` for an epsilon outside (0, 1). */
function makeEpsilon(value: number): Epsilon {
  if (!Number.isFinite(value) || value <= 0 || value >= 1) {
    throw new BudgetAllocationInvalidInputError(
      'INVALID_OPTIONS',
      `epsilon must be a number in the open interval (0, 1), received ${String(value)}`,
    )
  }

  return value as Epsilon
}

export const Epsilon: { readonly make: typeof makeEpsilon } = Object.freeze({ make: makeEpsilon })

/** Fraction of the objective value allowed as a stopping gap, in [0, 1). */
// oxlint-disable-next-line no-redeclare -- The type and its constructor share one public name.
export type RelativeTolerance = number & { readonly [solverOption]: 'relative-tolerance' }

/** @throws {BudgetAllocationInvalidInputError} With `INVALID_OPTIONS` for a tolerance outside [0, 1). */
function makeTolerance(value: number): RelativeTolerance {
  if (!Number.isFinite(value) || value < 0 || value >= 1) {
    throw new BudgetAllocationInvalidInputError(
      'INVALID_OPTIONS',
      `tolerance must be a number in [0, 1), received ${String(value)}`,
    )
  }

  return value as RelativeTolerance
}

export const RelativeTolerance: { readonly make: typeof makeTolerance } = Object.freeze({ make: makeTolerance })

function positiveLimit(name: string, value: number): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new BudgetAllocationInvalidInputError(
      'INVALID_OPTIONS',
      `${name} must be a positive integer, received ${String(value)}`,
    )
  }

  return value
}

/** Maximum number of Frank–Wolfe iterations. */
// oxlint-disable-next-line no-redeclare -- The type and its constructor share one public name.
export type IterationLimit = number & { readonly [solverOption]: 'iteration-limit' }

/** @throws {BudgetAllocationInvalidInputError} With `INVALID_OPTIONS` unless the limit is a positive safe integer. */
function makeIterationLimit(value: number): IterationLimit {
  return positiveLimit('iterations', value) as IterationLimit
}

export const IterationLimit: { readonly make: typeof makeIterationLimit } = Object.freeze({ make: makeIterationLimit })

/** Maximum number of branch-and-bound nodes to solve. */
// oxlint-disable-next-line no-redeclare -- The type and its constructor share one public name.
export type NodeLimit = number & { readonly [solverOption]: 'node-limit' }

/** @throws {BudgetAllocationInvalidInputError} With `INVALID_OPTIONS` unless the limit is a positive safe integer. */
function makeNodeLimit(value: number): NodeLimit {
  return positiveLimit('nodeLimit', value) as NodeLimit
}

export const NodeLimit: { readonly make: typeof makeNodeLimit } = Object.freeze({ make: makeNodeLimit })

export const DEFAULT_RELATIVE_TOLERANCE: RelativeTolerance = RelativeTolerance.make(1e-9)

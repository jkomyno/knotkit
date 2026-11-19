import { InvalidInputError } from '@knotkit/errors'

/**
 * Codes carried by {@link BudgetAllocationInvalidInputError}.
 *
 * `INVALID_INSTANCE` is a channel count, customer count, bound, or influence edge outside its range. `INVALID_BUDGET`
 * is a budget that is not a nonnegative safe integer. `INVALID_OPTIONS` covers an epsilon outside (0, 1), a node
 * limit or iteration count that is not a positive safe integer, or a tolerance outside [0, 1).
 */
export const BUDGET_ALLOCATION_INVALID_INPUT_ERROR_CODES = [
  'INVALID_INSTANCE',
  'INVALID_BUDGET',
  'INVALID_OPTIONS',
] as const

/** A machine-readable invalid-input code emitted by `@knotkit/problem-budget-allocation`. */
export type BudgetAllocationInvalidInputErrorCode = (typeof BUDGET_ALLOCATION_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/problem-budget-allocation`. */
export type BudgetAllocationErrorCode = BudgetAllocationInvalidInputErrorCode

/** Every code emitted by `@knotkit/problem-budget-allocation`. */
export const BUDGET_ALLOCATION_ERROR_CODES: readonly BudgetAllocationErrorCode[] = [
  ...BUDGET_ALLOCATION_INVALID_INPUT_ERROR_CODES,
]

/** Thrown when an instance, a budget, or a solver option breaks its documented contract. */
export class BudgetAllocationInvalidInputError extends InvalidInputError<BudgetAllocationInvalidInputErrorCode> {
  readonly packageName = '@knotkit/problem-budget-allocation' as const
}

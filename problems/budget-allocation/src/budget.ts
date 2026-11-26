import { BudgetAllocationInvalidInputError } from './errors'

declare const budgetBrand: unique symbol

/** The nonnegative safe-integer spending limit for an allocation. */
// oxlint-disable-next-line no-redeclare -- The type and its constructor share one public name.
export type Budget = number & { readonly [budgetBrand]: true }

/** @throws {BudgetAllocationInvalidInputError} With `INVALID_BUDGET` for an invalid value. */
function make(value: number): Budget {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new BudgetAllocationInvalidInputError(
      'INVALID_BUDGET',
      `budget must be a nonnegative integer, received ${String(value)}`,
    )
  }

  return value as Budget
}

export const Budget: { readonly make: typeof make } = Object.freeze({ make })

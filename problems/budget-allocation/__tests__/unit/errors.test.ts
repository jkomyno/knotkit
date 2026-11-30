import { describe, expect, it } from 'bun:test'
import {
  BUDGET_ALLOCATION_ERROR_CODES,
  BUDGET_ALLOCATION_INVALID_INPUT_ERROR_CODES,
  BudgetAllocationInvalidInputError,
} from 'src'

describe('BUDGET_ALLOCATION_ERROR_CODES', () => {
  it('derives the aggregate list from the invalid-input list', () => {
    expect([...BUDGET_ALLOCATION_ERROR_CODES]).toEqual([...BUDGET_ALLOCATION_INVALID_INPUT_ERROR_CODES])
    expect([...BUDGET_ALLOCATION_INVALID_INPUT_ERROR_CODES]).toEqual([
      'INVALID_INSTANCE',
      'INVALID_BUDGET',
      'INVALID_OPTIONS',
    ])
  })

  it('exports the throwing class under the package name', () => {
    const error = new BudgetAllocationInvalidInputError('INVALID_BUDGET', 'bad budget')

    expect(error).toBeInstanceOf(BudgetAllocationInvalidInputError)
    expect(error).toMatchObject({ moduleName: '@knotkit/problem-budget-allocation', _tag: 'InvalidInputError' })
  })
})

import { type LayoutRows, layoutRows } from '@knotkit/testing'
import { expect } from 'vitest'
import { DEQUE_KINDS, DEQUE_LAYOUTS, type DequeFactory, type DequeInvalidInputErrorCode, type DequeKind } from 'src'

/**
 * Every deque layout, as `[kind, factory]` rows labelled by the same `kind`
 * the deque reports. Derived from the package's own tables, so a suite
 * iterating these rows enrolls a new layout without an edit.
 */
export const factories: LayoutRows<DequeKind, DequeFactory> = layoutRows(DEQUE_KINDS, DEQUE_LAYOUTS)

/** Matches a {@link DequeInvalidInputError} carrying `code`. */
export function invalidInput(code: DequeInvalidInputErrorCode): unknown {
  return expect.objectContaining({ packageName: '@knotkit/deque', _tag: 'InvalidInputError', code })
}

/**
 * `captureError` captures a thrown error so the assertions that follow run
 * unconditionally. It lives in `@knotkit/testing`.
 */
export { captureError } from '@knotkit/testing'

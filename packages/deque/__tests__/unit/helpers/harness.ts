import { type LayoutRows, layoutRows } from 'knotkit/testing'
import { expect } from 'bun:test'
import {
  DEQUE_KINDS,
  __DEQUE_LAYOUTS,
  type DequeFactory,
  type DequeInvalidInputErrorCode,
  type DequeKind,
} from '../../../src'

export const factories: LayoutRows<DequeKind, DequeFactory> = layoutRows(DEQUE_KINDS, __DEQUE_LAYOUTS)

export function invalidInput(code: DequeInvalidInputErrorCode): unknown {
  return expect.objectContaining({ moduleName: 'knotkit/deque', _tag: 'InvalidInputError', code })
}

export { captureError } from 'knotkit/testing'

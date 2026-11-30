import { type LayoutRows, layoutRows } from 'knotkit/testing'
import { expect } from 'bun:test'
import {
  BITSET_KINDS,
  __BITSET_LAYOUTS,
  type BitsetFactory,
  type BitsetInvalidInputErrorCode,
  type BitsetKind,
} from '../../../src'

export const factories: LayoutRows<BitsetKind, BitsetFactory> = layoutRows(BITSET_KINDS, __BITSET_LAYOUTS)

export function invalidInput(code: BitsetInvalidInputErrorCode): unknown {
  return expect.objectContaining({ moduleName: 'knotkit/bitset', _tag: 'InvalidInputError', code })
}

export function parseFailure(code: string): unknown {
  return expect.objectContaining({ moduleName: 'knotkit/bitset', _tag: 'ParseError', code })
}

export function sortedIds(model: ReadonlySet<number>): number[] {
  return [...model].toSorted((left, right) => left - right)
}

export { captureError } from 'knotkit/testing'

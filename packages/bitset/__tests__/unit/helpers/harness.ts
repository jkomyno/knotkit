import { type LayoutRows, layoutRows } from '@knotkit/testing'
import { expect } from 'vitest'
import {
  BITSET_KINDS,
  BITSET_LAYOUTS,
  type BitsetFactory,
  type BitsetInvalidInputErrorCode,
  type BitsetKind,
} from 'src'

/**
 * Every bitset layout, as `[kind, factory]` rows labelled by the same `kind` the
 * bitset reports. Derived from the package's own tables, so a suite iterating
 * these rows enrolls a new layout without an edit.
 */
export const factories: LayoutRows<BitsetKind, BitsetFactory> = layoutRows(BITSET_KINDS, BITSET_LAYOUTS)

/** Matches a {@link BitsetInvalidInputError} carrying `code`. */
export function invalidInput(code: BitsetInvalidInputErrorCode): unknown {
  return expect.objectContaining({ packageName: '@knotkit/bitset', _tag: 'InvalidInputError', code })
}

/** Matches a `BitsetParseError` carrying `code`. */
export function parseFailure(code: string): unknown {
  return expect.objectContaining({ packageName: '@knotkit/bitset', _tag: 'ParseError', code })
}

/** The ascending ids a `Set<number>` model holds, as the reference for order statistics. */
export function sortedIds(model: ReadonlySet<number>): number[] {
  return [...model].toSorted((left, right) => left - right)
}

/** `captureError` captures a thrown error so the assertions that follow run unconditionally. */
export { captureError } from '@knotkit/testing'

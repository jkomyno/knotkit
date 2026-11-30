import { compareBytes } from 'knotkit/key-encoding'
import { type LayoutRows, layoutRows } from 'knotkit/testing'
import { expect } from 'bun:test'
import {
  SORTED_BLOCK_KINDS,
  __SORTED_BLOCK_LAYOUTS,
  type SortedBlockEntry,
  type SortedBlockFactory,
  type SortedBlockInvalidInputErrorCode,
  type SortedBlockKind,
  type SortedBlockParseErrorCode,
} from '../../../src'

export const factories: LayoutRows<SortedBlockKind, SortedBlockFactory> = layoutRows(
  SORTED_BLOCK_KINDS,
  __SORTED_BLOCK_LAYOUTS,
)

export const RESTART_INTERVALS: readonly number[] = [1, 2, 4, 16, 64]

export function invalidInput(code: SortedBlockInvalidInputErrorCode): unknown {
  return expect.objectContaining({ moduleName: 'knotkit/sorted-block', _tag: 'InvalidInputError', code })
}

export function parseFailure(code: SortedBlockParseErrorCode): unknown {
  return expect.objectContaining({ moduleName: 'knotkit/sorted-block', _tag: 'ParseError', code })
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function utf8(value: string): Uint8Array {
  return encoder.encode(value)
}

export function text(bytes: Uint8Array | undefined): string | undefined {
  return bytes === undefined ? undefined : decoder.decode(bytes)
}

/** Entries from string pairs, in the order given. */
export function stringEntries(pairs: readonly (readonly [string, string])[]): SortedBlockEntry[] {
  return pairs.map(([key, value]) => [utf8(key), utf8(value)] as const)
}

/** A block's entries as plain arrays, for deep equality against a model. */
export function plain(entries: Iterable<SortedBlockEntry>): number[][][] {
  return [...entries].map(([key, value]) => [[...key], [...value]])
}

/** The reference model: entries sorted by key and deduplicated, keeping the first value for a key. */
export function normalize(entries: readonly SortedBlockEntry[]): SortedBlockEntry[] {
  const sorted = entries.toSorted((left, right) => compareBytes(left[0], right[0]))

  return sorted.filter((entry, index) => index === 0 || compareBytes(sorted[index - 1][0], entry[0]) !== 0)
}

export { captureError } from 'knotkit/testing'

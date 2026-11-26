import { compareBytes } from 'knotkit/key-encoding'

import { SortedBlockInvalidInputError } from '../errors'
import type { SortedBlock, SortedBlockEntry, SortedBlockKind } from '../sorted-block'
import {
  type BlockCursor,
  type BlockLayout,
  advance,
  compareCursorKey,
  createCursor,
  cursorKey,
  restartKey,
  seek,
} from './block'
import { sortedBlockState } from './state'
import { assertKey } from './validation'

/**
 * Wrap a built or validated payload in the public contract and attach the state the serializer reads.
 *
 * The factory and the decoder both construct through this one place, so a block that reaches a caller always carries
 * readable state and is never assembled two different ways.
 */
export function constructSortedBlock(kind: SortedBlockKind, layout: BlockLayout): SortedBlock {
  const { payload, entryCount, lastKey } = layout
  // Point reads are synchronous and call nothing the caller supplies, so they share one cursor; an iterator owns its
  // own because it suspends between steps.
  const probe = createCursor(layout)
  const valueAt = (cursor: BlockCursor): Uint8Array =>
    payload.slice(cursor.valueStart, cursor.valueStart + cursor.valueLength)
  const entryAt = (cursor: BlockCursor): SortedBlockEntry => [cursorKey(cursor).slice(), valueAt(cursor)]
  const findExact = (key: Uint8Array, label: string): boolean => {
    assertKey(key, label)
    return seek(layout, probe, key) && compareCursorKey(probe, key) === 0
  }

  function* walk(
    cursor: BlockCursor,
    positioned: boolean,
    end: Uint8Array | undefined,
  ): Generator<SortedBlockEntry, undefined, undefined> {
    let present = positioned

    while (present) {
      if (end !== undefined && compareCursorKey(cursor, end) >= 0) {
        return undefined
      }

      yield entryAt(cursor)
      present = advance(layout, cursor)
    }

    return undefined
  }

  const entries = (
    ...bounds: [] | [start: Uint8Array] | [start: Uint8Array, end: Uint8Array]
  ): IterableIterator<SortedBlockEntry> => {
    const cursor = createCursor(layout)

    if (bounds.length === 0) {
      return walk(cursor, advance(layout, cursor), undefined)
    }

    const [start, end] = bounds

    assertKey(start, 'entries start')

    if (bounds.length === 2) {
      assertKey(end, 'entries end')

      if (compareBytes(start, end) > 0) {
        throw new SortedBlockInvalidInputError('INVALID_RANGE', 'entries end sorts before its start')
      }
    }

    return walk(cursor, seek(layout, cursor, start), end)
  }
  const block: SortedBlock = {
    kind,
    size: entryCount,
    byteLength: payload.byteLength,
    get firstKey(): Uint8Array | undefined {
      return entryCount === 0 ? undefined : restartKey(layout, 0).slice()
    },
    get lastKey(): Uint8Array | undefined {
      return lastKey?.slice()
    },
    get: (key) => (findExact(key, 'get key') ? valueAt(probe) : undefined),
    has: (key) => findExact(key, 'has key'),
    ceiling: (key) => {
      assertKey(key, 'ceiling key')
      return seek(layout, probe, key) ? entryAt(probe) : undefined
    },
    entries,
    [Symbol.iterator]: entries,
  }

  sortedBlockState.attach(block, { layout })
  return Object.freeze(block)
}

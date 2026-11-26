import { commonPrefixLength, compareBytes } from 'knotkit/key-encoding'

import { SortedBlockInvalidInputError } from '../errors'
import type { SortedBlockEntry } from '../sorted-block'
import { assertEntry, assertIterable } from './validation'

/**
 * The block payload, one `Uint8Array`, little-endian, with unsigned LEB128 varints:
 *
 * ```text
 * entries        per entry: varint shared | varint unshared | varint valueLength | unshared key bytes | value bytes
 * restart table  uint32 offset of each restart entry into the entries section, strictly ascending, first 0
 * trailer        uint32 restartCount | uint32 entryCount
 * ```
 *
 * `shared` is how many leading bytes an entry's key takes from the previous key, and is 0 at every restart entry, so a
 * restart key is stored whole and binary search reads it in place.
 */
const TRAILER_BYTES = 8
const RESTART_BYTES = 4
const UINT32_MAX = 0xffff_ffff
/** A uint32 varint takes at most five bytes; three of them head every entry. */
const VARINT_MAX_BYTES = 5
const ENTRY_HEADER_MAX_BYTES = 3 * VARINT_MAX_BYTES

/** A payload the package built or validated, and the facts its readers need without walking it again. */
export interface BlockLayout {
  readonly payload: Uint8Array
  readonly view: DataView
  /** Byte length of the entries section, which is where the restart table starts. */
  readonly entriesEnd: number
  readonly restartCount: number
  readonly entryCount: number
  /** The longest key, so a cursor allocates its key buffer once. */
  readonly maxKeyLength: number
  /** An owned copy of the largest key; the smallest is read in place from the first restart entry. */
  readonly lastKey: Uint8Array | undefined
}

/** A position in a block's entries, with the key of the entry it last decoded rebuilt in `key`. */
export interface BlockCursor {
  /** Offset of the next entry to decode. */
  next: number
  readonly key: Uint8Array
  keyLength: number
  valueStart: number
  valueLength: number
}

/** Where the last varint read ended; the readers below are synchronous and never interleave. */
let varintEnd = 0

/**
 * Encode `entries` into one block payload, copying every byte.
 *
 * @throws {SortedBlockInvalidInputError} With `INVALID_ENTRY` for an entry that is not a pair of byte arrays,
 * `UNSORTED_KEY` or `DUPLICATE_KEY` when keys do not strictly ascend under `compareBytes`, and
 * `MAX_CAPACITY_EXCEEDED` when the entries pass what uint32 offsets address or the runtime refuses the allocation.
 */
export function encodeBlock(entries: Iterable<SortedBlockEntry>, restartInterval: number): BlockLayout {
  assertIterable(entries)

  let output = allocate(256)
  let length = 0
  let previous = allocate(64)
  let previousLength = 0
  let maxKeyLength = 0
  const restarts: number[] = []

  let index = 0

  const reserve = (extra: number): void => {
    const required = length + extra

    if (required > UINT32_MAX) {
      failCapacity(`entries section would pass ${UINT32_MAX} bytes`)
    }

    if (required > output.byteLength) {
      const grown = allocate(Math.max(required, Math.min(output.byteLength * 2, UINT32_MAX)))

      grown.set(output.subarray(0, length))
      output = grown
    }
  }
  const writeVarint = (value: number): void => {
    let rest = value

    while (rest >= 0x80) {
      output[length] = (rest & 0x7f) | 0x80
      length += 1
      rest >>>= 7
    }

    output[length] = rest
    length += 1
  }

  for (const entry of entries) {
    assertEntry(entry, index)
    const [key, value] = entry

    if (index === UINT32_MAX) {
      failCapacity(`a block holds at most ${UINT32_MAX} entries`)
    }

    const previousKey = previous.subarray(0, previousLength)

    if (index > 0) {
      const order = compareBytes(previousKey, key)

      if (order === 0) {
        throw new SortedBlockInvalidInputError('DUPLICATE_KEY', `Entry ${index} repeats the key of entry ${index - 1}`)
      }

      if (order > 0) {
        throw new SortedBlockInvalidInputError(
          'UNSORTED_KEY',
          `Entry ${index} sorts before entry ${index - 1}; keys must strictly ascend under compareBytes`,
        )
      }
    }

    const restart = index % restartInterval === 0
    const shared = restart ? 0 : commonPrefixLength(previousKey, key)
    const unshared = key.byteLength - shared

    reserve(ENTRY_HEADER_MAX_BYTES + unshared + value.byteLength)

    if (restart) {
      restarts.push(length)
    }

    writeVarint(shared)
    writeVarint(unshared)
    writeVarint(value.byteLength)
    output.set(key.subarray(shared), length)
    length += unshared
    output.set(value, length)
    length += value.byteLength

    if (key.byteLength > previous.byteLength) {
      previous = allocate(Math.max(key.byteLength, previous.byteLength * 2))
    }

    previous.set(key)
    previousLength = key.byteLength
    maxKeyLength = Math.max(maxKeyLength, key.byteLength)
    index += 1
  }

  const payload = allocate(length + restarts.length * RESTART_BYTES + TRAILER_BYTES)

  payload.set(output.subarray(0, length))
  const view = new DataView(payload.buffer)

  for (let restart = 0; restart < restarts.length; restart += 1) {
    view.setUint32(length + restart * RESTART_BYTES, restarts[restart], true)
  }

  const trailer = payload.byteLength - TRAILER_BYTES

  view.setUint32(trailer, restarts.length, true)
  view.setUint32(trailer + 4, index, true)

  return {
    payload,
    view,
    entriesEnd: length,
    restartCount: restarts.length,
    entryCount: index,
    maxKeyLength,
    lastKey: index === 0 ? undefined : previous.slice(0, previousLength),
  }
}

/**
 * Validate an untrusted block payload and describe it. `payload` must be owned by the caller: the layout keeps it.
 *
 * Runs in O(payload.byteLength): a key is rebuilt in a scratch buffer by writing only its unshared bytes, and it is
 * ordered against the previous key by comparing only past the shared prefix, so neither step can be made quadratic.
 *
 * @param fail - Raises the caller's parse error; it never returns.
 */
export function parseBlock(payload: Uint8Array, fail: (detail: string) => never): BlockLayout {
  if (payload.byteLength < TRAILER_BYTES) {
    fail(`A block payload holds at least an ${TRAILER_BYTES}-byte trailer, received ${payload.byteLength} bytes`)
  }

  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength)
  const trailer = payload.byteLength - TRAILER_BYTES
  const restartCount = view.getUint32(trailer, true)
  const entryCount = view.getUint32(trailer + 4, true)
  const entriesEnd = trailer - restartCount * RESTART_BYTES

  if (entriesEnd < 0) {
    fail(`A block trailer declares ${restartCount} restart points, more than its ${trailer} leading bytes hold`)
  }

  if ((entryCount === 0) !== (restartCount === 0) || (entryCount === 0) !== (entriesEnd === 0)) {
    fail(
      `A block with ${entryCount} entries declares ${restartCount} restart points over ${entriesEnd} entry bytes; only an empty block has none of either`,
    )
  }

  if (restartCount > entryCount) {
    fail(`A block declares ${restartCount} restart points for ${entryCount} entries`)
  }

  let previousRestart = -1

  for (let restart = 0; restart < restartCount; restart += 1) {
    const offset = view.getUint32(entriesEnd + restart * RESTART_BYTES, true)

    if (restart === 0 ? offset !== 0 : offset <= previousRestart || offset >= entriesEnd) {
      fail(`Restart offset ${restart} is ${offset}; offsets start at 0, strictly ascend, and stay below ${entriesEnd}`)
    }

    previousRestart = offset
  }

  let scratch = new Uint8Array(64)
  let keyLength = 0
  let maxKeyLength = 0
  let count = 0
  let nextRestart = 0
  let offset = 0

  while (offset < entriesEnd) {
    const nextRestartOffset =
      nextRestart < restartCount ? view.getUint32(entriesEnd + nextRestart * RESTART_BYTES, true) : entriesEnd

    if (nextRestartOffset < offset) {
      fail(`Restart offset ${nextRestart} does not fall on an entry boundary`)
    }

    const restart = nextRestartOffset === offset
    const shared = readCheckedVarint(payload, offset, entriesEnd)
    const unshared = shared < 0 ? -1 : readCheckedVarint(payload, varintEnd, entriesEnd)
    const valueLength = unshared < 0 ? -1 : readCheckedVarint(payload, varintEnd, entriesEnd)

    if (valueLength < 0) {
      fail(`Entry ${count} at offset ${offset} has a truncated, overlong, or out-of-range length varint`)
    }

    const keyStart = varintEnd
    const valueStart = keyStart + unshared
    const entryEnd = valueStart + valueLength

    if (entryEnd > entriesEnd) {
      fail(`Entry ${count} at offset ${offset} runs past the entries section, which ends at ${entriesEnd}`)
    }

    if (restart && shared !== 0) {
      fail(`Entry ${count} is a restart point and shares ${shared} bytes; a restart key is stored whole`)
    }

    if (shared > keyLength) {
      fail(`Entry ${count} shares ${shared} bytes with a previous key of ${keyLength} bytes`)
    }

    const suffix = payload.subarray(keyStart, valueStart)

    if (count > 0) {
      // The two keys agree on their first `shared` bytes, so their order is the order of what follows.
      const extendsPrevious = shared === keyLength
      const ascends = extendsPrevious ? unshared > 0 : compareBytes(scratch.subarray(shared, keyLength), suffix) < 0

      if (!ascends) {
        fail(`Entry ${count} does not sort strictly after entry ${count - 1}`)
      }
    }

    const nextLength = shared + unshared

    if (nextLength > scratch.byteLength) {
      const grown = new Uint8Array(Math.max(nextLength, scratch.byteLength * 2))

      grown.set(scratch.subarray(0, shared))
      scratch = grown
    }

    scratch.set(suffix, shared)
    keyLength = nextLength
    maxKeyLength = Math.max(maxKeyLength, keyLength)

    if (restart) {
      nextRestart += 1
    }

    count += 1
    offset = entryEnd
  }

  if (nextRestart !== restartCount) {
    fail(`Restart offset ${nextRestart} does not fall on an entry boundary`)
  }

  if (count !== entryCount) {
    fail(`A block trailer declares ${entryCount} entries, and its entries section holds ${count}`)
  }

  return {
    payload,
    view,
    entriesEnd,
    restartCount,
    entryCount,
    maxKeyLength,
    lastKey: count === 0 ? undefined : scratch.slice(0, keyLength),
  }
}

/** A cursor over `layout` with a key buffer sized for its longest key, positioned before the first entry. */
export function createCursor(layout: BlockLayout): BlockCursor {
  return { next: 0, key: new Uint8Array(layout.maxKeyLength), keyLength: 0, valueStart: 0, valueLength: 0 }
}

/** The key `cursor` last decoded, as a view over its buffer. */
export function cursorKey(cursor: BlockCursor): Uint8Array {
  return cursor.key.subarray(0, cursor.keyLength)
}

/** Decode the next entry into `cursor`, or report that the entries section is exhausted. */
export function advance(layout: BlockLayout, cursor: BlockCursor): boolean {
  if (cursor.next >= layout.entriesEnd) {
    return false
  }

  const { payload } = layout
  const shared = readVarint(payload, cursor.next)
  const unshared = readVarint(payload, varintEnd)
  const valueLength = readVarint(payload, varintEnd)
  const keyStart = varintEnd
  const { key } = cursor

  // A byte loop rather than `set(subarray(…))`: suffixes are short, and the view would be one allocation per entry.
  for (let index = 0; index < unshared; index += 1) {
    key[shared + index] = payload[keyStart + index]
  }

  cursor.keyLength = shared + unshared
  cursor.valueStart = keyStart + unshared
  cursor.valueLength = valueLength
  cursor.next = cursor.valueStart + valueLength
  return true
}

/**
 * Position `cursor` on the smallest entry whose key is at or above `target`, and report whether one exists.
 *
 * Binary-searches the restart keys, which are stored whole, for the last one at or below `target`, then decodes
 * forward from it: O(log(n / r)) restart comparisons and at most r decoded entries.
 */
export function seek(layout: BlockLayout, cursor: BlockCursor, target: Uint8Array): boolean {
  let low = 0
  let high = layout.restartCount - 1
  let start = 0

  while (low <= high) {
    const middle = (low + high) >>> 1

    if (compareBytes(restartKey(layout, middle), target) <= 0) {
      start = middle
      low = middle + 1
    } else {
      high = middle - 1
    }
  }

  cursor.next = layout.restartCount === 0 ? 0 : restartOffset(layout, start)
  cursor.keyLength = 0

  while (advance(layout, cursor)) {
    if (compareCursorKey(cursor, target) >= 0) {
      return true
    }
  }

  return false
}

/**
 * `compareBytes(cursorKey(cursor), target)` without the view `cursorKey` allocates, for the scans that compare every
 * decoded entry against a bound.
 */
export function compareCursorKey(cursor: BlockCursor, target: Uint8Array): number {
  const { key, keyLength } = cursor
  const length = Math.min(keyLength, target.byteLength)

  for (let index = 0; index < length; index += 1) {
    const difference = key[index] - target[index]

    if (difference !== 0) {
      return difference
    }
  }

  return keyLength - target.byteLength
}

/** The key of restart entry `restart`, read in place: a restart entry shares no bytes with its predecessor. */
export function restartKey(layout: BlockLayout, restart: number): Uint8Array {
  const { payload } = layout

  readVarint(payload, restartOffset(layout, restart))
  const unshared = readVarint(payload, varintEnd)

  readVarint(payload, varintEnd)
  return payload.subarray(varintEnd, varintEnd + unshared)
}

function restartOffset(layout: BlockLayout, restart: number): number {
  return layout.view.getUint32(layout.entriesEnd + restart * RESTART_BYTES, true)
}

/** Read a varint from a payload the package built or validated, so it is known to be well formed. */
function readVarint(bytes: Uint8Array, offset: number): number {
  let byte = bytes[offset]

  if (byte < 0x80) {
    varintEnd = offset + 1
    return byte
  }

  let result = byte & 0x7f
  let multiplier = 0x80
  let position = offset + 1

  do {
    byte = bytes[position]
    position += 1
    result += (byte & 0x7f) * multiplier
    multiplier *= 0x80
  } while (byte >= 0x80)

  varintEnd = position
  return result
}

/** Read a canonical uint32 varint that ends before `limit`, or return -1 for a truncated, overlong, or wide one. */
function readCheckedVarint(bytes: Uint8Array, offset: number, limit: number): number {
  let result = 0
  let multiplier = 1

  for (let index = 0; index < VARINT_MAX_BYTES; index += 1) {
    const position = offset + index

    if (position >= limit) {
      return -1
    }

    const byte = bytes[position]

    result += (byte & 0x7f) * multiplier

    if (byte < 0x80) {
      if ((index > 0 && byte === 0) || result > UINT32_MAX) {
        return -1
      }

      varintEnd = position + 1
      return result
    }

    multiplier *= 0x80
  }

  return -1
}

function allocate(byteLength: number): Uint8Array {
  try {
    return new Uint8Array(byteLength)
  } catch {
    return failCapacity(`the runtime refused to allocate ${byteLength} bytes`)
  }
}

function failCapacity(detail: string): never {
  throw new SortedBlockInvalidInputError('MAX_CAPACITY_EXCEEDED', `Cannot build the block: ${detail}`)
}

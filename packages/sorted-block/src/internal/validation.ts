import { SortedBlockInvalidInputError } from '../errors'

/** The restart interval a block uses when the caller names none. */
export const DEFAULT_RESTART_INTERVAL = 16

/**
 * Resolve the restart interval option.
 *
 * @throws {SortedBlockInvalidInputError} With `INVALID_RESTART_INTERVAL` when it is not a positive safe integer.
 */
export function resolveRestartInterval(restartInterval: number | undefined): number {
  if (restartInterval === undefined) {
    return DEFAULT_RESTART_INTERVAL
  }

  if (!Number.isSafeInteger(restartInterval) || restartInterval < 1) {
    throw new SortedBlockInvalidInputError(
      'INVALID_RESTART_INTERVAL',
      `restartInterval must be a positive safe integer, received ${String(restartInterval)}`,
    )
  }

  return restartInterval
}

/**
 * Reject a key argument that is not bytes.
 *
 * @throws {SortedBlockInvalidInputError} With `INVALID_KEY` when `key` is not a `Uint8Array`.
 */
export function assertKey(key: unknown, label: string): asserts key is Uint8Array {
  if (!(key instanceof Uint8Array)) {
    throw new SortedBlockInvalidInputError('INVALID_KEY', `${label} must be a Uint8Array, received ${describe(key)}`)
  }
}

/**
 * Reject an entry that is not a pair of byte arrays.
 *
 * @throws {SortedBlockInvalidInputError} With `INVALID_ENTRY` when `entry` is not `[Uint8Array, Uint8Array]`.
 */
export function assertEntry(entry: unknown, index: number): asserts entry is readonly [Uint8Array, Uint8Array] {
  if (!Array.isArray(entry) || !(entry[0] instanceof Uint8Array) || !(entry[1] instanceof Uint8Array)) {
    throw new SortedBlockInvalidInputError(
      'INVALID_ENTRY',
      `Entry ${index} must be a [key, value] pair of Uint8Array values, received ${describe(entry)}`,
    )
  }
}

/**
 * Reject entries that cannot be iterated.
 *
 * @throws {SortedBlockInvalidInputError} With `INVALID_ENTRY` when `entries` has no `[Symbol.iterator]`.
 */
export function assertIterable(entries: unknown): asserts entries is Iterable<unknown> {
  if (entries === null || entries === undefined || typeof Object(entries)[Symbol.iterator] !== 'function') {
    throw new SortedBlockInvalidInputError(
      'INVALID_ENTRY',
      `Entries must be an iterable of [key, value] pairs, received ${describe(entries)}`,
    )
  }
}

function describe(value: unknown): string {
  if (value === null) {
    return 'null'
  }

  if (Array.isArray(value)) {
    return `an array of length ${value.length}`
  }

  return typeof value === 'object' ? (value.constructor?.name ?? 'an object') : typeof value
}

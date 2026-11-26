import { StaticFilterInvalidInputError } from '../errors'

const UINT64_MAX = 0xffff_ffff_ffff_ffffn

/**
 * Resolve the seed option.
 *
 * @throws {StaticFilterInvalidInputError} With `INVALID_SEED` when it is not a `bigint` in `[0, 2^64)`.
 */
export function resolveSeed(seed: unknown): bigint {
  if (seed === undefined) {
    return 0n
  }

  if (typeof seed !== 'bigint' || seed < 0n || seed > UINT64_MAX) {
    throw new StaticFilterInvalidInputError(
      'INVALID_SEED',
      `seed must be an unsigned 64-bit bigint, received ${describe(seed)}`,
    )
  }

  return seed
}

/**
 * Reject a key that is not bytes.
 *
 * @throws {StaticFilterInvalidInputError} With `INVALID_KEY` when `key` is not a `Uint8Array`.
 */
export function assertKey(key: unknown, label: string | number): asserts key is Uint8Array {
  if (!(key instanceof Uint8Array)) {
    const name = typeof label === 'number' ? `Key ${label}` : label

    throw new StaticFilterInvalidInputError('INVALID_KEY', `${name} must be a Uint8Array, received ${describe(key)}`)
  }
}

/**
 * Reject keys that cannot be iterated.
 *
 * @throws {StaticFilterInvalidInputError} With `INVALID_KEYS` when `keys` has no `[Symbol.iterator]`.
 */
export function assertIterable(keys: unknown): asserts keys is Iterable<unknown> {
  if (keys === null || keys === undefined || typeof Object(keys)[Symbol.iterator] !== 'function') {
    throw new StaticFilterInvalidInputError(
      'INVALID_KEYS',
      `keys must be an iterable of Uint8Array values, received ${describe(keys)}`,
    )
  }
}

function describe(value: unknown): string {
  if (value === null) {
    return 'null'
  }

  if (typeof value === 'bigint') {
    return `${value}n`
  }

  if (typeof value === 'number') {
    return String(value)
  }

  return typeof value === 'object' ? (value.constructor?.name ?? 'an object') : typeof value
}

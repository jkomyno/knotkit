import { assertBytes } from './internal/validation'

/**
 * Compare two byte strings in unsigned lexicographic order, the order an encoded key sorts in.
 *
 * A proper prefix sorts before every longer string that extends it. The result is `-1`, `0`, or `1`, so the function
 * is an `Order<Uint8Array>` for `knotkit/heap`, `knotkit/ordered-map`, `knotkit/sorted-merge`, or `Array.prototype.sort`.
 *
 * Runs in O(min(left.byteLength, right.byteLength)) and does not validate its arguments, because it sits on the hot
 * path of every comparison-based structure; pass `Uint8Array` values.
 */
export function compareBytes(left: Uint8Array, right: Uint8Array): -1 | 0 | 1 {
  const length = Math.min(left.byteLength, right.byteLength)

  for (let index = 0; index < length; index += 1) {
    const difference = left[index] - right[index]

    if (difference !== 0) {
      return difference < 0 ? -1 : 1
    }
  }

  if (left.byteLength === right.byteLength) {
    return 0
  }

  return left.byteLength < right.byteLength ? -1 : 1
}

/**
 * Count the leading bytes `left` and `right` share, from `0` through `min(left.byteLength, right.byteLength)`.
 *
 * Runs in O(result) and, like {@link compareBytes}, does not validate its arguments.
 */
export function commonPrefixLength(left: Uint8Array, right: Uint8Array): number {
  const length = Math.min(left.byteLength, right.byteLength)

  let index = 0

  while (index < length && left[index] === right[index]) {
    index += 1
  }

  return index
}

/**
 * The smallest byte string greater than every key that starts with `prefix`, the exclusive upper bound of a prefix
 * range scan: a key starts with `prefix` exactly when `prefix <= key < bytesPrefixEnd(prefix)`.
 *
 * Drops trailing `0xff` bytes and increments the last remaining byte, returning a new array. Returns `undefined` when
 * `prefix` is empty or every byte is `0xff`, because then no finite bound exists and the scan runs to the end.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` when `prefix` is not a `Uint8Array`.
 */
export function bytesPrefixEnd(prefix: Uint8Array): Uint8Array | undefined {
  assertBytes(prefix, 'Prefix')

  let end = prefix.byteLength

  while (end > 0 && prefix[end - 1] === 0xff) {
    end -= 1
  }

  if (end === 0) {
    return undefined
  }

  const bound = new Uint8Array(prefix.subarray(0, end))

  bound[end - 1] += 1
  return bound
}

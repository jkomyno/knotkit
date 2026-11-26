import { PrefixIndexInvalidInputError } from './errors'

/** A read-only set of string keys in UTF-16 code unit order. */
export interface PrefixIndex {
  /** Number of distinct keys. */
  readonly size: number
  /** Iterate all keys in ascending order. */
  readonly keys: () => IterableIterator<string>
  /** The same function as `keys`. */
  readonly [Symbol.iterator]: () => IterableIterator<string>
  /**
   * Lazily yield up to `limit` distinct keys beginning with `prefix`, in ascending order.
   * The empty prefix matches every key. Zero yields no keys without searching.
   * For n distinct keys and k results, iteration takes O(log(n + 1) + k) string comparisons and
   * O(1) extra space. The cost of comparing strings depends on their lengths.
   * @throws {PrefixIndexInvalidInputError} With `INVALID_LIMIT` if the limit is outside the nonnegative safe integers.
   */
  readonly keysWithPrefix: (prefix: string, limit: number) => IterableIterator<string>
}

/**
 * Snapshot an iterable of strings as sorted, distinct keys. Keys compare by UTF-16 code units.
 * Build takes expected O(n) set operations for n input keys and O(u log(u + 1)) comparisons for u distinct keys.
 * Retained space is O(u), excluding the strings themselves. Errors from the input iterable propagate.
 */
export function prefixIndex(input: Iterable<string>): PrefixIndex {
  const sorted = [...new Set(input)].toSorted()

  function keys(): IterableIterator<string> {
    return sorted.values()
  }

  function* matchingKeys(prefix: string, limit: number): IterableIterator<string> {
    if (limit === 0) {
      return
    }

    let start = 0
    let end = sorted.length

    while (start < end) {
      const middle = start + Math.floor((end - start) / 2)

      if (sorted[middle] < prefix) {
        start = middle + 1
      } else {
        end = middle
      }
    }

    const stop = Math.min(sorted.length, start + limit)

    for (let i = start; i < stop; i += 1) {
      const key = sorted[i]

      if (!key.startsWith(prefix)) {
        break
      }

      yield key
    }
  }

  function keysWithPrefix(prefix: string, limit: number): IterableIterator<string> {
    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new PrefixIndexInvalidInputError('INVALID_LIMIT', 'The result limit must be a nonnegative safe integer.')
    }

    return matchingKeys(prefix, limit)
  }

  return { size: sorted.length, keys, [Symbol.iterator]: keys, keysWithPrefix }
}

import type { PositionMapFactory } from './injection'
import { assertMedianInput } from './errors'

/** Visit the lower median of each full window in input order. Equal values retain their input order.
 * Supply a dense numeric array and keep it stable during the scan.
 * @throws {SlidingWindowMedianInvalidInputError} With INVALID_WIDTH unless width is a positive safe integer,
 * or NAN_VALUE if the input contains NaN.
 */
export type MedianScan = (values: readonly number[], width: number, visit: (median: number) => void) => void

function ascending(a: number, b: number): number {
  return a - b
}

/** Sort a copy of each full window. O(n × width × log(width + 1)) time and O(width) auxiliary space.
 * @throws {SlidingWindowMedianInvalidInputError} With INVALID_WIDTH or NAN_VALUE for invalid inputs.
 */
export const sortWindowMedians: MedianScan = (values, width, visit) => {
  assertMedianInput(values, width)
  const rank = Math.floor((width - 1) / 2)
  for (let end = width; end <= values.length; end++) {
    const window = values.slice(end - width, end)
    window.sort(ascending)
    visit(window[rank])
  }
}

function bound(sorted: readonly number[], value: number, afterEqual: boolean): number {
  let lo = 0
  let hi = sorted.length
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (sorted[mid] < value || (afterEqual && sorted[mid] === value)) {
      lo = mid + 1
    } else {
      hi = mid
    }
  }
  return lo
}

/** Maintain a sorted window. Each slide takes O(log(width + 1)) comparisons and moves O(width) items.
 * Uses O(width) auxiliary space.
 * @throws {SlidingWindowMedianInvalidInputError} With INVALID_WIDTH or NAN_VALUE for invalid inputs.
 */
export const sortedArrayMedians: MedianScan = (values, width, visit) => {
  assertMedianInput(values, width)
  if (width > values.length) {
    return
  }

  const sorted = values.slice(0, width)
  sorted.sort(ascending)
  const rank = Math.floor((width - 1) / 2)
  visit(sorted[rank])
  for (let end = width; end < values.length; end++) {
    const expired = bound(sorted, values[end - width], false)
    sorted.splice(expired, 1)
    const incoming = bound(sorted, values[end], true)
    sorted.splice(incoming, 0, values[end])
    visit(sorted[rank])
  }
}

/** Create a scan that maintains one ordered entry per active input position. Each slide deletes,
 * inserts and selects once, taking expected O(log(width + 1)) time with an indexed skip list.
 */
export function orderedMapMedians(createMap: PositionMapFactory): MedianScan {
  return (values, width, visit) => {
    assertMedianInput(values, width)
    if (width > values.length) {
      return
    }
    const active = createMap((a, b) => values[a] - values[b] || a - b)
    const rank = Math.floor((width - 1) / 2)
    for (let i = 0; i < values.length; i++) {
      if (i >= width) {
        active.delete(i - width)
      }
      active.set(i, values[i])
      if (i >= width - 1) {
        visit(active.at(rank)[1])
      }
    }
  }
}

import { assertWidth } from './errors'
import type { PositionDequeFactory } from './injection'

/**
 * Visit the first full window's leftmost minimum, then each change of its position.
 * Positions are zero-based. A width larger than the input yields no visits.
 * Supply a total order and keep the input stable throughout the scan.
 * @throws {SlidingWindowMinimumInvalidInputError} With INVALID_WIDTH unless width is a positive safe integer.
 */
export type MinimumScan = <T>(
  values: readonly T[],
  width: number,
  compare: (a: T, b: T) => number,
  visit: (value: T, position: number) => void,
) => void

/** Rescan only when the minimum expires. O(n × width) worst-case comparisons and O(1) extra space.
 * @throws {SlidingWindowMinimumInvalidInputError} With INVALID_WIDTH unless width is a positive safe integer.
 */
export const rescanMinima: MinimumScan = (values, width, compare, visit) => {
  assertWidth(width)
  if (width > values.length) {
    return
  }

  let minimum = 0
  for (let i = 1; i < width; i++) {
    if (compare(values[i], values[minimum]) < 0) {
      minimum = i
    }
  }
  visit(values[minimum], minimum)
  for (let end = width; end < values.length; end++) {
    if (minimum === end - width) {
      minimum = end - width + 1
      for (let i = minimum + 1; i <= end; i++) {
        if (compare(values[i], values[minimum]) < 0) {
          minimum = i
        }
      }
    } else if (compare(values[end], values[minimum]) < 0) {
      minimum = end
    } else {
      continue
    }
    visit(values[minimum], minimum)
  }
}

/** Create a scan that uses O(n) comparisons and O(width) candidate positions. */
export function monotonicDequeMinima(createDeque: PositionDequeFactory): MinimumScan {
  return (values, width, compare, visit) => {
    assertWidth(width)
    if (width > values.length) {
      return
    }

    const candidates = createDeque()
    let previous = -1
    for (let i = 0; i < values.length; i++) {
      if (candidates.size && candidates.peekFront() === i - width) {
        candidates.popFront()
      }
      while (candidates.size && compare(values[i], values[candidates.peekBack()]) < 0) {
        candidates.popBack()
      }
      candidates.pushBack(i)
      if (i < width - 1) {
        continue
      }
      const minimum = candidates.peekFront()
      if (minimum !== previous) {
        visit(values[minimum], minimum)
        previous = minimum
      }
    }
  }
}

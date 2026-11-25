import type { Order } from 'knotkit/heap'
import { IntervalIndexInvalidInputError } from '../errors'
import type { IntervalEntry } from '../interval-index'

/** Throw `INVALID_INTERVAL` unless `start` sorts at or before `end`. */
export function assertInterval<K>(order: Order<K>, start: K, end: K): void {
  if (order(start, end) > 0) {
    throw new IntervalIndexInvalidInputError('INVALID_INTERVAL', 'interval start must sort at or before its end')
  }
}

/** Throw `MODIFIED_DURING_ITERATION` when the index revision moved since the iterator was created. */
export function assertUnmodified(expected: number, current: number): void {
  if (expected !== current) {
    throw new IntervalIndexInvalidInputError('MODIFIED_DURING_ITERATION', 'interval index changed during iteration')
  }
}

/** Validate an interval and mint the frozen entry the index stores and hands out. */
export function createEntry<K, V>(order: Order<K>, id: number, start: K, end: K, value: V): IntervalEntry<K, V> {
  assertInterval(order, start, end)
  return Object.freeze({ id, start, end, value })
}

/** The larger of two keys under `order`, preferring the first on a tie. */
export function maxKey<K>(order: Order<K>, left: K, right: K): K {
  return order(left, right) >= 0 ? left : right
}

import { float64ArrayDeque } from 'knotkit/deque'

/**
 * A sliding window of the last three readings: a push onto a full deque returns
 * what it evicted, and `undefined` (shown here as `null`) until the window fills.
 */
export default function example(): { evicted: (number | null)[]; window: number[] } {
  const window = float64ArrayDeque({ capacity: 3 })
  const evicted = [12, 15, 11, 28].map((reading) => window.pushBack(reading) ?? null)

  return { evicted, window: [...window] }
}

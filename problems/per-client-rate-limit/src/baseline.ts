import type { Clock } from 'knotkit/cache'
import type { ClientDecider, DecisionOutcome } from './injection'
import type { PresetParameters } from './preset-parameters'

/** The counter one client holds: the window it belongs to, and the weight spent in that window. */
interface WindowCounter {
  windowIndex: number
  used: number
}

/**
 * The per-client fixed-window counter a server writes by hand before it reaches
 * for a bounded table: a `Map` from client key to that client's window index and
 * weight spent, with nothing that ever removes a key. It decides what
 * `fixedWindowRateLimiter` decides.
 *
 * The clock is read without the clamp every meter applies, so readings must be
 * whole milliseconds and nondecreasing.
 *
 * `take` runs in O(1) expected time.
 */
export function mapFixedWindowDecider(parameters: PresetParameters, clock: Clock): ClientDecider {
  const counters = new Map<string, WindowCounter>()

  return {
    kind: 'map-fixed-window',
    get size(): number {
      return counters.size
    },
    take: (key: string, weight: number): DecisionOutcome => {
      if (weight > parameters.capacity) {
        return 'never-fits'
      }

      const windowIndex = Math.floor(clock() / parameters.windowDuration)
      const counter = counters.get(key)

      if (counter === undefined || counter.windowIndex < windowIndex) {
        counters.set(key, { windowIndex, used: weight })
        return 'allowed'
      }

      if (counter.used + weight <= parameters.capacity) {
        counter.used += weight
        return 'allowed'
      }

      return 'denied'
    },
  }
}

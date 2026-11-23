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
 * weight spent, with nothing that ever removes a key.
 *
 * The algorithm is the one `fixedWindowRateLimiter` runs — windows on one grid,
 * `windowIndex = floor(now / windowDuration)`, admit while the window has room —
 * so the replay compares a hand-written counter with a held one on equal
 * decisions. The differences are the ones the benchmark is about: this counter
 * never forgets a client, so its key count grows with every client it has ever
 * answered, and it keeps each client's state in an allocated record the `Map`
 * points at rather than in a closure.
 *
 * The clock is read as it is, without the clamp every meter applies. That is safe
 * here for the reason it is unsafe in a server: this trace's instants are whole
 * milliseconds and nondecreasing, so rounding down and monotonicity are already
 * true. A caller handing this counter a wall clock inherits the bug.
 *
 * `take` runs in O(1) expected time.
 */
export function mapFixedWindowDecider(parameters: PresetParameters, clock: Clock): ClientDecider {
  const counters = new Map<string, WindowCounter>()

  return Object.freeze({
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
  })
}

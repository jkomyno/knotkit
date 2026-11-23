import {
  type ClientDecider,
  type ClientDeciderKind,
  type DecisionOutcome,
  type ReplayClock,
  type TraceArrival,
} from './injection'
import type { PresetParameters } from './preset-parameters'

/** What one preset did with the whole trace. */
export interface ReplaySummary {
  /** The preset that answered. */
  readonly kind: ClientDeciderKind
  /** How many arrivals were decided. */
  readonly decisions: number
  /** How many arrivals each outcome accounts for. The five counts sum to {@link decisions}. */
  readonly outcomes: Readonly<Record<DecisionOutcome, number>>
  /** How many clients the preset holds state for after the last arrival. */
  readonly clients: number
  /**
   * The most weight any one client was admitted inside one trailing window of
   * `windowDuration` milliseconds, over the whole trace.
   */
  readonly peakAdmittedWeight: number
}

/**
 * The most weight one client was admitted inside any trailing window of
 * `windowDuration` milliseconds, after the rate-limit packages' definition of that
 * window, `(end − windowDuration, end]`.
 *
 * `admitted` is one client's admitted arrivals in ascending instant order, which
 * is the order a replay appends them in. O(n) time and O(1) extra space.
 *
 * The window's maximum is reached at an arrival instant: between two instants the
 * window holds the same arrivals, and it can only gain one when `end` passes an
 * arrival, so sweeping `end` over the arrivals finds the same maximum as sweeping
 * it over every whole millisecond.
 */
function mostAdmittedWeight(admitted: readonly TraceArrival[], windowDuration: number): number {
  let peak = 0
  let total = 0
  let oldest = 0

  for (let newest = 0; newest < admitted.length; newest += 1) {
    total += admitted[newest].weight

    // An arrival exactly one window behind the end has left the window, which is
    // the excluded edge `(end − windowDuration, end]` names.
    while (admitted[oldest].at <= admitted[newest].at - windowDuration) {
      total -= admitted[oldest].weight
      oldest += 1
    }

    peak = Math.max(peak, total)
  }

  return peak
}

/**
 * Replay one trace through one preset, moving `time` to each arrival's instant, and
 * report what the preset decided.
 *
 * A `denied`, `never-fits`, or `refused` answer spends nothing, so only an
 * `allowed` or an `untracked` arrival counts toward {@link ReplaySummary.peakAdmittedWeight}:
 * an `untracked` arrival is the table admitting a client it had no room to record,
 * which is exactly the weight a server let through.
 *
 * O(n) time in the trace length, plus O(a) space for the `a` admitted arrivals the
 * trailing-window measurement has to keep per client. The recording is the
 * measurement, not the preset's own cost: time a preset with this function only
 * when the reported summary matters, and time a bare loop of `take` calls when the
 * decisions per second do.
 *
 * @param trace - The arrivals, in nondecreasing instant order.
 * @param decider - The preset, already built over `time.clock`.
 * @param time - The clock `decider` reads, moved to each arrival's instant.
 * @param parameters - The parameters `decider` was built from, for the window width.
 */
export function replayTrace(
  trace: readonly TraceArrival[],
  decider: ClientDecider,
  time: ReplayClock,
  parameters: PresetParameters,
): ReplaySummary {
  const outcomes: Record<DecisionOutcome, number> = { allowed: 0, untracked: 0, denied: 0, 'never-fits': 0, refused: 0 }
  const admitted = new Map<string, TraceArrival[]>()

  for (const arrival of trace) {
    time.set(arrival.at)
    const outcome = decider.take(arrival.key, arrival.weight)
    outcomes[outcome] += 1

    if (outcome === 'allowed' || outcome === 'untracked') {
      const client = admitted.get(arrival.key)

      if (client === undefined) {
        admitted.set(arrival.key, [arrival])
      } else {
        client.push(arrival)
      }
    }
  }

  let peakAdmittedWeight = 0

  for (const client of admitted.values()) {
    peakAdmittedWeight = Math.max(peakAdmittedWeight, mostAdmittedWeight(client, parameters.windowDuration))
  }

  return Object.freeze({
    kind: decider.kind,
    decisions: trace.length,
    outcomes: Object.freeze(outcomes),
    clients: decider.size,
    peakAdmittedWeight,
  })
}

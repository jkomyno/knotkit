import { splitmix32 } from 'knotkit/prng'
import { arrivalSchedules, layoutRows } from 'knotkit/testing'
import {
  type ClientDeciderFactory,
  type ClientDeciderKind,
  type TraceArrival,
  CLIENT_DECIDER_KINDS,
  CLIENT_DECIDER_PRESETS,
  PresetParameters,
} from '../../src/index'
import spec from '../../fixtures/workloads.json'

/**
 * The trace simulator, which is the only place this package turns the fixture's
 * parameters into arrivals.
 *
 * It is outside `src/` because it draws from `knotkit/prng` and takes two shapes
 * from the shared arrival corpus in `knotkit/testing`, which is the harness rather
 * than something a shipped structure depends on. Everything downstream reads the
 * same generated list, so the dataset test's pinned hash covers what the
 * benchmark and the memory measurement replay.
 */

/** The parameters every preset is replayed with, checked once from the fixture. */
export const parameters: PresetParameters = PresetParameters.make({
  capacity: spec.capacity,
  windowDuration: spec.windowDuration,
  refillAmount: spec.refillAmount,
  maxKeyCount: spec.maxKeyCount,
})

/** The instant, on the trace's millisecond scale, at which the flood of brand-new keys starts. */
export const floodStartAt: number = spec.flood.startAt

/**
 * Steady clients, one arrival at a time, at a gap drawn from the fixture's range
 * for each client's whole run. Every one of them is a key the trace has already
 * seen, so this part measures the metering of a client already in the table.
 */
function steadyArrivals(random: () => number): TraceArrival[] {
  const { clientCount, gapMin, gapMax, span } = spec.steady
  const arrivals: TraceArrival[] = []

  for (let client = 0; client < clientCount; client += 1) {
    let at = Math.floor(random() * (gapMax - gapMin + 1))

    while (at < span) {
      arrivals.push({ at, key: `steady-${client}`, weight: 1 })
      at += gapMin + Math.floor(random() * (gapMax - gapMin + 1))
    }
  }

  return arrivals
}

/**
 * The two fixed shapes of the shared arrival corpus, which are the traffic a
 * trailing window is wrong about if it is wrong at all: `burst` spends the whole
 * capacity on each side of three successive boundaries, and `drip` spends it on the
 * millisecond before one boundary and then one unit per millisecond after it.
 */
function burstArrivals(): TraceArrival[] {
  const schedules = arrivalSchedules({
    source: splitmix32(spec.seed),
    capacity: parameters.capacity,
    windowDuration: parameters.windowDuration,
    count: 1,
  })
  const arrivals: TraceArrival[] = []

  for (let window = 0; window < spec.burst.windowCount; window += 1) {
    for (const arrival of schedules['boundary-burst']) {
      arrivals.push({ at: arrival.at + window * parameters.windowDuration, key: 'burst', weight: arrival.weight })
    }
  }

  for (const arrival of schedules['end-of-previous-window']) {
    arrivals.push({ at: arrival.at, key: 'drip', weight: arrival.weight })
  }

  return arrivals
}

/** One arrival per brand-new key, one millisecond apart, for the whole flood. */
function floodArrivals(): TraceArrival[] {
  const arrivals: TraceArrival[] = []

  for (let index = 0; index < spec.flood.keyCount; index += 1) {
    arrivals.push({ at: spec.flood.startAt + index * spec.flood.gap, key: `new-${index}`, weight: 1 })
  }

  return arrivals
}

/**
 * Total order on arrivals, so the merged trace is the same list whatever order the
 * three generators push in and whatever the engine's sort stability is.
 */
function compareArrivals(left: TraceArrival, right: TraceArrival): number {
  if (left.at !== right.at) {
    return left.at - right.at
  }

  if (left.key === right.key) {
    return 0
  }

  return left.key < right.key ? -1 : 1
}

function synthesizeTrace(): readonly TraceArrival[] {
  const merged = [...steadyArrivals(splitmix32(spec.seed)), ...burstArrivals(), ...floodArrivals()]

  return merged.toSorted(compareArrivals)
}

let generated: readonly TraceArrival[] | undefined

/** The one pinned trace: steady clients, the boundary bursts, then the flood of new keys. */
export function loadTrace(): readonly TraceArrival[] {
  generated ??= synthesizeTrace()
  return generated
}

export interface TraceFixture {
  readonly name: string
  readonly load: () => readonly TraceArrival[]
}

/** The generated stream inventory, shaped like the sibling problems' fixture helpers. */
export function loadFixtures(): readonly TraceFixture[] {
  return [{ name: 'per-client', load: loadTrace }]
}

/** Every preset, in `CLIENT_DECIDER_KINDS` order, as the tuple a sweep destructures. */
export const presetRows: ReadonlyArray<readonly [ClientDeciderKind, ClientDeciderFactory]> = layoutRows(
  CLIENT_DECIDER_KINDS,
  CLIENT_DECIDER_PRESETS,
)

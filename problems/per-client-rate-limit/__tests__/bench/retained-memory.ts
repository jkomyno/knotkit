import { scriptedClock } from 'knotkit/testing'
import {
  CLIENT_DECIDER_KINDS,
  CLIENT_DECIDER_PRESETS,
  type ClientDecider,
  type ClientDeciderKind,
  type ReplaySummary,
  replayTrace,
} from '../../src/index'
import { loadTrace, parameters } from '../support/fixtures'

/*
 * Retained bytes per client, in a process of its own, the way
 * `problems/read-clustering/__tests__/bench/retained-memory.ts` measures a
 * structure: build the state a whole trace leaves behind, in several independent
 * copies, and read `heapUsed` once after a forced collection, so what is counted is
 * what stayed reachable rather than what was allocated on the way.
 */

const COPIES = 16

const requested = process.argv[2]
const kinds =
  requested === undefined
    ? CLIENT_DECIDER_KINDS
    : CLIENT_DECIDER_KINDS.filter((kind: ClientDeciderKind) => kind === requested)

if (kinds.length === 0) {
  console.error(`Pass one of: ${CLIENT_DECIDER_KINDS.join(', ')}`)
  process.exit(1)
}

const trace = loadTrace()

function heapUsed(): number {
  Bun.gc(true)
  return process.memoryUsage().heapUsed
}

interface ReplayRun {
  readonly decider: ClientDecider
  readonly summary: ReplaySummary
}

for (const kind of kinds) {
  const preset = CLIENT_DECIDER_PRESETS[kind]

  const run = (): ReplayRun => {
    const time = scriptedClock()
    const decider = preset(parameters, time.clock)
    return { decider, summary: replayTrace(trace, decider, time, parameters) }
  }

  run()

  const before = heapUsed()
  const runs = Array.from({ length: COPIES }, run)
  const after = heapUsed()

  const { clients, outcomes, peakAdmittedWeight } = runs[0].summary

  console.log(
    JSON.stringify({
      kind,
      copies: runs.length,
      clients,
      bytesPerClient: Math.round((after - before) / runs.length / clients),
      peakAdmittedWeight,
      allowed: outcomes.allowed,
      untracked: outcomes.untracked,
      denied: outcomes.denied,
      refused: outcomes.refused,
    }),
  )
}

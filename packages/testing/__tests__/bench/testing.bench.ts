import { benchmarkTest } from 'knotkit/testing'
import { describe, test } from 'bun:test'
import {
  arrivalSchedules,
  benchmarkSink,
  captureError,
  scriptedClock,
  scriptedRandomSource,
  throughJson,
} from '../../src'

const benchmark = benchmarkTest(test)

const projection = {
  schemaVersion: 1,
  kind: 'version-chain',
  values: ['alpha', 'beta', 'gamma', 'delta'],
  history: [[1, 4], [2], [3, 5], []],
  snapshots: [6, 7],
}

const ROUND_TRIPS = 20_000
const CAPTURES = 100_000
const DRAWS = 100_000
const CLOCK_READS = 100_000
const SCHEDULE_CONSTRUCTIONS = 200
const sink = benchmarkSink()

const benchOptions = {
  iterations: 100,
  time: 0,
  warmupIterations: 10,
  warmupTime: 0,
} as const

describe(`throughJson (round trips = ${ROUND_TRIPS.toLocaleString()})`, () => {
  benchmark('helper versus an inline JSON round trip', async ({ bench }) => {
    await bench.compare(
      bench('throughJson', () => {
        let checksum = 0

        for (let index = 0; index < ROUND_TRIPS; index += 1) {
          checksum += throughJson(projection).values.length
        }

        sink[0] = checksum
      }),
      bench('inline JSON.parse(JSON.stringify())', () => {
        let checksum = 0

        for (let index = 0; index < ROUND_TRIPS; index += 1) {
          checksum += (JSON.parse(JSON.stringify(projection)) as typeof projection).values.length
        }

        sink[0] = checksum
      }),
      benchOptions,
    )
  })
})

describe(`captureError (captures = ${CAPTURES.toLocaleString()})`, () => {
  benchmark('helper versus an inline try/catch', async ({ bench }) => {
    const failure = new Error('captured')

    await bench.compare(
      bench('captureError', () => {
        let count = 0

        for (let index = 0; index < CAPTURES; index += 1) {
          if (
            captureError(() => {
              throw failure
            }) === failure
          ) {
            count += 1
          }
        }

        sink[0] = count
      }),
      bench('inline try/catch', () => {
        let count = 0

        for (let index = 0; index < CAPTURES; index += 1) {
          try {
            throw failure
          } catch (error) {
            if (error === failure) {
              count += 1
            }
          }
        }

        sink[0] = count
      }),
      benchOptions,
    )
  })
})

describe(`scriptedRandomSource (draws = ${DRAWS.toLocaleString()})`, () => {
  benchmark('scripted fraction versus a raw counter', async ({ bench }) => {
    const scripted = scriptedRandomSource([0x1234_5678, 0x8000_0000, 0xffff_ffff])

    let counter = 0

    await bench.compare(
      bench('scripted draw', () => {
        let checksum = 0

        for (let index = 0; index < DRAWS; index += 1) {
          checksum += scripted.source()
        }

        sink[0] = checksum + scripted.drawsConsumed()
      }),
      bench('raw closure over one array', () => {
        const draws = [0x1234_5678, 0x8000_0000, 0xffff_ffff]

        let localIndex = counter
        let checksum = 0

        for (let index = 0; index < DRAWS; index += 1) {
          checksum += (draws[localIndex % draws.length] as number) / 0x1_0000_0000
          localIndex += 1
        }

        counter = localIndex
        sink[0] = checksum
      }),
      benchOptions,
    )
  })
})

describe(`scriptedClock (reads = ${CLOCK_READS.toLocaleString()})`, () => {
  benchmark('advance one millisecond and read', async ({ bench }) => {
    const clock = scriptedClock(1_000)

    await bench('advance one millisecond and read', () => {
      let checksum = 0

      for (let index = 0; index < CLOCK_READS; index += 1) {
        clock.advance(1)
        checksum += clock.clock()
      }

      sink[0] = checksum
    }).run(benchOptions)
  })
})

describe(`arrivalSchedules (constructions = ${SCHEDULE_CONSTRUCTIONS.toLocaleString()}, count = 64)`, () => {
  benchmark('construct the corpus from one scripted source', async ({ bench }) => {
    const options = {
      source: scriptedRandomSource([0x8000_0000, 0x4000_0000, 0x2000_0000, 0x1000_0000]).source,
      capacity: 4,
      windowDuration: 1_000,
      count: 64,
    } as const

    await bench('construct one window of traffic', () => {
      let arrivals = 0

      for (let index = 0; index < SCHEDULE_CONSTRUCTIONS; index += 1) {
        const schedules = arrivalSchedules(options)

        arrivals += schedules.smooth.length + schedules.poisson.length
      }

      sink[0] = arrivals
    }).run(benchOptions)
  })
})

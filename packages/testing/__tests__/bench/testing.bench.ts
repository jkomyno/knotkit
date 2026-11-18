import { describe, test } from 'vitest'
import { captureError, benchmarkSink, scriptedRandomSource, throughJson } from 'src'

/** A projection shaped like a structure package's JSON artifact, so the round trip is representative. */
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
const sink = benchmarkSink()

/** Batches are timed per call, so iteration counts stay small and samples bounded. */
const benchOptions = {
  iterations: 100,
  time: 0,
  warmupIterations: 10,
  warmupTime: 0,
} as const

describe(`throughJson (round trips = ${ROUND_TRIPS.toLocaleString()})`, () => {
  test('helper versus an inline JSON round trip', async ({ bench }) => {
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
  test('helper versus an inline try/catch', async ({ bench }) => {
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
  test('scripted fraction versus a raw counter', async ({ bench }) => {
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

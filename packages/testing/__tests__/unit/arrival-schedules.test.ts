import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { arrivalSchedules, scriptedRandomSource } from '../../src'
import type { Arrival, ArrivalScheduleKind, ArrivalSchedules } from '../../src'

const CAPACITY = 4
const WINDOW_DURATION = 1_000
const COUNT = 64

const draw = fc.integer({ min: 0, max: 0xffff_ffff })

/** A seeded draw list: the same seed rebuilds it, a different seed draws a different one. */
function drawsFromSeed(seed: number, length: number): readonly number[] {
  return fc.sample(draw, { seed, numRuns: length })
}

function schedulesFor(draws: readonly number[]): ArrivalSchedules {
  return arrivalSchedules({
    source: scriptedRandomSource(draws).source,
    capacity: CAPACITY,
    windowDuration: WINDOW_DURATION,
    count: COUNT,
  })
}

function schedulesFrom(options: { capacity: number; windowDuration: number; count: number }): ArrivalSchedules {
  return arrivalSchedules({ source: scriptedRandomSource([]).source, ...options })
}

function isAscending(arrivals: readonly Arrival[]): boolean {
  let previous = -1

  for (const { at } of arrivals) {
    if (!(at > previous)) {
      return false
    }

    previous = at
  }

  return true
}

function weightsFit(arrivals: readonly Arrival[], capacity: number): boolean {
  for (const { at, weight } of arrivals) {
    if (!Number.isInteger(at) || !Number.isInteger(weight) || weight < 1 || weight > capacity) {
      return false
    }
  }

  return true
}

function isAscendingWithinCapacity(schedules: ArrivalSchedules, capacity: number): boolean {
  for (const arrivals of Object.values(schedules)) {
    if (!isAscending(arrivals) || !weightsFit(arrivals, capacity)) {
      return false
    }
  }

  return true
}

describe('arrivalSchedules', () => {
  it('carries one schedule for each of the four named shapes', () => {
    const expected: readonly ArrivalScheduleKind[] = ['smooth', 'poisson', 'boundary-burst', 'end-of-previous-window']

    expect(Object.keys(schedulesFor(drawsFromSeed(7, COUNT))).toSorted()).toEqual([...expected].toSorted())
  })

  it('rebuilds the same smooth and poisson corpus from the same seeded source', () => {
    const first = schedulesFor(drawsFromSeed(7, COUNT))

    expect(first.poisson).toHaveLength(COUNT)
    expect(schedulesFor(drawsFromSeed(7, COUNT))).toEqual(first)
  })

  it('draws a different poisson corpus from a different seed', () => {
    const first = schedulesFor(drawsFromSeed(7, COUNT))

    expect(schedulesFor(drawsFromSeed(8, COUNT)).poisson).not.toEqual(first.poisson)
  })

  it('spreads the smooth arrivals evenly across the count', () => {
    const { smooth } = schedulesFrom({ capacity: CAPACITY, windowDuration: WINDOW_DURATION, count: 4 })

    expect(smooth).toEqual([
      { at: 0, weight: 1 },
      { at: 250, weight: 1 },
      { at: 500, weight: 1 },
      { at: 750, weight: 1 },
    ])
  })

  it('starts poisson at zero and adds a drawn exponential gap of mean windowDuration over capacity', () => {
    const { poisson } = arrivalSchedules({
      source: scriptedRandomSource([0x8000_0000]).source,
      capacity: CAPACITY,
      windowDuration: WINDOW_DURATION,
      count: 2,
    })

    expect(poisson).toEqual([
      { at: 0, weight: 1 },
      { at: 173, weight: 1 },
    ])
  })

  it('bursts the whole capacity on both sides of the window boundary', () => {
    const { 'boundary-burst': burst } = schedulesFrom({
      capacity: 3,
      windowDuration: 100,
      count: 10,
    })

    expect(burst.map(({ at }) => at)).toEqual([99, 100])
    expect(burst.map(({ weight }) => weight)).toEqual([3, 3])
  })

  it('spends the whole capacity on the last millisecond of the previous window', () => {
    const { 'end-of-previous-window': arrivals } = schedulesFrom({
      capacity: 5,
      windowDuration: 100,
      count: 10,
    })

    expect(arrivals[0]).toEqual({ at: 99, weight: 5 })
    expect(arrivals[1]).toEqual({ at: 100, weight: 1 })
    expect(arrivals.at(-1)).toEqual({ at: 199, weight: 1 })
    expect(arrivals).toHaveLength(1 + 100)
    expect(arrivals.slice(1).every(({ weight }) => weight === 1)).toBe(true)
  })

  it('keeps every schedule ascending, on whole milliseconds, with weights between one and capacity', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 64 }),
        fc.integer({ min: 2, max: 512 }),
        fc.array(draw, { maxLength: 64 }),
        (capacity, windowDuration, draws) => {
          const count = Math.min(draws.length, windowDuration)

          return isAscendingWithinCapacity(
            arrivalSchedules({
              source: scriptedRandomSource(draws).source,
              capacity,
              windowDuration,
              count,
            }),
            capacity,
          )
        },
      ),
      { numRuns: 50, seed: 20_260_101 },
    )
  })

  it('keeps every poisson gap at one millisecond or more', () => {
    fc.assert(
      fc.property(fc.array(draw, { minLength: 1, maxLength: 256 }), (draws) => {
        const { poisson } = arrivalSchedules({
          source: scriptedRandomSource(draws).source,
          capacity: 8,
          windowDuration: 1_000,
          count: draws.length + 1,
        })
        let previous = -1

        for (const { at } of poisson) {
          if (at - previous < 1) {
            return false
          }

          previous = at
        }

        return true
      }),
      { numRuns: 50, seed: 20_260_101 },
    )
  })
})

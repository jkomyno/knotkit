import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { scriptedClock } from '../../src'

describe('scriptedClock', () => {
  it('reads zero before anything moves it', () => {
    expect(scriptedClock().clock()).toBe(0)
  })

  it('reads the reading it was built at', () => {
    expect(scriptedClock(1_700_000_000_000).clock()).toBe(1_700_000_000_000)
  })

  it('advances by the scripted milliseconds', () => {
    const time = scriptedClock()

    time.advance(10)

    expect(time.clock()).toBe(10)
  })

  it('sets a reading below the current one, scripting a backward clock step', () => {
    const time = scriptedClock()

    time.advance(10)
    time.set(5)

    expect(time.clock()).toBe(5)
  })

  it('advances backwards when the step is negative', () => {
    const time = scriptedClock()

    time.set(5)
    time.advance(-2)

    expect(time.clock()).toBe(3)
  })

  it('reads the initial reading plus every advance, whatever the order and sign', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1_000, max: 1_000 }),
        fc.array(fc.integer({ min: -1_000, max: 1_000 }), { maxLength: 32 }),
        (initialReading, steps) => {
          const time = scriptedClock(initialReading)

          for (const step of steps) {
            time.advance(step)
          }

          return time.clock() === steps.reduce((total, step) => total + step, initialReading)
        },
      ),
      { numRuns: 50, seed: 20_260_101 },
    )
  })
})

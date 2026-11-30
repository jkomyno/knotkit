import { scriptedClock } from 'knotkit/testing'
import { describe, expect, it } from 'bun:test'
import { clampClock } from '../../src/internal/clamped-clock'
import { invalidInput } from './helpers/harness'

describe('clampClock', () => {
  it('holds the highest reading when the clock steps backwards', () => {
    const time = scriptedClock(1_500)
    const read = clampClock(time.clock)

    expect(read()).toBe(1_500)
    time.set(900)

    expect(read()).toBe(1_500)
  })

  it('holds a far-ahead reading when the clock steps back from it', () => {
    const time = scriptedClock(1_500)
    const read = clampClock(time.clock)

    read()
    time.set(1_000_000)
    expect(read()).toBe(1_000_000)
    time.set(1_600)

    expect(read()).toBe(1_000_000)
  })

  it('follows a reading above the highest it has seen', () => {
    const time = scriptedClock(1_500)
    const read = clampClock(time.clock)

    read()
    time.set(900)
    read()
    time.advance(700)

    expect(read()).toBe(1_600)
  })

  it('rounds a fractional reading down to whole milliseconds', () => {
    const time = scriptedClock(1_500.9)

    expect(clampClock(time.clock)()).toBe(1_500)
  })

  it('rejects a clock that returns a non-finite reading', () => {
    const read = clampClock(() => Number.POSITIVE_INFINITY)

    expect(() => read()).toThrowError(invalidInput('INVALID_CLOCK_READING'))
  })
})

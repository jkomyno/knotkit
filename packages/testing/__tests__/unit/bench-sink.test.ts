import { describe, expect, it } from 'bun:test'

import { benchmarkSink } from '../../src'

describe('benchmarkSink', () => {
  it('returns a one-element float slot a timed body can write', () => {
    const sink = benchmarkSink()

    sink[0] = 42

    expect(sink).toHaveLength(1)
    expect(sink[0]).toBe(42)
  })

  it('returns a distinct slot per call, so cases cannot share a checksum', () => {
    const first = benchmarkSink()
    const second = benchmarkSink()

    first[0] = 1
    second[0] = 2

    expect(first[0]).toBe(1)
  })
})

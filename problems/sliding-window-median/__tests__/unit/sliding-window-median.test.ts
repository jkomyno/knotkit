import { describe, expect, it, vi } from 'bun:test'
import { captureError } from 'knotkit/testing'
import fc from 'fast-check'
import { WindowWidth, SlidingWindowMedianInvalidInputError } from 'src'
import { collect, scans } from '../support/scans'

describe.each(scans)('%s', (_name, scan) => {
  it('takes the lower middle item and emits repeated medians', () => {
    expect(collect(scan, [4, 1, 4, 2, 9, -1], WindowWidth.make(4))).toEqual([2, 2, 2])
  })

  it('retains the order of signed zeros as equal values enter and expire', () => {
    expect(collect(scan, [-Infinity, +0, -0, +0, Infinity], WindowWidth.make(3))).toEqual([+0, -0, +0])
  })

  it('matches stable ranks across signed zeros and repeated infinities', () => {
    const numericKey = fc.constantFrom(-Infinity, -1, -0, +0, 1, Infinity)

    fc.assert(
      fc.property(fc.array(numericKey, { minLength: 1, maxLength: 32 }), fc.nat(31), (values, draw) => {
        const width = WindowWidth.make(1 + (draw % values.length))
        const rank = Math.floor((width - 1) / 2)
        const entries = values.map((value, position) => ({ value, position }))
        const expected = []

        for (let end: number = width; end <= entries.length; end++) {
          const window = entries.slice(end - width, end)

          window.sort((a, b) => a.value - b.value || a.position - b.position)
          expected.push(window[rank].value)
        }

        expect(collect(scan, values, width)).toEqual(expected)
      }),
      { seed: 20261119, numRuns: 500 },
    )
  })

  it('rejects NaN before emitting any medians', () => {
    const visit = vi.fn<(median: number) => void>()
    const error = captureError(() => scan([1, 2, NaN], WindowWidth.make(1), visit))

    expect(error).toBeInstanceOf(SlidingWindowMedianInvalidInputError)
    expect(error).toMatchObject({ code: 'NAN_VALUE' })
    expect(visit).not.toHaveBeenCalled()
  })

  it('emits the item at the lower middle rank of every complete window', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -4, max: 4 }), { maxLength: 48 }), fc.nat(50), (items, draw) => {
        const width = WindowWidth.make(1 + (draw % (items.length + 1)))
        const values = Object.freeze(items)
        const medians = collect(scan, values, width)

        expect(medians).toHaveLength(Math.max(0, values.length - width + 1))
        const rank = Math.floor((width - 1) / 2)

        for (const [start, median] of medians.entries()) {
          const window = values.slice(start, start + width)

          expect(window.filter((x) => x < median).length).toBeLessThanOrEqual(rank)
          expect(window.filter((x) => x <= median).length).toBeGreaterThan(rank)
        }
      }),
      { seed: 20261119, numRuns: 500 },
    )
  })
})

it('rejects invalid window widths at construction', () => {
  for (const width of [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const error = captureError(() => WindowWidth.make(width))

    expect(error).toBeInstanceOf(SlidingWindowMedianInvalidInputError)
    expect(error).toMatchObject({ code: 'INVALID_WIDTH' })
  }
})

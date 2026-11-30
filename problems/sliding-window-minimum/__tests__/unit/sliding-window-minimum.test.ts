import { describe, expect, it } from 'bun:test'
import { captureError } from 'knotkit/testing'
import fc from 'fast-check'
import { WindowWidth, SlidingWindowMinimumInvalidInputError } from 'src'
import { collect, referenceMinima, scans } from '../support/scans'

describe.each(scans)('%s', (_name, scan) => {
  it('emits the oldest equal key until that position expires', () => {
    const keys = ['b', 'a', 'a', 'c', 'a', 'b']

    expect(collect(scan, keys, WindowWidth.make(3), (a, b) => a.localeCompare(b))).toEqual([
      ['a', 1],
      ['a', 2],
      ['a', 4],
    ])
  })

  it('emits every position at width one and waits for a full window', () => {
    expect(collect(scan, [2, 2], WindowWidth.make(1), (a, b) => a - b)).toEqual([
      [2, 0],
      [2, 1],
    ])
    expect(collect(scan, [2, 2], WindowWidth.make(3), (a, b) => a - b)).toEqual([])
    expect(collect(scan, [], WindowWidth.make(1), (a, b) => a - b)).toEqual([])
  })

  it('matches every change in the per-window reference across widths and ties', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -5, max: 5 }), { maxLength: 64 }), (values) => {
        for (let width = 1; width <= values.length + 1; width++) {
          expect(collect(scan, values, WindowWidth.make(width), (a, b) => a - b)).toEqual(
            referenceMinima(values, width),
          )
        }
      }),
      { seed: 20261119, numRuns: 500 },
    )
  })
})

it('rejects invalid window widths at construction', () => {
  for (const width of [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const error = captureError(() => WindowWidth.make(width))

    expect(error).toBeInstanceOf(SlidingWindowMinimumInvalidInputError)
    expect(error).toMatchObject({ moduleName: '@knotkit/problem-sliding-window-minimum', code: 'INVALID_WIDTH' })
  }
})

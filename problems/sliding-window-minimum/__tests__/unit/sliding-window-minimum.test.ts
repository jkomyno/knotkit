import { captureError } from '@knotkit/testing'
import fc from 'fast-check'
import { SlidingWindowMinimumInvalidInputError } from 'src'
import { collect, referenceMinima, scans } from '../support/scans'

describe.each(scans)('%s', (_name, scan) => {
  it('emits the oldest equal key until that position expires', () => {
    const keys = ['b', 'a', 'a', 'c', 'a', 'b']
    expect(collect(scan, keys, 3, (a, b) => a.localeCompare(b))).toEqual([
      ['a', 1],
      ['a', 2],
      ['a', 4],
    ])
  })

  it('emits every position at width one and waits for a full window', () => {
    expect(collect(scan, [2, 2], 1, (a, b) => a - b)).toEqual([
      [2, 0],
      [2, 1],
    ])
    expect(collect(scan, [2, 2], 3, (a, b) => a - b)).toEqual([])
    expect(collect(scan, [], 1, (a, b) => a - b)).toEqual([])
  })

  it('rejects invalid widths even on empty input', () => {
    for (const width of [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      const error = captureError(() => collect(scan, [], width, (a, b) => a - b))
      expect(error).toBeInstanceOf(SlidingWindowMinimumInvalidInputError)
      expect(error).toMatchObject({ packageName: '@knotkit/problem-sliding-window-minimum', code: 'INVALID_WIDTH' })
    }
  })

  it('matches every change in the per-window reference across widths and ties', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -5, max: 5 }), { maxLength: 64 }), (values) => {
        for (let width = 1; width <= values.length + 1; width++) {
          expect(collect(scan, values, width, (a, b) => a - b)).toEqual(referenceMinima(values, width))
        }
      }),
      { seed: 20261119, numRuns: 500 },
    )
  })
})

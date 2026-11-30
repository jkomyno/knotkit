import { describe, expect, it } from 'bun:test'
import { captureError, layoutRows } from 'knotkit/testing'
import { FREQUENCY_TABLE_KINDS, __FREQUENCY_TABLE_LAYOUTS, FrequencyTableInvalidInputError } from '../../src'

describe.each(layoutRows(FREQUENCY_TABLE_KINDS, __FREQUENCY_TABLE_LAYOUTS))('%s', (_kind, create) => {
  it('accepts an empty domain and empty ranges', () => {
    const table = create(0)

    expect([table.capacity, table.size, table.prefixSum(0), table.rangeSum(0, 0)]).toEqual([0, 0, 0, 0])
    expect(captureError(() => table.at(0))).toMatchObject({ code: 'INVALID_INDEX' })
    expect(captureError(() => table.count(0))).toMatchObject({ code: 'INVALID_INDEX' })
    expect(captureError(() => table.add(0))).toMatchObject({ code: 'INVALID_INDEX' })
  })

  it.each([-1, 0.5, NaN, 2 ** 31])('rejects capacity %s', (capacity) => {
    const error = captureError(() => create(capacity))

    expect(error).toBeInstanceOf(FrequencyTableInvalidInputError)
    expect(error).toMatchObject({ moduleName: 'knotkit/frequency-table', code: 'INVALID_CAPACITY' })
  })

  it('rejects invalid updates atomically at the uint32 limit', () => {
    const table = create(5)

    table.add(3, 0xffff_fffe)
    table.add(4)

    for (const [probe, code] of [
      [() => table.add(4), 'COUNT_OVERFLOW'],
      [() => table.add(2, -1), 'COUNT_UNDERFLOW'],
      [() => table.add(3, -0xffff_ffff), 'COUNT_UNDERFLOW'],
      [() => table.add(1, 0.5), 'INVALID_DELTA'],
      [() => table.count(0.5), 'INVALID_INDEX'],
      [() => table.count(-1), 'INVALID_INDEX'],
      [() => table.add(5), 'INVALID_INDEX'],
      [() => table.at(-1.00000000001), 'INVALID_INDEX'],
      [() => table.at(-0x1_0000_0000), 'INVALID_INDEX'],
      [() => table.rangeSum(2, 1), 'INVALID_RANGE'],
      [() => table.rangeSum(-1, 0), 'INVALID_RANGE'],
      [() => table.prefixSum(6), 'INVALID_RANGE'],
    ] as const) {
      expect(captureError(probe)).toMatchObject({ code })
    }

    expect([table.size, table.prefixSum(4), table.at(0xffff_fffe), table.at(-1)]).toEqual([
      0xffff_ffff, 0xffff_fffe, 4, 4,
    ])
    expect(table.count(3)).toBe(0xffff_fffe)
    table.add(3, -0xffff_fffe)
    expect([table.size, table.at(0)]).toEqual([1, 4])
  })
})

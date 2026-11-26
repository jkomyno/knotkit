import { describe, expect, test } from 'bun:test'

import { measureMergedPrefix } from './demos'

/**
 * The demos make claims on a page, so they are held to the module's documented
 * bound here rather than by eyeballing a chart:
 *
 * - a lazy prefix reads the prefix plus at most one head per source, never the input;
 */
describe('measureMergedPrefix', () => {
  test('reads the prefix plus one head per source, not the input', () => {
    const measurement = measureMergedPrefix(8, 4096, 32)

    expect(measurement.baselineItems).toBe(32_768)
    expect(measurement.emitted).toHaveLength(32)
    // One head per source to open, then one read per accepted item.
    expect(measurement.pulled).toBeLessThanOrEqual(32 + 8)
    expect(measurement.pulled).toBeGreaterThanOrEqual(32)
  })

  test('the lazy merge compares less than materializing and sorting', () => {
    const measurement = measureMergedPrefix(8, 4096, 32)

    expect(measurement.lazyComparisons).toBeGreaterThan(0)
    expect(measurement.lazyComparisons).toBeLessThan(measurement.baselineComparisons)
  })

  test('emits in order, keeping source order on ties', () => {
    const { emitted } = measureMergedPrefix(4, 64, 20, 14)
    const sorted = emitted.toSorted((left, right) => left.value - right.value || left.source - right.source)

    expect(emitted).toEqual(sorted)
    expect(emitted.filter(({ value }) => value === 59_449).map(({ source }) => source)).toEqual([1, 2])
  })

  test('a prefix longer than the input drains everything', () => {
    const measurement = measureMergedPrefix(3, 8, 1_000)

    expect(measurement.emitted).toHaveLength(24)
    expect(measurement.pulled).toBe(24)
  })

  test('an explicit seed reproduces the prefix and a different seed changes it', () => {
    const first = measureMergedPrefix(2, 16, 8, 14).emitted

    expect(first).toHaveLength(8)
    expect(measureMergedPrefix(2, 16, 8, 14).emitted).toEqual(first)
    expect(measureMergedPrefix(2, 16, 8, 15).emitted).not.toEqual(first)
  })
})

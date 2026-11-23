import { describe, expect, test } from 'bun:test'

import { makeSortedSources, measureMergedPrefix } from './demos'

/**
 * The demos make claims on a page, so they are held to the module's documented
 * bound here rather than by eyeballing a chart:
 *
 * - a lazy prefix reads the prefix plus at most one head per source, never the input;
 * - the k-ary heap is a trade, so one operation must improve and the other must regress.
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
    const measurement = measureMergedPrefix(4, 64, 20)

    for (let index = 1; index < measurement.emitted.length; index += 1) {
      const previous = measurement.emitted[index - 1]!
      const current = measurement.emitted[index]!
      expect(current.value).toBeGreaterThanOrEqual(previous.value)
      if (current.value === previous.value) {
        expect(current.source).toBeGreaterThan(previous.source)
      }
    }
  })

  test('a prefix longer than the input drains everything', () => {
    const measurement = measureMergedPrefix(3, 8, 1_000)

    expect(measurement.emitted).toHaveLength(24)
    expect(measurement.pulled).toBe(24)
  })

  test('the same seed produces the same input', () => {
    expect(makeSortedSources(2, 16)).toEqual(makeSortedSources(2, 16))
  })
})

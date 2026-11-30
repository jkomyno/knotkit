import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { compareBytes } from 'knotkit/key-encoding'
import type { SortedBlockEntry } from '../../src'
import { keyBytes, restartInterval, sortedEntries } from './helpers/arbitraries'
import { captureError, factories, invalidInput, plain } from './helpers/harness'

const options = { seed: 7_211, numRuns: 300 }

function modelCeiling(model: readonly SortedBlockEntry[], key: Uint8Array): SortedBlockEntry | undefined {
  return model.find(([candidate]) => compareBytes(candidate, key) >= 0)
}

function modelRange(model: readonly SortedBlockEntry[], start: Uint8Array, end?: Uint8Array): SortedBlockEntry[] {
  return model.filter(([key]) => compareBytes(key, start) >= 0 && (end === undefined || compareBytes(key, end) < 0))
}

describe.each(factories)('%s', (_kind, create) => {
  it('agrees with a sorted array on every read, at every restart interval', () => {
    fc.assert(
      fc.property(sortedEntries, restartInterval, fc.array(keyBytes, { maxLength: 12 }), (model, interval, probes) => {
        const block = create(model, { restartInterval: interval })

        expect(block.size).toBe(model.length)
        expect(plain(block)).toStrictEqual(plain(model))
        expect(block.firstKey).toStrictEqual(model.at(0)?.[0])
        expect(block.lastKey).toStrictEqual(model.at(-1)?.[0])

        for (const [key, value] of model) {
          expect(block.get(key)).toStrictEqual(value)
        }

        for (const probe of probes) {
          const exact = model.find(([key]) => compareBytes(key, probe) === 0)

          expect(block.has(probe)).toBe(exact !== undefined)
          expect(block.get(probe)).toStrictEqual(exact?.[1])
          const ceiling = modelCeiling(model, probe)

          expect(block.ceiling(probe)).toStrictEqual(ceiling === undefined ? undefined : [ceiling[0], ceiling[1]])
          expect(plain(block.entries(probe))).toStrictEqual(plain(modelRange(model, probe)))
        }
      }),
      options,
    )
  })

  it('walks exactly the half-open range [start, end)', () => {
    fc.assert(
      fc.property(sortedEntries, restartInterval, keyBytes, keyBytes, (model, interval, left, right) => {
        const block = create(model, { restartInterval: interval })
        const [start, end] = compareBytes(left, right) <= 0 ? [left, right] : [right, left]

        expect(plain(block.entries(start, end))).toStrictEqual(plain(modelRange(model, start, end)))
      }),
      options,
    )
  })

  it('rejects every range whose end sorts before its start', () => {
    fc.assert(
      fc.property(sortedEntries, restartInterval, keyBytes, keyBytes, (model, interval, left, right) => {
        fc.pre(compareBytes(left, right) !== 0)
        const block = create(model, { restartInterval: interval })
        const [start, end] = compareBytes(left, right) < 0 ? [left, right] : [right, left]

        expect(captureError(() => block.entries(end, start))).toStrictEqual(invalidInput('INVALID_RANGE'))
      }),
      options,
    )
  })

  it('builds the same entries at every restart interval, smaller as the interval grows', () => {
    fc.assert(
      fc.property(sortedEntries, (model) => {
        const blocks = [1, 2, 4, 16, 64].map((interval) => create(model, { restartInterval: interval }))

        for (const block of blocks) {
          expect(plain(block)).toStrictEqual(plain(model))
        }

        for (let index = 1; index < blocks.length; index += 1) {
          expect(blocks[index].byteLength).toBeLessThanOrEqual(blocks[index - 1].byteLength)
        }
      }),
      options,
    )
  })

  it('never lets a write to its input or to a read reach its bytes', () => {
    fc.assert(
      fc.property(sortedEntries, restartInterval, (model, interval) => {
        const input = model.map(([key, value]) => [key.slice(), value.slice()] as const)
        const block = create(input, { restartInterval: interval })

        for (const [key, value] of input) {
          key.fill(0xaa)
          value.fill(0xaa)
        }

        for (const [key, value] of block) {
          key.fill(0x55)
          value.fill(0x55)
        }

        block.firstKey?.fill(0x55)
        block.lastKey?.fill(0x55)

        for (const [key] of model) {
          block.get(key)?.fill(0x55)
          const ceiling = block.ceiling(key)

          ceiling?.[0].fill(0x55)
          ceiling?.[1].fill(0x55)
        }

        expect(plain(block)).toStrictEqual(plain(model))
      }),
      options,
    )
  })

  it('rejects any input that is not strictly ascending', () => {
    fc.assert(
      fc.property(sortedEntries, restartInterval, fc.nat(), (model, interval, seed) => {
        fc.pre(model.length >= 2)
        const index = 1 + (seed % (model.length - 1))
        const swapped = [...model]

        ;[swapped[index - 1], swapped[index]] = [swapped[index], swapped[index - 1]]
        const repeated = [...model.slice(0, index), model[index - 1], ...model.slice(index)]

        expect(captureError(() => create(swapped, { restartInterval: interval }))).toStrictEqual(
          invalidInput('UNSORTED_KEY'),
        )
        expect(captureError(() => create(repeated, { restartInterval: interval }))).toStrictEqual(
          invalidInput('DUPLICATE_KEY'),
        )
      }),
      options,
    )
  })
})

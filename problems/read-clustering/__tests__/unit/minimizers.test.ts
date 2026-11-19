import fc from 'fast-check'
import { compressHomopolymers, minimizerScan, minimizerWindow } from 'src'
import { referenceCompression, referenceMinimizers } from '../support/oracle'

const scan = minimizerScan(minimizerWindow)
const decode = (code: number, kmerLength: number): string =>
  Array.from({ length: kmerLength }, (_, i) => 'ACGT'[Math.floor(code / 4 ** (kmerLength - 1 - i)) % 4]).join('')
const dna = (maxLength: number) => fc.string({ unit: fc.constantFrom('A', 'C', 'G', 'T'), maxLength })

describe('minimizerScan', () => {
  it('selects the leftmost smallest k-mer of every window and repeats it only at a new position', () => {
    // 2-mers of CAAGAA: CA AA AG GA AA; windows of three 2-mers pick AA@1, AA@1, AA@4.
    expect(scan('CAAGAA', 2, 4)).toEqual({ keys: [0, 0], positions: [1, 4] })
  })

  it('takes the smallest k-mer of a sequence shorter than one window, and none below k bases', () => {
    // GT = 11, TC = 13, CA = 4.
    expect(scan('GTCA', 2, 20)).toEqual({ keys: [4], positions: [2] })
    expect(scan('GT', 3, 5)).toEqual({ keys: [], positions: [] })
  })

  it('orders 15-mers numerically as their strings order lexicographically', () => {
    const { keys } = scan('T'.repeat(15) + 'A'.repeat(15), 15, 15)
    expect(decode(keys[0], 15)).toBe('T'.repeat(15))
    expect(decode(keys.at(-1)!, 15)).toBe('A'.repeat(15))
    expect(keys.every((key) => key >= 0 && key < 2 ** 30)).toBe(true)
  })

  it('matches the per-window string reference on generated sequences', () => {
    fc.assert(
      fc.property(dna(80), fc.integer({ min: 1, max: 6 }), fc.integer({ min: 0, max: 12 }), (sequence, k, extra) => {
        const { keys, positions } = scan(sequence, k, k + extra)
        expect(keys.map((key, i) => [decode(key, k), positions[i]])).toEqual(
          referenceMinimizers(sequence, k, k + extra),
        )
      }),
      { seed: 20261119, numRuns: 400 },
    )
  })

  it.each([
    [0, 10],
    [16, 20],
    [1.5, 10],
    [Number.NaN, 10],
    [5, 4],
    [5, Number.POSITIVE_INFINITY],
  ])('rejects kmerLength %s with windowLength %s', (kmerLength, windowLength) => {
    expect(() => scan('ACGT', kmerLength, windowLength)).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/problem-read-clustering', code: 'INVALID_OPTIONS' }),
    )
  })
})

describe('compressHomopolymers', () => {
  it('keeps one base per run with the run’s best quality', () => {
    expect(compressHomopolymers({ sequence: 'AAACGGT', quality: '#5!IIA+' })).toEqual({
      sequence: 'ACGT',
      quality: '5II+',
    })
  })

  it('matches the reference on generated reads', () => {
    fc.assert(
      fc.property(
        dna(60).chain((sequence) =>
          fc.tuple(
            fc.constant(sequence),
            fc.string({
              unit: fc.integer({ min: 33, max: 126 }).map((c) => String.fromCharCode(c)),
              minLength: sequence.length,
              maxLength: sequence.length,
            }),
          ),
        ),
        ([sequence, quality]) => {
          const compressed = compressHomopolymers({ sequence, quality })
          expect([compressed.sequence, compressed.quality]).toEqual(referenceCompression({ sequence, quality }))
        },
      ),
      { seed: 20261119, numRuns: 300 },
    )
  })
})

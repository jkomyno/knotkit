import { describe, expect, it } from 'bun:test'
import { layoutRows } from 'knotkit/testing'
import fc from 'fast-check'
import {
  type ClusterOptions,
  ISOSEQ_CLUSTER_OPTIONS,
  MINIMIZER_INDEX_KINDS,
  __MINIMIZER_INDEX_LAYOUTS,
  NANOPORE_CLUSTER_OPTIONS,
  type SequencingRead,
  clusterReads,
  expectedErrorFreeKmers,
  parseFastq,
} from 'src'
import { simulateCorpus } from '../support/corpus'
import { referenceClusters, referenceScore } from '../support/oracle'
import spec from '../../fixtures/corpus.json'

const layouts = layoutRows(MINIMIZER_INDEX_KINDS, __MINIMIZER_INDEX_LAYOUTS)

function randomBases(seed: number, length: number): string {
  let state = seed
  return Array.from({ length }, () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0
    return 'ACGT'[state >>> 30]
  }).join('')
}

const read = (name: string, sequence: string, quality = 'I'): SequencingRead => ({
  name,
  sequence,
  quality: quality.repeat(sequence.length),
})

describe.each(layouts)('clusterReads (%s)', (_kind, createIndex) => {
  it('puts copies of one transcript together and keeps unrelated transcripts apart', () => {
    const first = randomBases(1, 600)
    const second = randomBases(2, 600)
    const result = clusterReads(
      [read('a1', first), read('b1', second), read('a2', first, '5'), read('b2', second)],
      createIndex,
    )

    expect(Array.from(result.clusters)).toEqual([0, 1, 0, 1])
    expect(Array.from(result.representatives)).toEqual([0, 1])
  })

  it('makes the read with the most expected error-free k-mers the first representative', () => {
    const bases = randomBases(3, 400)
    const result = clusterReads([read('noisy', bases, '+'), read('clean', bases, 'I')], createIndex)

    expect(Array.from(result.representatives)).toEqual([1])
  })

  it('gives a read with no k-mer after compression a cluster of its own and no posting', () => {
    const result = clusterReads([read('short', 'AAAACCCCGGGGTTTT'), read('empty-ish', 'ACGTACGT')], createIndex)

    expect(Array.from(result.clusters)).toEqual([0, 1])
    expect(result.index.postingCount).toBe(0)
  })
})

describe('clusterReads', () => {
  const createIndex = __MINIMIZER_INDEX_LAYOUTS['inline-singleton']

  it('agrees with the independent reference on generated corpora, under both option presets and every layout', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffff_ffff }),
        fc.constantFrom(NANOPORE_CLUSTER_OPTIONS, ISOSEQ_CLUSTER_OPTIONS),
        (seed, options) => {
          const reads = parseFastq(
            simulateCorpus({ ...spec, seed, readCount: 40, geneCount: 6, exonLength: { min: 40, max: 160 } }),
          )
          const expected = referenceClusters(reads, options)

          for (const [, create] of layouts) {
            expect(Array.from(clusterReads(reads, create, options).clusters)).toEqual(expected)
          }
        },
      ),
      { seed: 20261119, numRuns: 40 },
    )
  })

  it.each<[string, Partial<ClusterOptions>]>([
    ['kmerLength above 15', { kmerLength: 16 }],
    ['windowLength below kmerLength', { windowLength: 12 }],
    ['a zero minimumSharedMinimizers', { minimumSharedMinimizers: 0 }],
    ['a minimumSharedFraction above one', { minimumSharedFraction: 1.5 }],
    ['a NaN mappedFraction', { mappedFraction: Number.NaN }],
    ['a negative minimumGapProbability', { minimumGapProbability: -0.1 }],
  ])('rejects %s', (_name, override) => {
    expect(() => clusterReads([], createIndex, { ...NANOPORE_CLUSTER_OPTIONS, ...override })).toThrowError(
      expect.objectContaining({ moduleName: '@knotkit/problem-read-clustering', code: 'INVALID_OPTIONS' }),
    )
  })

  it('rejects a hand-built read, naming its position', () => {
    expect(() =>
      clusterReads([read('ok', 'ACGT'), { name: 'bad', sequence: 'acgt', quality: 'IIII' }], createIndex),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_READ', message: expect.stringMatching(/^Read 1 /) }))
  })
})

describe('expectedErrorFreeKmers', () => {
  it('matches the per-window product of correct-call probabilities', () => {
    fc.assert(
      fc.property(
        fc.string({ unit: fc.integer({ min: 33, max: 126 }).map((c) => String.fromCharCode(c)), maxLength: 200 }),
        fc.integer({ min: 1, max: 15 }),
        (quality, k) => {
          expect(expectedErrorFreeKmers(quality, k)).toBeCloseTo(referenceScore(quality, k), 9)
        },
      ),
      { seed: 20261119, numRuns: 300 },
    )
  })

  it('caps a character’s error probability, so the lowest quality still counts', () => {
    expect(expectedErrorFreeKmers('!', 1)).toBeCloseTo(1 - 0.79433, 12)
    expect(expectedErrorFreeKmers('I', 2)).toBe(0)
  })
})

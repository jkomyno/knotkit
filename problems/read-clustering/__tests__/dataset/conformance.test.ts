import { createHash } from 'node:crypto'
import { layoutRows } from '@knotkit/testing'
import { MINIMIZER_INDEX_KINDS, MINIMIZER_INDEX_LAYOUTS, NANOPORE_CLUSTER_OPTIONS, clusterReads } from 'src'
import { agreement } from '../support/agreement'
import { loadFixtures } from '../support/fixtures'
import { postingLengths, recordIndexCalls } from '../support/index-trace'
import { referenceClusters } from '../support/oracle'

const corpus = loadFixtures()[0].load()
const expected = referenceClusters(corpus.reads, NANOPORE_CLUSTER_OPTIONS)

it('replays the pinned corpus inventory', () => {
  expect({
    reads: corpus.reads.length,
    bases: corpus.reads.reduce((sum, read) => sum + read.sequence.length, 0),
    genes: new Set(corpus.genes).size,
    sha256: createHash('sha256').update(corpus.text).digest('hex'),
  }).toEqual({
    reads: 4000,
    bases: 3_855_527,
    genes: 120,
    sha256: '1d94daf396dac4716ba154d401198c79beef3bf74d077d71562bc24aecc68c42',
  })
})

it('pins the reference clustering’s agreement with the true genes', () => {
  const result = agreement(expected, corpus.genes)
  expect(result.clusterCount).toBe(910)
  expect(result.largestCluster).toBe(187)
  expect(result.homogeneity).toBeCloseTo(0.99974, 5)
  expect(result.completeness).toBeCloseTo(0.64981, 5)
  expect(result.vMeasure).toBeCloseTo(0.78766, 5)
  expect(result.adjustedRand).toBeCloseTo(0.21664, 5)
})

it.each(layoutRows(MINIMIZER_INDEX_KINDS, MINIMIZER_INDEX_LAYOUTS))(
  '%s assigns every read as the reference does and holds the same postings',
  (_kind, create) => {
    const traced = recordIndexCalls(create)
    const result = clusterReads(corpus.reads, traced.createIndex)
    expect(Array.from(result.clusters)).toEqual(expected)
    expect([result.index.size, result.index.postingCount, result.representatives.length]).toEqual([
      74_391, 145_064, 910,
    ])
    expect(postingLengths(traced.calls)).toEqual({ minimizers: 74_391, withOnePosting: 54_588, withTwoPostings: 9_005 })
  },
)

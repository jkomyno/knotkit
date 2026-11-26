import { readFileSync } from 'node:fs'
import {
  ISOSEQ_CLUSTER_OPTIONS,
  MINIMIZER_INDEX_KINDS,
  __MINIMIZER_INDEX_LAYOUTS,
  NANOPORE_CLUSTER_OPTIONS,
  type SequencingRead,
  clusterReads,
  parseFastq,
} from '../../src/index'
import { agreement } from '../support/agreement'
import { loadFixtures } from '../support/fixtures'
import { postingLengths, recordIndexCalls } from '../support/index-trace'

const argv = process.argv.slice(2)
const fastqPath = argv.includes('--fastq') ? argv[argv.indexOf('--fastq') + 1] : undefined
const options = argv.includes('--isoseq') ? ISOSEQ_CLUSTER_OPTIONS : NANOPORE_CLUSTER_OPTIONS

let reads: readonly SequencingRead[]
let truth: ArrayLike<number> | undefined

if (fastqPath === undefined) {
  const corpus = loadFixtures()[0].load()

  reads = corpus.reads
  truth = corpus.genes
} else {
  reads = parseFastq(readFileSync(fastqPath, 'utf8'))
  const labels = reads.map((read) => /_from_(\S+)$/.exec(read.name)?.[1])

  if (labels.every((label): label is string => label !== undefined)) {
    const ids = new Map<string, number>()

    for (const label of labels) {
      if (!ids.has(label)) {
        ids.set(label, ids.size)
      }
    }

    truth = labels.map((label) => ids.get(label)!)
  }
}

const traced = recordIndexCalls(__MINIMIZER_INDEX_LAYOUTS['map-of-arrays'])
clusterReads(reads, traced.createIndex, options)
const lengths = postingLengths(traced.calls)

const rows = MINIMIZER_INDEX_KINDS.map((kind) => {
  const started = performance.now()
  const result = clusterReads(reads, __MINIMIZER_INDEX_LAYOUTS[kind], options)
  const milliseconds = performance.now() - started
  const score = truth === undefined ? undefined : agreement(result.clusters, truth)

  return {
    kind,
    'cluster ms (one run)': milliseconds.toFixed(1),
    clusters: result.representatives.length,
    minimizers: result.index.size,
    postings: result.index.postingCount,
    'one posting': (lengths.withOnePosting / lengths.minimizers).toFixed(3),
    'at most two': ((lengths.withOnePosting + lengths.withTwoPostings) / lengths.minimizers).toFixed(3),
    ...(score === undefined
      ? {}
      : {
          homogeneity: score.homogeneity.toFixed(4),
          completeness: score.completeness.toFixed(4),
          'V-measure': score.vMeasure.toFixed(4),
          ARI: score.adjustedRand.toFixed(4),
          'largest cluster': score.largestCluster,
        }),
  }
})

console.log(`${reads.length} reads, k = ${options.kmerLength}, w = ${options.windowLength}`)
console.table(rows)

import { type SequencingRead, parseFastq } from '../../src/index'
import spec from '../../fixtures/corpus.json'
import { geneOf, simulateCorpus } from './corpus'

/** One simulated corpus: its FASTQ text, its parsed reads, and the true gene of each read. */
export interface Corpus {
  readonly text: string
  readonly reads: readonly SequencingRead[]
  readonly genes: Uint32Array
}

/** A corpus fixture. `load()` simulates on demand, so a suite that only lists fixtures pays nothing. */
export interface Fixture {
  readonly name: string
  readonly load: () => Corpus
}

function load(): Corpus {
  const text = simulateCorpus(spec)
  const reads = parseFastq(text)
  return { text, reads, genes: Uint32Array.from(reads, (read) => geneOf(read.name)) }
}

export function loadFixtures(): readonly Fixture[] {
  return [{ name: 'simulated-transcriptome', load }]
}

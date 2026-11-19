import { xxh64 } from '@knotkit/hash'
import spec from '../../fixtures/corpus.json'
import { simulateCorpus } from './corpus'

export interface Corpus {
  readonly text: string
  readonly digest: string
  readonly names: readonly string[]
  readonly documents: readonly string[]
  readonly plantedPairs: readonly (readonly [left: number, right: number])[]
}

export interface Fixture {
  readonly name: string
  readonly load: () => Corpus
}

function load(): Corpus {
  const text = simulateCorpus(spec)
  const names: string[] = []
  const documents: string[] = []
  const plantedPairs: [left: number, right: number][] = []
  const bases = new Map<string, number>()
  for (const line of text.trimEnd().split('\n')) {
    const [name, document] = line.split('\t')
    const index = documents.length
    names.push(name)
    documents.push(document)

    const cluster = name.slice(0, name.lastIndexOf('-'))
    if (name.endsWith('-base')) {
      bases.set(cluster, index)
    }
    const base = bases.get(cluster)
    if (name.endsWith('-copy') && base !== undefined) {
      plantedPairs.push([base, index])
    }
  }
  const hash = xxh64()
  return { text, digest: hash.encodeHex(hash.string(text)), names, documents, plantedPairs }
}

export function loadFixtures(): readonly Fixture[] {
  return [{ name: 'simulated-retrieval-corpus', load }]
}

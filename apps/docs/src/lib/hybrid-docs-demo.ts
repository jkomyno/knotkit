import { hybridDocSearch } from '../guides/hybrid-docs-search'
import fixture from '../guides/hybrid-search-fixture.json'

function decodeEmbedding(encoded: string): Float32Array {
  const bytes = Uint8Array.from(atob(encoded), (byte) => byte.charCodeAt(0))
  const view = new DataView(bytes.buffer)

  return Float32Array.from({ length: bytes.length / 4 }, (_, index) => view.getFloat32(index * 4, true))
}

export const queries = fixture.queries
export const documentCount = fixture.documents.length
export const resultCount = 5
export const searchMethods = [
  { id: 'keyword', name: 'Keyword', description: 'BM25' },
  { id: 'semantic', name: 'Semantic', description: 'Embedding similarity' },
  { id: 'hybrid', name: 'Hybrid', description: 'Rank fusion' },
] as const

const search = hybridDocSearch(
  fixture.documents.map(({ text, embedding }) => ({ text, embedding: decodeEmbedding(embedding) })),
)

export function compareQuery(text: string, embedding?: Float32Array) {
  const example = queries.find((query) => query.text === text)
  const vector = embedding ?? (example === undefined ? undefined : decodeEmbedding(example.embedding))
  const result = search(text, vector)
  const rankings = searchMethods.map((method) =>
    result[method.id].slice(0, resultCount).map((id) => fixture.documents[id].name),
  )

  return { example, rankedSemantically: vector !== undefined, rankings }
}

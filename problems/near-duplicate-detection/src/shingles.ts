import { assertDocumentLength } from './internal/validation'

/**
 * Tokenize on ASCII whitespace and assign the code-unit rank of each distinct shingle as its ID.
 * Rows are sorted by ID and contain each ID once.
 *
 * @throws {NearDuplicateDetectionInvalidInputError} With `DOCUMENT_TOO_SHORT` for a document with too few words.
 */
export function shingleDocuments(documents: readonly string[], shingleLength: number): readonly Uint32Array[] {
  const all = new Set<string>()
  const shingles = documents.map((document, index) => {
    const words = document.split(/[ \t\n\v\f\r]+/).filter(Boolean)
    assertDocumentLength(words.length, shingleLength, index)

    const row = new Set<string>()
    for (let start = 0; start <= words.length - shingleLength; start += 1) {
      const shingle = words.slice(start, start + shingleLength).join(' ')
      row.add(shingle)
      all.add(shingle)
    }
    return row
  })
  const ids = new Map([...all].toSorted().map((shingle, id) => [shingle, id] as const))

  return shingles.map((row) => Uint32Array.from(row, (shingle) => ids.get(shingle)!).toSorted())
}

import { assertDocumentLength } from './internal/validation'

/**
 * Tokenize on ASCII whitespace and assign the code-unit rank of each distinct word window as its ID.
 * Rows are sorted by ID and contain each ID once.
 *
 * @throws {NearDuplicateDetectionInvalidInputError} With `DOCUMENT_TOO_SHORT` for a document with too few words.
 */
export function wordWindowIds(documents: readonly string[], wordWindowLength: number): readonly Uint32Array[] {
  const allWindows = new Set<string>()
  const windowsByDocument = documents.map((document, index) => {
    const words = document.split(/[ \t\n\v\f\r]+/).filter(Boolean)
    assertDocumentLength(words.length, wordWindowLength, index)

    const row = new Set<string>()
    for (let start = 0; start <= words.length - wordWindowLength; start += 1) {
      const wordWindow = words.slice(start, start + wordWindowLength).join(' ')
      row.add(wordWindow)
      allWindows.add(wordWindow)
    }
    return row
  })
  // oxlint-disable-next-line unicorn/no-array-sort -- The spread creates a private sorting buffer.
  const ids = new Map([...allWindows].sort().map((wordWindow, id) => [wordWindow, id] as const))

  // oxlint-disable-next-line unicorn/no-array-sort -- Each typed array is newly allocated.
  return windowsByDocument.map((row) => Uint32Array.from(row, (wordWindow) => ids.get(wordWindow)!).sort())
}

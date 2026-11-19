import { expect, test } from 'vitest'
import { shingleDocuments } from 'src/shingles'

test('assigns sorted, distinct shingle IDs independently of document order', () => {
  const documents = ['z\ta  z\na', 'A\rb']
  const forward = shingleDocuments(documents, 2)
  expect(forward).toEqual([Uint32Array.of(1, 2), Uint32Array.of(0)])
  expect(shingleDocuments(documents.toReversed(), 2)).toEqual(forward.toReversed())
})

test('splits on ASCII whitespace without folding case or splitting non-ASCII spaces', () => {
  expect(shingleDocuments(['A\vB\fc\u00a0d', 'a B c d'], 1)).toEqual([
    Uint32Array.of(0, 1, 4),
    Uint32Array.of(1, 2, 3, 5),
  ])
})

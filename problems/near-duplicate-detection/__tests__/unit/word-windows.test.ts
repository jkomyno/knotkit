import { expect, test } from 'bun:test'
import { wordWindowIds } from 'src/word-windows'

test('assigns distinct word-window IDs independently of document order', () => {
  const documents = ['z\ta  z\na', 'A\rb']
  const forward = wordWindowIds(documents, 2)

  expect(forward).toEqual([new Set([1, 2]), new Set([0])])
  expect(wordWindowIds(documents.toReversed(), 2)).toEqual(forward.toReversed())
})

test('splits on ASCII whitespace without folding case or splitting non-ASCII spaces', () => {
  expect(wordWindowIds(['A\vB\fc\u00a0d', 'a B c d'], 1)).toEqual([new Set([0, 1, 4]), new Set([1, 2, 3, 5])])
})

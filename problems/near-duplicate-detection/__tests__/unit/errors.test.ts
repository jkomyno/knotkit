import { expect, test } from 'bun:test'
import { exhaustive } from 'src'

test('identifies the index of a short document and accepts documents with a single word window', () => {
  const detector = exhaustive({ wordWindowLength: 2, similarityThreshold: 1 })

  expect(() => detector.detect(['a b', '  a\t'])).toThrow(
    expect.objectContaining({
      moduleName: '@knotkit/problem-near-duplicate-detection',
      _tag: 'InvalidInputError',
      code: 'DOCUMENT_TOO_SHORT',
      message: expect.stringContaining('Document 1'),
    }),
  )
  expect(detector.detect(['a b', 'a\tb']).groups).toEqual([[0, 1]])
})

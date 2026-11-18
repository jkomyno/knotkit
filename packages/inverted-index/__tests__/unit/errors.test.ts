import { isInvalidInputError } from '@knotkit/errors'
import { INVERTED_INDEX_ERROR_CODES, InvertedIndexInvalidInputError } from 'src'

describe('InvertedIndexInvalidInputError', () => {
  it('carries a package-scoped capacity code', () => {
    const error = new InvertedIndexInvalidInputError('MAX_CAPACITY_EXCEEDED', 'too many postings')
    expect(isInvalidInputError(error)).toBe(true)
    expect(error.packageName).toBe('@knotkit/inverted-index')
    expect(INVERTED_INDEX_ERROR_CODES).toContain(error.code)
  })
})

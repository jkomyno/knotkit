import { ScalarSketchParseError } from '../../errors'
import { MAX_UINT32, checkedProductStateByteLength, isPowerOfTwo, requireUnsignedInteger } from '../support'

const BLOOM_WORDS_PER_BLOCK = 8

/** Validate a persisted block count and derive the word count its state must carry. */
export function validateBloomDimensions(blockCountValue: unknown): {
  readonly blockCount: number
  readonly wordCount: number
} {
  const blockCount = requireUnsignedInteger(blockCountValue, MAX_UINT32, 'Bloom blockCount')
  if (blockCount < 1 || !isPowerOfTwo(blockCount)) {
    throw new ScalarSketchParseError('INVALID_STATE', 'Bloom blockCount must be a positive power of two')
  }
  checkedProductStateByteLength(blockCount, BLOOM_WORDS_PER_BLOCK, Uint32Array.BYTES_PER_ELEMENT, 'Bloom state')
  return { blockCount, wordCount: blockCount * BLOOM_WORDS_PER_BLOCK }
}

/** An empty word array and a zero update count must appear together. */
export function validateBloomState(words: ArrayLike<number>, updateCount: bigint): void {
  let allZero = true
  for (let index = 0; index < words.length; index += 1) {
    if (words[index] !== 0) {
      allZero = false
      break
    }
  }
  if ((updateCount === 0n) !== allZero) {
    throw new ScalarSketchParseError('INVALID_STATE', 'Bloom empty state is not canonical')
  }
}

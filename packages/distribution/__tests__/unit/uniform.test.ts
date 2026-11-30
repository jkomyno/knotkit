import { describe, expect, it } from 'bun:test'
import { scriptedRandomSource } from 'knotkit/testing'
import { openUnitUniform } from '../../src/internal/uniform'

describe('openUnitUniform', () => {
  it.each([
    [[0, 0], 2 ** -53],
    [[0xffff_ffff, 0xffff_ffff], 1 - 2 ** -53],
  ] as const)('maps %j inside the open interval using exactly two words', (words, probability) => {
    const random = scriptedRandomSource(words)

    expect(openUnitUniform(random.source)).toBe<unknown>(probability)
    expect(random.drawsConsumed()).toBe(2)
  })

  it('surfaces PRNG source validation on the word that fails', () => {
    expect(() => openUnitUniform(() => 1)).toThrowError(
      expect.objectContaining({ moduleName: 'knotkit/prng', code: 'INVALID_SOURCE_VALUE' }),
    )
  })
})

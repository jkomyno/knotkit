import { readFileSync } from 'node:fs'
import { sha256Hex } from 'knotkit/testing'
import { describe, expect, it } from 'bun:test'
import { loadFixtures } from '../support/fixtures'
import { enumerateSpeculativeLaw, targetSequenceLaw } from '../support/rational-oracle'

const [fixture] = loadFixtures()
const model = fixture.load()

describe('enumerateSpeculativeLaw', () => {
  it('pins the complete rational fixture inventory', async () => {
    const bytes = readFileSync(new URL('../../fixtures/tiny-prefix.json', import.meta.url))

    expect(await sha256Hex(bytes)).toBe('7e86698e154d9e74089c9c2f9329978070cabf91282aff1cd46cb7f1fa56bd29')
  })

  it.each([1, 2, 3])('matches the direct target law at draft length %i', (draftLength) => {
    const target = targetSequenceLaw(model)

    expect(target.get('0,0,0')).toEqual({ numerator: 1n, denominator: 64n })
    expect(enumerateSpeculativeLaw(model, draftLength, 'residual')).toEqual(target)
  })

  it('finds a different sequence law when correction draws from the full target row', () => {
    const target = targetSequenceLaw(model)
    const biased = enumerateSpeculativeLaw(model, 2, 'target')

    expect(biased.size).toBe(target.size)
    expect(biased).not.toEqual(target)
    expect(biased.get('0,0,0')).toEqual({ numerator: 37n, denominator: 1024n })
  })
})

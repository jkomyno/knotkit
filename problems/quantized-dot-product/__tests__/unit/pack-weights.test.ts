import fc from 'fast-check'
import { expect, it, describe } from 'bun:test'
import { DOT_PRODUCTS, packWeights } from 'src'

describe('packWeights', () => {
  it('packs the four levels low bits first and applies nearest-even ties', () => {
    const row = packWeights(Float32Array.of(-2, -0.25, 0.25, 2, -0.5, -0, 0.5))

    expect(row.length).toBe(7)
    expect([...row.codes]).toEqual([0xe4, 0x28])
  })

  it.each([NaN, Infinity, -Infinity])('rejects nonfinite weight %s', (weight) => {
    expect(() => packWeights(Float32Array.of(weight))).toThrowError(
      expect.objectContaining({ code: 'NON_FINITE_WEIGHT' }),
    )
  })
})

describe.each(Object.entries(DOT_PRODUCTS))('%s', (_name, dot) => {
  it('matches a nearest-level scan including ties, empty rows and partial bytes', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.integer({ min: -16, max: 16 }), fc.integer({ min: -32, max: 32 }))), (pairs) => {
        const weights = Float32Array.from(pairs, ([w]) => w / 8)
        const input = Float32Array.from(pairs, ([, x]) => x)

        let expected = 0

        for (let i = 0; i < weights.length; i++) {
          // Visit even codes first so an exact distance tie keeps the even winner.
          const nearest = [-0.75, 0.25, -0.25, 0.75].reduce((a, b) =>
            Math.abs(weights[i] - b) < Math.abs(weights[i] - a) ? b : a,
          )

          expected += nearest * input[i]
        }

        expect(dot(packWeights(weights), input)).toBe(expected)
      }),
      { seed: 2502 },
    )
  })
  it('rejects a mismatched activation count or packed byte count', () => {
    for (const row of [
      { length: 1, codes: new Uint8Array(1) },
      { length: 2, codes: new Uint8Array(0) },
    ]) {
      expect(() => dot(row, new Float32Array(2))).toThrowError(expect.objectContaining({ code: 'INVALID_DIMENSIONS' }))
    }
  })
})

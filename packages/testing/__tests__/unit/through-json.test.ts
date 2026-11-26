import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { throughJson, TestingInvalidInputError } from '../../src'

describe('throughJson', () => {
  it('round-trips a JSON projection unchanged', () => {
    const projection = { schemaVersion: 1, kind: 'version-chain', values: ['a'], history: [[1], []] }

    expect(throughJson(projection)).toEqual(projection)
  })

  it('exposes the coercions a projection can hit on the way through text', () => {
    expect(Object.is(throughJson(-0), -0)).toBe(false)
    expect(throughJson({ present: undefined, missing: 1 })).toEqual({ missing: 1 })
    expect(throughJson([undefined])).toEqual([null])
    expect(throughJson(new Uint8Array([1, 2]))).toEqual({ 0: 1, 1: 2 })
  })

  it('reports an unserializable value as a harness error', () => {
    const circular: Record<string, unknown> = {}

    circular.self = circular

    expect(() => throughJson(circular)).toThrowError(
      expect.objectContaining({ moduleName: 'knotkit/testing', code: 'NOT_JSON' }),
    )
    expect(() => throughJson(circular)).toThrowError(TestingInvalidInputError)
  })

  it('preserves every JSON-representable value', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => JSON.stringify(throughJson(value)) === JSON.stringify(value)),
      { numRuns: 50 },
    )
  })
})

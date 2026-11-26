import { describe, expect, it } from 'vitest'

import {
  assertDecodeBudget,
  assertStableBuffer,
  rejectSection,
  requireSection,
  WIRE_FAILURE_REASONS,
  wireFailureFactories,
  WireInvalidInputError,
} from '../../src'

import { failureFactories } from '../test-support'

describe('assertStableBuffer', () => {
  it('rejects a SharedArrayBuffer before decoding', () => {
    const shared = new SharedArrayBuffer(8)

    expect(() => assertStableBuffer(new Uint8Array(shared), failureFactories)).toThrow(/fixed-length/i)
  })

  it.runIf(typeof ArrayBuffer.prototype.resize === 'function')(
    'rejects a resizable ArrayBuffer before decoding',
    () => {
      const resizable = new ArrayBuffer(8, { maxByteLength: 16 })

      expect(() => assertStableBuffer(new Uint8Array(resizable), failureFactories)).toThrow(/fixed-length/i)
    },
  )

  it('rejects work beyond the caller budget', () => {
    expect(() => assertDecodeBudget(11, 10, failureFactories)).toThrow(/budget/i)
    expect(() => assertDecodeBudget(10, 10, failureFactories)).not.toThrow()
  })
})

describe('requireSection', () => {
  it('returns exactly one matching section and rejects missing or duplicate tags', () => {
    const section = { tag: 1, bytes: Uint8Array.of(7) }

    expect(requireSection([section, { tag: 2, bytes: Uint8Array.of(8) }], 1, failureFactories, 'required')).toEqual(
      Uint8Array.of(7),
    )
    expect(() => requireSection([], 1, failureFactories, 'required')).toThrow(/required/)
    expect(() => requireSection([section, section], 1, failureFactories, 'required')).toThrow(/required/)
  })
})

describe('rejectSection', () => {
  it('accepts an artifact without the forbidden tag and rejects one carrying it', () => {
    const sections = [{ tag: 1, bytes: Uint8Array.of(7) }]

    expect(() => rejectSection(sections, 2, failureFactories, 'forbidden section')).not.toThrow()
    expect(() =>
      rejectSection([...sections, { tag: 2, bytes: Uint8Array.of(8) }], 2, failureFactories, 'forbidden section'),
    ).toThrow(/forbidden section/)
  })
})

describe('wireFailureFactories', () => {
  it('builds one frozen factory per reason carrying its derived code', () => {
    const factories = wireFailureFactories(
      (code, detail) => new WireInvalidInputError('INVALID_ARGUMENT', `${code}: ${detail}`),
    )

    expect(Object.keys(factories)).toEqual([...WIRE_FAILURE_REASONS])
    expect(Object.isFrozen(factories)).toBe(true)
    expect(factories['invalid-section-geometry']('detail').message).toBe('INVALID_SECTION_GEOMETRY: detail')
    expect(factories['integrity-mismatch']('detail').message).toBe('INTEGRITY_MISMATCH: detail')
  })
})

import { HASH_PACKAGE_VERSION, HashInvalidInputError, HashParseError } from '@knotkit/hash'
import packageJson from '../../package.json'
import { SCALAR_SKETCH_PACKAGE_VERSION, SCALAR_SKETCH_WIRE_VERSION } from 'src'
import {
  SINGLE_SEED_SCHEDULE,
  SPLITMIX64_SEED_SCHEDULE,
  SUPPORTED_VERSION_TRANSITIONS,
  assertSketchesCompatible,
  assertSupportedVersionTransition,
} from 'src/internal/compatibility'
import type { SketchCompatibilityIdentity } from 'src/internal/compatibility'
import { bindScalarHash } from 'src/internal/hash'
import { attachInternalState, readInternalState } from 'src/internal/state'

const bloomIdentity = (): SketchCompatibilityIdentity<'split-block-bloom-filter'> => ({
  kind: 'split-block-bloom-filter',
  scalarKind: 'string',
  hash: { kind: 'xxh64', version: HASH_PACKAGE_VERSION, seed: 7n },
  seedSchedule: SINGLE_SEED_SCHEDULE,
  config: { blockCount: 64 },
})

describe('compatibility identity', () => {
  it.each([
    [
      'family',
      (): SketchCompatibilityIdentity => ({
        kind: 'hyperloglog',
        scalarKind: 'string',
        hash: { kind: 'xxh64', version: HASH_PACKAGE_VERSION, seed: 7n },
        seedSchedule: SINGLE_SEED_SCHEDULE,
        config: { precision: 6, indexBits: 'high', rankBits: 'remaining' },
      }),
    ],
    ['scalar kind', () => ({ ...bloomIdentity(), scalarKind: 'bytes' as const })],
    ['hash package version', () => ({ ...bloomIdentity(), hash: { ...bloomIdentity().hash, version: '0.2.0' } })],
    ['hash seed', () => ({ ...bloomIdentity(), hash: { kind: 'xxh64', version: HASH_PACKAGE_VERSION, seed: 8n } })],
    ['seed schedule', () => ({ ...bloomIdentity(), seedSchedule: SPLITMIX64_SEED_SCHEDULE })],
    ['effective configuration', () => ({ ...bloomIdentity(), config: { blockCount: 128 } })],
  ] satisfies readonly (readonly [string, () => SketchCompatibilityIdentity])[])(
    'rejects a mismatch in %s without changing either identity',
    (_name, makeOther) => {
      const left = bloomIdentity()
      const right = makeOther()
      const leftBefore = structuredClone(left)
      const rightBefore = structuredClone(right)

      expect(() => assertSketchesCompatible(left, right)).toThrow(
        expect.objectContaining({ code: 'INCOMPATIBLE_SKETCH' }),
      )
      expect(left).toEqual(leftBefore)
      expect(right).toEqual(rightBefore)
    },
  )

  it('accepts distinct identity objects with the same semantic fields', () => {
    expect(() => assertSketchesCompatible(bloomIdentity(), bloomIdentity())).not.toThrow()
  })
})

describe('package-global internal state', () => {
  it('reads a family-tagged state attached through the package-global key', () => {
    const state = {
      family: 'split-block-bloom-filter' as const,
      identity: bloomIdentity(),
      data: new Uint32Array([1, 2, 3]),
    }
    const structure = {}

    Object.defineProperty(structure, Symbol.for('@knotkit/scalar-sketch/internal-state@1'), {
      value: state,
      enumerable: false,
    })

    expect(readInternalState(structure, 'split-block-bloom-filter')).toBe(state)
  })

  it('rejects missing and wrong-family state before any compatibility check', () => {
    const structure = {}
    const state = {
      family: 'split-block-bloom-filter' as const,
      identity: bloomIdentity(),
      data: new Uint32Array([1, 2, 3]),
    }
    attachInternalState(structure, state)

    expect(() => readInternalState({}, 'split-block-bloom-filter')).toThrow(
      expect.objectContaining({ code: 'FOREIGN_STRUCTURE' }),
    )
    expect(() => readInternalState(structure, 'hyperloglog')).toThrow(expect.objectContaining({ code: 'WRONG_FAMILY' }))
    expect(state.data).toEqual(new Uint32Array([1, 2, 3]))
  })
})

describe('bound public hash operations', () => {
  it('lets the original hash input error surface without wrapping', () => {
    const bound = bindScalarHash('uint32')
    const output = new Uint32Array(2)

    let thrown: unknown
    try {
      bound.hashInto(-1, output)
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(HashInvalidInputError)
    expect(thrown).toMatchObject({ packageName: '@knotkit/hash', code: 'INVALID_UINT32' })
    expect(output).toEqual(new Uint32Array(2))
  })
})

describe('version transitions', () => {
  it('keeps the exported package version synchronized with package.json', () => {
    expect(SCALAR_SKETCH_PACKAGE_VERSION).toBe(packageJson.version)
    expect(SCALAR_SKETCH_WIRE_VERSION).toBe(1)
  })

  it('accepts every reviewed v1 transition row', () => {
    for (const row of SUPPORTED_VERSION_TRANSITIONS) {
      expect(
        assertSupportedVersionTransition({
          wireVersion: row.wireVersion,
          producerVersion: row.producerVersion,
          hashIdentity: { kind: row.hashKind, version: row.hashVersion, seed: '7' },
          seedSchedule: row.seedSchedule,
        }),
      ).toEqual({
        wireVersion: SCALAR_SKETCH_WIRE_VERSION,
        producerVersion: SCALAR_SKETCH_PACKAGE_VERSION,
        hashIdentity: { kind: 'xxh64', version: HASH_PACKAGE_VERSION, seed: 7n },
        seedSchedule: row.seedSchedule,
      })
    }
  })

  it('rejects unknown wire, producer, hash, and schedule versions through their owning errors', () => {
    const base = {
      wireVersion: 1,
      producerVersion: SCALAR_SKETCH_PACKAGE_VERSION,
      hashIdentity: { kind: 'xxh64', version: HASH_PACKAGE_VERSION, seed: '0' },
      seedSchedule: SINGLE_SEED_SCHEDULE,
    }

    expect(() => assertSupportedVersionTransition({ ...base, wireVersion: 2 })).toThrow(
      expect.objectContaining({ code: 'UNSUPPORTED_WIRE_VERSION' }),
    )
    for (const producerVersion of ['0.1.1', '0.2.0']) {
      expect(() => assertSupportedVersionTransition({ ...base, producerVersion })).toThrow(
        expect.objectContaining({ code: 'UNSUPPORTED_PRODUCER_VERSION' }),
      )
    }
    expect(() =>
      assertSupportedVersionTransition({
        ...base,
        hashIdentity: { ...base.hashIdentity, version: '0.2.0' },
      }),
    ).toThrow(HashParseError)
    expect(() =>
      assertSupportedVersionTransition({
        ...base,
        seedSchedule: { kind: 'single', version: 2 },
      }),
    ).toThrow(expect.objectContaining({ code: 'UNSUPPORTED_SCHEDULE' }))
  })
})

import { HashParseError } from '@knotkit/hash'
import {
  ScalarSketchParseError,
  stringCountMinSketch,
  stringHyperLogLog,
  stringMinHash,
  projectScalarSketchJson,
  restoreScalarSketchBinary,
  restoreScalarSketchJson,
  serializeScalarSketchBinary,
  stringSplitBlockBloomFilter,
} from 'src'
import type {
  ScalarSketch,
  StringCountMinSketch,
  StringHyperLogLog,
  StringMinHash,
  StringSplitBlockBloomFilter,
} from 'src'
import compatibilityMatrix from '../fixtures/v1/compatibility-matrix.json'
import sketchVectors from '../fixtures/v1/sketch-vectors.json'
import { persistenceFactoryCases } from './helpers/factories'

const EMPTY_STRING_BLOOM_BINARY_HEX =
  '4b4b534b0101010101010000000001000000000001000000300000002800000000000000000000000100000000000000' +
  '00000000000000000000000000000000000000000000000000000000000000000000000000000000'

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function fromHex(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16))
}

function expectParseError(operation: () => unknown, code: ScalarSketchParseError['code']): void {
  expect(operation).toThrow(expect.objectContaining({ packageName: '@knotkit/scalar-sketch', code }))
}

function mutableRecord(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>
}

function cloneProjection(sketch: ScalarSketch): Record<string, unknown> {
  return structuredClone(projectScalarSketchJson(sketch)) as unknown as Record<string, unknown>
}

function jsonSafe(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (_key, nested: unknown) => (typeof nested === 'bigint' ? nested.toString() : nested)),
  )
}

function restoreBoth(sketch: ScalarSketch): ScalarSketch[] {
  return [
    restoreScalarSketchBinary(serializeScalarSketchBinary(sketch)),
    restoreScalarSketchJson(projectScalarSketchJson(sketch)),
  ]
}

function restoreJsonOutcome(
  value: unknown,
):
  | { readonly status: 'supported'; readonly projection: unknown }
  | { readonly status: 'rejected'; readonly packageName: unknown; readonly code: unknown } {
  try {
    return { status: 'supported', projection: projectScalarSketchJson(restoreScalarSketchJson(value)) }
  } catch (error) {
    const failure = error as { readonly packageName?: unknown; readonly code?: unknown }
    return { status: 'rejected', packageName: failure.packageName, code: failure.code }
  }
}

function expectAtomicRejection(left: ScalarSketch, right: ScalarSketch, operation: () => unknown): void {
  const leftBefore = serializeScalarSketchBinary(left)
  const rightBefore = serializeScalarSketchBinary(right)
  expect(operation).toThrow(expect.objectContaining({ packageName: '@knotkit/scalar-sketch' }))
  expect(serializeScalarSketchBinary(left)).toEqual(leftBefore)
  expect(serializeScalarSketchBinary(right)).toEqual(rightBefore)
}

describe('scalar-sketch v1 handwritten edge vectors', () => {
  it('matches the reviewed empty string split-block Bloom binary and JSON forms', () => {
    const filter = stringSplitBlockBloomFilter({ expectedEntries: 1 })
    const expectedJson = {
      wireVersion: 1,
      producerVersion: '0.1.0',
      kind: 'split-block-bloom-filter',
      scalarKind: 'string',
      hash: { kind: 'xxh64', version: '0.1.0', seed: '0' },
      seedSchedule: { kind: 'single', version: 1 },
      config: { blockCount: 1 },
      state: { updateCount: '0', words: [0, 0, 0, 0, 0, 0, 0, 0] },
    }

    expect(toHex(serializeScalarSketchBinary(filter))).toBe(EMPTY_STRING_BLOOM_BINARY_HEX)
    expect(projectScalarSketchJson(filter)).toEqual(expectedJson)
    expect(toHex(serializeScalarSketchBinary(restoreScalarSketchBinary(fromHex(EMPTY_STRING_BLOOM_BINARY_HEX))))).toBe(
      EMPTY_STRING_BLOOM_BINARY_HEX,
    )
    expect(projectScalarSketchJson(restoreScalarSketchJson(expectedJson))).toEqual(expectedJson)
  })
})

describe('all public scalar factories', () => {
  it('enrolls every family/scalar pair exactly once', () => {
    expect(persistenceFactoryCases).toHaveLength(16)
    expect(new Set(persistenceFactoryCases.map(({ name }) => name)).size).toBe(16)
    expect(new Set(persistenceFactoryCases.map(({ kind, scalarKind }) => `${kind}/${scalarKind}`)).size).toBe(16)
  })

  it.each(persistenceFactoryCases)('round-trips and continues $name exactly', (factoryCase) => {
    const empty = factoryCase.create()
    const emptyBinary = serializeScalarSketchBinary(empty)
    const emptyJson = projectScalarSketchJson(empty)
    expect(serializeScalarSketchBinary(restoreScalarSketchBinary(emptyBinary))).toEqual(emptyBinary)
    expect(projectScalarSketchJson(restoreScalarSketchJson(emptyJson))).toEqual(emptyJson)

    const control = factoryCase.create()
    factoryCase.populate(control)
    const binary = serializeScalarSketchBinary(control)
    const json = projectScalarSketchJson(control)
    const fromBinary = restoreScalarSketchBinary(binary)
    const fromJson = restoreScalarSketchJson(JSON.parse(JSON.stringify(json)))

    expect(fromBinary).toMatchObject({ kind: factoryCase.kind, scalarKind: factoryCase.scalarKind })
    expect(fromJson).toMatchObject({ kind: factoryCase.kind, scalarKind: factoryCase.scalarKind })
    expect(serializeScalarSketchBinary(fromBinary)).toEqual(binary)
    expect(projectScalarSketchJson(fromJson)).toEqual(json)

    factoryCase.continueTrace(control)
    factoryCase.continueTrace(fromBinary)
    factoryCase.continueTrace(fromJson)
    expect(serializeScalarSketchBinary(fromBinary)).toEqual(serializeScalarSketchBinary(control))
    expect(serializeScalarSketchBinary(fromJson)).toEqual(serializeScalarSketchBinary(control))
    expect(factoryCase.observe(fromBinary)).toEqual(factoryCase.observe(control))
    expect(factoryCase.observe(fromJson)).toEqual(factoryCase.observe(control))
  })

  it('returns detached bytes/projections and restored state does not retain caller arrays', () => {
    const source = stringSplitBlockBloomFilter({ expectedEntries: 1 })
    source.update('alpha')
    const binary = serializeScalarSketchBinary(source)
    const projection = projectScalarSketchJson(source)
    const restoredFromBinary = restoreScalarSketchBinary(binary) as StringSplitBlockBloomFilter
    const restoredFromJson = restoreScalarSketchJson(projection) as StringSplitBlockBloomFilter

    binary.fill(0)
    ;(projection.state as unknown as { words: number[] }).words.fill(0)
    expect(restoredFromBinary.mightContain('alpha')).toBe(true)
    expect(restoredFromJson.mightContain('alpha')).toBe(true)

    const sourceBefore = serializeScalarSketchBinary(source)
    restoredFromBinary.update('binary-only')
    restoredFromJson.update('json-only')
    expect(serializeScalarSketchBinary(source)).toEqual(sourceBefore)
  })

  it('rejects foreign values through package-owned live-structure errors', () => {
    for (const value of [{ kind: 'minhash' }, { kind: 'unknown' }, null]) {
      expect(() => serializeScalarSketchBinary(value as unknown as ScalarSketch)).toThrow(
        expect.objectContaining({ packageName: '@knotkit/scalar-sketch', code: 'FOREIGN_STRUCTURE' }),
      )
      expect(() => projectScalarSketchJson(value as unknown as ScalarSketch)).toThrow(
        expect.objectContaining({ packageName: '@knotkit/scalar-sketch', code: 'FOREIGN_STRUCTURE' }),
      )
    }
  })
})

describe('reduction, merge, and derived metadata after restoration', () => {
  it('keeps every reduced family compatible with fresh effective construction', () => {
    const bloomSource = stringSplitBlockBloomFilter({ expectedEntries: 1_000, seed: 13n })
    for (const value of ['alpha', 'beta', 'gamma']) bloomSource.update(value)
    const bloomReduced = bloomSource.reduce(bloomSource.blockCount / 2).reduce(bloomSource.blockCount / 4)
    for (const restoredValue of restoreBoth(bloomReduced)) {
      const restored = restoredValue as StringSplitBlockBloomFilter
      const fresh = stringSplitBlockBloomFilter({ expectedEntries: 250, seed: 13n })
      fresh.update('fresh-only')
      expect(() => restored.merge(fresh)).not.toThrow()
      expect(restored.mightContain('alpha')).toBe(true)
      expect(restored.mightContain('fresh-only')).toBe(true)
      expect(serializeScalarSketchBinary(restoreScalarSketchBinary(serializeScalarSketchBinary(restored)))).toEqual(
        serializeScalarSketchBinary(restored),
      )
    }

    const hllSource = stringHyperLogLog({ precision: 6, seed: 13n })
    for (const value of ['alpha', 'beta', 'gamma']) hllSource.update(value)
    const hllReduced = hllSource.reduce(4)
    for (const restoredValue of restoreBoth(hllReduced)) {
      const restored = restoredValue as StringHyperLogLog
      const fresh = stringHyperLogLog({ precision: 4, seed: 13n })
      fresh.update('fresh-only')
      expect(() => restored.merge(fresh)).not.toThrow()
      expect(restored.relativeStandardError).toBe(1.04 / Math.sqrt(16))
      expect(serializeScalarSketchBinary(restoreScalarSketchJson(projectScalarSketchJson(restored)))).toEqual(
        serializeScalarSketchBinary(restored),
      )
    }

    const countMinSource = stringCountMinSketch({ epsilon: 0.05, confidence: 0.99, seed: 13n })
    countMinSource.update('alpha', 2)
    const countMinTarget = stringCountMinSketch({ epsilon: 0.2, confidence: 0.9, seed: 13n })
    const countMinReduced = countMinSource.reduce(countMinTarget.width, countMinTarget.depth)
    for (const restoredValue of restoreBoth(countMinReduced)) {
      const restored = restoredValue as StringCountMinSketch
      const fresh = stringCountMinSketch({ epsilon: 0.2, confidence: 0.9, seed: 13n })
      fresh.update('fresh-only', 3)
      expect(() => restored.merge(fresh)).not.toThrow()
      expect(restored.estimate('alpha')).toBeGreaterThanOrEqual(2)
      expect(restored.estimate('fresh-only')).toBeGreaterThanOrEqual(3)
      expect(restored.epsilon).toBe(Math.E / restored.width)
      expect(restored.confidence).toBe(1 - Math.exp(-restored.depth))
      expect(serializeScalarSketchBinary(restoreScalarSketchBinary(serializeScalarSketchBinary(restored)))).toEqual(
        serializeScalarSketchBinary(restored),
      )
    }

    const minHashSource = stringMinHash({ signatureSize: 32, seed: 13n })
    minHashSource.update('alpha')
    const minHashReduced = minHashSource.reduce(16)
    for (const restoredValue of restoreBoth(minHashReduced)) {
      const restored = restoredValue as StringMinHash
      const fresh = stringMinHash({ signatureSize: 16, seed: 13n })
      fresh.update('fresh-only')
      expect(() => restored.merge(fresh)).not.toThrow()
      expect(restored.maximumStandardError).toBe(1 / (2 * Math.sqrt(16)))
      expect(projectScalarSketchJson(restoreScalarSketchJson(projectScalarSketchJson(restored)))).toEqual(
        projectScalarSketchJson(restored),
      )
    }
  })

  it('preserves empty and explicitly observed all-max MinHash states', () => {
    const empty = stringMinHash({ signatureSize: 16 })
    const observedAllMaxProjection = cloneProjection(empty)
    const state = mutableRecord(observedAllMaxProjection.state)
    state.observed = true
    const observedAllMax = restoreScalarSketchJson(observedAllMaxProjection) as StringMinHash

    expect(empty.similarity(observedAllMax)).toBe(0)
    expect(observedAllMax.similarity(empty)).toBe(0)
    expect((projectScalarSketchJson(observedAllMax) as { state: { observed: boolean } }).state.observed).toBe(true)

    const reduced = observedAllMax.reduce(16)
    const merged = stringMinHash({ signatureSize: 16 })
    merged.merge(observedAllMax)
    for (const candidate of [...restoreBoth(reduced), ...restoreBoth(merged)]) {
      expect((projectScalarSketchJson(candidate) as { state: { observed: boolean } }).state.observed).toBe(true)
    }
  })

  it('makes compatibility and capacity rejections byte-atomic after restoration', () => {
    const bloomLeft = stringSplitBlockBloomFilter({ expectedEntries: 8, seed: 1n })
    const bloomRight = stringSplitBlockBloomFilter({ expectedEntries: 8, seed: 2n })
    expectAtomicRejection(bloomLeft, bloomRight, () => bloomLeft.merge(bloomRight))

    const hllLeft = stringHyperLogLog({ precision: 4, seed: 1n })
    const hllRight = stringHyperLogLog({ precision: 4, seed: 2n })
    expectAtomicRejection(hllLeft, hllRight, () => hllLeft.merge(hllRight))

    const cmsLeft = stringCountMinSketch({ epsilon: 0.9, confidence: 0.5, seed: 1n })
    const cmsRight = stringCountMinSketch({ epsilon: 0.9, confidence: 0.5, seed: 2n })
    expectAtomicRejection(cmsLeft, cmsRight, () => cmsLeft.merge(cmsRight))

    const minHashLeft = stringMinHash({ signatureSize: 16, seed: 1n })
    const minHashRight = stringMinHash({ signatureSize: 16, seed: 2n })
    expectAtomicRejection(minHashLeft, minHashRight, () => minHashLeft.similarity(minHashRight))

    const fullBloomProjection = cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    mutableRecord(fullBloomProjection.state).updateCount = '18446744073709551615'
    ;(mutableRecord(fullBloomProjection.state).words as number[])[0] = 1
    const fullBloom = restoreScalarSketchJson(fullBloomProjection) as StringSplitBlockBloomFilter
    const fullBloomBefore = serializeScalarSketchBinary(fullBloom)
    expect(() => fullBloom.update('overflow')).toThrow(expect.objectContaining({ code: 'CAPACITY_EXCEEDED' }))
    expect(serializeScalarSketchBinary(fullBloom)).toEqual(fullBloomBefore)

    const fullCountMinProjection = cloneProjection(stringCountMinSketch({ epsilon: 0.9, confidence: 0.5 }))
    mutableRecord(fullCountMinProjection.state).totalWeight = 0xffff_ffff
    ;(mutableRecord(fullCountMinProjection.state).counters as number[])[0] = 0xffff_ffff
    const fullCountMin = restoreScalarSketchJson(fullCountMinProjection) as StringCountMinSketch
    const fullCountMinBefore = serializeScalarSketchBinary(fullCountMin)
    expect(() => fullCountMin.update('overflow')).toThrow(expect.objectContaining({ code: 'CAPACITY_EXCEEDED' }))
    expect(serializeScalarSketchBinary(fullCountMin)).toEqual(fullCountMinBefore)
  })
})

describe('binary v1 defensive decoding', () => {
  const bytes = serializeScalarSketchBinary(stringSplitBlockBloomFilter({ expectedEntries: 1 }))

  it.runIf(typeof SharedArrayBuffer !== 'undefined')('rejects SharedArrayBuffer-backed bytes', () => {
    const sharedBytes = new Uint8Array(new SharedArrayBuffer(bytes.byteLength))
    sharedBytes.set(bytes)

    expectParseError(() => restoreScalarSketchBinary(sharedBytes), 'INVALID_SHAPE')
  })

  it('rejects every truncation boundary and trailing bytes', () => {
    for (let length = 0; length < bytes.length; length += 1) {
      expectParseError(() => restoreScalarSketchBinary(bytes.slice(0, length)), 'INVALID_ENVELOPE')
    }
    const trailing = new Uint8Array(bytes.length + 1)
    trailing.set(bytes)
    expectParseError(() => restoreScalarSketchBinary(trailing), 'INVALID_ENVELOPE')
  })

  it('rejects invalid magic, header length, reserved fields, and unknown discriminants', () => {
    const cases = [
      [0, 0, 'INVALID_ENVELOPE'],
      [5, 0xff, 'UNKNOWN_KIND'],
      [6, 0xff, 'UNKNOWN_SCALAR_KIND'],
      [10, 1, 'INVALID_ENVELOPE'],
      [24, 47, 'INVALID_ENVELOPE'],
      [44, 1, 'INVALID_ENVELOPE'],
    ] as const
    for (const [offset, replacement, code] of cases) {
      const invalid = bytes.slice()
      invalid[offset] = replacement
      expectParseError(() => restoreScalarSketchBinary(invalid), code)
    }
  })

  it('routes wire, producer, hash, and schedule failures to their owning codes', () => {
    const wire = bytes.slice()
    wire[4] = 2
    expectParseError(() => restoreScalarSketchBinary(wire), 'UNSUPPORTED_WIRE_VERSION')

    const producer = bytes.slice()
    producer[14] = 2
    expectParseError(() => restoreScalarSketchBinary(producer), 'UNSUPPORTED_PRODUCER_VERSION')

    const unknownHash = bytes.slice()
    unknownHash[7] = 2
    expect(() => restoreScalarSketchBinary(unknownHash)).toThrow(HashParseError)
    expect(() => restoreScalarSketchBinary(unknownHash)).toThrow(expect.objectContaining({ code: 'UNKNOWN_KIND' }))

    const hashVersion = bytes.slice()
    hashVersion[20] = 2
    expect(() => restoreScalarSketchBinary(hashVersion)).toThrow(HashParseError)
    expect(() => restoreScalarSketchBinary(hashVersion)).toThrow(
      expect.objectContaining({ code: 'UNSUPPORTED_VERSION' }),
    )

    const schedule = bytes.slice()
    schedule[8] = 0xff
    expectParseError(() => restoreScalarSketchBinary(schedule), 'UNSUPPORTED_SCHEDULE')

    const wrongFamilySchedule = bytes.slice()
    wrongFamilySchedule[8] = 2
    expectParseError(() => restoreScalarSketchBinary(wrongFamilySchedule), 'INVALID_STATE')
  })

  it('rejects oversized declarations and impossible family states', () => {
    const oversized = bytes.slice()
    new DataView(oversized.buffer).setUint32(40, 1 << 22, true)
    expectParseError(() => restoreScalarSketchBinary(oversized), 'STATE_TOO_LARGE')

    const nonemptyEmptyBloom = bytes.slice()
    new DataView(nonemptyEmptyBloom.buffer).setUint32(56, 1, true)
    expectParseError(() => restoreScalarSketchBinary(nonemptyEmptyBloom), 'INVALID_STATE')

    const hll = serializeScalarSketchBinary(stringHyperLogLog({ precision: 4 }))
    hll[48] = 62
    expectParseError(() => restoreScalarSketchBinary(hll), 'INVALID_STATE')

    const countMinSketch = stringCountMinSketch({ epsilon: 0.9, confidence: 0.5 })
    countMinSketch.update('alpha', 2)
    const countMin = serializeScalarSketchBinary(countMinSketch)
    new DataView(countMin.buffer).setUint32(48, 3, true)
    expectParseError(() => restoreScalarSketchBinary(countMin), 'INVALID_STATE')

    const minHash = serializeScalarSketchBinary(stringMinHash({ signatureSize: 16 }))
    new DataView(minHash.buffer).setUint32(48, 0, true)
    expectParseError(() => restoreScalarSketchBinary(minHash), 'INVALID_STATE')
  })
})

describe('logical JSON v1 defensive decoding', () => {
  it('emits fixed key order at every record level', () => {
    const projection = projectScalarSketchJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    expect(Object.keys(projection)).toEqual([
      'wireVersion',
      'producerVersion',
      'kind',
      'scalarKind',
      'hash',
      'seedSchedule',
      'config',
      'state',
    ])
    expect(Object.keys(projection.hash)).toEqual(['kind', 'version', 'seed'])
    expect(Object.keys(projection.seedSchedule)).toEqual(['kind', 'version'])
    expect(Object.keys(projection.config)).toEqual(['blockCount'])
    expect(Object.keys(projection.state)).toEqual(['updateCount', 'words'])
  })

  it('rejects inherited fields and accessors without invoking them', () => {
    const inherited = Object.create(projectScalarSketchJson(stringSplitBlockBloomFilter({ expectedEntries: 1 })))
    expectParseError(() => restoreScalarSketchJson(inherited), 'INVALID_SHAPE')

    let invocations = 0
    const accessor = cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    Object.defineProperty(accessor, 'state', {
      enumerable: true,
      configurable: true,
      get: () => {
        invocations += 1
        return {}
      },
    })
    expectParseError(() => restoreScalarSketchJson(accessor), 'INVALID_SHAPE')
    expect(invocations).toBe(0)

    const nestedAccessor = cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    Object.defineProperty(mutableRecord(nestedAccessor.hash), 'seed', {
      enumerable: true,
      configurable: true,
      get: () => {
        invocations += 1
        return '0'
      },
    })
    expectParseError(() => restoreScalarSketchJson(nestedAccessor), 'INVALID_SHAPE')
    expect(invocations).toBe(0)
  })

  it('rejects missing and extra logical record or array fields', () => {
    const missingEnvelopeField = cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    delete missingEnvelopeField.state
    expectParseError(() => restoreScalarSketchJson(missingEnvelopeField), 'INVALID_SHAPE')

    const extraStateField = cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    mutableRecord(extraStateField.state).extra = true
    expectParseError(() => restoreScalarSketchJson(extraStateField), 'INVALID_SHAPE')

    const extraArrayField = cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    const words = mutableRecord(extraArrayField.state).words as number[] & { extra?: boolean }
    words.extra = true
    expectParseError(() => restoreScalarSketchJson(extraArrayField), 'INVALID_SHAPE')

    const symbolArrayField = cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    const symbolWords = mutableRecord(symbolArrayField.state).words as number[] & Record<symbol, unknown>
    symbolWords[Symbol('extra')] = true
    expectParseError(() => restoreScalarSketchJson(symbolArrayField), 'INVALID_SHAPE')
  })

  it('ignores non-enumerable string metadata on state arrays', () => {
    const expected = projectScalarSketchJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    const projection = cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    const words = mutableRecord(projection.state).words as number[]
    Object.defineProperty(words, 'metadata', { value: 'ignored' })

    expect(projectScalarSketchJson(restoreScalarSketchJson(projection))).toEqual(expected)
  })

  it('rejects sparse/accessor arrays and invalid numeric entries', () => {
    const sparse = cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    const sparseWords = mutableRecord(sparse.state).words as number[]
    delete sparseWords[3]
    expectParseError(() => restoreScalarSketchJson(sparse), 'INVALID_SHAPE')

    let invocations = 0
    const accessor = cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    const accessorWords = mutableRecord(accessor.state).words as number[]
    Object.defineProperty(accessorWords, '0', {
      enumerable: true,
      configurable: true,
      get: () => {
        invocations += 1
        return 0
      },
    })
    expectParseError(() => restoreScalarSketchJson(accessor), 'INVALID_SHAPE')
    expect(invocations).toBe(0)

    for (const invalidNumber of [Number.NaN, Number.POSITIVE_INFINITY, 0.5, -0]) {
      const invalid = cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
      ;(mutableRecord(invalid.state).words as number[])[0] = invalidNumber
      expectParseError(() => restoreScalarSketchJson(invalid), 'INVALID_STATE')
    }
  })

  it('validates every large dense-array element before restoring typed state', () => {
    const hll = cloneProjection(stringHyperLogLog({ precision: 18 }))
    const registers = mutableRecord(hll.state).registers as number[]
    registers[registers.length - 1] = 256

    expect(registers).toHaveLength(2 ** 18)
    expectParseError(() => restoreScalarSketchJson(hll), 'INVALID_STATE')
  })

  it('rejects noncanonical decimals, oversized products, and impossible family states', () => {
    for (const updateCount of ['', '00', '01', '-1', '+1', '1.0', '18446744073709551616']) {
      const invalid = cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
      mutableRecord(invalid.state).updateCount = updateCount
      expectParseError(() => restoreScalarSketchJson(invalid), 'INVALID_STATE')
    }

    const oversizedUpdateCount = cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    mutableRecord(oversizedUpdateCount.state).updateCount = '1'.repeat(100_000)
    expectParseError(() => restoreScalarSketchJson(oversizedUpdateCount), 'INVALID_STATE')

    const oversizedBloom = cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    mutableRecord(oversizedBloom.config).blockCount = 1 << 22
    expectParseError(() => restoreScalarSketchJson(oversizedBloom), 'STATE_TOO_LARGE')

    const overflowCountMin = cloneProjection(stringCountMinSketch({ epsilon: 0.9, confidence: 0.5 }))
    mutableRecord(overflowCountMin.config).width = 2 ** 31
    mutableRecord(overflowCountMin.config).depth = 32
    expectParseError(() => restoreScalarSketchJson(overflowCountMin), 'STATE_TOO_LARGE')

    const hll = cloneProjection(stringHyperLogLog({ precision: 4 }))
    ;(mutableRecord(hll.state).registers as number[])[0] = 62
    expectParseError(() => restoreScalarSketchJson(hll), 'INVALID_STATE')

    const cmsSource = stringCountMinSketch({ epsilon: 0.9, confidence: 0.5 })
    cmsSource.update('alpha', 2)
    const cms = cloneProjection(cmsSource)
    mutableRecord(cms.state).totalWeight = 3
    expectParseError(() => restoreScalarSketchJson(cms), 'INVALID_STATE')

    const minHash = cloneProjection(stringMinHash({ signatureSize: 16 }))
    ;(mutableRecord(minHash.state).signatureWords as number[])[0] = 0
    expectParseError(() => restoreScalarSketchJson(minHash), 'INVALID_STATE')
  })

  it('rejects identity and version changes through the owning errors', () => {
    const base = stringSplitBlockBloomFilter({ expectedEntries: 1 })
    const cases = [
      ['kind', 'unknown', 'UNKNOWN_KIND'],
      ['scalarKind', 'unknown', 'UNKNOWN_SCALAR_KIND'],
      ['wireVersion', 2, 'UNSUPPORTED_WIRE_VERSION'],
      ['producerVersion', '0.2.0', 'UNSUPPORTED_PRODUCER_VERSION'],
    ] as const
    for (const [field, replacement, code] of cases) {
      const invalid = cloneProjection(base)
      invalid[field] = replacement
      expectParseError(() => restoreScalarSketchJson(invalid), code)
    }

    const hash = cloneProjection(base)
    mutableRecord(hash.hash).kind = 'unknown'
    expect(() => restoreScalarSketchJson(hash)).toThrow(HashParseError)

    const schedule = cloneProjection(base)
    mutableRecord(schedule.seedSchedule).version = 2
    expectParseError(() => restoreScalarSketchJson(schedule), 'UNSUPPORTED_SCHEDULE')

    const wrongFamilySchedule = cloneProjection(base)
    wrongFamilySchedule.seedSchedule = { kind: 'splitmix64', version: 1 }
    expectParseError(() => restoreScalarSketchJson(wrongFamilySchedule), 'INVALID_STATE')

    for (const invalidSeed of ['-0', '00', '01', '-1', '18446744073709551616']) {
      const seed = cloneProjection(base)
      mutableRecord(seed.hash).seed = invalidSeed
      expect(() => restoreScalarSketchJson(seed)).toThrow(HashParseError)
      expect(() => restoreScalarSketchJson(seed)).toThrow(expect.objectContaining({ code: 'INVALID_SEED' }))
    }

    const oversizedSeed = cloneProjection(base)
    mutableRecord(oversizedSeed.hash).seed = '1'.repeat(100_000)
    expect(() => restoreScalarSketchJson(oversizedSeed)).toThrow(HashParseError)
    expect(() => restoreScalarSketchJson(oversizedSeed)).toThrow(expect.objectContaining({ code: 'INVALID_SEED' }))
  })
})

describe('reviewed v1 candidate fixtures', () => {
  it('retains all 16 named operation traces, canonical bytes, logical states, identities, and query expectations', () => {
    expect(sketchVectors.status).toBe('immutable-released-v1')
    expect(sketchVectors.vectors).toHaveLength(16)

    for (const vector of sketchVectors.vectors) {
      const factoryCase = persistenceFactoryCases.find(
        ({ kind, scalarKind }) =>
          kind === vector.compatibilityIdentity.kind && scalarKind === vector.compatibilityIdentity.scalarKind,
      )
      expect(factoryCase).toBeDefined()
      const enrolledFactory = factoryCase!

      const sketch = enrolledFactory.create()
      enrolledFactory.populate(sketch)
      expect(vector.operationTrace).toHaveLength(2)
      expect(toHex(serializeScalarSketchBinary(sketch))).toBe(vector.binaryHex)
      expect(projectScalarSketchJson(sketch)).toEqual(vector.json)
      expect(jsonSafe(enrolledFactory.observe(sketch))).toEqual(vector.queryExpectation)

      const fromBinary = restoreScalarSketchBinary(fromHex(vector.binaryHex))
      const fromJson = restoreScalarSketchJson(vector.json)
      expect(toHex(serializeScalarSketchBinary(fromBinary))).toBe(vector.binaryHex)
      expect(projectScalarSketchJson(fromJson)).toEqual(vector.json)
      expect(jsonSafe(enrolledFactory.observe(fromBinary))).toEqual(vector.queryExpectation)
      expect(jsonSafe(enrolledFactory.observe(fromJson))).toEqual(vector.queryExpectation)
    }
  })

  it('executes every supported and rejected compatibility-matrix row', () => {
    expect(compatibilityMatrix.status).toBe('immutable-released-v1')
    expect(compatibilityMatrix.dimensions).toEqual([
      'wireVersion',
      'producerVersion',
      'hash.kind',
      'hash.version',
      'seedSchedule.kind',
      'seedSchedule.version',
    ])

    for (const row of compatibilityMatrix.rows) {
      const base =
        row.seedSchedule.kind === 'splitmix64'
          ? cloneProjection(stringMinHash({ signatureSize: 16, seed: 7n }))
          : cloneProjection(stringSplitBlockBloomFilter({ expectedEntries: 1, seed: 7n }))
      base.wireVersion = row.wireVersion
      base.producerVersion = row.producerVersion
      base.hash = structuredClone(row.hash)
      base.seedSchedule = structuredClone(row.seedSchedule)

      const expected =
        row.expected.status === 'supported'
          ? { status: 'supported', projection: base }
          : { status: 'rejected', packageName: row.expected.owner, code: row.expected.code }
      expect(restoreJsonOutcome(base)).toEqual(expected)
    }
  })
})

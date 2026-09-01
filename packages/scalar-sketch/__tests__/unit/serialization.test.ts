import { HashParseError } from '@knotkit/hash'
import { deserializeDisjointSet } from '@knotkit/disjoint-set'
import { deserializeHeap, numberOrder } from '@knotkit/heap'
import { deserializeSnapshotSet } from '@knotkit/snapshot-set'
import { deserializeSegmentedTrie } from '@knotkit/trie'
import { serializeEnvelope, uint32Codec } from '@knotkit/wire'
import {
  ScalarSketchParseError,
  stringCountMinSketch,
  stringHyperLogLog,
  stringMinHash,
  serializeScalarSketchJson,
  deserializeScalarSketch,
  deserializeScalarSketchJson,
  serializeScalarSketch,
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
import releasedV1Vectors from '../fixtures/v1/sketch-vectors.json'
import reviewedV2Vectors from '../fixtures/v2/sketch-vectors.json'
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

function cloneJson(sketch: ScalarSketch): Record<string, unknown> {
  return structuredClone(serializeScalarSketchJson(sketch)) as unknown as Record<string, unknown>
}

function jsonSafe(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (_key, nested: unknown) => (typeof nested === 'bigint' ? nested.toString() : nested)),
  )
}

function restoreBoth(sketch: ScalarSketch): ScalarSketch[] {
  return [
    deserializeScalarSketch(serializeScalarSketch(sketch)),
    deserializeScalarSketchJson(serializeScalarSketchJson(sketch)),
  ]
}

function restoreJsonOutcome(
  value: unknown,
):
  | { readonly status: 'supported'; readonly json: unknown }
  | { readonly status: 'rejected'; readonly packageName: unknown; readonly code: unknown } {
  try {
    return { status: 'supported', json: serializeScalarSketchJson(deserializeScalarSketchJson(value)) }
  } catch (error) {
    const failure = error as { readonly packageName?: unknown; readonly code?: unknown }
    return { status: 'rejected', packageName: failure.packageName, code: failure.code }
  }
}

function expectAtomicRejection(left: ScalarSketch, right: ScalarSketch, operation: () => unknown): void {
  const leftBefore = serializeScalarSketch(left)
  const rightBefore = serializeScalarSketch(right)
  expect(operation).toThrow(expect.objectContaining({ packageName: '@knotkit/scalar-sketch' }))
  expect(serializeScalarSketch(left)).toEqual(leftBefore)
  expect(serializeScalarSketch(right)).toEqual(rightBefore)
}

describe('scalar-sketch released v1 handwritten edge vectors', () => {
  it('rejects the retired binary magic while preserving logical JSON v1', () => {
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

    expect(toHex(serializeScalarSketch(filter))).not.toBe(EMPTY_STRING_BLOOM_BINARY_HEX)
    expectParseError(() => deserializeScalarSketch(fromHex(EMPTY_STRING_BLOOM_BINARY_HEX)), 'INVALID_MAGIC')
    expect(serializeScalarSketchJson(filter)).toEqual(expectedJson)
    expect(serializeScalarSketchJson(deserializeScalarSketchJson(expectedJson))).toEqual(expectedJson)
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
    const emptyBinary = serializeScalarSketch(empty)
    const emptyJson = serializeScalarSketchJson(empty)
    expect(serializeScalarSketch(deserializeScalarSketch(emptyBinary))).toEqual(emptyBinary)
    expect(serializeScalarSketchJson(deserializeScalarSketchJson(emptyJson))).toEqual(emptyJson)

    const control = factoryCase.create()
    factoryCase.populate(control)
    const binary = serializeScalarSketch(control)
    const json = serializeScalarSketchJson(control)
    const fromBinary = deserializeScalarSketch(binary)
    const fromJson = deserializeScalarSketchJson(JSON.parse(JSON.stringify(json)))

    expect(fromBinary).toMatchObject({ kind: factoryCase.kind, scalarKind: factoryCase.scalarKind })
    expect(fromJson).toMatchObject({ kind: factoryCase.kind, scalarKind: factoryCase.scalarKind })
    expect(serializeScalarSketch(fromBinary)).toEqual(binary)
    expect(serializeScalarSketchJson(fromJson)).toEqual(json)

    factoryCase.continueTrace(control)
    factoryCase.continueTrace(fromBinary)
    factoryCase.continueTrace(fromJson)
    expect(serializeScalarSketch(fromBinary)).toEqual(serializeScalarSketch(control))
    expect(serializeScalarSketch(fromJson)).toEqual(serializeScalarSketch(control))
    expect(factoryCase.observe(fromBinary)).toEqual(factoryCase.observe(control))
    expect(factoryCase.observe(fromJson)).toEqual(factoryCase.observe(control))
  })

  it('returns detached bytes and JSON values and restored state does not retain caller arrays', () => {
    const source = stringSplitBlockBloomFilter({ expectedEntries: 1 })
    source.update('alpha')
    const binary = serializeScalarSketch(source)
    const json = serializeScalarSketchJson(source)
    const restoredFromBinary = deserializeScalarSketch(binary) as StringSplitBlockBloomFilter
    const restoredFromJson = deserializeScalarSketchJson(json) as StringSplitBlockBloomFilter

    binary.fill(0)
    ;(json.state as unknown as { words: number[] }).words.fill(0)
    expect(restoredFromBinary.mightContain('alpha')).toBe(true)
    expect(restoredFromJson.mightContain('alpha')).toBe(true)

    const sourceBefore = serializeScalarSketch(source)
    restoredFromBinary.update('binary-only')
    restoredFromJson.update('json-only')
    expect(serializeScalarSketch(source)).toEqual(sourceBefore)
  })

  it('rejects foreign values through package-owned live-structure errors', () => {
    for (const value of [{ kind: 'minhash' }, { kind: 'unknown' }, null]) {
      expect(() => serializeScalarSketch(value as unknown as ScalarSketch)).toThrow(
        expect.objectContaining({ packageName: '@knotkit/scalar-sketch', code: 'FOREIGN_STRUCTURE' }),
      )
      expect(() => serializeScalarSketchJson(value as unknown as ScalarSketch)).toThrow(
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
      expect(serializeScalarSketch(deserializeScalarSketch(serializeScalarSketch(restored)))).toEqual(
        serializeScalarSketch(restored),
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
      expect(serializeScalarSketch(deserializeScalarSketchJson(serializeScalarSketchJson(restored)))).toEqual(
        serializeScalarSketch(restored),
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
      expect(serializeScalarSketch(deserializeScalarSketch(serializeScalarSketch(restored)))).toEqual(
        serializeScalarSketch(restored),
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
      expect(serializeScalarSketchJson(deserializeScalarSketchJson(serializeScalarSketchJson(restored)))).toEqual(
        serializeScalarSketchJson(restored),
      )
    }
  })

  it('preserves empty and explicitly observed all-max MinHash states', () => {
    const empty = stringMinHash({ signatureSize: 16 })
    const observedAllMaxJson = cloneJson(empty)
    const state = mutableRecord(observedAllMaxJson.state)
    state.observed = true
    const observedAllMax = deserializeScalarSketchJson(observedAllMaxJson) as StringMinHash

    expect(empty.similarity(observedAllMax)).toBe(0)
    expect(observedAllMax.similarity(empty)).toBe(0)
    expect((serializeScalarSketchJson(observedAllMax) as { state: { observed: boolean } }).state.observed).toBe(true)

    const reduced = observedAllMax.reduce(16)
    const merged = stringMinHash({ signatureSize: 16 })
    merged.merge(observedAllMax)
    for (const candidate of [...restoreBoth(reduced), ...restoreBoth(merged)]) {
      expect((serializeScalarSketchJson(candidate) as { state: { observed: boolean } }).state.observed).toBe(true)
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

    const fullBloomJson = cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    mutableRecord(fullBloomJson.state).updateCount = '18446744073709551615'
    ;(mutableRecord(fullBloomJson.state).words as number[])[0] = 1
    const fullBloom = deserializeScalarSketchJson(fullBloomJson) as StringSplitBlockBloomFilter
    const fullBloomBefore = serializeScalarSketch(fullBloom)
    expect(() => fullBloom.update('overflow')).toThrow(expect.objectContaining({ code: 'CAPACITY_EXCEEDED' }))
    expect(serializeScalarSketch(fullBloom)).toEqual(fullBloomBefore)

    const fullCountMinJson = cloneJson(stringCountMinSketch({ epsilon: 0.9, confidence: 0.5 }))
    mutableRecord(fullCountMinJson.state).totalWeight = 0xffff_ffff
    ;(mutableRecord(fullCountMinJson.state).counters as number[])[0] = 0xffff_ffff
    const fullCountMin = deserializeScalarSketchJson(fullCountMinJson) as StringCountMinSketch
    const fullCountMinBefore = serializeScalarSketch(fullCountMin)
    expect(() => fullCountMin.update('overflow')).toThrow(expect.objectContaining({ code: 'CAPACITY_EXCEEDED' }))
    expect(serializeScalarSketch(fullCountMin)).toEqual(fullCountMinBefore)
  })
})

describe('binary payload v2 defensive decoding', () => {
  const bytes = serializeScalarSketch(stringSplitBlockBloomFilter({ expectedEntries: 1 }))

  it.runIf(typeof SharedArrayBuffer !== 'undefined')('rejects SharedArrayBuffer-backed bytes', () => {
    const sharedBytes = new Uint8Array(new SharedArrayBuffer(bytes.byteLength))
    sharedBytes.set(bytes)

    expectParseError(() => deserializeScalarSketch(sharedBytes), 'UNSTABLE_BUFFER')
  })

  it('rejects every truncation boundary and trailing bytes', () => {
    for (let length = 0; length < bytes.length; length += 1) {
      expect(() => deserializeScalarSketch(bytes.slice(0, length))).toThrow(ScalarSketchParseError)
    }
    const trailing = new Uint8Array(bytes.length + 1)
    trailing.set(bytes)
    expectParseError(() => deserializeScalarSketch(trailing), 'TRUNCATED_PAYLOAD')
  })

  it('uses the shared prefix and rejects reserved fields or unknown discriminants', () => {
    const expectedPrefix = serializeEnvelope({
      magic: new TextEncoder().encode('KKSC'),
      payloadVersion: 2,
      packageHeader: bytes.slice(16, 56),
      sections: [{ tag: 1, bytes: bytes.slice(72, 112) }],
    })
    expect(bytes.slice(0, 16)).toEqual(expectedPrefix.slice(0, 16))

    const cases = [
      [0, 0, 'INVALID_MAGIC'],
      [10, 1, 'NONZERO_PADDING'],
      [16, 0xff, 'UNKNOWN_KIND'],
      [17, 0xff, 'UNKNOWN_SCALAR_KIND'],
      [21, 1, 'INVALID_PACKAGE_HEADER'],
      [52, 1, 'INVALID_PACKAGE_HEADER'],
    ] as const
    for (const [offset, replacement, code] of cases) {
      const invalid = bytes.slice()
      invalid[offset] = replacement
      expectParseError(() => deserializeScalarSketch(invalid), code)
    }
  })

  it('keeps payload, producer, hash, and schedule dimensions independent', () => {
    const payload = bytes.slice()
    payload[5] = 3
    expectParseError(() => deserializeScalarSketch(payload), 'UNSUPPORTED_PAYLOAD_VERSION')

    const producer = bytes.slice()
    producer[26] = 2
    expect(serializeScalarSketchJson(deserializeScalarSketch(producer))).toEqual(
      serializeScalarSketchJson(stringSplitBlockBloomFilter({ expectedEntries: 1 })),
    )

    const unknownHash = bytes.slice()
    unknownHash[18] = 2
    expect(() => deserializeScalarSketch(unknownHash)).toThrow(HashParseError)
    expect(() => deserializeScalarSketch(unknownHash)).toThrow(expect.objectContaining({ code: 'UNKNOWN_KIND' }))

    const hashVersion = bytes.slice()
    hashVersion[32] = 2
    expect(() => deserializeScalarSketch(hashVersion)).toThrow(HashParseError)
    expect(() => deserializeScalarSketch(hashVersion)).toThrow(expect.objectContaining({ code: 'UNSUPPORTED_VERSION' }))

    const schedule = bytes.slice()
    schedule[19] = 0xff
    expectParseError(() => deserializeScalarSketch(schedule), 'UNSUPPORTED_SCHEDULE')

    const wrongFamilySchedule = bytes.slice()
    wrongFamilySchedule[19] = 2
    expectParseError(() => deserializeScalarSketch(wrongFamilySchedule), 'INVALID_STATE')
  })

  it('rejects oversized declarations and impossible family states', () => {
    const oversized = bytes.slice()
    new DataView(oversized.buffer).setUint32(48, 1 << 22, true)
    expectParseError(() => deserializeScalarSketch(oversized), 'STATE_TOO_LARGE')

    const nonemptyEmptyBloom = bytes.slice()
    new DataView(nonemptyEmptyBloom.buffer).setUint32(80, 1, true)
    expectParseError(() => deserializeScalarSketch(nonemptyEmptyBloom), 'INVALID_STATE')

    const hll = serializeScalarSketch(stringHyperLogLog({ precision: 4 }))
    hll[72] = 62
    expectParseError(() => deserializeScalarSketch(hll), 'INVALID_STATE')

    const countMinSketch = stringCountMinSketch({ epsilon: 0.9, confidence: 0.5 })
    countMinSketch.update('alpha', 2)
    const countMin = serializeScalarSketch(countMinSketch)
    new DataView(countMin.buffer).setUint32(72, 3, true)
    expectParseError(() => deserializeScalarSketch(countMin), 'INVALID_STATE')

    const minHash = serializeScalarSketch(stringMinHash({ signatureSize: 16 }))
    new DataView(minHash.buffer).setUint32(72, 0, true)
    expectParseError(() => deserializeScalarSketch(minHash), 'INVALID_STATE')
  })

  it('rejects the scalar-sketch artifact in every container decoder by magic', () => {
    for (const decode of [
      () => deserializeDisjointSet(bytes),
      () => deserializeHeap(bytes, numberOrder, { codec: uint32Codec }),
      () => deserializeSnapshotSet(bytes, { codec: uint32Codec }),
      () => deserializeSegmentedTrie(bytes, { codec: uint32Codec }),
    ]) {
      expect(decode).toThrow(expect.objectContaining({ code: 'INVALID_MAGIC' }))
    }
  })

  it('uses explicit format failures and verifies optional integrity metadata', () => {
    const json = serializeScalarSketchJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    expectParseError(() => deserializeScalarSketch(json), 'WRONG_FORMAT')
    expectParseError(() => deserializeScalarSketchJson(bytes), 'WRONG_FORMAT')

    const checked = serializeScalarSketch(stringSplitBlockBloomFilter({ expectedEntries: 1 }), { integrity: true })
    expect(() => deserializeScalarSketch(checked)).not.toThrow()
    checked[checked.length - 8] ^= 1
    expectParseError(() => deserializeScalarSketch(checked), 'INTEGRITY_MISMATCH')
  })
})

describe('logical JSON v1 defensive decoding', () => {
  it('emits fixed key order at every record level', () => {
    const json = serializeScalarSketchJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    expect(Object.keys(json)).toEqual([
      'wireVersion',
      'producerVersion',
      'kind',
      'scalarKind',
      'hash',
      'seedSchedule',
      'config',
      'state',
    ])
    expect(Object.keys(json.hash)).toEqual(['kind', 'version', 'seed'])
    expect(Object.keys(json.seedSchedule)).toEqual(['kind', 'version'])
    expect(Object.keys(json.config)).toEqual(['blockCount'])
    expect(Object.keys(json.state)).toEqual(['updateCount', 'words'])
  })

  it('survives structuredClone', () => {
    const source = stringSplitBlockBloomFilter({ expectedEntries: 1 })
    source.update('alpha')
    const json = serializeScalarSketchJson(source)

    expect(serializeScalarSketchJson(deserializeScalarSketchJson(structuredClone(json)))).toEqual(json)
  })

  it('rejects inherited fields and accessors without invoking them', () => {
    const inherited = Object.create(serializeScalarSketchJson(stringSplitBlockBloomFilter({ expectedEntries: 1 })))
    expectParseError(() => deserializeScalarSketchJson(inherited), 'INVALID_SHAPE')

    let invocations = 0
    const accessor = cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    Object.defineProperty(accessor, 'state', {
      enumerable: true,
      configurable: true,
      get: () => {
        invocations += 1
        return {}
      },
    })
    expectParseError(() => deserializeScalarSketchJson(accessor), 'INVALID_SHAPE')
    expect(invocations).toBe(0)

    const nestedAccessor = cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    Object.defineProperty(mutableRecord(nestedAccessor.hash), 'seed', {
      enumerable: true,
      configurable: true,
      get: () => {
        invocations += 1
        return '0'
      },
    })
    expectParseError(() => deserializeScalarSketchJson(nestedAccessor), 'INVALID_SHAPE')
    expect(invocations).toBe(0)
  })

  it('rejects missing and extra logical record or array fields', () => {
    const missingEnvelopeField = cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    delete missingEnvelopeField.state
    expectParseError(() => deserializeScalarSketchJson(missingEnvelopeField), 'INVALID_SHAPE')

    const extraStateField = cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    mutableRecord(extraStateField.state).extra = true
    expectParseError(() => deserializeScalarSketchJson(extraStateField), 'INVALID_SHAPE')

    const extraArrayField = cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    const words = mutableRecord(extraArrayField.state).words as number[] & { extra?: boolean }
    words.extra = true
    expectParseError(() => deserializeScalarSketchJson(extraArrayField), 'INVALID_SHAPE')

    const symbolArrayField = cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    const symbolWords = mutableRecord(symbolArrayField.state).words as number[] & Record<symbol, unknown>
    symbolWords[Symbol('extra')] = true
    expectParseError(() => deserializeScalarSketchJson(symbolArrayField), 'INVALID_SHAPE')
  })

  it('ignores non-enumerable string metadata on state arrays', () => {
    const expected = serializeScalarSketchJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    const json = cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    const words = mutableRecord(json.state).words as number[]
    Object.defineProperty(words, 'metadata', { value: 'ignored' })

    expect(serializeScalarSketchJson(deserializeScalarSketchJson(json))).toEqual(expected)
  })

  it('rejects sparse/accessor arrays and invalid numeric entries', () => {
    const sparse = cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    const sparseWords = mutableRecord(sparse.state).words as number[]
    delete sparseWords[3]
    expectParseError(() => deserializeScalarSketchJson(sparse), 'INVALID_SHAPE')

    let invocations = 0
    const accessor = cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    const accessorWords = mutableRecord(accessor.state).words as number[]
    Object.defineProperty(accessorWords, '0', {
      enumerable: true,
      configurable: true,
      get: () => {
        invocations += 1
        return 0
      },
    })
    expectParseError(() => deserializeScalarSketchJson(accessor), 'INVALID_SHAPE')
    expect(invocations).toBe(0)

    for (const invalidNumber of [Number.NaN, Number.POSITIVE_INFINITY, 0.5, -0]) {
      const invalid = cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
      ;(mutableRecord(invalid.state).words as number[])[0] = invalidNumber
      expectParseError(() => deserializeScalarSketchJson(invalid), 'INVALID_STATE')
    }
  })

  it('validates every large dense-array element before restoring typed state', () => {
    const hll = cloneJson(stringHyperLogLog({ precision: 18 }))
    const registers = mutableRecord(hll.state).registers as number[]
    registers[registers.length - 1] = 256

    expect(registers).toHaveLength(2 ** 18)
    expectParseError(() => deserializeScalarSketchJson(hll), 'INVALID_STATE')
  })

  it('rejects noncanonical decimals, oversized products, and impossible family states', () => {
    for (const updateCount of ['', '00', '01', '-1', '+1', '1.0', '18446744073709551616']) {
      const invalid = cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
      mutableRecord(invalid.state).updateCount = updateCount
      expectParseError(() => deserializeScalarSketchJson(invalid), 'INVALID_STATE')
    }

    const oversizedUpdateCount = cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    mutableRecord(oversizedUpdateCount.state).updateCount = '1'.repeat(100_000)
    expectParseError(() => deserializeScalarSketchJson(oversizedUpdateCount), 'INVALID_STATE')

    const oversizedBloom = cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
    mutableRecord(oversizedBloom.config).blockCount = 1 << 22
    expectParseError(() => deserializeScalarSketchJson(oversizedBloom), 'STATE_TOO_LARGE')

    const overflowCountMin = cloneJson(stringCountMinSketch({ epsilon: 0.9, confidence: 0.5 }))
    mutableRecord(overflowCountMin.config).width = 2 ** 31
    mutableRecord(overflowCountMin.config).depth = 32
    expectParseError(() => deserializeScalarSketchJson(overflowCountMin), 'STATE_TOO_LARGE')

    const hll = cloneJson(stringHyperLogLog({ precision: 4 }))
    ;(mutableRecord(hll.state).registers as number[])[0] = 62
    expectParseError(() => deserializeScalarSketchJson(hll), 'INVALID_STATE')

    const cmsSource = stringCountMinSketch({ epsilon: 0.9, confidence: 0.5 })
    cmsSource.update('alpha', 2)
    const cms = cloneJson(cmsSource)
    mutableRecord(cms.state).totalWeight = 3
    expectParseError(() => deserializeScalarSketchJson(cms), 'INVALID_STATE')

    const minHash = cloneJson(stringMinHash({ signatureSize: 16 }))
    ;(mutableRecord(minHash.state).signatureWords as number[])[0] = 0
    expectParseError(() => deserializeScalarSketchJson(minHash), 'INVALID_STATE')
  })

  it('rejects identity and version changes through the owning errors', () => {
    const base = stringSplitBlockBloomFilter({ expectedEntries: 1 })
    const cases = [
      ['kind', 'unknown', 'UNKNOWN_KIND'],
      ['scalarKind', 'unknown', 'UNKNOWN_SCALAR_KIND'],
      ['wireVersion', 3, 'UNSUPPORTED_WIRE_VERSION'],
    ] as const
    for (const [field, replacement, code] of cases) {
      const invalid = cloneJson(base)
      invalid[field] = replacement
      expectParseError(() => deserializeScalarSketchJson(invalid), code)
    }

    const futureProducer = cloneJson(base)
    futureProducer.producerVersion = '9.8.7'
    expect(serializeScalarSketchJson(deserializeScalarSketchJson(futureProducer))).toEqual(
      serializeScalarSketchJson(base),
    )

    const hash = cloneJson(base)
    mutableRecord(hash.hash).kind = 'unknown'
    expect(() => deserializeScalarSketchJson(hash)).toThrow(HashParseError)

    const schedule = cloneJson(base)
    mutableRecord(schedule.seedSchedule).version = 2
    expectParseError(() => deserializeScalarSketchJson(schedule), 'UNSUPPORTED_SCHEDULE')

    const wrongFamilySchedule = cloneJson(base)
    wrongFamilySchedule.seedSchedule = { kind: 'splitmix64', version: 1 }
    expectParseError(() => deserializeScalarSketchJson(wrongFamilySchedule), 'INVALID_STATE')

    for (const invalidSeed of ['-0', '00', '01', '-1', '18446744073709551616']) {
      const seed = cloneJson(base)
      mutableRecord(seed.hash).seed = invalidSeed
      expect(() => deserializeScalarSketchJson(seed)).toThrow(HashParseError)
      expect(() => deserializeScalarSketchJson(seed)).toThrow(expect.objectContaining({ code: 'INVALID_SEED' }))
    }

    const oversizedSeed = cloneJson(base)
    mutableRecord(oversizedSeed.hash).seed = '1'.repeat(100_000)
    expect(() => deserializeScalarSketchJson(oversizedSeed)).toThrow(HashParseError)
    expect(() => deserializeScalarSketchJson(oversizedSeed)).toThrow(expect.objectContaining({ code: 'INVALID_SEED' }))
  })
})

describe('released v1 and reviewed v2 fixtures', () => {
  it('rejects all 16 v1 binaries before and after length-field reconciliation', () => {
    expect(releasedV1Vectors.status).toBe('immutable-released-v1')
    expect(releasedV1Vectors.vectors).toHaveLength(16)

    for (const vector of releasedV1Vectors.vectors) {
      const released = fromHex(vector.binaryHex)
      expectParseError(() => deserializeScalarSketch(released), 'INVALID_MAGIC')

      const reconciled = released.slice()
      if (reconciled.byteLength >= 16) {
        new DataView(reconciled.buffer).setUint32(12, reconciled.byteLength - 16, true)
      }
      expectParseError(() => deserializeScalarSketch(reconciled), 'INVALID_MAGIC')
    }
  })

  it('pins all 16 maintainer-reviewed v2 binaries and their logical states', () => {
    expect(reviewedV2Vectors).toMatchObject({
      status: 'reviewed-envelope-v2',
      reviewer: 'Knotkit maintainers during wire-format review',
      producerVersion: '0.1.0',
      payloadVersion: 2,
    })
    expect(reviewedV2Vectors.vectors).toHaveLength(16)

    for (const vector of reviewedV2Vectors.vectors) {
      const factoryCase = persistenceFactoryCases.find(
        ({ kind, scalarKind }) =>
          kind === vector.compatibilityIdentity.kind && scalarKind === vector.compatibilityIdentity.scalarKind,
      )
      expect(factoryCase).toBeDefined()
      const enrolledFactory = factoryCase!

      const sketch = enrolledFactory.create()
      enrolledFactory.populate(sketch)
      expect(vector.operationTrace).toHaveLength(2)
      expect(toHex(serializeScalarSketch(sketch))).toBe(vector.binaryHex)
      expect(serializeScalarSketchJson(sketch)).toEqual(vector.json)
      expect(jsonSafe(enrolledFactory.observe(sketch))).toEqual(vector.queryExpectation)

      const fromBinary = deserializeScalarSketch(fromHex(vector.binaryHex))
      const fromJson = deserializeScalarSketchJson(vector.json)
      expect(toHex(serializeScalarSketch(fromBinary))).toBe(vector.binaryHex)
      expect(serializeScalarSketchJson(fromJson)).toEqual(vector.json)
      expect(jsonSafe(enrolledFactory.observe(fromBinary))).toEqual(vector.queryExpectation)
      expect(jsonSafe(enrolledFactory.observe(fromJson))).toEqual(vector.queryExpectation)
    }
  })

  it('retains the v1 matrix while applying the current producer-provenance policy', () => {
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
          ? cloneJson(stringMinHash({ signatureSize: 16, seed: 7n }))
          : cloneJson(stringSplitBlockBloomFilter({ expectedEntries: 1, seed: 7n }))
      base.wireVersion = row.wireVersion
      base.producerVersion = row.producerVersion
      base.hash = structuredClone(row.hash)
      base.seedSchedule = structuredClone(row.seedSchedule)

      const isNewlySupported = row.name === 'unknown-wire-v2' || row.name === 'unknown-producer-0.2.0'
      const canonical = cloneJson(
        row.seedSchedule.kind === 'splitmix64'
          ? stringMinHash({ signatureSize: 16, seed: 7n })
          : stringSplitBlockBloomFilter({ expectedEntries: 1, seed: 7n }),
      )
      const expected =
        row.expected.status === 'supported' || isNewlySupported
          ? { status: 'supported', json: canonical }
          : { status: 'rejected', packageName: row.expected.owner, code: row.expected.code }
      expect(restoreJsonOutcome(base)).toEqual(expected)
    }
  })
})

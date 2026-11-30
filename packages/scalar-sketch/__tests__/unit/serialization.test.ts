import { describe, expect, it } from 'bun:test'
import { HashParseError } from 'knotkit/hash'
import { deserializeDisjointSet } from 'knotkit/disjoint-set/wire'
import { numberOrder } from 'knotkit/heap'
import { deserializeHeap } from 'knotkit/heap/wire'
import { deserializeSnapshotSet } from 'knotkit/snapshot-set/wire'
import { deserializeSegmentedTrie } from 'knotkit/trie/wire'
import { captureError, editArtifact, wireConformanceRows } from 'knotkit/testing'
import { KNOTKIT_PACKAGE_VERSION, inspectEnvelope, serializeEnvelope, uint32Codec } from 'knotkit/wire'
import {
  SCALAR_SKETCH_WIRE_VERSION,
  ScalarSketchParseError,
  stringCountMinSketch,
  stringHyperLogLog,
  stringMinHash,
  stringSplitBlockBloomFilter,
} from '../../src'
import {
  serializeScalarSketchJson,
  deserializeScalarSketch,
  deserializeScalarSketchJson,
  serializeScalarSketch,
} from '../../src/wire'
import type {
  ScalarSketch,
  StringCountMinSketch,
  StringHyperLogLog,
  StringMinHash,
  StringSplitBlockBloomFilter,
} from '../../src'
import reviewedVectors from '../fixtures/sketch-vectors.json'
import { persistenceFactoryCases } from './helpers/factories'

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function fromHex(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16))
}

function expectParseError(operation: () => unknown, code: ScalarSketchParseError['code']): void {
  expect(operation).toThrow(expect.objectContaining({ moduleName: 'knotkit/scalar-sketch', code }))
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

function expectAtomicRejection(left: ScalarSketch, right: ScalarSketch, operation: () => unknown): void {
  const leftBefore = serializeScalarSketch(left)
  const rightBefore = serializeScalarSketch(right)

  expect(operation).toThrow(expect.objectContaining({ moduleName: 'knotkit/scalar-sketch' }))
  expect(serializeScalarSketch(left)).toEqual(leftBefore)
  expect(serializeScalarSketch(right)).toEqual(rightBefore)
}

describe('logical JSON shape', () => {
  it('serializes the documented envelope and round-trips it', () => {
    const filter = stringSplitBlockBloomFilter({ expectedEntries: 1 })
    const expectedJson = {
      wireVersion: SCALAR_SKETCH_WIRE_VERSION,
      producerVersion: KNOTKIT_PACKAGE_VERSION,
      kind: 'split-block-bloom-filter',
      scalarKind: 'string',
      hash: { kind: 'xxh64', version: '0.1.0', seed: '0' },
      seedSchedule: { kind: 'single', version: 1 },
      config: { blockCount: 1 },
      state: { updateCount: '0', words: [0, 0, 0, 0, 0, 0, 0, 0] },
    }

    expect(serializeScalarSketchJson(filter)).toEqual<unknown>(expectedJson)
    expect(serializeScalarSketchJson(deserializeScalarSketchJson(expectedJson))).toEqual<unknown>(expectedJson)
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
        expect.objectContaining({ moduleName: 'knotkit/scalar-sketch', code: 'FOREIGN_STRUCTURE' }),
      )
      expect(() => serializeScalarSketchJson(value as unknown as ScalarSketch)).toThrow(
        expect.objectContaining({ moduleName: 'knotkit/scalar-sketch', code: 'FOREIGN_STRUCTURE' }),
      )
    }
  })
})

describe('reduction, merge, and derived metadata after restoration', () => {
  it('keeps every reduced family compatible with fresh effective construction', () => {
    const bloomSource = stringSplitBlockBloomFilter({ expectedEntries: 1_000, seed: 13n })

    for (const value of ['alpha', 'beta', 'gamma']) {
      bloomSource.update(value)
    }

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

    for (const value of ['alpha', 'beta', 'gamma']) {
      hllSource.update(value)
    }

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

  it('rejects invalid MinHash observation flags in binary and JSON', () => {
    const sketch = stringMinHash({ signatureSize: 16 })
    const binary = editArtifact(serializeScalarSketch(sketch), {
      header: (header) => header.setUint32(36, 2, true),
    })
    const json = cloneJson(sketch)

    mutableRecord(json.state).observed = 1

    expectParseError(() => deserializeScalarSketch(binary), 'INVALID_STATE')
    expectParseError(() => deserializeScalarSketchJson(json), 'INVALID_STATE')
  })

  it('rejects unsupported HyperLogLog bit allocations in binary and JSON', () => {
    const sketch = stringHyperLogLog({ precision: 4 })
    const binary = editArtifact(serializeScalarSketch(sketch), {
      header: (header) => header.setUint32(36, 2, true),
    })
    const json = cloneJson(sketch)

    mutableRecord(json.config).indexBits = 'low'

    expectParseError(() => deserializeScalarSketch(binary), 'INVALID_STATE')
    expectParseError(() => deserializeScalarSketchJson(json), 'INVALID_STATE')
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

function withStateWord(artifact: Uint8Array, offset: number, value: number): Uint8Array {
  return editArtifact(artifact, {
    sections: { 1: (state) => new DataView(state.buffer).setUint32(offset, value, true) },
  })
}

describe('binary defensive decoding', () => {
  const bytes = serializeScalarSketch(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
  const withHeaderByte = (offset: number, value: number) =>
    editArtifact(bytes, { header: (header) => header.setUint8(offset, value) })

  it('rejects every truncation boundary and trailing bytes', () => {
    for (let length = 0; length < bytes.length; length += 1) {
      expect(() => deserializeScalarSketch(bytes.slice(0, length))).toThrow(ScalarSketchParseError)
    }

    const trailing = new Uint8Array(bytes.length + 1)

    trailing.set(bytes)
    expectParseError(() => deserializeScalarSketch(trailing), 'TRUNCATED_PAYLOAD')
  })

  it('frames a 40-byte header and one state section in the shared envelope', () => {
    const envelope = inspectEnvelope(bytes)

    expect(envelope).toMatchObject({
      magic: new TextEncoder().encode('KKSC'),
      payloadVersion: SCALAR_SKETCH_WIRE_VERSION,
      integrity: false,
    })
    expect(envelope.packageHeader).toHaveLength(40)
    expect(envelope.sections.map((section) => section.tag)).toEqual([1])
    expect(serializeEnvelope(envelope)).toEqual(bytes)
  })

  it.each([
    [0, 0xff, 'UNKNOWN_KIND'],
    [1, 0xff, 'UNKNOWN_SCALAR_KIND'],
    [5, 1, 'INVALID_PACKAGE_HEADER'],
    [36, 1, 'INVALID_PACKAGE_HEADER'],
  ] as const)('rejects header byte %i set to %i with %s', (offset, replacement, code) => {
    expectParseError(() => deserializeScalarSketch(withHeaderByte(offset, replacement)), code)
  })

  it('keeps producer, hash, and schedule dimensions independent', () => {
    expect(serializeScalarSketchJson(deserializeScalarSketch(withHeaderByte(10, 2)))).toEqual(
      serializeScalarSketchJson(stringSplitBlockBloomFilter({ expectedEntries: 1 })),
    )

    const unknownHash = withHeaderByte(2, 2)

    expect(() => deserializeScalarSketch(unknownHash)).toThrow(HashParseError)
    expect(() => deserializeScalarSketch(unknownHash)).toThrow(expect.objectContaining({ code: 'UNKNOWN_KIND' }))

    const hashVersion = withHeaderByte(16, 2)

    expect(() => deserializeScalarSketch(hashVersion)).toThrow(HashParseError)
    expect(() => deserializeScalarSketch(hashVersion)).toThrow(expect.objectContaining({ code: 'UNSUPPORTED_VERSION' }))

    expectParseError(() => deserializeScalarSketch(withHeaderByte(3, 0xff)), 'UNSUPPORTED_SCHEDULE')
    expectParseError(() => deserializeScalarSketch(withHeaderByte(3, 2)), 'INVALID_STATE')
  })

  it('rejects reserved Count-Min metadata before checking oversized dimensions', () => {
    const sketch = stringCountMinSketch({ epsilon: 0.9, confidence: 0.5 })
    const malformed = editArtifact(serializeScalarSketch(sketch), {
      header: (header) => {
        header.setUint32(32, 2 ** 31, true)
        header.setUint8(38, 1)
      },
    })

    expectParseError(() => deserializeScalarSketch(malformed), 'INVALID_PACKAGE_HEADER')
  })

  it('rejects oversized declarations and impossible family states', () => {
    const oversized = editArtifact(bytes, { header: (header) => header.setUint32(32, 1 << 22, true) })

    expectParseError(() => deserializeScalarSketch(oversized), 'STATE_TOO_LARGE')

    expectParseError(() => deserializeScalarSketch(withStateWord(bytes, 8, 1)), 'INVALID_STATE')

    const hll = editArtifact(serializeScalarSketch(stringHyperLogLog({ precision: 4 })), {
      sections: { 1: (state) => state.fill(62, 0, 1) },
    })

    expectParseError(() => deserializeScalarSketch(hll), 'INVALID_STATE')

    const countMinSketch = stringCountMinSketch({ epsilon: 0.9, confidence: 0.5 })

    countMinSketch.update('alpha', 2)
    const countMin = withStateWord(serializeScalarSketch(countMinSketch), 0, 3)

    expectParseError(() => deserializeScalarSketch(countMin), 'INVALID_STATE')

    const minHash = withStateWord(serializeScalarSketch(stringMinHash({ signatureSize: 16 })), 0, 0)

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

  it('uses explicit format failures and accepts an artifact carrying an integrity section', () => {
    const json = serializeScalarSketchJson(stringSplitBlockBloomFilter({ expectedEntries: 1 }))

    expectParseError(() => deserializeScalarSketch(json), 'WRONG_FORMAT')
    expectParseError(() => deserializeScalarSketchJson(bytes), 'WRONG_FORMAT')

    const checked = serializeScalarSketch(stringSplitBlockBloomFilter({ expectedEntries: 1 }), { integrity: true })

    expect(inspectEnvelope(checked).integrity).toBe(true)
    expect(() => deserializeScalarSketch(checked)).not.toThrow()
  })
})

describe('deserializeScalarSketch', () => {
  const sample = serializeScalarSketch(stringSplitBlockBloomFilter({ expectedEntries: 1 }))
  const rows = wireConformanceRows({
    sample,
    deserialize: deserializeScalarSketch,
    probes: {
      'invalid-codec-result': 'unreachable',
      'decode-budget-exceeded': 'unreachable',
      'unknown-kind': () =>
        deserializeScalarSketch(editArtifact(sample, { header: (header) => header.setUint8(0, 0xee) })),
    },
  })

  it.each(rows)('raises %s as a knotkit/scalar-sketch parse error', (code, probe) => {
    expect(captureError(probe)).toMatchObject({ _tag: 'ParseError', moduleName: 'knotkit/scalar-sketch', code })
  })
})

describe('logical JSON defensive decoding', () => {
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

  it('rejects a malformed Count-Min state record before checking oversized dimensions', () => {
    const sketch = stringCountMinSketch({ epsilon: 0.9, confidence: 0.5 })
    const json = serializeScalarSketchJson(sketch)
    const malformed = { ...json, config: { width: 2 ** 31, depth: 1, counterBits: 32 }, state: { counters: [] } }

    expectParseError(() => deserializeScalarSketchJson(malformed), 'INVALID_SHAPE')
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

describe('reviewed fixtures', () => {
  it('pins all 16 reviewed binaries and their logical states', () => {
    expect(reviewedVectors).toMatchObject({
      producerVersion: KNOTKIT_PACKAGE_VERSION,
      wireVersion: SCALAR_SKETCH_WIRE_VERSION,
    })
    expect(reviewedVectors.vectors).toHaveLength(16)

    for (const vector of reviewedVectors.vectors) {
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
      expect(serializeScalarSketchJson(sketch)).toEqual<unknown>(vector.json)
      expect(jsonSafe(enrolledFactory.observe(sketch))).toEqual(vector.queryExpectation)

      const fromBinary = deserializeScalarSketch(fromHex(vector.binaryHex))
      const fromJson = deserializeScalarSketchJson(vector.json)

      expect(toHex(serializeScalarSketch(fromBinary))).toBe(vector.binaryHex)
      expect(serializeScalarSketchJson(fromJson)).toEqual<unknown>(vector.json)
      expect(jsonSafe(enrolledFactory.observe(fromBinary))).toEqual(vector.queryExpectation)
      expect(jsonSafe(enrolledFactory.observe(fromJson))).toEqual(vector.queryExpectation)
    }
  })
})

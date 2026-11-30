import { describe, expect, it } from 'bun:test'
import { HASH_IDENTITY_VERSION, HashInvalidInputError } from 'knotkit/hash'
import {
  ScalarSketchInvalidInputError,
  bytesHyperLogLog,
  bytesMinHash,
  stringMinHash,
  uint32MinHash,
  uint64MinHash,
} from '../../src'
import {
  deserializeScalarSketch,
  deserializeScalarSketchJson,
  serializeScalarSketch,
  serializeScalarSketchJson,
} from '../../src/wire'
import type { MinHashData } from '../../src/internal/minhash'
import { readInternalState } from '../../src/internal/state'
import {
  minHashModel,
  modelMinHashCoordinateSeeds,
  modelUpdateBytes,
  modelUpdateString,
  modelUpdateUint32,
  modelUpdateUint64,
} from './helpers/minhash-model'

function minHashData(sketch: object): MinHashData {
  return readInternalState<'minhash', MinHashData>(sketch, 'minhash').data
}

function snapshot(sketch: object): { readonly signatureWords: Uint32Array; readonly observed: boolean } {
  const data = minHashData(sketch)

  return { signatureWords: data.signatureWords.slice(), observed: data.observed }
}

function updateAll(sketch: ReturnType<typeof uint32MinHash>, values: readonly number[]): void {
  for (const value of values) {
    sketch.update(value)
  }
}

function exactJaccard(left: readonly number[], right: readonly number[]): number {
  const leftSet = new Set(left)
  const rightSet = new Set(right)
  const intersectionSize = [...leftSet].filter((value) => rightSet.has(value)).length

  return intersectionSize / new Set([...leftSet, ...rightSet]).size
}

describe('MinHash', () => {
  it('uses the documented default and bounded power-of-two signature sizes', () => {
    const sketch = stringMinHash()

    expect(sketch).toMatchObject({
      kind: 'minhash',
      scalarKind: 'string',
      signatureSize: 128,
      stateByteLength: 1_024,
      seed: 0n,
      seedSchedule: { kind: 'splitmix64', version: 1 },
    })
    expect(sketch.maximumStandardError).toBe(1 / (2 * Math.sqrt(128)))
    expect('signature' in sketch).toBe(false)
    expect('signatureWords' in sketch).toBe(false)

    expect(stringMinHash({ signatureSize: 16 }).stateByteLength).toBe(128)
    expect(stringMinHash({ signatureSize: 4_096 }).stateByteLength).toBe(32_768)

    for (const signatureSize of [0, 15, 17, 4_097, 16.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => stringMinHash({ signatureSize })).toThrow(
        expect.objectContaining({ code: 'INVALID_SIGNATURE_SIZE' }),
      )
    }

    expect(() => stringMinHash(null as unknown as Record<string, never>)).toThrow(
      expect.objectContaining({ code: 'INVALID_SIGNATURE_SIZE' }),
    )
    expect(() => stringMinHash({ seed: -1n })).toThrow(HashInvalidInputError)
  })

  it('matches the independent ordered-signature model for every scalar path', () => {
    const seed = 0x0123_4567_89ab_cdefn
    const strings = stringMinHash({ signatureSize: 16, seed })
    const bytes = bytesMinHash({ signatureSize: 16, seed })
    const uint32 = uint32MinHash({ signatureSize: 16, seed })
    const uint64 = uint64MinHash({ signatureSize: 16, seed })
    const stringModel = minHashModel(16)
    const bytesModel = minHashModel(16)
    const uint32Model = minHashModel(16)
    const uint64Model = minHashModel(16)

    for (const value of ['Knotkit', 'MinHash', 'Knotkit']) {
      strings.update(value)
      modelUpdateString(stringModel, value, seed)
    }

    for (const value of [Uint8Array.of(0, 127, 255), Uint8Array.of(1, 2, 3)]) {
      bytes.update(value)
      modelUpdateBytes(bytesModel, value, seed)
    }

    for (const value of [0, 7, 0xffff_ffff]) {
      uint32.update(value)
      modelUpdateUint32(uint32Model, value, seed)
    }

    for (const value of [0n, 7n, 0xffff_ffff_ffff_ffffn]) {
      uint64.update(value)
      modelUpdateUint64(uint64Model, value, seed)
    }

    expect(strings.snapshot()).toEqual(Uint32Array.from(stringModel.signatureWords))
    expect(bytes.snapshot()).toEqual(Uint32Array.from(bytesModel.signatureWords))
    expect(uint32.snapshot()).toEqual(Uint32Array.from(uint32Model.signatureWords))
    expect(uint64.snapshot()).toEqual(Uint32Array.from(uint64Model.signatureWords))
  })

  it('copies signature words in wire order and exposes them after deserialization', () => {
    const sketch = uint32MinHash({ signatureSize: 16, seed: 7n })

    updateAll(sketch, [1, 2, 3])

    const json = serializeScalarSketchJson(sketch)
    const fromJson = deserializeScalarSketchJson(json)
    const fromBinary = deserializeScalarSketch(serializeScalarSketch(sketch))
    const words = sketch.snapshot()
    const expected = words.slice()

    expect(json.kind === 'minhash' && json.state.signatureWords).toEqual([...expected])
    expect(fromJson.kind === 'minhash' && fromJson.snapshot()).toEqual(expected)
    expect(fromBinary.kind === 'minhash' && fromBinary.snapshot()).toEqual(expected)

    const peer = uint32MinHash({ signatureSize: 16, seed: 7n })

    updateAll(peer, [1, 2, 3])
    words.fill(0)
    expect(sketch.snapshot()).toEqual(expected)
    expect(sketch.similarity(peer)).toBe(1)
  })

  it('freezes the v1 seed-zero domain-separated coordinate prefix', () => {
    expect(modelMinHashCoordinateSeeds(0n, 5)).toEqual([
      0xe100_1733_ff87_2c7cn,
      0xf0bf_b635_1b54_946an,
      0xb67c_9b4c_c619_78a6n,
      0xbe5c_4827_46d8_f107n,
      0x94f7_b9c8_5060_00a7n,
    ])
  })

  it('preserves the exact empty, one-empty, and identical-set rules', () => {
    const emptyLeft = uint32MinHash()
    const emptyRight = uint32MinHash()
    const observed = uint32MinHash()

    observed.update(42)

    expect(emptyLeft.snapshot()).toEqual(new Uint32Array(2 * emptyLeft.signatureSize).fill(0xffff_ffff))
    expect(emptyLeft.similarity(emptyRight)).toBe(1)
    expect(emptyLeft.similarity(observed)).toBe(0)
    expect(observed.similarity(emptyLeft)).toBe(0)
    expect(observed.similarity(observed)).toBe(1)

    minHashData(observed).signatureWords.fill(0xffff_ffff)
    expect(emptyLeft.similarity(observed)).toBe(0)
    expect(observed.similarity(emptyLeft)).toBe(0)

    const identicalLeft = uint32MinHash()
    const identicalRight = uint32MinHash()

    updateAll(identicalLeft, [1, 2, 3, 3, 2])
    updateAll(identicalRight, [3, 1, 2])
    expect(identicalLeft.similarity(identicalRight)).toBe(1)
  })

  it('lets public hash-domain errors surface unchanged and atomically', () => {
    const cases = [
      [stringMinHash({ signatureSize: 16 }), 7],
      [bytesMinHash({ signatureSize: 16 }), [1, 2, 3]],
      [uint32MinHash({ signatureSize: 16 }), -1],
      [uint32MinHash({ signatureSize: 16 }), 0.5],
      [uint32MinHash({ signatureSize: 16 }), 0x1_0000_0000],
      [uint64MinHash({ signatureSize: 16 }), -1n],
      [uint64MinHash({ signatureSize: 16 }), 0x1_0000_0000_0000_0000n],
    ] as const

    for (const [sketch, invalid] of cases) {
      const before = snapshot(sketch)

      let thrown: unknown

      try {
        ;(sketch.update as (value: unknown) => void)(invalid)
      } catch (error) {
        thrown = error
      }

      expect(thrown).toBeInstanceOf(HashInvalidInputError)
      expect(thrown).toMatchObject({ moduleName: 'knotkit/hash' })
      expect(snapshot(sketch)).toEqual(before)
    }
  })

  it('merges by componentwise minimum, preserves the source, and is self-idempotent', () => {
    const left = uint32MinHash({ signatureSize: 64, seed: 11n })
    const right = uint32MinHash({ signatureSize: 64, seed: 11n })
    const directUnion = uint32MinHash({ signatureSize: 64, seed: 11n })

    updateAll(left, [1, 2, 3, 5])
    updateAll(right, [3, 4, 5, 6])
    updateAll(directUnion, [1, 2, 3, 4, 5, 6])

    const rightBefore = snapshot(right)

    left.merge(right)
    expect(snapshot(left)).toEqual(snapshot(directUnion))
    expect(snapshot(right)).toEqual(rightBefore)

    const beforeSelfMerge = snapshot(left)

    left.merge(left)
    expect(snapshot(left)).toEqual(beforeSelfMerge)
  })

  it('reduces by copying an ordered prefix and remains exactly compatible with fresh construction', () => {
    const seed = 13n
    const source = uint32MinHash({ signatureSize: 128, seed })
    const freshTarget = uint32MinHash({ signatureSize: 64, seed })
    const values = Array.from({ length: 300 }, (_, index) => (index * 65_537) >>> 0)

    updateAll(source, values)
    updateAll(freshTarget, values)

    const sourceBefore = source.snapshot()
    const reduced = source.reduce(64)

    expect(reduced).not.toBe(source)
    expect(source.snapshot()).toEqual(sourceBefore)
    expect(reduced.snapshot()).toEqual(freshTarget.snapshot())
    expect(reduced.snapshot()).toEqual(sourceBefore.slice(0, 2 * freshTarget.signatureSize))
    expect(() => reduced.merge(freshTarget)).not.toThrow()

    const sameSizeCopy = source.reduce(source.signatureSize)

    expect(sameSizeCopy).not.toBe(source)
    expect(snapshot(sameSizeCopy)).toEqual(snapshot(source))
  })

  it('compares explicitly reduced compatible prefixes and rejects unequal lengths', () => {
    const left = uint32MinHash({ signatureSize: 128, seed: 17n })
    const right = uint32MinHash({ signatureSize: 128, seed: 17n })

    updateAll(
      left,
      Array.from({ length: 200 }, (_, index) => index),
    )
    updateAll(
      right,
      Array.from({ length: 200 }, (_, index) => index + 100),
    )

    const leftPrefix = left.reduce(32)
    const rightPrefix = right.reduce(32)

    expect(leftPrefix.similarity(rightPrefix)).toBeGreaterThanOrEqual(0)
    expect(leftPrefix.similarity(rightPrefix)).toBeLessThanOrEqual(1)
    expect(() => left.similarity(rightPrefix as unknown as typeof left)).toThrow(
      expect.objectContaining({ code: 'INCOMPATIBLE_SKETCH' }),
    )
  })

  it('makes union merge and prefix reduction commute with direct target construction', () => {
    const seed = 23n
    const left = uint32MinHash({ signatureSize: 128, seed })
    const right = uint32MinHash({ signatureSize: 128, seed })
    const targetUnion = uint32MinHash({ signatureSize: 32, seed })
    const leftValues = Array.from({ length: 200 }, (_, index) => index)
    const rightValues = Array.from({ length: 200 }, (_, index) => index + 100)

    updateAll(left, leftValues)
    updateAll(right, rightValues)
    updateAll(targetUnion, [...leftValues, ...rightValues])

    const mergeThenReduce = uint32MinHash({ signatureSize: 128, seed })

    updateAll(mergeThenReduce, leftValues)
    mergeThenReduce.merge(right)
    const reducedUnion = mergeThenReduce.reduce(32)
    const reduceThenMerge = left.reduce(32)

    reduceThenMerge.merge(right.reduce(32))

    expect(snapshot(reducedUnion)).toEqual(snapshot(targetUnion))
    expect(snapshot(reduceThenMerge)).toEqual(snapshot(targetUnion))
  })

  it('rejects reduction and compatibility mismatches without mutating either signature', () => {
    const receiver = stringMinHash({ signatureSize: 64, seed: 1n })

    receiver.update('receiver')
    const before = snapshot(receiver)
    const scheduleMismatch = stringMinHash({ signatureSize: 64, seed: 1n })
    const scheduleMismatchState = readInternalState(scheduleMismatch, 'minhash')

    ;(scheduleMismatchState as { identity: typeof scheduleMismatchState.identity }).identity = Object.freeze({
      ...scheduleMismatchState.identity,
      seedSchedule: Object.freeze({ kind: 'single', version: 1 }),
    })

    for (const target of [0, 15, 17, 128, 16.5, Number.NaN]) {
      expect(() => receiver.reduce(target)).toThrow(expect.objectContaining({ code: 'INVALID_REDUCTION' }))
      expect(snapshot(receiver)).toEqual(before)
    }

    const candidates = [
      {},
      bytesHyperLogLog({ precision: 4 }),
      stringMinHash({ signatureSize: 32, seed: 1n }),
      stringMinHash({ signatureSize: 64, seed: 2n }),
      bytesMinHash({ signatureSize: 64, seed: 1n }),
      scheduleMismatch,
    ]

    expect(() => receiver.merge(candidates[0] as typeof receiver)).toThrow(
      expect.objectContaining({ code: 'FOREIGN_STRUCTURE' }),
    )
    expect(() => receiver.merge(candidates[1] as unknown as typeof receiver)).toThrow(
      expect.objectContaining({ code: 'WRONG_FAMILY' }),
    )

    for (const candidate of candidates.slice(2)) {
      const candidateBefore = snapshot(candidate)

      expect(() => receiver.merge(candidate as typeof receiver)).toThrow(
        expect.objectContaining({ code: 'INCOMPATIBLE_SKETCH' }),
      )
      expect(() => receiver.similarity(candidate as typeof receiver)).toThrow(
        expect.objectContaining({ code: 'INCOMPATIBLE_SKETCH' }),
      )
      expect(snapshot(candidate)).toEqual(candidateBefore)
    }

    expect(snapshot(receiver)).toEqual(before)
  })

  it('rejects foreign merge inputs without reading inherited or accessor-backed state', () => {
    const receiver = stringMinHash({ signatureSize: 16 })
    const internalStateKey = Symbol.for('knotkit/scalar-sketch/internal-state@1')
    const inheritedState = Object.create({
      [internalStateKey]: readInternalState(receiver, 'minhash'),
    })

    let accessorCalls = 0
    const accessorState = {}

    Object.defineProperty(accessorState, internalStateKey, {
      get(): unknown {
        accessorCalls += 1
        return readInternalState(receiver, 'minhash')
      },
    })

    for (const candidate of [null, undefined, inheritedState, accessorState]) {
      expect(() => receiver.merge(candidate as unknown as typeof receiver)).toThrow(
        expect.objectContaining({
          moduleName: 'knotkit/scalar-sketch',
          code: 'FOREIGN_STRUCTURE',
        }),
      )
      expect(() => receiver.merge(candidate as unknown as typeof receiver)).toThrow(ScalarSketchInvalidInputError)
    }

    expect(accessorCalls).toBe(0)
  })

  it('rejects a family tag stored behind an accessor without invoking it', () => {
    const receiver = stringMinHash({ signatureSize: 16 })
    const state = readInternalState(receiver, 'minhash')

    let accessorCalls = 0
    const accessorBackedState = { identity: state.identity, data: state.data }

    Object.defineProperty(accessorBackedState, 'family', {
      get(): string {
        accessorCalls += 1
        return 'minhash'
      },
    })
    const structure = {}

    Object.defineProperty(structure, Symbol.for('knotkit/scalar-sketch/internal-state@1'), {
      value: accessorBackedState,
      enumerable: false,
    })

    expect(() => readInternalState(structure, 'minhash')).toThrow(
      expect.objectContaining({ moduleName: 'knotkit/scalar-sketch', code: 'WRONG_FAMILY' }),
    )
    expect(accessorCalls).toBe(0)
  })

  it('keeps the complete base hash and schedule identity in compatibility metadata', () => {
    const sketch = uint32MinHash({ signatureSize: 64, seed: 19n })
    const state = readInternalState(sketch, 'minhash')

    expect(state.identity).toEqual({
      kind: 'minhash',
      scalarKind: 'uint32',
      hash: { kind: 'xxh64', version: HASH_IDENTITY_VERSION, seed: 19n },
      seedSchedule: { kind: 'splitmix64', version: 1 },
      config: { signatureSize: 64 },
    })
  })

  it.each([
    {
      name: 'disjoint',
      left: Array.from({ length: 256 }, (_, index) => index),
      right: Array.from({ length: 256 }, (_, index) => index + 1_000),
    },
    {
      name: 'partial overlap',
      left: Array.from({ length: 512 }, (_, index) => index),
      right: Array.from({ length: 512 }, (_, index) => index + 256),
    },
    {
      name: 'identical',
      left: Array.from({ length: 256 }, (_, index) => index * 3),
      right: Array.from({ length: 256 }, (_, index) => index * 3),
    },
    {
      name: 'duplicate-heavy',
      left: Array.from({ length: 1_000 }, (_, index) => index % 4),
      right: Array.from({ length: 1_000 }, (_, index) => 2 + (index % 4)),
    },
    {
      name: 'adversarially structured',
      left: Array.from({ length: 384 }, (_, index) => (index * 65_537) >>> 0),
      right: Array.from({ length: 384 }, (_, index) => ((index + 192) * 65_537) >>> 0),
    },
  ])('admits the fixed $name Jaccard trial', ({ left: leftValues, right: rightValues }) => {
    const left = uint32MinHash({ signatureSize: 256, seed: 0x0123_4567_89ab_cdefn })
    const right = uint32MinHash({ signatureSize: 256, seed: 0x0123_4567_89ab_cdefn })

    updateAll(left, leftValues)
    updateAll(right, rightValues)

    expect(Math.abs(left.similarity(right) - exactJaccard(leftValues, rightValues))).toBeLessThanOrEqual(
      4 * left.maximumStandardError,
    )
  })
})

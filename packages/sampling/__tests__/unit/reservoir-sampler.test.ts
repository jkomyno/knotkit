import fc from 'fast-check'
import { test } from 'vitest'
import { type RandomSource, splitmix32, uniformInt } from '@knotkit/prng'
import { type ReservoirSampler, reservoirSampler } from 'src'
import { reservoirCore } from 'src/internal/reservoir-core'
import { assertCapacity, assertStreamCapacity } from 'src/internal/validation'
import { sourceFromDraws } from './helpers/scripted-source'

const UINT32_RANGE = 0x1_0000_0000

interface CountingSource {
  readonly random: RandomSource
  calls(): number
}

function countingSource(draws: readonly number[]): CountingSource {
  const scripted = sourceFromDraws(draws)
  let calls = 0

  return {
    random: () => {
      calls += 1
      return scripted()
    },
    calls: () => calls,
  }
}

// `snapshot()` returns a readonly view of a fresh array. The cast is how a test
// reaches the mutable array a JavaScript caller holds at runtime.
const mutable = <T>(snapshot: readonly T[]): T[] => snapshot as T[]

describe('reservoirSampler', () => {
  it('exposes a serializable discriminant and its capacity', () => {
    const sampler = reservoirSampler<number>(splitmix32(1), 3)

    expect(sampler.kind).toBe('reservoir-sampler')
    expect(sampler.capacity).toBe(3)
  })

  it('fills the reservoir in stream order without consuming randomness', () => {
    const source = countingSource([])
    const sampler = reservoirSampler<number>(source.random, 4)

    sampler.addAll([10, 20, 30, 40])

    expect(sampler.snapshot()).toEqual([10, 20, 30, 40])
    expect(sampler.seenCount()).toBe(4)
    expect(source.calls()).toBe(0)
  })

  it('consumes exactly one draw per value past the reservoir', () => {
    const source = countingSource(Array.from({ length: 16 }, () => 0))
    const sampler = reservoirSampler<number>(source.random, 3)

    sampler.addAll([0, 1, 2, 3, 4, 5, 6, 7])

    expect(source.calls()).toBe(5)
    expect(sampler.seenCount()).toBe(8)
  })

  it('replaces the drawn slot and rejects a draw outside the reservoir', () => {
    const sampler = reservoirSampler<string>(sourceFromDraws([1, 3]), 2)

    sampler.addAll(['a', 'b', 'c', 'd'])

    expect(sampler.snapshot()).toEqual(['a', 'c'])
    expect(sampler.seenCount()).toBe(4)
  })

  it('counts every value and retains none at capacity zero', () => {
    const source = countingSource([])
    const sampler = reservoirSampler<number>(source.random, 0)

    sampler.addAll([1, 2, 3, 4, 5])

    expect(sampler.snapshot()).toEqual([])
    expect(sampler.seenCount()).toBe(5)
    expect(source.calls()).toBe(0)
  })

  it('returns a fresh snapshot on every call without drawing or advancing the count', () => {
    const source = countingSource([])
    const sampler = reservoirSampler<string>(source.random, 2)
    sampler.addAll(['a', 'b'])

    const first = sampler.snapshot()
    mutable(first).push('c')

    expect(sampler.snapshot()).toEqual(['a', 'b'])
    expect(sampler.snapshot()).not.toBe(sampler.snapshot())
    expect(sampler.seenCount()).toBe(2)
    expect(source.calls()).toBe(0)
  })
})

const MAX_CAPACITY = 3
const MAX_STREAM_LENGTH = 6

// The `observed`-th value past a filled reservoir draws a slot in
// `[0, observed)`, so the sequences are the product of those ranges.
function drawSequences(capacity: number, streamLength: number): readonly (readonly number[])[] {
  let sequences: (readonly number[])[] = [[]]

  if (capacity === 0) {
    return sequences
  }

  for (let observed = capacity + 1; observed <= streamLength; observed += 1) {
    sequences = sequences.flatMap((prefix) => Array.from({ length: observed }, (_slot, index) => [...prefix, index]))
  }

  return sequences
}

function binomial(n: number, k: number): number {
  let result = 1

  for (let step = 0; step < k; step += 1) {
    result = (result * (n - step)) / (step + 1)
  }

  return Math.round(result)
}

// The exhaustive enumeration is this suite's uniformity proof: no assertion
// anywhere compares an observed frequency against a tolerance. Divergences are
// collected rather than thrown one at a time, so a distribution bug reports
// every capacity and stream length it affects in one run.
describe('reservoirSampler distribution', () => {
  it('retains every value with probability capacity / n over every scripted draw sequence', () => {
    const failures: string[] = []

    for (let capacity = 0; capacity <= MAX_CAPACITY; capacity += 1) {
      for (let streamLength = 0; streamLength <= MAX_STREAM_LENGTH; streamLength += 1) {
        const values = Array.from({ length: streamLength }, (_value, index) => index)
        const sequences = drawSequences(capacity, streamLength)
        const retained = Math.min(capacity, streamLength)
        const context = `capacity ${capacity}, stream ${streamLength}`
        const inclusionCounts = new Map<number, number>()
        const subsetCounts = new Map<string, number>()

        for (const draws of sequences) {
          const label = `${context}, draws [${draws.join(', ')}]`
          const sampler = reservoirSampler<number>(sourceFromDraws(draws), capacity)
          sampler.addAll(values)

          const snapshot = sampler.snapshot()
          const distinct = new Set(snapshot)

          if (sampler.seenCount() !== streamLength) {
            failures.push(`${label}: seenCount ${sampler.seenCount()} is not ${streamLength}`)
          }

          if (distinct.size !== retained) {
            failures.push(`${label}: snapshot [${snapshot.join(', ')}] does not hold ${retained} distinct values`)
          }

          if (!snapshot.every((value) => value >= 0 && value < streamLength)) {
            failures.push(`${label}: snapshot [${snapshot.join(', ')}] holds a value outside the stream`)
          }

          for (const value of distinct) {
            inclusionCounts.set(value, (inclusionCounts.get(value) ?? 0) + 1)
          }

          const subsetKey = [...distinct].toSorted((left, right) => left - right).join(',')
          subsetCounts.set(subsetKey, (subsetCounts.get(subsetKey) ?? 0) + 1)
        }

        const expectedInclusion =
          capacity >= streamLength ? sequences.length : (sequences.length * capacity) / streamLength

        for (const value of values) {
          const inclusion = inclusionCounts.get(value) ?? 0

          if (inclusion !== expectedInclusion) {
            failures.push(`${context}, value ${value}: retained by ${inclusion} sequences, not ${expectedInclusion}`)
          }
        }

        // Every retained subset is reachable, and each is reachable through the
        // same number of draw sequences, so no subset is favored.
        const expectedSubsets = binomial(streamLength, retained)

        if (subsetCounts.size !== expectedSubsets) {
          failures.push(`${context}: ${subsetCounts.size} distinct snapshots, not ${expectedSubsets}`)
        }

        for (const [subset, count] of subsetCounts) {
          const expectedPerSubset = sequences.length / subsetCounts.size

          if (count !== expectedPerSubset) {
            failures.push(`${context}, subset {${subset}}: reached by ${count} sequences, not ${expectedPerSubset}`)
          }
        }
      }
    }

    expect(failures).toEqual([])
  })
})

describe('reservoirSampler properties', () => {
  const capacityArb = fc.integer({ min: 0, max: 5 })
  const valuesArb = fc.array(fc.integer(), { maxLength: 40 })

  test('replays identical snapshots for the same seed and values', () => {
    fc.assert(
      fc.property(fc.integer(), capacityArb, valuesArb, (seed, capacity, values) => {
        const left = reservoirSampler<number>(splitmix32(seed), capacity)
        const right = reservoirSampler<number>(splitmix32(seed), capacity)

        return values.every((value) => {
          left.add(value)
          right.add(value)

          const leftSnapshot = left.snapshot()
          const rightSnapshot = right.snapshot()

          return (
            left.seenCount() === right.seenCount() &&
            leftSnapshot.length === rightSnapshot.length &&
            leftSnapshot.every((item, index) => item === rightSnapshot[index])
          )
        })
      }),
    )
  })

  test('treats addAll as sequential add, including over a lazily yielding generator', () => {
    fc.assert(
      fc.property(fc.integer(), capacityArb, valuesArb, (seed, capacity, values) => {
        const sequential = reservoirSampler<number>(splitmix32(seed), capacity)

        for (const value of values) {
          sequential.add(value)
        }

        const bulk = reservoirSampler<number>(splitmix32(seed), capacity)
        bulk.addAll(values)

        const lazy = reservoirSampler<number>(splitmix32(seed), capacity)
        lazy.addAll(
          (function* yieldEach(): Generator<number> {
            for (const value of values) {
              yield value
            }
          })(),
        )

        const expected = sequential.snapshot()

        return [bulk, lazy].every(
          (sampler) =>
            sampler.seenCount() === sequential.seenCount() &&
            sampler.snapshot().length === expected.length &&
            sampler.snapshot().every((item, index) => item === expected[index]),
        )
      }),
    )
  })
})

// The model keeps the entire stream and recomputes Algorithm R from scratch on
// every comparison, which is exactly the O(n) memory the real sampler avoids.
interface ReservoirModel {
  readonly capacity: number
  readonly draws: readonly number[]
  readonly history: number[]
}

function referenceSnapshot(model: ReservoirModel): readonly number[] {
  const random = sourceFromDraws(model.draws)
  const slots: number[] = []

  for (const [index, value] of model.history.entries()) {
    const observed = index + 1

    if (observed <= model.capacity) {
      slots.push(value)
      continue
    }

    if (model.capacity === 0) {
      continue
    }

    const slot = uniformInt(random, observed)

    if (slot < model.capacity) {
      slots[slot] = value
    }
  }

  return slots
}

describe('reservoirSampler model', () => {
  type Real = ReservoirSampler<number>

  function assertAgrees(model: ReservoirModel, real: Real, label: string): void {
    if (real.seenCount() !== model.history.length) {
      throw new Error(`${label}: seenCount ${real.seenCount()} diverged from the model's ${model.history.length}`)
    }

    const expected = referenceSnapshot(model)
    const actual = real.snapshot()

    if (actual.length !== expected.length || actual.some((value, index) => value !== expected[index])) {
      throw new Error(`${label}: snapshot [${actual.join(', ')}] diverged from the model's [${expected.join(', ')}]`)
    }
  }

  const addCommand = (value: number): fc.Command<ReservoirModel, Real> => ({
    check: () => true,
    run: (model, real) => {
      model.history.push(value)
      real.add(value)
      assertAgrees(model, real, `add(${value})`)
    },
    toString: () => `add(${value})`,
  })

  const addAllCommand = (values: readonly number[]): fc.Command<ReservoirModel, Real> => ({
    check: () => true,
    run: (model, real) => {
      model.history.push(...values)
      real.addAll(values)
      assertAgrees(model, real, `addAll([${values.join(', ')}])`)
    },
    toString: () => `addAll([${values.join(', ')}])`,
  })

  const snapshotCommand = (): fc.Command<ReservoirModel, Real> => ({
    check: () => true,
    run: (model, real) => {
      if (real.snapshot() === real.snapshot()) {
        throw new Error('snapshot() returned the same array twice instead of a fresh copy')
      }

      assertAgrees(model, real, 'snapshot()')
    },
    toString: () => 'snapshot()',
  })

  const seenCountCommand = (): fc.Command<ReservoirModel, Real> => ({
    check: () => true,
    run: (model, real) => {
      assertAgrees(model, real, 'seenCount()')
    },
    toString: () => 'seenCount()',
  })

  const commandsArb = fc.commands<ReservoirModel, Real>(
    [
      fc.integer().map(addCommand),
      fc.array(fc.integer(), { maxLength: 4 }).map(addAllCommand),
      fc.constant(snapshotCommand()),
      fc.constant(seenCountCommand()),
    ],
    { size: '+1' },
  )

  const drawsArb = fc.array(fc.integer({ min: 0, max: 0xffff_ffff }), { minLength: 128, maxLength: 256 })

  test('follows the full-history reference model across generated operation sequences', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 4 }), drawsArb, commandsArb, (capacity, draws, commands) => {
        fc.modelRun(
          () => ({
            model: { capacity, draws, history: [] },
            real: reservoirSampler<number>(sourceFromDraws(draws), capacity),
          }),
          commands,
        )
      }),
    )
  })
})

describe('reservoirSampler failures', () => {
  it.each([-1, 1.5, Number.NaN, UINT32_RANGE])('rejects capacity %s before drawing', (capacity) => {
    let calls = 0

    expect(() => reservoirSampler<number>(() => (calls += 1), capacity)).toThrowError(
      expect.objectContaining({
        packageName: '@knotkit/sampling',
        _tag: 'InvalidInputError',
        code: 'INVALID_CAPACITY',
      }),
    )
    expect(calls).toBe(0)
  })

  it('surfaces an invalid source value on the first draw and leaves state unchanged', () => {
    const sampler = reservoirSampler<string>(() => 1, 2)

    sampler.addAll(['a', 'b'])

    expect(() => sampler.add('c')).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/prng', code: 'INVALID_SOURCE_VALUE' }),
    )
    expect(sampler.seenCount()).toBe(2)
    expect(sampler.snapshot()).toEqual(['a', 'b'])
  })

  it('observes the values before a mid-iteration failure and not the failing one', () => {
    const sampler = reservoirSampler<string>(() => 1, 1)

    expect(() => sampler.addAll(['a', 'b', 'c'])).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/prng', code: 'INVALID_SOURCE_VALUE' }),
    )
    expect(sampler.seenCount()).toBe(1)
    expect(sampler.snapshot()).toEqual(['a'])
  })
})

// The ceiling sits at the largest bound `uniformInt` accepts, so it is reached
// through `reservoirCore`'s starting count rather than 2^32 real calls.
describe('reservoir stream ceiling', () => {
  it('accepts every count below 2^32 and rejects the ceiling itself', () => {
    expect(() => assertStreamCapacity(UINT32_RANGE - 1)).not.toThrow()
    expect(() => assertStreamCapacity(UINT32_RANGE)).toThrowError(
      expect.objectContaining({
        packageName: '@knotkit/sampling',
        _tag: 'InvalidInputError',
        code: 'STREAM_LIMIT_EXCEEDED',
      }),
    )
  })

  it.each([-1, 1.5, Number.NaN, UINT32_RANGE])('rejects capacity %s', (capacity) => {
    expect(() => assertCapacity(capacity)).toThrowError(
      expect.objectContaining({
        packageName: '@knotkit/sampling',
        _tag: 'InvalidInputError',
        code: 'INVALID_CAPACITY',
      }),
    )
  })

  it.each([0, 1, UINT32_RANGE - 1])('accepts capacity %s', (capacity) => {
    expect(() => assertCapacity(capacity)).not.toThrow()
  })

  it('accepts the final value at capacity zero and then refuses the stream', () => {
    const source = countingSource([])
    const sampler = reservoirCore<number>(source.random, 0, UINT32_RANGE - 1)

    sampler.add(1)

    expect(sampler.seenCount()).toBe(UINT32_RANGE)
    expect(() => sampler.add(2)).toThrowError(expect.objectContaining({ code: 'STREAM_LIMIT_EXCEEDED' }))
    expect(sampler.seenCount()).toBe(UINT32_RANGE)
    expect(sampler.snapshot()).toEqual([])
    expect(source.calls()).toBe(0)
  })

  it('draws against the full 2^32 bound and replaces the retained slot', () => {
    const source = countingSource([0, 0])
    const sampler = reservoirCore<string>(source.random, 1, UINT32_RANGE - 2)

    sampler.add('kept')

    expect(sampler.snapshot()).toEqual(['kept'])

    sampler.add('last')

    expect(sampler.snapshot()).toEqual(['last'])
    expect(sampler.seenCount()).toBe(UINT32_RANGE)
    expect(source.calls()).toBe(2)
    expect(() => sampler.add('past')).toThrowError(expect.objectContaining({ code: 'STREAM_LIMIT_EXCEEDED' }))
    expect(source.calls()).toBe(2)
  })
})

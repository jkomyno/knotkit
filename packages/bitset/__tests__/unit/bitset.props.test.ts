import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BITSET_KINDS, BITSET_LAYOUTS, BITSET_MAX_ID, type Bitset, roaringBitset, denseBitset } from 'src'
import { factories, sortedIds } from './helpers/harness'

/** The universe the generated ids live in: wide enough to cross many chunks, tight enough for `dense`. */
const UNIVERSE = 1_000_000

const idArb: fc.Arbitrary<number> = fc.integer({ min: 0, max: UNIVERSE })

/** A range whose width is bounded, so a model comparison stays linear in the generated work. */
const rangeArb: fc.Arbitrary<{ readonly start: number; readonly end: number }> = fc
  .tuple(idArb, fc.integer({ min: 0, max: 200 }))
  .map(([start, width]) => ({ start, end: Math.min(UNIVERSE + 1, start + width) }))

type Operation =
  | { readonly kind: 'add'; readonly id: number }
  | { readonly kind: 'delete'; readonly id: number }
  | { readonly kind: 'addRange'; readonly start: number; readonly end: number }
  | { readonly kind: 'deleteRange'; readonly start: number; readonly end: number }
  | { readonly kind: 'addAll'; readonly ids: readonly number[] }
  | { readonly kind: 'deleteAll'; readonly ids: readonly number[] }
  | { readonly kind: 'retainAll'; readonly ids: readonly number[] }
  | { readonly kind: 'clear' }

const smallIds: fc.Arbitrary<readonly number[]> = fc.array(idArb, { maxLength: 8 })

const operationArb: fc.Arbitrary<Operation> = fc.oneof(
  fc.record({ kind: fc.constant<'add'>('add'), id: idArb }),
  fc.record({ kind: fc.constant<'delete'>('delete'), id: idArb }),
  rangeArb.map(({ start, end }) => ({ kind: 'addRange' as const, start, end })),
  rangeArb.map(({ start, end }) => ({ kind: 'deleteRange' as const, start, end })),
  fc.record({ kind: fc.constant<'addAll'>('addAll'), ids: smallIds }),
  fc.record({ kind: fc.constant<'deleteAll'>('deleteAll'), ids: smallIds }),
  fc.record({ kind: fc.constant<'retainAll'>('retainAll'), ids: smallIds }),
  fc.record({ kind: fc.constant<'clear'>('clear') }),
)

const operationsArb: fc.Arbitrary<readonly Operation[]> = fc.array(operationArb, { maxLength: 24 })

function applyToModel(model: Set<number>, operation: Operation): number {
  switch (operation.kind) {
    case 'add': {
      const absent = !model.has(operation.id)
      model.add(operation.id)
      return absent ? 1 : 0
    }

    case 'delete':
      return model.delete(operation.id) ? 1 : 0

    case 'addRange':
    case 'deleteRange': {
      let changed = 0
      for (let id = operation.start; id < operation.end; id += 1) {
        if (operation.kind === 'addRange') {
          if (!model.has(id)) {
            model.add(id)
            changed += 1
          }
        } else if (model.delete(id)) {
          changed += 1
        }
      }

      return changed
    }

    case 'addAll': {
      let changed = 0
      for (const id of operation.ids) {
        if (!model.has(id)) {
          model.add(id)
          changed += 1
        }
      }

      return changed
    }

    case 'deleteAll': {
      let changed = 0
      for (const id of operation.ids) if (model.delete(id)) changed += 1
      return changed
    }

    case 'retainAll': {
      const keep = new Set(operation.ids)
      let changed = 0
      for (const id of Array.from(model)) {
        if (!keep.has(id)) {
          model.delete(id)
          changed += 1
        }
      }

      return changed
    }

    case 'clear': {
      const changed = model.size
      model.clear()
      return changed
    }
  }
}

function applyToBitset(bitset: ReturnType<typeof roaringBitset>, operation: Operation): number {
  switch (operation.kind) {
    case 'add':
      return bitset.add(operation.id) ? 1 : 0
    case 'delete':
      return bitset.delete(operation.id) ? 1 : 0
    case 'addRange':
      return bitset.addRange(operation.start, operation.end)
    case 'deleteRange':
      return bitset.deleteRange(operation.start, operation.end)
    case 'addAll':
      return bitset.addAll(operation.ids)
    case 'deleteAll':
      return bitset.deleteAll(operation.ids)
    case 'retainAll':
      return bitset.retainAll(operation.ids)
    case 'clear': {
      const removed = bitset.size
      bitset.clear()
      return removed
    }
  }
}

describe.each(factories)('%s operation sequences', (_, create) => {
  it('matches a Set model on every return value and on the final contents', () => {
    fc.assert(
      fc.property(operationsArb, (operations) => {
        const bitset = create()
        const model = new Set<number>()

        for (const operation of operations) {
          const changed = applyToModel(model, operation)
          const reported = applyToBitset(bitset, operation)

          expect(reported).toBe(changed)
          expect(bitset.size).toBe(model.size)
        }

        for (const probe of [0, 1, 31, 65_535, 65_536, UNIVERSE, UNIVERSE + 1]) {
          expect(bitset.has(probe)).toBe(model.has(probe))
        }

        expect([...bitset]).toStrictEqual(sortedIds(model))
        expect(bitset.size).toBe(model.size)
      }),
      { numRuns: 40 },
    )
  })
})

function idsArb(maxLength: number): fc.Arbitrary<readonly number[]> {
  return fc.array(fc.oneof(idArb, fc.integer({ min: 0, max: 65_537 })), { maxLength })
}

describe('cross-layout algebra properties', () => {
  it('agrees with Set semantics for every pairing of layouts', () => {
    const create = [denseBitset, roaringBitset] as const

    fc.assert(
      fc.property(idsArb(40), idsArb(40), (leftIds, rightIds) => {
        const leftModel = new Set(leftIds)
        const rightModel = new Set(rightIds)
        const shared = [...leftModel].filter((id) => rightModel.has(id)).length
        const subset = [...leftModel].every((id) => rightModel.has(id))
        const disjoint = shared === 0
        const equal = leftModel.size === rightModel.size && subset
        const results: (readonly [number, number, boolean, boolean, boolean])[] = []

        for (const makeLeft of create) {
          for (const makeRight of create) {
            const left = makeLeft({ items: leftIds })
            const right = makeRight({ items: rightIds })

            results.push([
              left.intersectionSize(right),
              right.intersectionSize(left),
              left.isSubsetOf(right),
              left.isDisjointFrom(right),
              left.equals(right),
            ])
          }
        }

        expect(results).toStrictEqual(Array.from({ length: 4 }, () => [shared, shared, subset, disjoint, equal]))
      }),
      { numRuns: 40 },
    )
  })

  it('copies any layout into any other', () => {
    fc.assert(
      fc.property(
        idsArb(30),
        fc.constantFrom(denseBitset, roaringBitset),
        fc.constantFrom(denseBitset, roaringBitset),
        (ids, makeSource, makeTarget) => {
          const source = makeSource({ items: ids })
          const copy = makeTarget({ items: source })

          expect(copy.size).toBe(source.size)
          expect(copy.equals(source)).toBe(true)
          expect([...copy]).toStrictEqual([...source])
        },
      ),
      { numRuns: 20 },
    )
  })
})

/**
 * Operands that build real containers: runs wide enough to pass the 4,096-id
 * crossover, starting near chunk boundaries so they cross them, plus scattered
 * ids. Every width is the smallest that still reaches the case it exists for,
 * because the `Set` model costs one operation per id and CI runs every
 * package's suite in parallel on a shared runner: the property must stay well
 * inside the default per-test budget there, not just on a workstation.
 */
const WIDE_UNIVERSE = 3 * 65_536

/** A start within a few thousand ids of a chunk boundary, or anywhere. */
const nearBoundaryArb: fc.Arbitrary<number> = fc.oneof(
  fc
    .tuple(fc.integer({ min: 1, max: 2 }), fc.integer({ min: -5_000, max: 5_000 }))
    .map(([chunk, offset]) => chunk * 65_536 + offset),
  fc.integer({ min: 0, max: WIDE_UNIVERSE }),
)

const wideIdsArb: fc.Arbitrary<readonly number[]> = fc
  .tuple(
    fc.array(
      fc
        .tuple(nearBoundaryArb, fc.integer({ min: 0, max: 5_000 }))
        .map(([start, width]) =>
          Array.from({ length: Math.min(width, WIDE_UNIVERSE - start) }, (_, offset) => start + offset),
        ),
      { maxLength: 2 },
    ),
    fc.array(fc.integer({ min: 0, max: WIDE_UNIVERSE }), { maxLength: 30 }),
  )
  .map(([runs, scattered]) => [...runs.flat(), ...scattered])

const wideRangeArb: fc.Arbitrary<{ readonly start: number; readonly end: number }> = fc
  .tuple(nearBoundaryArb, fc.integer({ min: 0, max: 12_000 }))
  .map(([start, width]) => ({ start, end: Math.min(WIDE_UNIVERSE + 1, start + width) }))

type WideOperation =
  | { readonly kind: 'addRange' | 'deleteRange'; readonly start: number; readonly end: number }
  | {
      readonly kind: 'addAll' | 'deleteAll' | 'retainAll'
      readonly ids: readonly number[]
      readonly operand: 'array' | 'roaring' | 'dense'
    }

const wideOperationArb: fc.Arbitrary<WideOperation> = fc.oneof(
  wideRangeArb.map(({ start, end }) => ({ kind: 'addRange' as const, start, end })),
  wideRangeArb.map(({ start, end }) => ({ kind: 'deleteRange' as const, start, end })),
  fc.record({
    kind: fc.constantFrom('addAll' as const, 'deleteAll' as const, 'retainAll' as const),
    ids: wideIdsArb,
    operand: fc.constantFrom('array' as const, 'roaring' as const, 'dense' as const),
  }),
)

function applyWideToModel(model: Set<number>, operation: WideOperation): number {
  if ('start' in operation) return applyToModel(model, operation)
  return applyToModel(model, { kind: operation.kind, ids: operation.ids })
}

function applyWideToBitset(bitset: Bitset, operation: WideOperation): number {
  if ('start' in operation) {
    return operation.kind === 'addRange'
      ? bitset.addRange(operation.start, operation.end)
      : bitset.deleteRange(operation.start, operation.end)
  }

  const operand =
    operation.operand === 'array' ? operation.ids : BITSET_LAYOUTS[operation.operand]({ items: operation.ids })
  return bitset[operation.kind](operand)
}

/** The index of the first id where a bitset's ascending walk departs from `expected`, or `-1`. */
function firstMismatch(bitset: Bitset, expected: readonly number[]): number {
  let index = 0
  for (const id of bitset) {
    if (id !== expected[index]) return index
    index += 1
  }

  return index === expected.length ? -1 : index
}

/** The number of ids in an ascending array at or below `bound`, by binary search. */
function countAtOrBelow(ascending: readonly number[], bound: number): number {
  let lo = 0
  let hi = ascending.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (ascending[mid] <= bound) lo = mid + 1
    else hi = mid
  }

  return lo
}

describe.each(factories)('%s container promotion and cross-layout operands', (_, create) => {
  it('matches a Set model through bitmap containers, wide ranges, and operands of every layout', () => {
    fc.assert(
      fc.property(wideIdsArb, fc.array(wideOperationArb, { maxLength: 6 }), (seed, operations) => {
        const bitset = create({ items: seed })
        const model = new Set(seed)

        for (const operation of operations) {
          expect(applyWideToBitset(bitset, operation)).toBe(applyWideToModel(model, operation))
          expect(bitset.size).toBe(model.size)
        }

        // Compare in one pass with one assertion: a deep-equality diff over tens of
        // thousands of ids, or a filter per probe, would dominate the run time.
        const expected = sortedIds(model)
        expect(firstMismatch(bitset, expected)).toBe(-1)
        for (const probe of [0, 4_095, 4_096, 65_535, 65_536, 131_071, 131_072, WIDE_UNIVERSE]) {
          expect(bitset.has(probe)).toBe(model.has(probe))
          expect(bitset.rank(probe)).toBe(countAtOrBelow(expected, probe))
        }

        const middle = expected.length >>> 1
        const ends = expected.length === 0 ? [] : [bitset.at(0), bitset.at(-1), bitset.at(middle)]
        expect(ends).toStrictEqual(expected.length === 0 ? [] : [expected[0], expected.at(-1), expected[middle]])
      }),
      { numRuns: 25 },
    )
  })

  it('answers every comparison like Set semantics against each layout and a native Set', () => {
    fc.assert(
      fc.property(wideIdsArb, wideIdsArb, (leftIds, rightIds) => {
        const left = create({ items: leftIds })
        const leftModel = new Set(leftIds)
        const rightModel = new Set(rightIds)
        const shared = [...leftModel].filter((id) => rightModel.has(id)).length
        const subset = shared === leftModel.size
        const equal = subset && leftModel.size === rightModel.size

        for (const right of [...BITSET_KINDS.map((kind) => BITSET_LAYOUTS[kind]({ items: rightIds })), rightModel]) {
          expect(left.intersectionSize(right)).toBe(shared)
          expect(left.isSubsetOf(right)).toBe(subset)
          expect(left.isDisjointFrom(right)).toBe(shared === 0)
          expect(left.equals(right)).toBe(equal)
        }
      }),
      { numRuns: 25 },
    )
  })
})

describe('far ids', () => {
  it('stores the top of the domain without allocating the span', () => {
    const bitset = roaringBitset({ items: [BITSET_MAX_ID, 0] })

    expect(bitset.size).toBe(2)
    expect(bitset.has(BITSET_MAX_ID)).toBe(true)
    expect(bitset.rank(BITSET_MAX_ID)).toBe(2)
    expect(bitset.ceiling(BITSET_MAX_ID)).toBe(BITSET_MAX_ID)
    expect(bitset.ceiling(BITSET_MAX_ID + 1)).toBeUndefined()
  })
})

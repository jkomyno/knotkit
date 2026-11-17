import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BITSET_MAX_ID, roaringBitset, denseBitset } from 'src'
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

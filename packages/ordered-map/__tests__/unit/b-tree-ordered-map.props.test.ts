import { describe, expect, it } from 'bun:test'
import { numberOrder } from 'knotkit/heap'
import fc from 'fast-check'
import { B_TREE_BRANCH_CAPACITY, B_TREE_LEAF_CAPACITY, bTreeLayout } from '../../src/b-tree-ordered-map'
import { expectValidBTree } from './helpers/b-tree'
import { expectMatchesReference } from './helpers/reference'

// The smallest legal capacities reach every split, borrow, merge and root change within a few dozen keys.
const capacities = [
  [1, 3],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 8],
] as const

describe.each(capacities)('bTreeLayout (leafCapacity = %i, branchCapacity = %i)', (leafCapacity, branchCapacity) => {
  it('keeps every structural invariant and matches a sorted map through generated writes and deletions', () => {
    const key = fc.integer({ min: 0, max: 40 })
    const op = fc.record({ set: fc.boolean(), key, value: fc.integer() })

    fc.assert(
      fc.property(fc.array(op, { maxLength: 160 }), (ops) => {
        const { map, root } = bTreeLayout<number, number>(numberOrder, leafCapacity, branchCapacity)
        const model = new Map<number, number>()

        for (const action of ops) {
          let removed = [false, false]

          if (action.set) {
            map.set(action.key, action.value)
            model.set(action.key, action.value)
          } else {
            removed = [map.delete(action.key), model.delete(action.key)]
          }

          expect(removed[0]).toBe(removed[1])
          expectValidBTree(root(), numberOrder, leafCapacity, branchCapacity, map.size)
        }

        expectMatchesReference(map, model, numberOrder, [-1, 0, 13, 27, 40, 41])
      }),
      { seed: 20261126, numRuns: 120 },
    )
  })

  it('stays valid while draining ascending, descending and interleaved insertions', () => {
    for (const keys of [
      Array.from({ length: 60 }, (_, i) => i),
      Array.from({ length: 60 }, (_, i) => 59 - i),
      Array.from({ length: 60 }, (_, i) => (i * 37) % 60),
    ]) {
      const { map, root } = bTreeLayout<number, number>(numberOrder, leafCapacity, branchCapacity)

      for (const key of keys) {
        map.set(key, key)
        expectValidBTree(root(), numberOrder, leafCapacity, branchCapacity, map.size)
      }

      for (const key of keys.toReversed()) {
        expect(map.delete(key)).toBe(true)
        expectValidBTree(root(), numberOrder, leafCapacity, branchCapacity, map.size)
      }

      expect(root()).toMatchObject({ keys: [], values: [] })
    }
  })
})

describe('bTreeOrderedMap', () => {
  it('keeps the default capacities valid across thousands of writes and deletions', () => {
    const { map, root } = bTreeLayout<number, number>(numberOrder, B_TREE_LEAF_CAPACITY, B_TREE_BRANCH_CAPACITY)
    const model = new Map<number, number>()

    let state = 7
    let mismatches = 0

    for (let step = 0; step < 20_000; step++) {
      state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
      const key = state % 5000

      if (step % 3 === 2) {
        mismatches += Number(map.delete(key) !== model.delete(key))
      } else {
        map.set(key, step)
        model.set(key, step)
      }
    }

    expect(mismatches).toBe(0)
    expectValidBTree(root(), numberOrder, B_TREE_LEAF_CAPACITY, B_TREE_BRANCH_CAPACITY, map.size)
    expectMatchesReference(map, model, numberOrder, [-1, 0, 2500, 4999, 5000])
  })
})

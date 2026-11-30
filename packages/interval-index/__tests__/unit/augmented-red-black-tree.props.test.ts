import { describe, expect, it } from 'bun:test'
import { type Order, numberOrder } from 'knotkit/heap'
import fc from 'fast-check'
import type { IntervalEntry } from '../../src'
import { type IntervalNode, augmentedRedBlackTree } from '../../src/internal/augmented-red-black-tree'

/**
 * Check every red-black and augmentation invariant below `node` and return its black height: the parent links agree,
 * keys ascend by (start, id) in order, the root is black, no red node has a red child, every root-to-leaf path holds
 * the same number of black nodes, and each maxEnd equals the largest end in its subtree.
 */
function checkSubtree<K>(
  order: Order<K>,
  node: IntervalNode<K, number> | null,
  parent: IntervalNode<K, number> | null,
): { readonly blackHeight: number; readonly entries: IntervalEntry<K, number>[] } {
  if (!node) {
    return { blackHeight: 1, entries: [] }
  }

  expect(node.parent).toBe(parent)
  expect(node.red && ((node.left?.red ?? false) || (node.right?.red ?? false))).toBe(false)
  const left = checkSubtree(order, node.left, node)
  const right = checkSubtree(order, node.right, node)

  expect(left.blackHeight).toBe(right.blackHeight)
  const entries = [...left.entries, node.entry, ...right.entries]
  const maxEnd = entries.reduce((max, entry) => (order(entry.end, max) > 0 ? entry.end : max), node.entry.end)

  expect(order(node.maxEnd, maxEnd)).toBe(0)
  return { blackHeight: left.blackHeight + (node.red ? 0 : 1), entries }
}

describe('augmentedRedBlackTree', () => {
  it('keeps the root black, no red-red edge, a uniform black height, and an exact maxEnd at every node', () => {
    const operation = fc.oneof(
      fc.record({ add: fc.constant(true), start: fc.integer({ min: 0, max: 30 }), length: fc.nat({ max: 15 }) }),
      fc.record({ add: fc.constant(false), pick: fc.nat() }),
    )

    fc.assert(
      fc.property(fc.array(operation, { maxLength: 150 }), (operations) => {
        const tree = augmentedRedBlackTree<number, number>(numberOrder)
        const nodes = new Map<number, IntervalNode<number, number>>()

        let nextId = 0

        for (const step of operations) {
          if (step.add) {
            const entry = { id: nextId, start: step.start, end: step.start + step.length, value: nextId }

            nodes.set(nextId, tree.add(entry))
            nextId++
          } else if (nodes.size > 0) {
            const live = [...nodes.keys()]
            const id = live[step.pick % live.length]

            tree.delete(nodes.get(id)!)
            nodes.delete(id)
          }

          const root = tree.root()

          expect(root?.red ?? false).toBe(false)
          const { entries } = checkSubtree(numberOrder, root, null)

          expect(entries.map((entry) => entry.id)).toEqual(
            [...nodes.values()]
              .map((node) => node.entry)
              .toSorted((a, b) => a.start - b.start || a.id - b.id)
              .map((entry) => entry.id),
          )

          for (const [id, node] of nodes) {
            expect(node.entry.id).toBe(id)
          }
        }
      }),
      { seed: 20261128, numRuns: 300 },
    )
  })

  it('keeps its height within 2 log2(n + 1) after ascending adds and scattered deletions', () => {
    const tree = augmentedRedBlackTree<number, number>(numberOrder)
    const nodes: IntervalNode<number, number>[] = []

    for (let id = 0; id < 4096; id++) {
      nodes.push(tree.add({ id, start: id, end: id + 3, value: id }))
    }

    for (let id = 0; id < 4096; id += 3) {
      tree.delete(nodes[id])
    }

    const height = (node: IntervalNode<number, number> | null): number =>
      node ? 1 + Math.max(height(node.left), height(node.right)) : 0
    const size = 4096 - Math.ceil(4096 / 3)

    expect(height(tree.root())).toBeLessThanOrEqual(2 * Math.log2(size + 1))
    checkSubtree(numberOrder, tree.root(), null)
  })
})

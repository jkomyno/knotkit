import { expect } from 'bun:test'
import type { Order } from 'knotkit/heap'
import type { BTreeLeaf, BTreeNode } from '../../../src/b-tree-ordered-map'

interface Summary<K> {
  readonly height: number
  readonly count: number
  readonly first: K | undefined
}

/**
 * Check every structural invariant of a B-tree: node occupancy within the capacity bounds, one leaf depth, strictly
 * ascending keys, separators equal to the first key of the subtree they lead to, exact subtree counts, and a leaf
 * chain linked in key order in both directions.
 */
export function expectValidBTree<K, V>(
  root: BTreeNode<K, V>,
  order: Order<K>,
  leafCapacity: number,
  branchCapacity: number,
  size: number,
): void {
  const leaves: BTreeLeaf<K, V>[] = []
  const visit = (node: BTreeNode<K, V>, isRoot: boolean, low: K | undefined, high: K | undefined): Summary<K> => {
    for (let i = 1; i < node.keys.length; i++) {
      expect(order(node.keys[i - 1], node.keys[i])).toBeLessThan(0)
    }

    if (node.children === undefined) {
      expect(node.values).toHaveLength(node.keys.length)
      expect(node.keys.length).toBeLessThanOrEqual(leafCapacity)

      if (!isRoot) {
        expect(node.keys.length).toBeGreaterThanOrEqual(Math.ceil(leafCapacity / 2))
      }

      for (const key of node.keys) {
        if (low !== undefined) {
          expect(order(key, low)).toBeGreaterThanOrEqual(0)
        }

        if (high !== undefined) {
          expect(order(key, high)).toBeLessThan(0)
        }
      }

      leaves.push(node)
      return { height: 0, count: node.keys.length, first: node.keys[0] }
    }

    expect(node.children).toHaveLength(node.keys.length + 1)
    expect(node.sizes).toHaveLength(node.children.length)
    expect(node.children.length).toBeLessThanOrEqual(branchCapacity)
    expect(node.children.length).toBeGreaterThanOrEqual(isRoot ? 2 : Math.ceil(branchCapacity / 2))
    const summaries = node.children.map((child, i) =>
      visit(child, false, i === 0 ? low : node.keys[i - 1], i === node.keys.length ? high : node.keys[i]),
    )

    for (const [i, summary] of summaries.entries()) {
      expect(summary.height).toBe(summaries[0].height)
      expect(node.sizes[i]).toBe(summary.count)

      if (i > 0) {
        expect(node.keys[i - 1]).toBe<unknown>(summary.first)
      }
    }

    return {
      height: summaries[0].height + 1,
      count: summaries.reduce((sum, summary) => sum + summary.count, 0),
      first: summaries[0].first,
    }
  }

  expect(visit(root, true, undefined, undefined).count).toBe(size)

  for (const [i, leaf] of leaves.entries()) {
    expect(leaf.prev).toBe(leaves[i - 1])
    expect(leaf.next).toBe(leaves[i + 1])
  }
}

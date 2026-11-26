import type { Order } from 'knotkit/heap'
import { entryIterator, resolvePosition } from './cursor'
import type { OrderedMap, OrderedMapBounds } from './ordered-map'

/** A leaf holds entries in parallel arrays and links to its neighbours, so a walk in either direction never re-descends. */
export interface BTreeLeaf<K, V> {
  readonly keys: K[]
  readonly values: V[]
  prev: BTreeLeaf<K, V> | undefined
  next: BTreeLeaf<K, V> | undefined
  readonly children: undefined
}

/** A branch routes by separators: `keys[i]` is the smallest key under `children[i + 1]`, and `sizes[i]` counts the entries under `children[i]`. */
export interface BTreeBranch<K, V> {
  readonly keys: K[]
  readonly children: BTreeNode<K, V>[]
  readonly sizes: number[]
}

export type BTreeNode<K, V> = BTreeLeaf<K, V> | BTreeBranch<K, V>

/** A B-tree map together with a read of its root, for structural tests and verification. */
export interface BTreeLayout<K, V> {
  readonly map: OrderedMap<K, V>
  readonly root: () => BTreeNode<K, V>
}

/** Entries per leaf and children per branch in `bTreeOrderedMap`, chosen by the package benchmark. */
export const B_TREE_LEAF_CAPACITY = 64
export const B_TREE_BRANCH_CAPACITY = 64

function emptyLeaf<K, V>(): BTreeLeaf<K, V> {
  return { keys: [], values: [], prev: undefined, next: undefined, children: undefined }
}

function total(sizes: number[]): number {
  let sum = 0

  for (const count of sizes) {
    sum += count
  }

  return sum
}

/**
 * Create an empty B-tree ordered map: a B+ tree with linked leaves and per-child entry counts on each branch.
 * Supply a stable total order and keep comparison keys unchanged while stored. The order may not mutate the map.
 *
 * Every search, write, rank, selection, `ceiling` and `floor` takes worst-case O(log n) time. A bounded walk in either
 * direction costs one descent plus O(k) for k results.
 * @see Douglas Comer, The Ubiquitous B-Tree, ACM Computing Surveys 11(2), 1979.
 */
export function bTreeOrderedMap<K, V>(order: Order<K>): OrderedMap<K, V> {
  return bTreeLayout<K, V>(order, B_TREE_LEAF_CAPACITY, B_TREE_BRANCH_CAPACITY).map
}

/**
 * Build a B-tree map with explicit node capacities. A leaf holds between ceil(leafCapacity / 2) and leafCapacity
 * entries and a branch between ceil(branchCapacity / 2) and branchCapacity children, except at the root. Small
 * capacities let a test or a bounded model reach every split, borrow and merge with a handful of keys.
 * Requires leafCapacity >= 1 and branchCapacity >= 3; the public factory fixes both.
 */
export function bTreeLayout<K, V>(order: Order<K>, leafCapacity: number, branchCapacity: number): BTreeLayout<K, V> {
  const leafMinimum = Math.ceil(leafCapacity / 2)
  const branchMinimum = Math.ceil(branchCapacity / 2)

  let root: BTreeNode<K, V> = emptyLeaf<K, V>()
  let size = 0
  let revision = 0
  // The branches and child slots of the last descent made by set or delete, root first.
  const branches: BTreeBranch<K, V>[] = []
  const slots: number[] = []

  let depth = 0

  /** The first index whose key is at or above `key`. */
  function lowerBound(keys: K[], key: K): number {
    let low = 0
    let high = keys.length

    while (low < high) {
      const middle = (low + high) >>> 1

      if (order(keys[middle], key) < 0) {
        low = middle + 1
      } else {
        high = middle
      }
    }

    return low
  }

  /** The first index whose key is above `key`. */
  function upperBound(keys: K[], key: K): number {
    let low = 0
    let high = keys.length

    while (low < high) {
      const middle = (low + high) >>> 1

      if (order(keys[middle], key) <= 0) {
        low = middle + 1
      } else {
        high = middle
      }
    }

    return low
  }

  function findLeaf(key: K): BTreeLeaf<K, V> {
    let node = root

    while (node.children !== undefined) {
      node = node.children[upperBound(node.keys, key)]
    }

    return node
  }

  /** Find the leaf for `key`, recording the path in `branches` and `slots`. */
  function descend(key: K): BTreeLeaf<K, V> {
    let node = root
    depth = 0

    while (node.children !== undefined) {
      const slot = upperBound(node.keys, key)

      branches[depth] = node
      slots[depth] = slot
      depth++
      node = node.children[slot]
    }

    return node
  }

  function edgeLeaf(last: boolean): BTreeLeaf<K, V> {
    let node = root

    while (node.children !== undefined) {
      node = node.children[last ? node.children.length - 1 : 0]
    }

    return node
  }

  function set(key: K, value: V): void {
    const leaf = descend(key)
    const index = lowerBound(leaf.keys, key)

    if (index < leaf.keys.length && order(leaf.keys[index], key) === 0) {
      leaf.values[index] = value
      revision++
      return
    }

    leaf.keys.splice(index, 0, key)
    leaf.values.splice(index, 0, value)

    for (let level = 0; level < depth; level++) {
      branches[level].sizes[slots[level]]++
    }

    size++
    revision++

    if (leaf.keys.length > leafCapacity) {
      splitLeaf(leaf)
    }
  }

  function splitLeaf(leaf: BTreeLeaf<K, V>): void {
    const keep = (leafCapacity + 1) >>> 1
    const right: BTreeLeaf<K, V> = {
      keys: leaf.keys.splice(keep),
      values: leaf.values.splice(keep),
      prev: leaf,
      next: leaf.next,
      children: undefined,
    }

    if (leaf.next) {
      leaf.next.prev = right
    }

    leaf.next = right
    promote(leaf, right, right.keys[0], keep, right.keys.length)
  }

  /** Insert `right` after `left` in the parent at the current descent level, splitting full branches upward. */
  function promote(
    left: BTreeNode<K, V>,
    right: BTreeNode<K, V>,
    separator: K,
    leftSize: number,
    rightSize: number,
  ): void {
    for (let level = depth - 1; level >= 0; level--) {
      const parent = branches[level]
      const slot = slots[level]

      parent.keys.splice(slot, 0, separator)
      parent.children.splice(slot + 1, 0, right)
      parent.sizes[slot] = leftSize
      parent.sizes.splice(slot + 1, 0, rightSize)

      if (parent.children.length <= branchCapacity) {
        return
      }

      const keep = (branchCapacity + 1) >>> 1
      const sibling: BTreeBranch<K, V> = {
        keys: parent.keys.splice(keep),
        children: parent.children.splice(keep),
        sizes: parent.sizes.splice(keep),
      }

      // After the splice the parent holds `keep` separators; the last one is the smallest key under the sibling.
      separator = parent.keys.pop() as K
      left = parent
      right = sibling
      leftSize = total(parent.sizes)
      rightSize = total(sibling.sizes)
    }

    root = { keys: [separator], children: [left, right], sizes: [leftSize, rightSize] }
  }

  function deleteKey(key: K): boolean {
    const leaf = descend(key)
    const index = lowerBound(leaf.keys, key)

    if (index === leaf.keys.length || order(leaf.keys[index], key) !== 0) {
      return false
    }

    leaf.keys.splice(index, 1)
    leaf.values.splice(index, 1)

    for (let level = 0; level < depth; level++) {
      branches[level].sizes[slots[level]]--
    }

    size--
    revision++

    if (index === 0) {
      refreshSeparator(leaf)
    }

    if (depth > 0 && leaf.keys.length < leafMinimum) {
      rebalanceLeaf(leaf)
    }

    return true
  }

  /**
   * After removing a leaf's first key, rewrite the one separator naming it: the nearest ancestor reached through a
   * child other than its first. An emptied leaf borrows its successor's key; when that successor sits under another
   * parent, the leaf is a later child and the rebalance that must follow rewrites or removes the same separator.
   */
  function refreshSeparator(leaf: BTreeLeaf<K, V>): void {
    const holder = leaf.keys.length > 0 ? leaf : leaf.next

    if (!holder) {
      return
    }

    for (let level = depth - 1; level >= 0; level--) {
      if (slots[level] > 0) {
        branches[level].keys[slots[level] - 1] = holder.keys[0]
        return
      }
    }
  }

  function rebalanceLeaf(leaf: BTreeLeaf<K, V>): void {
    const parent = branches[depth - 1]
    const slot = slots[depth - 1]

    if (slot > 0) {
      const left = parent.children[slot - 1] as BTreeLeaf<K, V>

      if (left.keys.length > leafMinimum) {
        leaf.keys.unshift(left.keys.pop() as K)
        leaf.values.unshift(left.values.pop() as V)
        parent.keys[slot - 1] = leaf.keys[0]
        parent.sizes[slot - 1]--
        parent.sizes[slot]++
        return
      }

      mergeLeaves(left, leaf, parent, slot - 1)
    } else {
      const right = parent.children[1] as BTreeLeaf<K, V>

      if (right.keys.length > leafMinimum) {
        leaf.keys.push(right.keys.shift() as K)
        leaf.values.push(right.values.shift() as V)
        parent.keys[0] = right.keys[0]
        parent.sizes[1]--
        parent.sizes[0]++
        return
      }

      mergeLeaves(leaf, right, parent, 0)
    }

    rebalanceBranches(depth - 1)
  }

  function mergeLeaves(left: BTreeLeaf<K, V>, right: BTreeLeaf<K, V>, parent: BTreeBranch<K, V>, slot: number): void {
    left.keys.push(...right.keys)
    left.values.push(...right.values)
    left.next = right.next

    if (right.next) {
      right.next.prev = left
    }

    dropChild(parent, slot)
  }

  /** Remove the separator at `slot` and the child after it, crediting its entries to the child before it. */
  function dropChild(parent: BTreeBranch<K, V>, slot: number): void {
    parent.keys.splice(slot, 1)
    parent.children.splice(slot + 1, 1)
    parent.sizes[slot] += parent.sizes[slot + 1]
    parent.sizes.splice(slot + 1, 1)
  }

  /** Restore the child-count bound from the branch at `level` upward after it lost a child. */
  function rebalanceBranches(level: number): void {
    for (; level > 0; level--) {
      const node = branches[level]

      if (node.children.length >= branchMinimum) {
        return
      }

      const parent = branches[level - 1]
      const slot = slots[level - 1]

      if (slot > 0) {
        const left = parent.children[slot - 1] as BTreeBranch<K, V>

        if (left.children.length > branchMinimum) {
          const moved = left.sizes.pop() as number

          node.children.unshift(left.children.pop() as BTreeNode<K, V>)
          node.keys.unshift(parent.keys[slot - 1])
          node.sizes.unshift(moved)
          parent.keys[slot - 1] = left.keys.pop() as K
          parent.sizes[slot - 1] -= moved
          parent.sizes[slot] += moved
          return
        }

        mergeBranches(left, node, parent, slot - 1)
      } else {
        const right = parent.children[1] as BTreeBranch<K, V>

        if (right.children.length > branchMinimum) {
          const moved = right.sizes.shift() as number

          node.children.push(right.children.shift() as BTreeNode<K, V>)
          node.keys.push(parent.keys[0])
          node.sizes.push(moved)
          parent.keys[0] = right.keys.shift() as K
          parent.sizes[1] -= moved
          parent.sizes[0] += moved
          return
        }

        mergeBranches(node, right, parent, 0)
      }
    }

    const top = branches[0]

    if (top.children.length === 1) {
      root = top.children[0]
    }
  }

  function mergeBranches(
    left: BTreeBranch<K, V>,
    right: BTreeBranch<K, V>,
    parent: BTreeBranch<K, V>,
    slot: number,
  ): void {
    left.keys.push(parent.keys[slot], ...right.keys)
    left.children.push(...right.children)
    left.sizes.push(...right.sizes)
    dropChild(parent, slot)
  }

  function get(key: K): V | undefined {
    const leaf = findLeaf(key)
    const index = lowerBound(leaf.keys, key)

    return index < leaf.keys.length && order(leaf.keys[index], key) === 0 ? leaf.values[index] : undefined
  }

  function has(key: K): boolean {
    const leaf = findLeaf(key)
    const index = lowerBound(leaf.keys, key)

    return index < leaf.keys.length && order(leaf.keys[index], key) === 0
  }

  function rank(key: K): number {
    let node = root
    let before = 0

    while (node.children !== undefined) {
      const slot = upperBound(node.keys, key)

      for (let child = 0; child < slot; child++) {
        before += node.sizes[child]
      }

      node = node.children[slot]
    }

    return before + upperBound(node.keys, key)
  }

  function at(position: number): readonly [K, V] {
    let index = resolvePosition(position, size)
    let node = root

    while (node.children !== undefined) {
      let child = 0

      while (index >= node.sizes[child]) {
        index -= node.sizes[child]
        child++
      }

      node = node.children[child]
    }

    return [node.keys[index], node.values[index]]
  }

  function ceiling(key: K): readonly [K, V] | undefined {
    let leaf: BTreeLeaf<K, V> | undefined = findLeaf(key)
    let index = lowerBound(leaf.keys, key)

    if (index === leaf.keys.length) {
      leaf = leaf.next
      index = 0
    }

    return leaf && [leaf.keys[index], leaf.values[index]]
  }

  function floor(key: K): readonly [K, V] | undefined {
    // Routing reaches a leaf whose first key is at or below `key` unless it is the leftmost leaf, so a miss here has no
    // smaller key anywhere.
    const leaf = findLeaf(key)
    const index = upperBound(leaf.keys, key) - 1

    return index < 0 ? undefined : [leaf.keys[index], leaf.values[index]]
  }

  const currentRevision = () => revision

  function entries(...bounds: OrderedMapBounds<K>): IterableIterator<readonly [K, V]> {
    let leaf: BTreeLeaf<K, V> | undefined = bounds.length ? findLeaf(bounds[0]) : edgeLeaf(false)
    let index = bounds.length ? lowerBound(leaf.keys, bounds[0]) : 0
    return entryIterator(currentRevision, () => {
      while (leaf && index === leaf.keys.length) {
        leaf = leaf.next
        index = 0
      }

      if (!leaf) {
        return undefined
      }

      const key = leaf.keys[index]

      if (bounds.length === 2 && order(key, bounds[1]) >= 0) {
        leaf = undefined
        return undefined
      }

      return [key, leaf.values[index++]]
    })
  }

  function entriesReverse(...bounds: OrderedMapBounds<K>): IterableIterator<readonly [K, V]> {
    let leaf: BTreeLeaf<K, V> | undefined = bounds.length === 2 ? findLeaf(bounds[1]) : edgeLeaf(true)
    let index = (bounds.length === 2 ? lowerBound(leaf.keys, bounds[1]) : leaf.keys.length) - 1
    return entryIterator(currentRevision, () => {
      while (leaf && index < 0) {
        leaf = leaf.prev
        index = leaf ? leaf.keys.length - 1 : 0
      }

      if (!leaf) {
        return undefined
      }

      const key = leaf.keys[index]

      if (bounds.length && order(key, bounds[0]) < 0) {
        leaf = undefined
        return undefined
      }

      return [key, leaf.values[index--]]
    })
  }

  const map: OrderedMap<K, V> = {
    kind: 'b-tree',
    get size() {
      return size
    },
    set,
    get,
    has,
    delete: deleteKey,
    rank,
    at,
    ceiling,
    floor,
    entries,
    entriesReverse,
    [Symbol.iterator]: entries,
  }

  return { map, root: () => root }
}

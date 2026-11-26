import type { Order } from 'knotkit/heap'
import type { IntervalEntry } from '../interval-index'
import { maxKey } from './validation'

/** One tree node. `maxEnd` is the largest `end` in the subtree rooted here, the augmentation that prunes queries. */
export interface IntervalNode<K, V> {
  readonly entry: IntervalEntry<K, V>
  maxEnd: K
  red: boolean
  left: IntervalNode<K, V> | null
  right: IntervalNode<K, V> | null
  parent: IntervalNode<K, V> | null
}

/** The structural core of the `augmented-red-black-tree` layout, separate so tests can check its invariants. */
export interface AugmentedRedBlackTree<K, V> {
  readonly root: () => IntervalNode<K, V> | null
  /** Link a node for `entry`, whose id is larger than every stored id, and rebalance. O(log n). */
  readonly add: (entry: IntervalEntry<K, V>) => IntervalNode<K, V>
  /** Unlink `node` and rebalance. The node object of every other entry is unchanged. O(log n). */
  readonly delete: (node: IntervalNode<K, V>) => void
  readonly clear: () => void
}

/**
 * A red-black tree keyed by `(start, id)` with each node's subtree maximum `end`, maintained on every link, unlink, and
 * rotation.
 *
 * @see Cormen, Leiserson, Rivest, and Stein, Introduction to Algorithms, 3rd ed., chapter 13 and section 14.3.
 */
export function augmentedRedBlackTree<K, V>(order: Order<K>): AugmentedRedBlackTree<K, V> {
  let root: IntervalNode<K, V> | null = null

  function isRed(node: IntervalNode<K, V> | null): boolean {
    return node !== null && node.red
  }

  function refresh(node: IntervalNode<K, V>): void {
    let max = node.entry.end

    if (node.left) {
      max = maxKey(order, node.left.maxEnd, max)
    }

    if (node.right) {
      max = maxKey(order, node.right.maxEnd, max)
    }

    node.maxEnd = max
  }

  function refreshUpward(from: IntervalNode<K, V> | null): void {
    for (let node = from; node; node = node.parent) {
      refresh(node)
    }
  }

  function replaceChild(
    parent: IntervalNode<K, V> | null,
    previous: IntervalNode<K, V>,
    next: IntervalNode<K, V> | null,
  ): void {
    if (!parent) {
      root = next
    } else if (parent.left === previous) {
      parent.left = next
    } else {
      parent.right = next
    }

    if (next) {
      next.parent = parent
    }
  }

  // A rotation keeps the set of entries under the rotated pair, so refreshing the two nodes, lower first, restores
  // every maxEnd.
  function rotateLeft(node: IntervalNode<K, V>): void {
    const pivot = node.right!

    node.right = pivot.left

    if (pivot.left) {
      pivot.left.parent = node
    }

    replaceChild(node.parent, node, pivot)
    pivot.left = node
    node.parent = pivot
    refresh(node)
    refresh(pivot)
  }

  function rotateRight(node: IntervalNode<K, V>): void {
    const pivot = node.left!

    node.left = pivot.right

    if (pivot.right) {
      pivot.right.parent = node
    }

    replaceChild(node.parent, node, pivot)
    pivot.right = node
    node.parent = pivot
    refresh(node)
    refresh(pivot)
  }

  function add(entry: IntervalEntry<K, V>): IntervalNode<K, V> {
    const node: IntervalNode<K, V> = {
      entry,
      maxEnd: entry.end,
      red: true,
      left: null,
      right: null,
      parent: null,
    }

    let parent: IntervalNode<K, V> | null = null
    let cursor = root
    let goesLeft = false

    while (cursor) {
      parent = cursor
      // A new id is larger than every stored one, so an equal start descends right and keeps (start, id) order.
      goesLeft = order(entry.start, cursor.entry.start) < 0
      cursor = goesLeft ? cursor.left : cursor.right
    }

    node.parent = parent

    if (!parent) {
      root = node
    } else if (goesLeft) {
      parent.left = node
    } else {
      parent.right = node
    }

    refreshUpward(parent)
    fixAfterAdd(node)
    return node
  }

  function fixAfterAdd(added: IntervalNode<K, V>): void {
    let node = added

    while (isRed(node.parent)) {
      const parent = node.parent!
      const grandparent = parent.parent!

      if (parent === grandparent.left) {
        const uncle = grandparent.right

        if (uncle && uncle.red) {
          parent.red = false
          uncle.red = false
          grandparent.red = true
          node = grandparent
        } else {
          if (node === parent.right) {
            node = parent
            rotateLeft(node)
          }

          node.parent!.red = false
          grandparent.red = true
          rotateRight(grandparent)
        }
      } else {
        const uncle = grandparent.left

        if (uncle && uncle.red) {
          parent.red = false
          uncle.red = false
          grandparent.red = true
          node = grandparent
        } else {
          if (node === parent.left) {
            node = parent
            rotateRight(node)
          }

          node.parent!.red = false
          grandparent.red = true
          rotateLeft(grandparent)
        }
      }
    }

    root!.red = false
  }

  function deleteNode(target: IntervalNode<K, V>): void {
    let removedRed = target.red
    let child: IntervalNode<K, V> | null
    let childParent: IntervalNode<K, V> | null

    if (!target.left) {
      child = target.right
      childParent = target.parent
      replaceChild(target.parent, target, target.right)
    } else if (!target.right) {
      child = target.left
      childParent = target.parent
      replaceChild(target.parent, target, target.left)
    } else {
      let successor = target.right

      while (successor.left) {
        successor = successor.left
      }

      removedRed = successor.red
      child = successor.right

      if (successor.parent === target) {
        childParent = successor
      } else {
        childParent = successor.parent
        replaceChild(successor.parent, successor, successor.right)
        successor.right = target.right
        successor.right.parent = successor
      }

      replaceChild(target.parent, target, successor)
      successor.left = target.left
      successor.left.parent = successor
      successor.red = target.red
    }

    target.left = null
    target.right = null
    target.parent = null
    // Every subtree whose entry set changed lies on the path from childParent to the root.
    refreshUpward(childParent)

    if (!removedRed) {
      fixAfterDelete(child, childParent)
    }
  }

  function fixAfterDelete(start: IntervalNode<K, V> | null, startParent: IntervalNode<K, V> | null): void {
    let node = start
    let parent = startParent

    while (node !== root && !isRed(node) && parent) {
      if (node === parent.left) {
        let sibling = parent.right!

        if (sibling.red) {
          sibling.red = false
          parent.red = true
          rotateLeft(parent)
          sibling = parent.right!
        }

        if (!isRed(sibling.left) && !isRed(sibling.right)) {
          sibling.red = true
          node = parent
          parent = node.parent
        } else {
          if (!isRed(sibling.right)) {
            sibling.left!.red = false
            sibling.red = true
            rotateRight(sibling)
            sibling = parent.right!
          }

          sibling.red = parent.red
          parent.red = false
          sibling.right!.red = false
          rotateLeft(parent)
          node = root
          parent = null
        }
      } else {
        let sibling = parent.left!

        if (sibling.red) {
          sibling.red = false
          parent.red = true
          rotateRight(parent)
          sibling = parent.left!
        }

        if (!isRed(sibling.left) && !isRed(sibling.right)) {
          sibling.red = true
          node = parent
          parent = node.parent
        } else {
          if (!isRed(sibling.left)) {
            sibling.right!.red = false
            sibling.red = true
            rotateLeft(sibling)
            sibling = parent.left!
          }

          sibling.red = parent.red
          parent.red = false
          sibling.left!.red = false
          rotateRight(parent)
          node = root
          parent = null
        }
      }
    }

    if (node) {
      node.red = false
    }
  }

  return {
    root: () => root,
    add,
    delete: deleteNode,
    clear() {
      root = null
    },
  }
}

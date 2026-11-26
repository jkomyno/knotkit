import type { Order } from 'knotkit/heap'
import { type IntervalNode, augmentedRedBlackTree } from './internal/augmented-red-black-tree'
import { assertInterval, assertUnmodified, createEntry } from './internal/validation'
import type { IntervalEntry, IntervalIndex, IntervalInput } from './interval-index'

/**
 * Create an interval index backed by a red-black tree keyed by `(start, id)`, each node augmented with the largest
 * `end` in its subtree, plus a map from id to node.
 *
 * `add` and `delete` take O(log n) time and `has` and `get` O(1). `atPoint` and `overlapping` reporting k entries
 * take O(min(n, (k + 1) log n)) time: a subtree is skipped when its largest end sorts before the query start, and the
 * walk stops at the first start past the query end. A full walk takes O(n). Space is O(n).
 *
 * @throws {IntervalIndexInvalidInputError} With `INVALID_INTERVAL` when an initial entry's start sorts after its end.
 * @see Cormen, Leiserson, Rivest, and Stein, Introduction to Algorithms, 3rd ed., section 14.3, "Interval trees".
 */
export function augmentedRedBlackIntervalIndex<K, V>(
  order: Order<K>,
  initialEntries?: Iterable<IntervalInput<K, V>>,
): IntervalIndex<K, V> {
  const tree = augmentedRedBlackTree<K, V>(order)
  const nodes = new Map<number, IntervalNode<K, V>>()

  let nextId = 0
  let revision = 0

  function add(start: K, end: K, value: V): number {
    const entry = createEntry(order, nextId, start, end, value)

    nextId++
    nodes.set(entry.id, tree.add(entry))
    revision++
    return entry.id
  }

  function deleteId(id: number): boolean {
    const node = nodes.get(id)

    if (!node) {
      return false
    }

    nodes.delete(id)
    tree.delete(node)
    revision++
    return true
  }

  // An in-order walk with an explicit stack. With bounds, a subtree whose maxEnd sorts before `start` is skipped,
  // and the walk ends at the first entry whose start sorts after `end`, since every later entry starts no earlier.
  function walk(bounds: readonly [start: K, end: K] | undefined): IterableIterator<IntervalEntry<K, V>> {
    const expected = revision
    const stack: IntervalNode<K, V>[] = []

    function descend(from: IntervalNode<K, V> | null): void {
      for (let node = from; node; node = node.left) {
        if (bounds && order(node.maxEnd, bounds[0]) < 0) {
          return
        }

        stack.push(node)
      }
    }

    descend(tree.root())

    function* steps(): IterableIterator<IntervalEntry<K, V>> {
      while (true) {
        assertUnmodified(expected, revision)
        const node = stack.pop()

        if (!node) {
          return
        }

        if (bounds && order(node.entry.start, bounds[1]) > 0) {
          stack.length = 0
          return
        }

        descend(node.right)

        if (!bounds || order(bounds[0], node.entry.end) <= 0) {
          yield node.entry
        }
      }
    }

    return steps()
  }

  function entries(): IterableIterator<IntervalEntry<K, V>> {
    return walk(undefined)
  }

  if (initialEntries) {
    for (const [start, end, value] of initialEntries) {
      add(start, end, value)
    }
  }

  return {
    kind: 'augmented-red-black-tree',
    get size() {
      return nodes.size
    },
    add,
    delete: deleteId,
    has: (id) => nodes.has(id),
    get: (id) => nodes.get(id)?.entry,
    atPoint: (point) => walk([point, point]),
    overlapping(start, end) {
      assertInterval(order, start, end)
      return walk([start, end])
    },
    entries,
    [Symbol.iterator]: entries,
    clear() {
      if (nodes.size === 0) {
        return
      }

      nodes.clear()
      tree.clear()
      revision++
    },
  }
}

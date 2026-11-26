import type { Order } from 'knotkit/heap'
import { type RandomSource, splitmix32 } from 'knotkit/prng'
import { entryIterator, resolvePosition } from './cursor'
import { OrderedMapInvalidInputError } from './errors'
import type { OrderedMap, OrderedMapBounds } from './ordered-map'

interface Tower<K, V> {
  next: (Node<K, V> | undefined)[]
  span: number[]
}

interface Node<K, V> extends Tower<K, V> {
  key: K
  value: V
  /** The level-zero predecessor, or undefined for the first node. */
  prev: Node<K, V> | undefined
}

/** Create an empty indexed skip list. The default generator is a fresh splitmix32(0).
 * Supply a stable total order and keep comparison keys unchanged while stored.
 * Neither the order nor the random source may mutate the map.
 * Searches, writes, rank and selection take expected O(log n) time under independent uniform draws; a bounded walk in
 * either direction adds O(k) for k results.
 * @see William Pugh, A Skip List Cookbook, section 3.4.
 */
export function indexedSkipListOrderedMap<K, V>(
  order: Order<K>,
  random: RandomSource = splitmix32(0),
): OrderedMap<K, V> {
  const head: Tower<K, V> = { next: [undefined], span: [0] }

  let tail: Node<K, V> | undefined
  let size = 0
  let revision = 0

  function locateWithRank(key: K, path?: Tower<K, V>[], ranks?: number[]) {
    let cursor = head
    let before = 0

    for (let level = head.next.length - 1; level >= 0; level--) {
      let next = cursor.next[level]

      while (next && order(next.key, key) < 0) {
        before += cursor.span[level]
        cursor = next
        next = cursor.next[level]
      }

      if (path) {
        path[level] = cursor
      }

      if (ranks) {
        ranks[level] = before
      }
    }

    const next = cursor.next[0]
    const match = next && order(next.key, key) === 0 ? next : undefined

    return { before, match }
  }

  function findNode(key: K, bound: 'exact' | 'ceiling' | 'floor'): Node<K, V> | undefined {
    let cursor = head

    for (let level = head.next.length - 1; level >= 0; level--) {
      let next = cursor.next[level]

      while (next) {
        const comparison = order(next.key, key)

        if (comparison === 0) {
          return next
        }

        if (comparison > 0) {
          break
        }

        cursor = next
        next = cursor.next[level]
      }
    }

    const successor = cursor.next[0]

    if (bound === 'floor') {
      return successor ? successor.prev : tail
    }

    return bound === 'ceiling' ? successor : undefined
  }

  function set(key: K, value: V): void {
    const path: Tower<K, V>[] = []
    const ranks: number[] = []
    const { before, match } = locateWithRank(key, path, ranks)

    if (match) {
      match.value = value
      revision++
      return
    }

    const draw = random()

    if (!Number.isFinite(draw) || draw < 0 || draw >= 1) {
      throw new OrderedMapInvalidInputError('INVALID_SOURCE_VALUE', 'random must return a number in [0, 1)')
    }

    const height = 1 + Math.clz32(draw * 0x1_0000_0000)

    while (head.next.length < height) {
      const level = head.next.length

      path[level] = head
      ranks[level] = 0
      head.next.push(undefined)
      head.span.push(size)
    }

    const node: Node<K, V> = {
      key,
      value,
      next: [],
      span: [],
      prev: path[0] === head ? undefined : (path[0] as Node<K, V>),
    }

    for (let level = 0; level < path.length; level++) {
      const predecessor = path[level]

      if (level < height) {
        const gap = before - ranks[level]

        node.next[level] = predecessor.next[level]
        node.span[level] = predecessor.span[level] - gap
        predecessor.next[level] = node
        predecessor.span[level] = gap + 1
      } else {
        predecessor.span[level]++
      }
    }

    const successor = node.next[0]

    if (successor) {
      successor.prev = node
    } else {
      tail = node
    }

    size++
    revision++
  }

  function deleteKey(key: K): boolean {
    const path: Tower<K, V>[] = []
    const { match } = locateWithRank(key, path)

    if (!match) {
      return false
    }

    for (let level = 0; level < path.length; level++) {
      const predecessor = path[level]

      if (predecessor.next[level] === match) {
        predecessor.span[level] += match.span[level] - 1
        predecessor.next[level] = match.next[level]
      } else {
        predecessor.span[level]--
      }
    }

    const successor = match.next[0]

    if (successor) {
      successor.prev = match.prev
    } else {
      tail = match.prev
    }

    while (head.next.length > 1 && !head.next.at(-1)) {
      head.next.pop()
      head.span.pop()
    }

    size--
    revision++
    return true
  }

  function at(position: number): readonly [K, V] {
    const index = resolvePosition(position, size)

    let cursor = head
    let before = 0

    for (let level = head.next.length - 1; level >= 0; level--) {
      let next = cursor.next[level]

      while (next && before + cursor.span[level] <= index) {
        before += cursor.span[level]
        cursor = next
        next = cursor.next[level]
      }
    }

    const node = cursor.next[0]!

    return [node.key, node.value]
  }

  const currentRevision = () => revision
  const entry = (node: Node<K, V> | undefined): readonly [K, V] | undefined => node && [node.key, node.value]

  function entries(...bounds: OrderedMapBounds<K>): IterableIterator<readonly [K, V]> {
    let next = bounds.length ? findNode(bounds[0], 'ceiling') : head.next[0]
    return entryIterator(currentRevision, () => {
      if (!next || (bounds.length === 2 && order(next.key, bounds[1]) >= 0)) {
        next = undefined
        return undefined
      }

      const current = next

      next = current.next[0]
      return [current.key, current.value]
    })
  }

  function entriesReverse(...bounds: OrderedMapBounds<K>): IterableIterator<readonly [K, V]> {
    let next: Node<K, V> | undefined = tail

    if (bounds.length === 2) {
      const after = findNode(bounds[1], 'ceiling')

      next = after ? after.prev : tail
    }

    return entryIterator(currentRevision, () => {
      if (!next || (bounds.length && order(next.key, bounds[0]) < 0)) {
        next = undefined
        return undefined
      }

      const current = next

      next = current.prev
      return [current.key, current.value]
    })
  }

  return {
    kind: 'indexed-skip-list',
    get size() {
      return size
    },
    set,
    get: (key) => findNode(key, 'exact')?.value,
    has: (key) => findNode(key, 'exact') !== undefined,
    delete: deleteKey,
    rank(key) {
      const { before, match } = locateWithRank(key)

      return before + Number(match !== undefined)
    },
    at,
    ceiling: (key) => entry(findNode(key, 'ceiling')),
    floor: (key) => entry(findNode(key, 'floor')),
    entries,
    entriesReverse,
    [Symbol.iterator]: entries,
  }
}

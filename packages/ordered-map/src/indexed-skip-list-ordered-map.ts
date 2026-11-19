import type { Order } from '@knotkit/heap'
import { type RandomSource, splitmix32 } from '@knotkit/prng'
import { OrderedMapInvalidInputError } from './errors'
import type { OrderedMap } from './ordered-map'

interface Tower<K, V> {
  next: (Node<K, V> | undefined)[]
  span: number[]
}

interface Node<K, V> extends Tower<K, V> {
  key: K
  value: V
}

/** Create an empty indexed skip list. The default generator is a fresh splitmix32(0).
 * Supply a stable total order and keep comparison keys unchanged while stored.
 * Neither the order nor the random source may mutate the map.
 * @see William Pugh, A Skip List Cookbook, section 3.4.
 */
export function indexedSkipListOrderedMap<K, V>(
  order: Order<K>,
  random: RandomSource = splitmix32(0),
): OrderedMap<K, V> {
  const head: Tower<K, V> = { next: [undefined], span: [0] }
  let size = 0
  let revision = 0

  function locate(key: K, path?: Tower<K, V>[], ranks?: number[]) {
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
    return { before, next, match }
  }

  function set(key: K, value: V): void {
    const path: Tower<K, V>[] = []
    const ranks: number[] = []
    const { before, match } = locate(key, path, ranks)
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
    const node: Node<K, V> = { key, value, next: [], span: [] }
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
    size++
    revision++
  }

  function deleteKey(key: K): boolean {
    const path: Tower<K, V>[] = []
    const { match } = locate(key, path)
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
    while (head.next.length > 1 && !head.next.at(-1)) {
      head.next.pop()
      head.span.pop()
    }
    size--
    revision++
    return true
  }

  function at(position: number): readonly [K, V] {
    const index = position < 0 ? size + position : position
    if (!Number.isInteger(position) || index < 0 || index >= size) {
      throw new OrderedMapInvalidInputError('INVALID_INDEX', 'position must address a stored entry')
    }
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

  function entries(...bounds: [] | [K, K]): IterableIterator<readonly [K, V]> {
    const expected = revision
    let next = bounds.length ? locate(bounds[0]).next : head.next[0]
    function* walk(): IterableIterator<readonly [K, V]> {
      while (true) {
        if (expected !== revision) {
          throw new OrderedMapInvalidInputError('MODIFIED_DURING_ITERATION', 'map changed during iteration')
        }
        if (!next || (bounds.length && order(next.key, bounds[1]) >= 0)) {
          return
        }
        yield [next.key, next.value]
        next = next.next[0]
      }
    }
    return walk()
  }

  return {
    kind: 'indexed-skip-list',
    get size() {
      return size
    },
    set,
    get: (key) => locate(key).match?.value,
    has: (key) => locate(key).match !== undefined,
    delete: deleteKey,
    rank(key) {
      const { before, match } = locate(key)
      return before + Number(match !== undefined)
    },
    at,
    entries,
    [Symbol.iterator]: entries,
  }
}

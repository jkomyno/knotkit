/*
 * Vendored bench-only reference: the OLD class-based indexed priority queue
 * from the pre-rebuild `@knotkit/heap` — the `createPQ` mixin factory that
 * extended a concrete heap class and overrode `swap`/`placeNode` to maintain
 * a value-to-index `Map`, with swap-based sift-down inherited from the base.
 * This is the KTD4 A/B baseline the closure kernel's hole-technique overlay
 * is measured against.
 *
 * Never exported from the package; lives only under `__tests__/bench/`.
 * The old `HeapCtor` (`abstract new`) mixin machinery is collapsed onto the
 * vendored `OldBinaryHeap` directly — same algorithms, same per-move Map
 * traffic, one less class hop.
 */

import { type OldOrder, OldBinaryHeap } from './old-binary-heap'

/** Internal entry stored in the old queue's node array. */
interface OldPQEntry<K, V> {
  readonly key: K
  readonly value: V
}

/**
 * The old mixin heap: base algorithms plus overlay-synced swap/placeNode,
 * with initial entries populated in the constructor exactly as the old
 * `createPQ` did (fill + duplicate check, then Floyd build).
 */
class OldPQHeap<K, V> extends OldBinaryHeap<OldPQEntry<K, V>> {
  constructor(
    keyOrder: OldOrder<K>,
    private readonly indexMap: Map<V, number>,
    entries?: Iterable<readonly [K, V]>,
  ) {
    super((a, b) => keyOrder(a.key, b.key))

    if (entries) {
      const arr = Array.isArray(entries) ? entries : [...entries]
      const n = arr.length
      this.nodes.length = n
      for (let idx = 0; idx < n; idx++) {
        const [key, value] = arr[idx]
        if (this.indexMap.has(value)) {
          throw new Error('Duplicate value in initial items')
        }
        this.nodes[idx] = { key, value }
        this.indexMap.set(value, idx)
      }
      if (n > 1) this.buildHeap()
    }
  }

  protected override swap(i: number, j: number): void {
    const a = this.nodes[i]
    const b = this.nodes[j]
    this.nodes[i] = b
    this.nodes[j] = a
    this.indexMap.set(a.value, j)
    this.indexMap.set(b.value, i)
  }

  protected override placeNode(i: number, entry: OldPQEntry<K, V>): void {
    this.nodes[i] = entry
    this.indexMap.set(entry.value, i)
  }

  updateEntry(index: number, entry: OldPQEntry<K, V>): void {
    this.placeNode(index, entry)
    if (index > 0 && this.shouldSwap(this.nodes[this.parent(index)], entry)) {
      this.heapifyUp(index)
    } else {
      this.heapifyDown(index)
    }
  }

  entryAt(index: number): OldPQEntry<K, V> {
    return this.nodes[index]
  }
}

/**
 * The old priority queue facade: a `Map<V, number>` overlay maintained
 * through overridden `swap` (two `Map.set` per swap) and `placeNode` (one
 * per write), driving the swap-based heap algorithms of the base class.
 */
export class OldPriorityQueue<K, V> {
  private readonly indexMap = new Map<V, number>()
  private readonly heap: OldPQHeap<K, V>

  constructor(keyOrder: OldOrder<K>, entries?: Iterable<readonly [K, V]>) {
    this.heap = new OldPQHeap(keyOrder, this.indexMap, entries)
  }

  get size(): number {
    return this.heap.size
  }

  isEmpty(): boolean {
    return this.heap.isEmpty()
  }

  peek(): V {
    if (this.heap.isEmpty()) {
      throw new Error('PriorityQueue is empty')
    }
    return this.heap.peek().value
  }

  peekEntry(): readonly [K, V] {
    if (this.heap.isEmpty()) {
      throw new Error('PriorityQueue is empty')
    }
    const { key, value } = this.heap.peek()
    return [key, value]
  }

  pop(): V {
    if (this.heap.isEmpty()) {
      throw new Error('PriorityQueue is empty')
    }
    const root = this.heap.pop()
    this.indexMap.delete(root.value)
    return root.value
  }

  push(key: K, value: V): void {
    if (this.indexMap.has(value)) {
      throw new Error('Value already exists in PriorityQueue')
    }
    this.indexMap.set(value, this.heap.size)
    this.heap.push({ key, value })
  }

  updateKey(key: K, value: V): void {
    const index = this.indexMap.get(value)
    if (index === undefined) {
      throw new Error('Value not found in PriorityQueue')
    }
    this.heap.updateEntry(index, { key, value })
  }

  keyOf(value: V): K {
    const index = this.indexMap.get(value)
    if (index === undefined) {
      throw new Error('Value not found in PriorityQueue')
    }
    return this.heap.entryAt(index).key
  }

  has(value: V): boolean {
    return this.indexMap.has(value)
  }
}

/** Create the old min binary priority queue. */
export function oldMinPriorityQueue<K, V>(
  keyOrder: OldOrder<K>,
  entries?: Iterable<readonly [K, V]>,
): OldPriorityQueue<K, V> {
  return new OldPriorityQueue(keyOrder, entries)
}

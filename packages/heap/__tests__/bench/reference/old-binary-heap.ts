/*
 * Vendored bench-only reference: the OLD class-based `BinaryHeap` from the
 * pre-rebuild `@knotkit/heap` (abstract `Heap` base + `BinaryHeap`
 * subclass), kept verbatim in algorithmic shape — including its swap-based
 * sift-down, which is exactly what the closure kernels' hole technique is
 * measured against in the KTD4 A/B gate.
 *
 * Never exported from the package; lives only under `__tests__/bench/`.
 * Imports are adapted: the old `@knotkit/core` Order type and `reverse`
 * helper are inlined below.
 */

/** Minimal stand-in for the old `@knotkit/core` `Order` and `reverse`. */
export type OldOrder<A> = (self: A, that: A) => -1 | 0 | 1

const reverse =
  <A>(order: OldOrder<A>): OldOrder<A> =>
  (self, that) =>
    self === that ? 0 : order(that, self)

/** Abstract heap base class, ported from the old `heap.ts` (swap-based sift-down). */
export abstract class OldHeap<A> {
  protected nodes: A[]

  /** Fires when the parent must swap with the child (parent > child for a min-heap). */
  protected readonly shouldSwap: (parent: A, child: A) => boolean

  constructor(order: OldOrder<A>, items?: Iterable<A>) {
    this.shouldSwap = (a, b) => order(a, b) === 1
    this.nodes = items ? [...items] : []
  }

  get size(): number {
    return this.nodes.length
  }

  isEmpty(): boolean {
    return this.nodes.length === 0
  }

  peek(): A {
    if (this.nodes.length === 0) {
      throw new Error('Heap is empty')
    }
    return this.nodes[0]
  }

  pop(): A {
    if (this.nodes.length === 0) {
      throw new Error('Heap is empty')
    }

    const root = this.nodes[0]
    const last = this.nodes.pop() as A
    if (this.nodes.length > 0) {
      this.placeNode(0, last)
      this.heapifyDown(0)
    }

    return root
  }

  push(value: A): void {
    this.nodes.push(value)
    this.heapifyUp(this.nodes.length - 1)
  }

  protected abstract parent(i: number): number

  protected abstract heapifyDown(index: number): void

  protected abstract buildHeap(): void

  protected swap(i: number, j: number): void {
    const tmp = this.nodes[i]
    this.nodes[i] = this.nodes[j]
    this.nodes[j] = tmp
  }

  protected placeNode(index: number, value: A): void {
    this.nodes[index] = value
  }

  protected heapifyUp(index: number): void {
    let i = index
    const value = this.nodes[i]
    while (i > 0) {
      const p = this.parent(i)
      if (!this.shouldSwap(this.nodes[p], value)) break
      this.placeNode(i, this.nodes[p])
      i = p
    }
    this.placeNode(i, value)
  }
}

/** The old binary heap: swap-based iterative sift-down and Floyd build. */
export class OldBinaryHeap<A> extends OldHeap<A> {
  constructor(order: OldOrder<A>, items?: Iterable<A>) {
    super(order, items)
    if (this.nodes.length > 1) this.buildHeap()
  }

  protected parent(i: number): number {
    return (i - 1) >> 1
  }

  private left(i: number): number {
    return (i << 1) + 1
  }

  private right(i: number): number {
    return (i << 1) + 2
  }

  protected heapifyDown(index: number): void {
    const len = this.nodes.length
    let i = index

    while (i < len >> 1) {
      const l = this.left(i)
      const r = this.right(i)
      let best = i

      if (l < len && this.shouldSwap(this.nodes[best], this.nodes[l])) {
        best = l
      }
      if (r < len && this.shouldSwap(this.nodes[best], this.nodes[r])) {
        best = r
      }

      if (best === i) return
      this.swap(i, best)
      i = best
    }
  }

  protected buildHeap(): void {
    for (let i = (this.nodes.length >> 1) - 1; i >= 0; i--) {
      this.heapifyDown(i)
    }
  }
}

/** Create the old min binary heap. */
export function oldMinBinaryHeap<A>(order: OldOrder<A>, items?: Iterable<A>): OldBinaryHeap<A> {
  return new OldBinaryHeap(order, items)
}

/** Create the old max binary heap (reverse-wrapped order, as the old package did). */
export function oldMaxBinaryHeap<A>(order: OldOrder<A>, items?: Iterable<A>): OldBinaryHeap<A> {
  return new OldBinaryHeap(reverse(order), items)
}

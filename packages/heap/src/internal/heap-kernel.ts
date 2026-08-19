/*
 * Specialized sift kernels, one concrete implementation per layout shape.
 *
 * These were originally written once, generically, over a driver object
 * (nodes, shouldSwap, parentOf/childAt, place). Internal A/B benchmarks
 * against a class-based reference measured that design 3–4× slower on
 * plain heaps and 1.5–2× slower on priority-queue update sweeps: each
 * factory minted fresh per-instance closures for the index arithmetic and
 * the place writer, so the shared kernel's call sites went megamorphic
 * across heap instances, while the class's prototype methods stayed
 * monomorphic and inlined. The kernels are therefore specialized per shape
 * — binary and k-ary, plain and indexed — with the tree-shape arithmetic
 * written lexically and the priority queue's overlay updates inlined. The
 * same reasoning holds against the `heap-js` npm package used as this
 * package's current bench reference (see `packages/heap/README.md`):
 * `heap-js`'s prototype methods stay monomorphic the same way, so
 * specializing the kernels keeps this package on equal footing rather than
 * conceding megamorphic dispatch by comparison. The per-instance
 * `shouldSwap` closure is kept deliberately: the `heap-js` reference pays
 * the same per-instance comparator cost, so it is equal footing, and it is
 * what carries the caller's order.
 *
 * All kernels use the **hole technique**: the value being settled is held
 * aside, each level performs one write moving an element into the vacated
 * slot (plus, for indexed layouts, one `Map.set` for the moved entry), and
 * a single final write settles the held value. Swap-based movement costs
 * three writes per level — twice the overlay traffic for indexed layouts.
 *
 * Index arithmetic: binary kernels use `(i - 1) >>> 1` and `2 * i + 1`.
 * JavaScript array indices are bounded by 2^32 - 1 by construction, so the
 * unsigned shift cannot wrap for any array that can exist — a float-safety
 * guarantee by bound rather than by `Math.floor`. The k-ary
 * kernels keep `Math.floor((i - 1) / k)` and `k * i + j + 1`, which stay
 * exact for every index a real array can hold.
 */

/**
 * One keyed occupant of a priority queue's entry array, structural so the
 * internal kernels can consume it without importing the public module that
 * owns the full entry interface. The kernels only read `key` and `value`;
 * the public shape is assignable to this one.
 */
export interface IndexedEntry<K, V> {
  readonly key: K
  readonly value: V
}

/**
 * Whether `k` is usable as an arity: a safe integer of at least 2. Shared by
 * the k-ary factories (INVALID_ARITY at factory time) and the serialization
 * validators (INVALID_ARITY at parse time) so the two never drift.
 */
export function isSafeArity(k: number): boolean {
  return Number.isSafeInteger(k) && k >= 2
}

/**
 * Throw `INVALID_ARITY` for an unusable arity, naming the rejected value.
 * Callers pass their own error constructor so the kernel stays free of the
 * error-module dependency.
 */
export function assertArity(k: number, invalidArity: new (code: 'INVALID_ARITY', message: string) => Error): void {
  if (!isSafeArity(k)) {
    throw new invalidArity('INVALID_ARITY', `Arity must be a safe integer >= 2, got ${String(k)}`)
  }
}

/**
 * Fires when `parent` must move below `child` for the invariant to hold.
 * Min layouts derive it as `order(parent, child) === 1`, max layouts as
 * `order(parent, child) === -1` — direction-specific predicates, never a
 * `reverseOrder` wrapper, so no hot-path comparison pays a wrapper call.
 */
export type ShouldSwap<A> = (parent: A, child: A) => boolean

/** Sift the node at `index` up in a binary layout. O(log n) comparisons. */
export function siftUpBinary<A>(nodes: A[], shouldSwap: ShouldSwap<A>, index: number): void {
  let current = index
  const value = nodes[current]

  while (current > 0) {
    const parent = (current - 1) >>> 1

    if (!shouldSwap(nodes[parent], value)) {
      break
    }

    nodes[current] = nodes[parent]
    current = parent
  }

  nodes[current] = value
}

/** Sift the node at `index` down in a binary layout. O(log n) comparisons. */
export function siftDownBinary<A>(nodes: A[], shouldSwap: ShouldSwap<A>, index: number): void {
  const length = nodes.length
  let current = index
  const value = nodes[current]

  for (;;) {
    const left = 2 * current + 1

    if (left >= length) {
      break
    }

    let best = left
    const right = left + 1

    if (right < length && shouldSwap(nodes[best], nodes[right])) {
      best = right
    }

    if (!shouldSwap(value, nodes[best])) {
      break
    }

    nodes[current] = nodes[best]
    current = best
  }

  nodes[current] = value
}

/**
 * Rearrange `nodes` into a binary heap with Floyd's bottom-up method: sift
 * down every non-leaf from the last to the root. O(n) comparisons.
 */
export function buildBinaryHeap<A>(nodes: A[], shouldSwap: ShouldSwap<A>): void {
  for (let index = (nodes.length >>> 1) - 1; index >= 0; index -= 1) {
    siftDownBinary(nodes, shouldSwap, index)
  }
}

/**
 * `order`-direct siblings of {@link siftUpBinary} / {@link siftDownBinary} /
 * {@link buildBinaryHeap} that compare with `order(a, b) === direction`
 * inlined in the loop body instead of calling a {@link ShouldSwap} wrapper
 * closure. Every comparison through the wrapper pays two JS function calls
 * (kernel -> `shouldSwap` -> `order`); inlining collapses that to one and
 * also removes the per-heap `shouldSwap` closure allocation. Measured ~15%
 * faster on construct-and-drain workloads. `BinaryHeap`-only for now: the
 * k-ary and indexed kernels below still take a `ShouldSwap`, since
 * `k-heap.ts` and `priority-queue.ts` haven't been migrated to this pattern.
 */
export type Direction = 1 | -1

/** `order`-direct sift-up: `Direction`-inlined sibling of {@link siftUpBinary}. */
export function siftUpBinaryDirect<A>(
  nodes: A[],
  order: (self: A, that: A) => -1 | 0 | 1,
  direction: Direction,
  index: number,
): void {
  let current = index
  const value = nodes[current]

  while (current > 0) {
    const parent = (current - 1) >>> 1

    if (order(nodes[parent], value) !== direction) {
      break
    }

    nodes[current] = nodes[parent]
    current = parent
  }

  nodes[current] = value
}

/** `order`-direct sift-down: `Direction`-inlined sibling of {@link siftDownBinary}. */
export function siftDownBinaryDirect<A>(
  nodes: A[],
  order: (self: A, that: A) => -1 | 0 | 1,
  direction: Direction,
  index: number,
): void {
  const length = nodes.length
  let current = index
  const value = nodes[current]

  for (;;) {
    const left = 2 * current + 1

    if (left >= length) {
      break
    }

    let best = left
    const right = left + 1

    if (right < length && order(nodes[best], nodes[right]) === direction) {
      best = right
    }

    if (order(value, nodes[best]) !== direction) {
      break
    }

    nodes[current] = nodes[best]
    current = best
  }

  nodes[current] = value
}

/** `order`-direct Floyd build: `Direction`-inlined sibling of {@link buildBinaryHeap}. */
export function buildBinaryHeapDirect<A>(
  nodes: A[],
  order: (self: A, that: A) => -1 | 0 | 1,
  direction: Direction,
): void {
  for (let index = (nodes.length >>> 1) - 1; index >= 0; index -= 1) {
    siftDownBinaryDirect(nodes, order, direction, index)
  }
}

/** Sift the node at `index` up in a k-ary layout. O(log_k n) comparisons. */
export function siftUpK<A>(nodes: A[], shouldSwap: ShouldSwap<A>, k: number, index: number): void {
  let current = index
  const value = nodes[current]

  while (current > 0) {
    const parent = Math.floor((current - 1) / k)

    if (!shouldSwap(nodes[parent], value)) {
      break
    }

    nodes[current] = nodes[parent]
    current = parent
  }

  nodes[current] = value
}

/** Sift the node at `index` down in a k-ary layout. O(k log_k n) comparisons. */
export function siftDownK<A>(nodes: A[], shouldSwap: ShouldSwap<A>, k: number, index: number): void {
  const length = nodes.length
  let current = index
  const value = nodes[current]

  for (;;) {
    const first = k * current + 1

    if (first >= length) {
      break
    }

    const limit = Math.min(first + k, length)
    let best = first

    for (let child = first + 1; child < limit; child += 1) {
      if (shouldSwap(nodes[best], nodes[child])) {
        best = child
      }
    }

    if (!shouldSwap(value, nodes[best])) {
      break
    }

    nodes[current] = nodes[best]
    current = best
  }

  nodes[current] = value
}

/**
 * Rearrange `nodes` into a k-ary heap with Floyd's bottom-up method. O(n)
 * comparisons. The first non-leaf is `Math.floor((n - 2) / k)`: the parent
 * of the last node.
 */
export function buildKHeap<A>(nodes: A[], shouldSwap: ShouldSwap<A>, k: number): void {
  for (let index = Math.floor((nodes.length - 2) / k); index >= 0; index -= 1) {
    siftDownK(nodes, shouldSwap, k, index)
  }
}

/**
 * Write `entry` at `index` and refresh its overlay mapping. Inlined into
 * the indexed kernels below rather than passed as a closure, so an indexed
 * sift level costs exactly one array write plus one `Map.set` — no indirect
 * call (the same economy `heap-js`'s inlined prototype method achieves).
 */
function placeIndexed<K, V>(
  nodes: IndexedEntry<K, V>[],
  valueToIndex: Map<V, number>,
  index: number,
  entry: IndexedEntry<K, V>,
): void {
  nodes[index] = entry
  valueToIndex.set(entry.value, index)
}

/** Indexed sift-up over a binary priority-queue layout. */
export function siftUpIndexedBinary<K, V>(
  nodes: IndexedEntry<K, V>[],
  shouldSwap: ShouldSwap<IndexedEntry<K, V>>,
  valueToIndex: Map<V, number>,
  index: number,
): void {
  let current = index
  const entry = nodes[current]

  while (current > 0) {
    const parent = (current - 1) >>> 1

    if (!shouldSwap(nodes[parent], entry)) {
      break
    }

    placeIndexed(nodes, valueToIndex, current, nodes[parent])
    current = parent
  }

  placeIndexed(nodes, valueToIndex, current, entry)
}

/** Indexed sift-down over a binary priority-queue layout. */
export function siftDownIndexedBinary<K, V>(
  nodes: IndexedEntry<K, V>[],
  shouldSwap: ShouldSwap<IndexedEntry<K, V>>,
  valueToIndex: Map<V, number>,
  index: number,
): void {
  const length = nodes.length
  let current = index
  const entry = nodes[current]

  for (;;) {
    const left = 2 * current + 1

    if (left >= length) {
      break
    }

    let best = left
    const right = left + 1

    if (right < length && shouldSwap(nodes[best], nodes[right])) {
      best = right
    }

    if (!shouldSwap(entry, nodes[best])) {
      break
    }

    placeIndexed(nodes, valueToIndex, current, nodes[best])
    current = best
  }

  placeIndexed(nodes, valueToIndex, current, entry)
}

/** Indexed sift-up over a k-ary priority-queue layout. */
export function siftUpIndexedK<K, V>(
  nodes: IndexedEntry<K, V>[],
  shouldSwap: ShouldSwap<IndexedEntry<K, V>>,
  valueToIndex: Map<V, number>,
  k: number,
  index: number,
): void {
  let current = index
  const entry = nodes[current]

  while (current > 0) {
    const parent = Math.floor((current - 1) / k)

    if (!shouldSwap(nodes[parent], entry)) {
      break
    }

    placeIndexed(nodes, valueToIndex, current, nodes[parent])
    current = parent
  }

  placeIndexed(nodes, valueToIndex, current, entry)
}

/** Indexed sift-down over a k-ary priority-queue layout. */
export function siftDownIndexedK<K, V>(
  nodes: IndexedEntry<K, V>[],
  shouldSwap: ShouldSwap<IndexedEntry<K, V>>,
  valueToIndex: Map<V, number>,
  k: number,
  index: number,
): void {
  const length = nodes.length
  let current = index
  const entry = nodes[current]

  for (;;) {
    const first = k * current + 1

    if (first >= length) {
      break
    }

    const limit = Math.min(first + k, length)
    let best = first

    for (let child = first + 1; child < limit; child += 1) {
      if (shouldSwap(nodes[best], nodes[child])) {
        best = child
      }
    }

    if (!shouldSwap(entry, nodes[best])) {
      break
    }

    placeIndexed(nodes, valueToIndex, current, nodes[best])
    current = best
  }

  placeIndexed(nodes, valueToIndex, current, entry)
}

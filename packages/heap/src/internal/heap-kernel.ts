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
 * conceding megamorphic dispatch by comparison.
 *
 * Every kernel compares by calling `order`/`keyOrder` directly and checking
 * the result against a fixed `Direction`, inlined in the loop body — never
 * through a `shouldSwap`-style wrapper closure that itself calls `order`.
 * An earlier version routed every comparison through such a wrapper (kept
 * deliberately, on the theory that `heap-js`'s reference pays an equal
 * per-instance comparator cost); measuring against `heap-js` showed the
 * wrapper's extra JS call was a real, non-negligible cost on top of that —
 * roughly 10-15% of a construct-and-drain workload's wall-clock — so it was
 * inlined away.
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
 * Whether the parent must move below the child for the invariant to hold:
 * min layouts fire when `order(parent, child) > 0`, max layouts when it's
 * `< 0`. Every kernel below takes this as a fixed `Direction` plus the raw
 * `order`/`keyOrder` function, comparing inline rather than through a
 * wrapper predicate — see the module header for why.
 */
export type Direction = 1 | -1

/** Sift the node at `index` up in a binary layout. O(log n) comparisons. */
export function siftUpBinary<A>(
  nodes: A[],
  order: (self: A, that: A) => number,
  direction: Direction,
  index: number,
): void {
  let current = index
  const value = nodes[current]

  while (current > 0) {
    const parent = (current - 1) >>> 1

    if (order(nodes[parent], value) * direction <= 0) {
      break
    }

    nodes[current] = nodes[parent]
    current = parent
  }

  nodes[current] = value
}

/** Sift the node at `index` down in a binary layout. O(log n) comparisons. */
export function siftDownBinary<A>(
  nodes: A[],
  order: (self: A, that: A) => number,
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

    if (right < length && order(nodes[best], nodes[right]) * direction > 0) {
      best = right
    }

    if (order(value, nodes[best]) * direction <= 0) {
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
export function buildBinaryHeap<A>(nodes: A[], order: (self: A, that: A) => number, direction: Direction): void {
  for (let index = (nodes.length >>> 1) - 1; index >= 0; index -= 1) {
    siftDownBinary(nodes, order, direction, index)
  }
}

/**
 * Settle a replacement root by descending to a leaf, then inserting upward.
 * The last leaf used by pop normally belongs near the bottom, so this avoids
 * comparing it at every descending level. Construction keeps its early-exit sift.
 */
export function settleBinaryRoot<A>(nodes: A[], order: (self: A, that: A) => number, direction: Direction): void {
  const length = nodes.length
  const value = nodes[0]

  let current = 0
  let left = 1

  // Move the hole downward, leaving an ordered path of promoted children.
  while (left < length) {
    const right = left + 1
    const best = right < length && order(nodes[left], nodes[right]) * direction > 0 ? right : left

    nodes[current] = nodes[best]
    current = best
    left = 2 * current + 1
  }

  // Insert the saved root along that path, stopping at its ordered parent.
  while (current > 0) {
    const parent = (current - 1) >>> 1

    if (order(nodes[parent], value) * direction <= 0) {
      break
    }

    nodes[current] = nodes[parent]
    current = parent
  }

  nodes[current] = value
}

/** K-ary replacement-root insertion; see settleBinaryRoot for the workload distinction. */
export function settleKRoot<A>(nodes: A[], order: (self: A, that: A) => number, direction: Direction, k: number): void {
  const length = nodes.length
  const value = nodes[0]

  let current = 0
  let first = 1

  while (first < length) {
    const limit = Math.min(first + k, length)

    let best = first

    for (let child = first + 1; child < limit; child += 1) {
      if (order(nodes[best], nodes[child]) * direction > 0) {
        best = child
      }
    }

    nodes[current] = nodes[best]
    current = best
    first = k * current + 1
  }

  while (current > 0) {
    const parent = Math.floor((current - 1) / k)

    if (order(nodes[parent], value) * direction <= 0) {
      break
    }

    nodes[current] = nodes[parent]
    current = parent
  }

  nodes[current] = value
}

/** Sift the node at `index` up in a k-ary layout. O(log_k n) comparisons. */
export function siftUpK<A>(
  nodes: A[],
  order: (self: A, that: A) => number,
  direction: Direction,
  k: number,
  index: number,
): void {
  let current = index
  const value = nodes[current]

  while (current > 0) {
    const parent = Math.floor((current - 1) / k)

    if (order(nodes[parent], value) * direction <= 0) {
      break
    }

    nodes[current] = nodes[parent]
    current = parent
  }

  nodes[current] = value
}

/** Sift the node at `index` down in a k-ary layout. O(k log_k n) comparisons. */
export function siftDownK<A>(
  nodes: A[],
  order: (self: A, that: A) => number,
  direction: Direction,
  k: number,
  index: number,
): void {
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
      if (order(nodes[best], nodes[child]) * direction > 0) {
        best = child
      }
    }

    if (order(value, nodes[best]) * direction <= 0) {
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
export function buildKHeap<A>(nodes: A[], order: (self: A, that: A) => number, direction: Direction, k: number): void {
  for (let index = Math.floor((nodes.length - 2) / k); index >= 0; index -= 1) {
    siftDownK(nodes, order, direction, k, index)
  }
}

/**
 * Write `entry` at `index` and refresh its overlay mapping when indexed mode
 * is active. Inlined into the indexed kernels below rather than passed as a
 * closure, so the non-indexed path pays only the array write.
 */
function placeIndexed<K, V>(
  nodes: IndexedEntry<K, V>[],
  valueToIndex: Map<V, number> | undefined,
  index: number,
  entry: IndexedEntry<K, V>,
): void {
  nodes[index] = entry
  valueToIndex?.set(entry.value, index)
}

/**
 * Sift-down over an `IndexedEntry` array by key, no overlay writes — used
 * only by {@link buildBinaryHeapEntries} during map-light Floyd
 * construction, before the value-to-index overlay exists.
 */
function siftDownEntries<K, V>(
  nodes: IndexedEntry<K, V>[],
  keyOrder: (self: K, that: K) => number,
  direction: Direction,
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

    if (right < length && keyOrder(nodes[best].key, nodes[right].key) * direction > 0) {
      best = right
    }

    if (keyOrder(entry.key, nodes[best].key) * direction <= 0) {
      break
    }

    nodes[current] = nodes[best]
    current = best
  }

  nodes[current] = entry
}

/** Floyd build over a binary `IndexedEntry` array, comparing by `.key`. See {@link siftDownEntries}. */
export function buildBinaryHeapEntries<K, V>(
  nodes: IndexedEntry<K, V>[],
  keyOrder: (self: K, that: K) => number,
  direction: Direction,
): void {
  for (let index = (nodes.length >>> 1) - 1; index >= 0; index -= 1) {
    siftDownEntries(nodes, keyOrder, direction, index)
  }
}

/** Sift-down over a k-ary `IndexedEntry` array by key. See {@link siftDownEntries}. */
function siftDownKEntries<K, V>(
  nodes: IndexedEntry<K, V>[],
  keyOrder: (self: K, that: K) => number,
  direction: Direction,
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
      if (keyOrder(nodes[best].key, nodes[child].key) * direction > 0) {
        best = child
      }
    }

    if (keyOrder(entry.key, nodes[best].key) * direction <= 0) {
      break
    }

    nodes[current] = nodes[best]
    current = best
  }

  nodes[current] = entry
}

/** Floyd build over a k-ary `IndexedEntry` array, comparing by `.key`. See {@link siftDownEntries}. */
export function buildKHeapEntries<K, V>(
  nodes: IndexedEntry<K, V>[],
  keyOrder: (self: K, that: K) => number,
  direction: Direction,
  k: number,
): void {
  for (let index = Math.floor((nodes.length - 2) / k); index >= 0; index -= 1) {
    siftDownKEntries(nodes, keyOrder, direction, k, index)
  }
}

/** Indexed sift-up over a binary priority-queue layout, comparing by `.key`. */
export function siftUpIndexedBinary<K, V>(
  nodes: IndexedEntry<K, V>[],
  keyOrder: (self: K, that: K) => number,
  direction: Direction,
  valueToIndex: Map<V, number> | undefined,
  index: number,
): void {
  let current = index
  const entry = nodes[current]

  while (current > 0) {
    const parent = (current - 1) >>> 1

    if (keyOrder(nodes[parent].key, entry.key) * direction <= 0) {
      break
    }

    placeIndexed(nodes, valueToIndex, current, nodes[parent])
    current = parent
  }

  placeIndexed(nodes, valueToIndex, current, entry)
}

/** Indexed sift-down over a binary priority-queue layout, comparing by `.key`. */
export function siftDownIndexedBinary<K, V>(
  nodes: IndexedEntry<K, V>[],
  keyOrder: (self: K, that: K) => number,
  direction: Direction,
  valueToIndex: Map<V, number> | undefined,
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

    if (right < length && keyOrder(nodes[best].key, nodes[right].key) * direction > 0) {
      best = right
    }

    if (keyOrder(entry.key, nodes[best].key) * direction <= 0) {
      break
    }

    placeIndexed(nodes, valueToIndex, current, nodes[best])
    current = best
  }

  placeIndexed(nodes, valueToIndex, current, entry)
}

/** Indexed sift-up over a k-ary priority-queue layout, comparing by `.key`. */
export function siftUpIndexedK<K, V>(
  nodes: IndexedEntry<K, V>[],
  keyOrder: (self: K, that: K) => number,
  direction: Direction,
  valueToIndex: Map<V, number> | undefined,
  k: number,
  index: number,
): void {
  let current = index
  const entry = nodes[current]

  while (current > 0) {
    const parent = Math.floor((current - 1) / k)

    if (keyOrder(nodes[parent].key, entry.key) * direction <= 0) {
      break
    }

    placeIndexed(nodes, valueToIndex, current, nodes[parent])
    current = parent
  }

  placeIndexed(nodes, valueToIndex, current, entry)
}

/** Indexed sift-down over a k-ary priority-queue layout, comparing by `.key`. */
export function siftDownIndexedK<K, V>(
  nodes: IndexedEntry<K, V>[],
  keyOrder: (self: K, that: K) => number,
  direction: Direction,
  valueToIndex: Map<V, number> | undefined,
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
      if (keyOrder(nodes[best].key, nodes[child].key) * direction > 0) {
        best = child
      }
    }

    if (keyOrder(entry.key, nodes[best].key) * direction <= 0) {
      break
    }

    placeIndexed(nodes, valueToIndex, current, nodes[best])
    current = best
  }

  placeIndexed(nodes, valueToIndex, current, entry)
}

/*
 * Shared sift kernels, driven by a per-structure driver object.
 *
 * Every heap layout in this package — binary, k-ary, plain, and the indexed
 * priority-queue overlay — stores its nodes in one flat array and moves
 * elements with the same three primitives: sift a node up, sift a node down,
 * and Floyd-heapify a whole array. What varies is the tree-shape arithmetic
 * (which index is whose parent or child) and what a write must keep in sync
 * (a plain heap writes the array; a priority queue also updates a
 * value-to-index map). Those two degrees of freedom are exactly what the
 * {@link HeapDriver} carries, so the algorithms below are written once and
 * parameterized rather than copied per variant.
 *
 * Both sift directions use the **hole technique**: the value being settled is
 * held aside, and every level performs one write that moves an element into
 * the vacated slot, with a single final write placing the held value. Swap-
 * based movement costs three writes per level (and, for indexed structures,
 * two index-map updates); the hole costs one write per level plus the final
 * place.
 */

/**
 * The varying parts of a heap layout, consumed by {@link siftUp},
 * {@link siftDown}, and {@link buildHeap}.
 *
 * `nodes` is owned by the calling structure; the kernels read and rearrange
 * it in place. `place` writes a value at an index — for a plain heap a bare
 * array write, for an indexed structure additionally whatever bookkeeping
 * must observe the write. `parentOf`/`childAt` encode the tree shape.
 */
export interface HeapDriver<A> {
  /** The node array, in internal heap order. Mutated in place by the kernels. */
  readonly nodes: A[]
  /**
   * Return `true` when `parent` must move below `child` for the invariant to
   * hold. Min layouts derive it as `order(parent, child) === 1`, max layouts
   * as `order(parent, child) === -1` — direction-specific predicates, not
   * `reverseOrder` wrappers, so no hot-path comparison pays a wrapper call.
   */
  readonly shouldSwap: (parent: A, child: A) => boolean
  /** Number of children per node. Used only as a loop bound. */
  readonly arity: number
  /**
   * Parent index of `nodes[index]`. Only meaningful for `index >= 1`; callers
   * guard the root before asking, because `Math.floor` of the root's would-be
   * parent is not a useful index.
   */
  readonly parentOf: (index: number) => number
  /** Index of the `child`-th (0-based) child of `nodes[index]`. */
  readonly childAt: (index: number, child: number) => number
  /** Write `value` at `index`, maintaining any auxiliary structures. */
  readonly place: (index: number, value: A) => void
}

/**
 * Sift the node at `index` up until its parent no longer needs to move below
 * it. O(log n) comparisons.
 *
 * Hole technique: the value is read once, each level that swaps moves the
 * parent down with a single {@link HeapDriver.place} write, and one final
 * write settles the value. A value already at or below its parent costs one
 * comparison and one redundant-but-harmless final place.
 */
export function siftUp<A>(driver: HeapDriver<A>, index: number): void {
  const { nodes, shouldSwap, parentOf, place } = driver
  let current = index
  const value = nodes[current]

  // `current > 0` is the root guard: `parentOf(0)` computes `Math.floor(-0.5)`,
  // which is `-1`, an index no caller wants.
  while (current > 0) {
    const parent = parentOf(current)

    if (!shouldSwap(nodes[parent], value)) {
      break
    }

    place(current, nodes[parent])
    current = parent
  }

  place(current, value)
}

/**
 * Sift the node at `index` down until both of its children no longer need to
 * move above it. O(arity · log_arity n) comparisons.
 *
 * Hole technique, mirrored: the value is read once, each level promotes the
 * winning child into the vacated slot with a single
 * {@link HeapDriver.place} write, and one final write settles the value.
 * The winning child is the one that would itself have to move below every
 * other child under `shouldSwap` — the minimum for a min layout, the maximum
 * for a max layout — so the hole descends along the same path a chain of
 * swaps would take, at a third of the writes.
 */
export function siftDown<A>(driver: HeapDriver<A>, index: number): void {
  const { nodes, shouldSwap, arity, childAt, place } = driver
  const length = nodes.length
  let current = index
  const value = nodes[current]
  let first = childAt(current, 0)

  while (first < length) {
    // The winning child is found among the children that exist; the rest of
    // the arity window is past the end of the array.
    const limit = Math.min(first + arity, length)
    let best = first

    for (let child = first + 1; child < limit; child += 1) {
      if (shouldSwap(nodes[best], nodes[child])) {
        best = child
      }
    }

    if (!shouldSwap(value, nodes[best])) {
      break
    }

    place(current, nodes[best])
    current = best
    first = childAt(current, 0)
  }

  place(current, value)
}

/**
 * Rearrange `driver.nodes` into a valid heap with Floyd's bottom-up method:
 * sift down every non-leaf from the last to the root. O(n) total
 * comparisons — the shallow subtrees outnumber the deep ones.
 *
 * The first non-leaf is `Math.floor((n - 2) / arity)`: the parent of the
 * last node `n - 1`. For `n <= 1` the loop bounds start below zero and the
 * array is already trivially a heap. The arithmetic uses `Math.floor`
 * division rather than `>>`/`| 0` so array indices beyond 2^31 wrap nowhere.
 */
export function buildHeap<A>(driver: HeapDriver<A>): void {
  const { nodes, arity } = driver

  for (let index = Math.floor((nodes.length - 2) / arity); index >= 0; index -= 1) {
    siftDown(driver, index)
  }
}

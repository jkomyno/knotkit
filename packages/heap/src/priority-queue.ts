/*
 * Entry layout and value-index overlay, drawn for
 * minPriorityQueue(numberOrder, [[5, 'a'], [1, 'b'], [3, 'c']]):
 *
 *   index:    0           1           2
 *   entries:  [1,'b']     [5,'a']     [3,'c']
 *
 *   tree (keys):     1
 *                   / \
 *                  5   3
 *
 * The structure is a heap over {@link PQEntry} objects compared by key
 * through a direction-specific predicate (min kinds: the parent key must
 * move below the child key when it compares greater; max kinds: when it
 * compares smaller — never a `reverseOrder` wrapper on the hot path), plus
 * a `Map<V, number>` overlay from value to live index that gives
 * `has`/`keyOf`/`updateKey` their O(1) average lookups. Values are the
 * queue's identity: unique by SameValueZero (the equality `Map` itself
 * uses), while keys may duplicate freely.
 *
 * Every structural write goes through the indexed `place`: one entry-array
 * write plus one `Map.set` for the entry that moved, so the overlay tracks
 * each sift exactly — the hole technique halves map traffic versus swap-
 * based movement. The one entry no `place` ever mentions is the root
 * extracted by `pop`/`popEntry`: its stale overlay entry is deleted after
 * the sift, once every surviving value's index has settled.
 *
 * Bulk construction — initial entries here, deserialization in
 * `./serialization.ts` — is map-light: fill the entry array while checking
 * value duplicates against a `Set` in the same pass, Floyd-heapify with a
 * map-free `place`, then build the overlay in one O(n) sweep. Zero map
 * operations during heapification itself.
 */

import { HeapInvalidInputError } from './errors'
import { type InternalState, readInternalState } from './binary-heap'
import type { Order } from './order'
import { type HeapDriver, buildHeap, siftDown, siftUp } from './internal/heap-kernel'

/**
 * One keyed occupant of the entry array. The `value` is the queue's
 * identity (unique by SameValueZero); the `key` orders the queue and may
 * duplicate. Internal to this package: exported for
 * `./serialization.ts`'s restore path, never re-exported from
 * `src/index.ts`.
 */
export interface PQEntry<K, V> {
  /** The ordering key. Compared through the factory's key order, direction-adjusted per kind. */
  readonly key: K
  /** The identity of the entry. Unique across the queue by SameValueZero. */
  readonly value: V
}

/**
 * The method surface every priority queue shares, regardless of layout.
 * `kind` and — for k-ary layouts — `arity` are added by the concrete
 * interfaces, because they are layout facts, not method facts.
 *
 * The type parameters are invariant: a mutable container both consumes and
 * produces `K` and `V`. Every member whose *parameters* mention `K` or `V`
 * is declared in property syntax so `strictFunctionTypes` keeps those
 * parameters contravariant; method-syntax parameters would compare
 * bivariantly and let, say, `BinaryPriorityQueue<string, Dog>` widen into
 * `PriorityQueue<string, Animal>` through the union's apparent members.
 */
export interface PriorityQueueSurface<in out K, in out V> {
  /** Number of entries. O(1). */
  readonly size: number
  /** Return `true` when the queue holds no entries. O(1). */
  isEmpty(): boolean
  /**
   * Return the value of the extreme entry — minimum key for min kinds,
   * maximum key for max kinds — without removing it. O(1).
   *
   * @throws {HeapInvalidInputError} With code `EMPTY` when the queue is empty.
   */
  peek(): V
  /**
   * Return a fresh `readonly [key, value]` tuple for the extreme entry,
   * without removing it. O(1). Each call allocates its own tuple, so
   * mutating a returned tuple cannot corrupt the queue.
   *
   * @throws {HeapInvalidInputError} With code `EMPTY` when the queue is empty.
   */
  peekEntry(): readonly [K, V]
  /**
   * Remove and return the value of the extreme entry. O(log n) binary,
   * O(k log_k n) k-ary.
   *
   * @throws {HeapInvalidInputError} With code `EMPTY` when the queue is empty.
   */
  pop(): V
  /**
   * Remove the extreme entry and return a fresh `readonly [key, value]`
   * tuple for it. Same cost and freshness contract as {@link pop} and
   * {@link peekEntry}.
   *
   * @throws {HeapInvalidInputError} With code `EMPTY` when the queue is empty.
   */
  popEntry(): readonly [K, V]
  /**
   * Insert a new entry and restore the heap invariant. O(log n) binary,
   * O(k log_k n) k-ary — sift-up compares once per level.
   *
   * Property syntax on purpose: method-syntax parameters compare
   * bivariantly, which would let this interface's implementations widen
   * unsoundly through the `PriorityQueue` union (see the interface comment).
   *
   * @throws {HeapInvalidInputError} With code `DUPLICATE_VALUE` when `value`
   * is already resident. A value becomes pushable again after it is popped.
   */
  push: (key: K, value: V) => void
  /**
   * Replace the key of a resident value and restore the heap invariant in
   * the one direction the change requires. O(log n) binary, O(k log_k n)
   * k-ary; O(1) when the new key compares equal to the old, in which case
   * nothing moves and only the stored key (the whole entry object) is
   * replaced.
   *
   * Property syntax for the same variance reason as {@link push}.
   *
   * @throws {HeapInvalidInputError} With code `VALUE_NOT_FOUND` when `value`
   * is not resident.
   */
  updateKey: (key: K, value: V) => void
  /**
   * Return the key currently stored for `value`. O(1) average.
   *
   * Property syntax for the same variance reason as {@link push}.
   *
   * @throws {HeapInvalidInputError} With code `VALUE_NOT_FOUND` when `value`
   * is not resident.
   */
  keyOf: (value: V) => K
  /**
   * Return `true` when `value` is resident. O(1) average.
   *
   * Property syntax for the same variance reason as {@link push}.
   */
  has: (value: V) => boolean
}

/**
 * A mutable indexed priority queue over a binary heap layout: the entry
 * with the extreme key sits at the root, and `pop` extracts in that
 * direction — minimum key first for `'pq-binary-min'`, maximum key first
 * for `'pq-binary-max'`.
 *
 * All implementations mutate in place. Entries with comparator-equal keys
 * have unspecified relative extraction order. The key order supplied at
 * construction must be total, deterministic, pure, and non-throwing, and
 * keys must not mutate order-relevant fields while resident.
 */
export interface BinaryPriorityQueue<in out K, in out V> extends PriorityQueueSurface<K, V> {
  /** Storage layout and extraction direction. Either `'pq-binary-min'` or `'pq-binary-max'`. */
  readonly kind: BinaryPriorityQueueKind
}

/**
 * A mutable indexed priority queue over a k-ary heap layout: same contract
 * as {@link BinaryPriorityQueue}, with up to `k` children per node. Flatter
 * tree, fewer sift levels, more comparisons per sift-down level — the same
 * tradeoff `KHeap` documents.
 */
export interface KPriorityQueue<in out K, in out V> extends PriorityQueueSurface<K, V> {
  /** Storage layout and extraction direction. Either `'pq-k-min'` or `'pq-k-max'`. */
  readonly kind: KPriorityQueueKind
  /** Number of children per node, fixed at construction. */
  readonly arity: number
}

/** Storage layouts and extraction directions of the binary priority-queue factories. */
export type BinaryPriorityQueueKind = 'pq-binary-min' | 'pq-binary-max'

/** Storage layouts and extraction directions of the k-ary priority-queue factories. */
export type KPriorityQueueKind = 'pq-k-min' | 'pq-k-max'

/** Any indexed priority queue this package ships: binary or k-ary, min or max. */
export type PriorityQueue<K, V> = BinaryPriorityQueue<K, V> | KPriorityQueue<K, V>

/** Whether `k` is usable as an arity: a safe integer of at least 2. */
function isValidArity(k: number): boolean {
  return Number.isSafeInteger(k) && k >= 2
}

/** Assert {@link isValidArity}, naming the rejected value. */
function assertArity(k: number): void {
  if (!isValidArity(k)) {
    throw new HeapInvalidInputError('INVALID_ARITY', `Arity must be a safe integer >= 2, got ${String(k)}`)
  }
}

/**
 * Copy the initial entries into a fresh entry array, rejecting duplicate
 * values in the same pass. The `Set` uses SameValueZero — the same equality
 * the overlay uses — so what construction rejects is exactly what a later
 * `push` would.
 */
function fillEntries<K, V>(entries: Iterable<readonly [K, V]> | undefined): PQEntry<K, V>[] {
  const nodes: PQEntry<K, V>[] = []

  if (entries === undefined) {
    return nodes
  }

  const seen = new Set<V>()

  for (const [key, value] of entries) {
    if (seen.has(value)) {
      throw new HeapInvalidInputError('DUPLICATE_VALUE', `Duplicate value in the initial entries: ${String(value)}`)
    }

    seen.add(value)
    nodes.push({ key, value })
  }

  return nodes
}

/** Build the value-to-index overlay for an entry array in one O(n) sweep. */
function indexValues<K, V>(nodes: readonly PQEntry<K, V>[]): Map<V, number> {
  const valueToIndex = new Map<V, number>()

  for (let index = 0; index < nodes.length; index += 1) {
    valueToIndex.set(nodes[index].value, index)
  }

  return valueToIndex
}

/** The indexed `place` the live drivers use: one array write plus one overlay refresh. */
function indexedPlace<K, V>(nodes: PQEntry<K, V>[], valueToIndex: Map<V, number>): HeapDriver<PQEntry<K, V>>['place'] {
  return (index, entry) => {
    nodes[index] = entry
    valueToIndex.set(entry.value, index)
  }
}

/** A binary-layout driver whose `place` writes the array but skips the overlay — the Floyd pass. */
function binaryPqDriver<K, V>(
  shouldSwapKey: (parent: K, child: K) => boolean,
  nodes: PQEntry<K, V>[],
  place: HeapDriver<PQEntry<K, V>>['place'],
): HeapDriver<PQEntry<K, V>> {
  return {
    nodes,
    shouldSwap: (parent: PQEntry<K, V>, child: PQEntry<K, V>): boolean => shouldSwapKey(parent.key, child.key),
    arity: 2,
    parentOf: (index: number): number => Math.floor((index - 1) / 2),
    childAt: (index: number, child: number): number => 2 * index + child + 1,
    place,
  }
}

/** A k-ary-layout driver whose `place` is injected: map-free for Floyd, indexed for live use. */
function kPqDriver<K, V>(
  k: number,
  shouldSwapKey: (parent: K, child: K) => boolean,
  nodes: PQEntry<K, V>[],
  place: HeapDriver<PQEntry<K, V>>['place'],
): HeapDriver<PQEntry<K, V>> {
  return {
    nodes,
    shouldSwap: (parent: PQEntry<K, V>, child: PQEntry<K, V>): boolean => shouldSwapKey(parent.key, child.key),
    arity: k,
    parentOf: (index: number): number => Math.floor((index - 1) / k),
    childAt: (index: number, child: number): number => k * index + child + 1,
    place,
  }
}

/**
 * The method closures every layout shares. The variant builders spread this
 * object — all plain function properties — and add their own `kind`/`arity`
 * plus a live `size` getter, so nothing is duplicated per layout except the
 * layout facts themselves.
 *
 * `direction` is the sign the driver's `shouldSwap` fires on: `1` for min
 * kinds (parent key greater than child key), `-1` for max kinds.
 */
function createPqMethods<K, V>(
  driver: HeapDriver<PQEntry<K, V>>,
  keyOrder: Order<K>,
  direction: 1 | -1,
  valueToIndex: Map<V, number>,
): Omit<PriorityQueueSurface<K, V>, 'size'> {
  const { nodes, place } = driver

  function peekEntryOf(): PQEntry<K, V> {
    if (nodes.length === 0) {
      throw new HeapInvalidInputError('EMPTY', 'Cannot peek an empty priority queue')
    }

    return nodes[0]
  }

  /**
   * Remove and return the root entry. The move-and-sift is guarded on size,
   * never on the extracted value: `undefined` is a legitimate value, so a
   * value-based guard would return the root twice while stranding it.
   *
   * The overlay's stale entry for the extracted root is deleted *after* the
   * sift: the sift's `place` calls rewrite the index of every entry that
   * moved, but no `place` ever mentions the root, so its old mapping
   * survives the sift and dies here.
   */
  function extractRoot(): PQEntry<K, V> {
    if (nodes.length === 0) {
      throw new HeapInvalidInputError('EMPTY', 'Cannot pop from an empty priority queue')
    }

    const root = nodes[0]

    if (nodes.length > 1) {
      const last = nodes[nodes.length - 1]
      nodes.length -= 1
      place(0, last)
      siftDown(driver, 0)
    } else {
      nodes.length = 0
    }

    valueToIndex.delete(root.value)

    return root
  }

  function push(key: K, value: V): void {
    if (valueToIndex.has(value)) {
      throw new HeapInvalidInputError(
        'DUPLICATE_VALUE',
        `Value already present in the priority queue: ${String(value)}`,
      )
    }

    nodes.push({ key, value })

    // The sift's final `place` writes the overlay entry for the pushed
    // value at its settled index, so no separate `set` is needed here.
    siftUp(driver, nodes.length - 1)
  }

  function updateKey(key: K, value: V): void {
    const index = valueToIndex.get(value)

    if (index === undefined) {
      throw new HeapInvalidInputError(
        'VALUE_NOT_FOUND',
        `Cannot update the key of a value that is not in the priority queue: ${String(value)}`,
      )
    }

    const previous = nodes[index]

    // Replace the entry object first: the overlay write inside `place` is a
    // same-index refresh, harmless whether a sift follows or not.
    place(index, { key, value })

    // One comparison decides everything. `keyOrder(oldKey, newKey) ===
    // direction` means the old key must move below the new one, so the new
    // key improved and the entry can only need to climb; the opposite sign
    // means it worsened and can only need to sink; `0` means the keys compare
    // equal, the replacement entry already sits exactly where the old one
    // was valid, and nothing moves. O(1).
    const comparison = keyOrder(previous.key, key)

    if (comparison === direction) {
      siftUp(driver, index)
    } else if (comparison === -direction) {
      siftDown(driver, index)
    }
  }

  function keyOf(value: V): K {
    const index = valueToIndex.get(value)

    if (index === undefined) {
      throw new HeapInvalidInputError('VALUE_NOT_FOUND', `Value is not present in the priority queue: ${String(value)}`)
    }

    return nodes[index].key
  }

  return {
    isEmpty(): boolean {
      return nodes.length === 0
    },

    peek(): V {
      return peekEntryOf().value
    },

    peekEntry(): readonly [K, V] {
      const root = peekEntryOf()

      return [root.key, root.value]
    },

    pop(): V {
      return extractRoot().value
    },

    popEntry(): readonly [K, V] {
      const root = extractRoot()

      return [root.key, root.value]
    },

    push,
    updateKey,
    keyOf,

    has(value: V): boolean {
      return valueToIndex.has(value)
    },
  }
}

/** Attach `state` under the package-wide internal-state bridge key, non-enumerable (see `./binary-heap.ts`). */
function attachInternalState<K, V>(queue: object, state: InternalState<PQEntry<K, V>>): void {
  Object.defineProperty(queue, Symbol.for('@knotkit/heap/internal-state@1'), {
    value: state,
    enumerable: false,
  })
}

/**
 * Read the entry array backing a {@link PriorityQueue}. Internal to this
 * package; `./serialization.ts` and the priority-queue tests call it. The
 * queue's state is the binary-heap state shape instantiated at
 * `PQEntry<K, V>`: the entry array *is* the whole serialized state — the
 * overlay is derivable from it in one sweep.
 *
 * @throws {HeapInvalidInputError} With code `FOREIGN_STRUCTURE` when `queue`
 * was not produced by this package's own factories.
 */
export function getInternalState<K, V>(queue: PriorityQueue<K, V>): InternalState<PQEntry<K, V>> {
  return readInternalState<PQEntry<K, V>>(queue)
}

/**
 * Assemble the {@link BinaryPriorityQueue} object: the shared methods plus
 * the discriminant and a live `size`, with the state attached under the
 * bridge key. The entries are assumed to already satisfy the heap
 * invariant: this function never heapifies.
 */
function buildBinaryPriorityQueue<K, V>(
  kind: BinaryPriorityQueueKind,
  driver: HeapDriver<PQEntry<K, V>>,
  keyOrder: Order<K>,
  direction: 1 | -1,
  valueToIndex: Map<V, number>,
  state: InternalState<PQEntry<K, V>>,
): BinaryPriorityQueue<K, V> {
  const { nodes } = driver

  const queue: BinaryPriorityQueue<K, V> = {
    kind,
    ...createPqMethods(driver, keyOrder, direction, valueToIndex),

    get size(): number {
      return nodes.length
    },
  }

  attachInternalState(queue, state)

  return queue
}

/**
 * Assemble the {@link KPriorityQueue} object: the shared methods plus the
 * discriminant and arity and a live `size`. Same never-heapifies contract
 * as {@link buildBinaryPriorityQueue}.
 */
function buildKPriorityQueue<K, V>(
  kind: KPriorityQueueKind,
  k: number,
  driver: HeapDriver<PQEntry<K, V>>,
  keyOrder: Order<K>,
  direction: 1 | -1,
  valueToIndex: Map<V, number>,
  state: InternalState<PQEntry<K, V>>,
): KPriorityQueue<K, V> {
  const { nodes } = driver

  const queue: KPriorityQueue<K, V> = {
    kind,
    arity: k,
    ...createPqMethods(driver, keyOrder, direction, valueToIndex),

    get size(): number {
      return nodes.length
    },
  }

  attachInternalState(queue, state)

  return queue
}

/**
 * Create a {@link BinaryPriorityQueue} for a `kind`, optionally
 * pre-populated from entries.
 *
 * Construction is map-light: the entries are copied and checked for
 * duplicate values in one pass, Floyd's bottom-up O(n) heapification runs
 * on a map-free driver, and the value-to-index overlay is built in a single
 * O(n) sweep afterwards — so heapification itself performs zero overlay
 * operations instead of O(n log n) tracked moves.
 *
 * @param keyOrder - Total ordering over the keys.
 * @param entries - Optional initial `[key, value]` pairs, in iteration order.
 *
 * @throws {HeapInvalidInputError} With code `DUPLICATE_VALUE` when `entries`
 * carries one value twice.
 */
function createBinaryPriorityQueue<K, V>(
  kind: BinaryPriorityQueueKind,
  keyOrder: Order<K>,
  entries?: Iterable<readonly [K, V]>,
): BinaryPriorityQueue<K, V> {
  const nodes = fillEntries(entries)
  const direction: 1 | -1 = kind === 'pq-binary-min' ? 1 : -1
  const shouldSwapKey = (parent: K, child: K): boolean => keyOrder(parent, child) === direction

  buildHeap(
    binaryPqDriver(shouldSwapKey, nodes, (index, entry) => {
      nodes[index] = entry
    }),
  )

  const valueToIndex = indexValues(nodes)

  return buildBinaryPriorityQueue(
    kind,
    binaryPqDriver(shouldSwapKey, nodes, indexedPlace(nodes, valueToIndex)),
    keyOrder,
    direction,
    valueToIndex,
    { nodes },
  )
}

/**
 * Create a {@link KPriorityQueue} for a `kind`, optionally pre-populated
 * from entries. Same map-light construction and duplicate-value contract as
 * {@link createBinaryPriorityQueue}.
 *
 * @param k - Arity: children per node. Must be a safe integer >= 2.
 * @param keyOrder - Total ordering over the keys.
 * @param entries - Optional initial `[key, value]` pairs, in iteration order.
 *
 * @throws {HeapInvalidInputError} With code `INVALID_ARITY` when `k` is not
 * a safe integer of at least 2. Thrown before any allocation.
 * @throws {HeapInvalidInputError} With code `DUPLICATE_VALUE` when `entries`
 * carries one value twice.
 */
function createKPriorityQueue<K, V>(
  kind: KPriorityQueueKind,
  k: number,
  keyOrder: Order<K>,
  entries?: Iterable<readonly [K, V]>,
): KPriorityQueue<K, V> {
  assertArity(k)

  const nodes = fillEntries(entries)
  const direction: 1 | -1 = kind === 'pq-k-min' ? 1 : -1
  const shouldSwapKey = (parent: K, child: K): boolean => keyOrder(parent, child) === direction

  buildHeap(
    kPqDriver(k, shouldSwapKey, nodes, (index, entry) => {
      nodes[index] = entry
    }),
  )

  const valueToIndex = indexValues(nodes)

  return buildKPriorityQueue(
    kind,
    k,
    kPqDriver(k, shouldSwapKey, nodes, indexedPlace(nodes, valueToIndex)),
    keyOrder,
    direction,
    valueToIndex,
    { nodes },
  )
}

/**
 * Create a min priority queue over a binary heap: the entry with the
 * smallest key per `keyOrder` is at the root, and `pop` extracts in
 * ascending key order.
 *
 * @example
 * ```ts
 * const pq = minPriorityQueue(numberOrder, [[5, 'a'], [1, 'b'], [3, 'c']])
 * pq.peek() // 'b'
 * pq.peekEntry() // [1, 'b']
 * ```
 *
 * @param keyOrder - Total ordering over the keys.
 * @param entries - Optional initial `[key, value]` pairs, in iteration order.
 *
 * @throws {HeapInvalidInputError} With code `DUPLICATE_VALUE` when `entries`
 * carries one value twice.
 */
export function minPriorityQueue<K, V>(
  keyOrder: Order<K>,
  entries?: Iterable<readonly [K, V]>,
): BinaryPriorityQueue<K, V> {
  return createBinaryPriorityQueue('pq-binary-min', keyOrder, entries)
}

/**
 * Create a max priority queue over a binary heap: the entry with the
 * largest key per `keyOrder` is at the root, and `pop` extracts in
 * descending key order.
 *
 * @example
 * ```ts
 * const pq = maxPriorityQueue(numberOrder, [[5, 'a'], [1, 'b'], [3, 'c']])
 * pq.peek() // 'a'
 * ```
 *
 * @param keyOrder - Total ordering over the keys.
 * @param entries - Optional initial `[key, value]` pairs, in iteration order.
 *
 * @throws {HeapInvalidInputError} With code `DUPLICATE_VALUE` when `entries`
 * carries one value twice.
 */
export function maxPriorityQueue<K, V>(
  keyOrder: Order<K>,
  entries?: Iterable<readonly [K, V]>,
): BinaryPriorityQueue<K, V> {
  return createBinaryPriorityQueue('pq-binary-max', keyOrder, entries)
}

/**
 * Create a min priority queue over a k-ary heap: same contract as
 * {@link minPriorityQueue}, with up to `k` children per node.
 *
 * @example
 * ```ts
 * const pq = minKPriorityQueue(4, numberOrder, [[5, 'a'], [1, 'b'], [3, 'c']])
 * pq.peek() // 'b'
 * ```
 *
 * @param k - Arity: children per node. Must be a safe integer >= 2.
 * @param keyOrder - Total ordering over the keys.
 * @param entries - Optional initial `[key, value]` pairs, in iteration order.
 *
 * @throws {HeapInvalidInputError} With code `INVALID_ARITY` when `k` is not
 * a safe integer of at least 2.
 * @throws {HeapInvalidInputError} With code `DUPLICATE_VALUE` when `entries`
 * carries one value twice.
 */
export function minKPriorityQueue<K, V>(
  k: number,
  keyOrder: Order<K>,
  entries?: Iterable<readonly [K, V]>,
): KPriorityQueue<K, V> {
  return createKPriorityQueue('pq-k-min', k, keyOrder, entries)
}

/**
 * Create a max priority queue over a k-ary heap: same contract as
 * {@link maxPriorityQueue}, with up to `k` children per node.
 *
 * @example
 * ```ts
 * const pq = maxKPriorityQueue(4, numberOrder, [[5, 'a'], [1, 'b'], [3, 'c']])
 * pq.peek() // 'a'
 * ```
 *
 * @param k - Arity: children per node. Must be a safe integer >= 2.
 * @param keyOrder - Total ordering over the keys.
 * @param entries - Optional initial `[key, value]` pairs, in iteration order.
 *
 * @throws {HeapInvalidInputError} With code `INVALID_ARITY` when `k` is not
 * a safe integer of at least 2.
 * @throws {HeapInvalidInputError} With code `DUPLICATE_VALUE` when `entries`
 * carries one value twice.
 */
export function maxKPriorityQueue<K, V>(
  k: number,
  keyOrder: Order<K>,
  entries?: Iterable<readonly [K, V]>,
): KPriorityQueue<K, V> {
  return createKPriorityQueue('pq-k-max', k, keyOrder, entries)
}

/**
 * Rebuild a {@link BinaryPriorityQueue} around an entry array that already
 * satisfies the heap invariant under `keyOrder` in the direction `kind`
 * fixes. Internal to this package; `./serialization.ts` calls it after
 * validating a payload, so the restored layout is exactly the array it was
 * handed — never reheapified. The value-to-index overlay is rebuilt from
 * the adopted entries in one O(n) sweep; values are assumed already unique.
 *
 * The array is captured by reference, not copied: it becomes the queue's
 * internal storage, and mutating it afterwards is unsupported.
 */
export function restoreBinaryPriorityQueue<K, V>(
  kind: BinaryPriorityQueueKind,
  keyOrder: Order<K>,
  entries: PQEntry<K, V>[],
): BinaryPriorityQueue<K, V> {
  const direction: 1 | -1 = kind === 'pq-binary-min' ? 1 : -1
  const shouldSwapKey = (parent: K, child: K): boolean => keyOrder(parent, child) === direction
  const valueToIndex = indexValues(entries)

  return buildBinaryPriorityQueue(
    kind,
    binaryPqDriver(shouldSwapKey, entries, indexedPlace(entries, valueToIndex)),
    keyOrder,
    direction,
    valueToIndex,
    { nodes: entries },
  )
}

/**
 * Rebuild a {@link KPriorityQueue} around a validated entry array: same
 * adopt-exactly contract as {@link restoreBinaryPriorityQueue}, with k-ary
 * index arithmetic and an arity check.
 *
 * @throws {HeapInvalidInputError} With code `INVALID_ARITY` when `k` is not
 * a safe integer of at least 2.
 */
export function restoreKPriorityQueue<K, V>(
  kind: KPriorityQueueKind,
  k: number,
  keyOrder: Order<K>,
  entries: PQEntry<K, V>[],
): KPriorityQueue<K, V> {
  assertArity(k)

  const direction: 1 | -1 = kind === 'pq-k-min' ? 1 : -1
  const shouldSwapKey = (parent: K, child: K): boolean => keyOrder(parent, child) === direction
  const valueToIndex = indexValues(entries)

  return buildKPriorityQueue(
    kind,
    k,
    kPqDriver(k, shouldSwapKey, entries, indexedPlace(entries, valueToIndex)),
    keyOrder,
    direction,
    valueToIndex,
    { nodes: entries },
  )
}

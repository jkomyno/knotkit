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
 * a `Set<V>` for membership and a lazily-created `Map<V, number>` from value
 * to live index for `keyOf`, `updateKey`, and `delete`. Values are the queue's identity:
 * unique by SameValueZero (the equality `Set` and `Map` themselves use),
 * while keys may duplicate freely.
 *
 * Membership is tracked separately from the optional index overlay. Before
 * an indexed lookup is requested, structural writes use only the membership
 * set, so a construct-and-drain workload pays no index-map writes. The first
 * `keyOf`, `updateKey`, or successful `delete` builds the map in O(n). Later
 * writes keep the overlay current.
 *
 * Bulk construction — initial entries here, deserialization in
 * `./serialization.ts` — fills the entry array while checking value
 * duplicates against a `Set` in the same pass, then Floyd-heapifies without
 * any index map. The overlay is built only if an indexed lookup is needed.
 */

import type { DenseIntegerPriorityQueue } from './dense-integer-priority-queue'
import { safeString } from 'knotkit/errors'
import { HeapInvalidInputError } from './errors'
import type { InternalState } from './internal/state'
import { attachState, readInternalState } from './internal/state'
import type { Order } from './order'
import {
  type Direction,
  assertArity,
  buildBinaryHeapEntries as floydBuildBinaryEntries,
  buildKHeapEntries as floydBuildKHeapEntries,
  siftDownIndexedBinary,
  siftDownIndexedK,
  siftUpIndexedBinary,
  siftUpIndexedK,
} from './internal/heap-kernel'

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
 * produces `K` and `V`. Every callable member is declared in property syntax
 * so `strictFunctionTypes` keeps the parameters that mention `K` or `V`
 * contravariant; method-syntax parameters would compare bivariantly and let,
 * say, `BinaryPriorityQueue<string, Dog>` widen into
 * `PriorityQueue<string, Animal>` through the union's apparent members. The
 * members whose parameters mention neither follow the same syntax so the
 * interface reads uniformly.
 */
export interface PriorityQueueSurface<in out K, in out V> {
  /** Number of entries. O(1). The queue is empty when this is `0`. */
  readonly size: number
  /**
   * Return the value of the extreme entry — minimum key for min kinds,
   * maximum key for max kinds — without removing it. O(1).
   *
   * Property syntax for the same variance reason as {@link push}.
   *
   * @throws {HeapInvalidInputError} With code `EMPTY` when the queue is empty.
   */
  readonly peek: () => V
  /**
   * Return a fresh `readonly [key, value]` tuple for the extreme entry,
   * without removing it. O(1). Each call allocates its own tuple, so
   * mutating a returned tuple cannot corrupt the queue.
   *
   * Property syntax for the same variance reason as {@link push}.
   *
   * @throws {HeapInvalidInputError} With code `EMPTY` when the queue is empty.
   */
  readonly peekEntry: () => readonly [K, V]
  /**
   * Remove and return the value of the extreme entry. O(log n) binary,
   * O(k log_k n) k-ary.
   *
   * Property syntax for the same variance reason as {@link push}.
   *
   * @throws {HeapInvalidInputError} With code `EMPTY` when the queue is empty.
   */
  readonly pop: () => V
  /**
   * Remove the extreme entry and return a fresh `readonly [key, value]`
   * tuple for it. Same cost and freshness contract as {@link pop} and
   * {@link peekEntry}.
   *
   * Property syntax for the same variance reason as {@link push}.
   *
   * @throws {HeapInvalidInputError} With code `EMPTY` when the queue is empty.
   */
  readonly popEntry: () => readonly [K, V]
  /**
   * Insert a new entry and restore the heap invariant. O(log n) binary,
   * O(k log_k n) k-ary — sift-up compares once per level.
   *
   * Property syntax on purpose: method-syntax parameters compare
   * bivariantly, which would let this interface's implementations widen
   * unsoundly through the `PriorityQueue` union (see the interface comment).
   *
   * @throws {HeapInvalidInputError} With code `DUPLICATE_VALUE` when `value`
   * is already resident. A value becomes pushable again after removal.
   */
  readonly push: (key: K, value: V) => void
  /**
   * Remove `value` by identity and return `true` if it was resident.
   * An absent value returns `false` in O(1) average time. A successful
   * deletion costs O(log n) for binary queues or O(k log_k n) for k-ary
   * queues after the generic queue's O(n) index construction on first use.
   */
  readonly delete: (value: V) => boolean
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
  readonly updateKey: (key: K, value: V) => void
  /**
   * Return the key currently stored for `value`. O(1) average.
   *
   * Property syntax for the same variance reason as {@link push}.
   *
   * @throws {HeapInvalidInputError} With code `VALUE_NOT_FOUND` when `value`
   * is not resident.
   */
  readonly keyOf: (value: V) => K
  /**
   * Return `true` when `value` is resident. O(1) average.
   *
   * Property syntax for the same variance reason as {@link push}.
   */
  readonly has: (value: V) => boolean
  /**
   * Remove every entry, keeping the kind, arity, and key order. O(n): the
   * value index is released along with the entries. Every previously
   * resident value can be pushed again.
   *
   * Property syntax for the same variance reason as {@link push}.
   */
  readonly clear: () => void
  /**
   * Walk the entries lazily as fresh `readonly [key, value]` tuples in
   * internal heap-array order, which is neither sorted nor insertion order:
   * the extreme entry comes first and every parent precedes its children.
   * O(n) for a full walk, O(1) extra space besides each yielded tuple. Does
   * not mutate the queue. The walk reads the live array, so changing the
   * queue while a walk is open is unsupported: the walk still ends, but
   * which entries it yields is unspecified.
   *
   * Property syntax for the same variance reason as {@link push}.
   */
  readonly entries: () => IterableIterator<readonly [K, V]>
  /** The same walk as {@link entries}, as the same function, so `for (const [key, value] of queue)` works. */
  readonly [Symbol.iterator]: () => IterableIterator<readonly [K, V]>
}

/**
 * A mutable indexed priority queue over a binary heap layout: the entry
 * with the extreme key sits at the root, and `pop` extracts in that
 * direction — minimum key first for `'binary-priority-queue-min'`, maximum key first
 * for `'binary-priority-queue-max'`.
 *
 * All implementations mutate in place. Entries with comparator-equal keys
 * have unspecified relative extraction order. The key order supplied at
 * construction must be total, deterministic, pure, and non-throwing, and
 * keys must not mutate order-relevant fields while resident.
 */
export interface BinaryPriorityQueue<in out K, in out V> extends PriorityQueueSurface<K, V> {
  /** Storage layout and extraction direction. Either `'binary-priority-queue-min'` or `'binary-priority-queue-max'`. */
  readonly kind: BinaryPriorityQueueKind
}

/**
 * A mutable indexed priority queue over a k-ary heap layout: same contract
 * as {@link BinaryPriorityQueue}, with up to `k` children per node. Flatter
 * tree, fewer sift levels, more comparisons per sift-down level — the same
 * tradeoff `KHeap` documents.
 */
export interface KPriorityQueue<in out K, in out V> extends PriorityQueueSurface<K, V> {
  /** Storage layout and extraction direction. Either `'k-priority-queue-min'` or `'k-priority-queue-max'`. */
  readonly kind: KPriorityQueueKind
  /** Number of children per node, fixed at construction. */
  readonly arity: number
}

/**
 * Every binary priority-queue layout this package provides, as a runtime
 * value. `__BINARY_PRIORITY_QUEUE_LAYOUTS` in `layouts.ts` is the matching
 * construction table.
 */
export const BINARY_PRIORITY_QUEUE_KINDS = ['binary-priority-queue-min', 'binary-priority-queue-max'] as const

/** Storage layouts and extraction directions of the binary priority-queue factories. */
export type BinaryPriorityQueueKind = (typeof BINARY_PRIORITY_QUEUE_KINDS)[number]

/**
 * Every k-ary priority-queue layout this package provides, as a runtime
 * value. `__K_PRIORITY_QUEUE_LAYOUTS` in `layouts.ts` is the matching
 * construction table.
 */
export const K_PRIORITY_QUEUE_KINDS = ['k-priority-queue-min', 'k-priority-queue-max'] as const

/** Storage layouts and extraction directions of the k-ary priority-queue factories. */
export type KPriorityQueueKind = (typeof K_PRIORITY_QUEUE_KINDS)[number]

/**
 * Create a {@link BinaryPriorityQueue} from a key order and an optional
 * iterable of entries, bulk-built in O(n) when the entries are supplied.
 */
export type BinaryPriorityQueueFactory = <K, V>(
  keyOrder: Order<K>,
  entries?: Iterable<readonly [K, V]>,
) => BinaryPriorityQueue<K, V>

/**
 * Create a {@link KPriorityQueue} of arity `k`. Separate from
 * {@link BinaryPriorityQueueFactory} because the arity is a construction
 * parameter rather than part of the kind.
 *
 * @throws {HeapInvalidInputError} With code `INVALID_ARITY` when `k` is not an
 * integer of at least 2.
 */
export type KPriorityQueueFactory = <K, V>(
  k: number,
  keyOrder: Order<K>,
  entries?: Iterable<readonly [K, V]>,
) => KPriorityQueue<K, V>

/** Any indexed priority queue this package ships. The dense layout requires numeric keys and values. */
export type PriorityQueue<K, V> =
  | BinaryPriorityQueue<K, V>
  | KPriorityQueue<K, V>
  | ([K, V] extends [number, number]
      ? [number, number] extends [K, V]
        ? Pick<DenseIntegerPriorityQueue, 'kind' | 'capacity'> & PriorityQueueSurface<K, V>
        : never
      : never)

/**
 * Copy the initial entries into a fresh entry array, rejecting duplicate
 * values in the same pass. The `Set` uses SameValueZero — the same equality
 * the overlay uses — so what construction rejects is exactly what a later
 * `push` would.
 */
function fillEntries<K, V>(
  entries: Iterable<readonly [K, V]> | undefined,
): {
  nodes: PQEntry<K, V>[]
  values: Set<V>
} {
  const nodes: PQEntry<K, V>[] = []
  const values = new Set<V>()

  if (entries === undefined) {
    return { nodes, values }
  }

  for (const [key, value] of entries) {
    if (values.has(value)) {
      throw new HeapInvalidInputError('DUPLICATE_VALUE', `Duplicate value in the initial entries: ${safeString(value)}`)
    }

    values.add(value)
    nodes.push({ key, value })
  }

  return { nodes, values }
}

/** Build the value-to-index overlay for an entry array in one O(n) sweep. */
function indexValues<K, V>(nodes: readonly PQEntry<K, V>[]): Map<V, number> {
  const valueToIndex = new Map<V, number>()

  for (let index = 0; index < nodes.length; index += 1) {
    valueToIndex.set(nodes[index].value, index)
  }

  return valueToIndex
}

/**
 * The method closures every layout shares. The variant builders spread this
 * object — all plain function properties — and add their own `kind`/`arity`
 * plus a live `size` getter, so nothing is duplicated per layout except the
 * layout facts themselves.
 *
 * `k` is `undefined` for the binary layout; the specialized indexed kernels
 * are selected once here, so the per-operation bodies below are shared. The
 * k-ary selection binds `k` in a once-per-queue wrapper — one monomorphic
 * call layer, not the per-level indirection the pre-specialization driver
 * paid.
 */
type IndexedSift<K, V> = (
  nodes: PQEntry<K, V>[],
  keyOrder: (self: K, that: K) => number,
  direction: Direction,
  valueToIndex: Map<V, number> | undefined,
  index: number,
) => void

function createPqMethods<K, V>(
  nodes: PQEntry<K, V>[],
  keyOrder: Order<K>,
  direction: Direction,
  values: Set<V>,
  valueToIndex: Map<V, number> | undefined,
  k: number | undefined,
): Omit<PriorityQueueSurface<K, V>, 'size'> {
  const siftUpIndexed: IndexedSift<K, V> =
    k === undefined ? siftUpIndexedBinary<K, V> : (ns, ko, dir, map, i) => siftUpIndexedK(ns, ko, dir, map, k, i)
  const siftDownIndexed: IndexedSift<K, V> =
    k === undefined ? siftDownIndexedBinary<K, V> : (ns, ko, dir, map, i) => siftDownIndexedK(ns, ko, dir, map, k, i)

  function peekEntryOf(): PQEntry<K, V> {
    if (nodes.length === 0) {
      throw new HeapInvalidInputError('EMPTY', 'Cannot peek an empty priority queue')
    }

    return nodes[0]
  }

  function removeAt(index: number): PQEntry<K, V> {
    const removed = nodes[index]
    const lastIndex = nodes.length - 1
    const last = nodes[lastIndex]

    nodes.length = lastIndex

    if (index < lastIndex) {
      nodes[index] = last
      const repairDirection = index === 0 ? -1 : keyOrder(removed.key, last.key) * direction

      if (repairDirection > 0) {
        siftUpIndexed(nodes, keyOrder, direction, valueToIndex, index)
      } else if (repairDirection < 0) {
        siftDownIndexed(nodes, keyOrder, direction, valueToIndex, index)
      } else {
        valueToIndex?.set(last.value, index)
      }
    }

    values.delete(removed.value)
    valueToIndex?.delete(removed.value)

    return removed
  }

  function extractRoot(): PQEntry<K, V> {
    if (nodes.length === 0) {
      throw new HeapInvalidInputError('EMPTY', 'Cannot pop from an empty priority queue')
    }

    return removeAt(0)
  }

  function deleteValue(value: V): boolean {
    if (valueToIndex === undefined && values.has(value)) {
      valueToIndex = indexValues(nodes)
    }

    const index = valueToIndex?.get(value)

    if (index === undefined) {
      return false
    }

    removeAt(index)
    return true
  }

  function push(key: K, value: V): void {
    if (values.has(value)) {
      throw new HeapInvalidInputError(
        'DUPLICATE_VALUE',
        `Value already present in the priority queue: ${safeString(value)}`,
      )
    }

    nodes.push({ key, value })
    values.add(value)

    // The sift's final placement writes the overlay entry for the pushed
    // value at its settled index, so no separate `set` is needed here.
    siftUpIndexed(nodes, keyOrder, direction, valueToIndex, nodes.length - 1)
  }

  function updateKey(key: K, value: V): void {
    valueToIndex ??= indexValues(nodes)
    const index = valueToIndex.get(value)

    if (index === undefined) {
      throw new HeapInvalidInputError(
        'VALUE_NOT_FOUND',
        `Cannot update the key of a value that is not in the priority queue: ${safeString(value)}`,
      )
    }

    const previous = nodes[index]

    // Replace the entry object first: the overlay write is a same-index
    // refresh, harmless whether a sift follows or not.
    nodes[index] = { key, value }
    valueToIndex.set(value, index)

    // One comparison decides everything. A result whose sign matches
    // `direction` means the old key must move below the new one, so the new
    // key improved and the entry can only need to climb; the opposite sign
    // means it worsened and can only need to sink; `0` means the keys compare
    // equal, the replacement entry already sits exactly where the old one
    // was valid, and nothing moves. O(1).
    const comparison = keyOrder(previous.key, key)

    if (comparison * direction > 0) {
      siftUpIndexed(nodes, keyOrder, direction, valueToIndex, index)
    } else if (comparison * direction < 0) {
      siftDownIndexed(nodes, keyOrder, direction, valueToIndex, index)
    }
  }

  function keyOf(value: V): K {
    valueToIndex ??= indexValues(nodes)
    const index = valueToIndex.get(value)

    if (index === undefined) {
      throw new HeapInvalidInputError(
        'VALUE_NOT_FOUND',
        `Value is not present in the priority queue: ${safeString(value)}`,
      )
    }

    return nodes[index].key
  }

  function clear(): void {
    nodes.length = 0
    values.clear()
    valueToIndex?.clear()
  }

  function* entries(): IterableIterator<readonly [K, V]> {
    for (let index = 0; index < nodes.length; index += 1) {
      const { key, value } = nodes[index]

      yield [key, value]
    }
  }

  return {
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
    delete: deleteValue,
    updateKey,
    keyOf,
    clear,
    entries,
    [Symbol.iterator]: entries,

    has(value: V): boolean {
      return values.has(value)
    },
  }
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
export function getInternalState<K, V>(
  queue: BinaryPriorityQueue<K, V> | KPriorityQueue<K, V>,
): InternalState<PQEntry<K, V>> {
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
  keyOrder: Order<K>,
  direction: Direction,
  values: Set<V>,
  valueToIndex: Map<V, number> | undefined,
  state: InternalState<PQEntry<K, V>>,
): BinaryPriorityQueue<K, V> {
  const { nodes } = state
  const queue: BinaryPriorityQueue<K, V> = {
    kind,
    ...createPqMethods(nodes, keyOrder, direction, values, valueToIndex, undefined),

    get size(): number {
      return nodes.length
    },
  }

  attachState(queue, state)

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
  keyOrder: Order<K>,
  direction: Direction,
  values: Set<V>,
  valueToIndex: Map<V, number> | undefined,
  state: InternalState<PQEntry<K, V>>,
): KPriorityQueue<K, V> {
  const { nodes } = state
  const queue: KPriorityQueue<K, V> = {
    kind,
    arity: k,
    ...createPqMethods(nodes, keyOrder, direction, values, valueToIndex, k),

    get size(): number {
      return nodes.length
    },
  }

  attachState(queue, state)

  return queue
}

/**
 * Create a {@link BinaryPriorityQueue} for a `kind`, optionally
 * pre-populated from entries.
 *
 * Construction is index-lazy: the entries are copied and checked for
 * duplicate values in one pass, Floyd's bottom-up O(n) heapification runs
 * without an index map, and the value-to-index overlay is built only when
 * `keyOf`, `updateKey`, or a successful `delete` first needs it. A construct-and-drain workload
 * therefore performs no positional map writes.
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
  const { nodes, values } = fillEntries(entries)
  const direction: Direction = kind === 'binary-priority-queue-min' ? 1 : -1

  // Index-lazy construction: Floyd runs without a positional overlay.
  floydBuildBinaryEntries(nodes, keyOrder, direction)

  return buildBinaryPriorityQueue(kind, keyOrder, direction, values, undefined, { nodes })
}

/**
 * Create a {@link KPriorityQueue} for a `kind`, optionally pre-populated
 * from entries. Same index-lazy construction and duplicate-value contract as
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
  assertArity(k, HeapInvalidInputError)

  const { nodes, values } = fillEntries(entries)
  const direction: Direction = kind === 'k-priority-queue-min' ? 1 : -1

  floydBuildKHeapEntries(nodes, keyOrder, direction, k)

  return buildKPriorityQueue(kind, k, keyOrder, direction, values, undefined, { nodes })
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
  return createBinaryPriorityQueue('binary-priority-queue-min', keyOrder, entries)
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
  return createBinaryPriorityQueue('binary-priority-queue-max', keyOrder, entries)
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
  return createKPriorityQueue('k-priority-queue-min', k, keyOrder, entries)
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
  return createKPriorityQueue('k-priority-queue-max', k, keyOrder, entries)
}

/**
 * Rebuild a {@link BinaryPriorityQueue} around an entry array that already
 * satisfies the heap invariant under `keyOrder` in the direction `kind`
 * fixes. Internal to this package; `./serialization.ts` calls it after
 * validating a payload, so the restored layout is exactly the array it was
 * handed. The value-to-index overlay is built lazily from the adopted
 * entries, whose values are already unique.
 *
 * The array is captured by reference, not copied: it becomes the queue's
 * internal storage, and mutating it afterwards is unsupported.
 */
export function restoreBinaryPriorityQueue<K, V>(
  kind: BinaryPriorityQueueKind,
  keyOrder: Order<K>,
  entries: PQEntry<K, V>[],
): BinaryPriorityQueue<K, V> {
  const direction: Direction = kind === 'binary-priority-queue-min' ? 1 : -1
  const values = new Set(entries.map(({ value }) => value))

  return buildBinaryPriorityQueue(kind, keyOrder, direction, values, undefined, { nodes: entries })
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
  assertArity(k, HeapInvalidInputError)

  const direction: Direction = kind === 'k-priority-queue-min' ? 1 : -1
  const values = new Set(entries.map(({ value }) => value))

  return buildKPriorityQueue(kind, k, keyOrder, direction, values, undefined, { nodes: entries })
}

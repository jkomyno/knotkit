/*
 * Storage layout, drawn for a least-recently-used cache after set a, set b,
 * set c, delete c, get b. The numbers are slots;
 * slot 0 is the nil sentinel, so a link of 0 means "none".
 *
 *   slotOf (Map)    a -> 1, b -> 2
 *
 *   slot             0     1     2     3
 *   keys      [      -     a     b     - ]   plain array: generic keys
 *   values    [      -    va    vb     - ]   plain array: generic values
 *   next      [      0     0     1     0 ]   Int32Array, toward the tail; free slots chain here
 *   prev      [      0     2     0     0 ]   Int32Array, toward the head
 *   state     [      0     2     2     0 ]   Uint8Array: free, ghost, or a live state
 *   hits      [      0     0     0     0 ]   Uint8Array, the policy's use counter or bit
 *   weight    [      0     1     1     0 ]   Float64Array
 *   expiresAt [      0   inf   inf     0 ]   Float64Array, clock reading at which the entry expires
 *   epoch     [      0     1     2     3 ]   Float64Array, the write that allocated the slot
 *
 *   a list (head 2, tail 1):   b  <->  a        free list: 3
 *
 * Every entry is one slot index, so moving an entry between queues rewrites
 * two links instead of allocating a node, and a freed slot is reused by the
 * next write rather than left for the garbage collector.
 */

/** A slot nothing occupies; it sits on the free list. */
export const SLOT_FREE = 0
/**
 * A slot that keeps only its key, so a policy can recognise a recently
 * evicted key when it is set again. It is not an entry: reads, `size`, and
 * iteration skip it.
 */
export const SLOT_GHOST = 1
/**
 * The first live state. A policy that keeps several queues tags each live
 * slot with a state at or above this value to record which queue holds it.
 */
export const SLOT_LIVE = 2

/** Number of slots, including the nil sentinel, allocated before the first growth. */
const INITIAL_SLOTS = 16

/**
 * A doubly linked list threaded through the store's link columns. A slot sits
 * in at most one list at a time, because every list shares those columns.
 */
export interface SlotList {
  /** Number of slots in the list. O(1). */
  readonly size: number
  /** The slot at the head, or 0 when the list is empty. O(1). */
  readonly head: number
  /** The slot at the tail, or 0 when the list is empty. O(1). */
  readonly tail: number
  /** The slot one step toward the tail, or 0 past the tail. O(1). */
  readonly next: (slot: number) => number
  /** The slot one step toward the head, or 0 past the head. O(1). */
  readonly previous: (slot: number) => number
  /** Link a slot that is in no list at the head. O(1). */
  readonly pushHead: (slot: number) => void
  /** Unlink a slot this list holds. O(1). */
  readonly remove: (slot: number) => void
  /** Forget every slot without touching the store; used when the store is cleared too. O(1). */
  readonly clear: () => void
}

/**
 * Slots for a cache's entries and ghosts, addressed by key through one `Map`.
 *
 * Column accessors take a slot index and read or write the current typed
 * arrays, which are replaced when the store grows, so callers never hold a
 * column across an allocation.
 */
export interface SlotStore<K, V> {
  /** One past the highest slot ever allocated since the last clear. O(1). */
  readonly extent: number
  /** The epoch of the most recent allocation. O(1). */
  readonly epoch: number
  /** The slot holding the key, live or ghost, or 0. O(1) average. */
  readonly slotOf: (key: K) => number
  /**
   * Take a free slot (growing the columns when none is left), fill it, and
   * map the key to it. The slot's links are unset and its hits are 0. O(1)
   * amortized.
   */
  readonly allocate: (key: K, value: V, weight: number, expiresAt: number, state: number) => number
  /**
   * Turn a ghost back into an entry in place, as if it were newly allocated,
   * except that its links are kept for the policy to unlink. O(1).
   */
  readonly revive: (slot: number, value: V, weight: number, expiresAt: number, state: number) => void
  /** Keep only the slot's key, mark it a ghost, and release its value. O(1). */
  readonly bury: (slot: number) => void
  /** Unmap the slot's key, release its key and value, and put it on the free list. O(1) average. */
  readonly free: (slot: number) => void
  /** Free every slot and shrink the columns back to their initial size. */
  readonly clear: () => void
  readonly keyAt: (slot: number) => K
  readonly valueAt: (slot: number) => V
  readonly setValue: (slot: number, value: V) => void
  readonly stateAt: (slot: number) => number
  readonly setState: (slot: number, state: number) => void
  readonly hitsAt: (slot: number) => number
  readonly setHits: (slot: number, hits: number) => void
  readonly weightAt: (slot: number) => number
  readonly setWeight: (slot: number, weight: number) => void
  readonly expiresAtOf: (slot: number) => number
  readonly setExpiresAt: (slot: number, expiresAt: number) => void
  readonly epochAt: (slot: number) => number
  /** Create an empty list over this store's link columns. */
  readonly createList: () => SlotList
}

/** Create an empty {@link SlotStore}. */
export function createSlotStore<K, V>(): SlotStore<K, V> {
  const slotByKey = new Map<K, number>()
  // A free slot holds `undefined` here, so it releases what it held and the
  // arrays stay packed rather than gaining holes.
  let keys: (K | undefined)[] = []
  let values: (V | undefined)[] = []
  let next = new Int32Array(INITIAL_SLOTS)
  let prev = new Int32Array(INITIAL_SLOTS)
  let state = new Uint8Array(INITIAL_SLOTS)
  let hits = new Uint8Array(INITIAL_SLOTS)
  let weight = new Float64Array(INITIAL_SLOTS)
  let expiresAt = new Float64Array(INITIAL_SLOTS)
  let epochs = new Float64Array(INITIAL_SLOTS)
  // Slot 0 is the nil sentinel, so the first real slot is 1.
  let extent = 1
  let freeHead = 0
  let epoch = 0

  function reset(): void {
    slotByKey.clear()
    keys = [undefined]
    values = [undefined]
    next = new Int32Array(INITIAL_SLOTS)
    prev = new Int32Array(INITIAL_SLOTS)
    state = new Uint8Array(INITIAL_SLOTS)
    hits = new Uint8Array(INITIAL_SLOTS)
    weight = new Float64Array(INITIAL_SLOTS)
    expiresAt = new Float64Array(INITIAL_SLOTS)
    epochs = new Float64Array(INITIAL_SLOTS)
    extent = 1
    freeHead = 0
  }

  function grow(): void {
    const slots = next.length * 2
    const grownNext = new Int32Array(slots)
    grownNext.set(next)
    next = grownNext
    const grownPrev = new Int32Array(slots)
    grownPrev.set(prev)
    prev = grownPrev
    const grownState = new Uint8Array(slots)
    grownState.set(state)
    state = grownState
    const grownHits = new Uint8Array(slots)
    grownHits.set(hits)
    hits = grownHits
    const grownWeight = new Float64Array(slots)
    grownWeight.set(weight)
    weight = grownWeight
    const grownExpiresAt = new Float64Array(slots)
    grownExpiresAt.set(expiresAt)
    expiresAt = grownExpiresAt
    const grownEpochs = new Float64Array(slots)
    grownEpochs.set(epochs)
    epochs = grownEpochs
  }

  // Leaves the links alone: a revived ghost is still linked wherever its
  // policy put it, and the policy unlinks it.
  function fill(slot: number, value: V, slotWeight: number, slotExpiresAt: number, slotState: number): void {
    values[slot] = value
    state[slot] = slotState
    hits[slot] = 0
    weight[slot] = slotWeight
    expiresAt[slot] = slotExpiresAt
    epoch += 1
    epochs[slot] = epoch
  }

  function takeSlot(): number {
    if (freeHead !== 0) {
      const slot = freeHead
      freeHead = next[slot]
      return slot
    }

    if (extent === next.length) grow()

    const slot = extent
    extent += 1
    keys.push(undefined)
    values.push(undefined)
    return slot
  }

  reset()

  return {
    get extent() {
      return extent
    },
    get epoch() {
      return epoch
    },
    slotOf: (key) => slotByKey.get(key) ?? 0,
    allocate: (key, value, slotWeight, slotExpiresAt, slotState) => {
      const slot = takeSlot()
      keys[slot] = key
      next[slot] = 0
      prev[slot] = 0
      fill(slot, value, slotWeight, slotExpiresAt, slotState)
      slotByKey.set(key, slot)
      return slot
    },
    revive: fill,
    bury: (slot) => {
      values[slot] = undefined
      state[slot] = SLOT_GHOST
      weight[slot] = 0
    },
    free: (slot) => {
      slotByKey.delete(keys[slot] as K)
      keys[slot] = undefined
      values[slot] = undefined
      state[slot] = SLOT_FREE
      next[slot] = freeHead
      freeHead = slot
    },
    clear: reset,
    keyAt: (slot) => keys[slot] as K,
    valueAt: (slot) => values[slot] as V,
    setValue: (slot, value) => {
      values[slot] = value
    },
    stateAt: (slot) => state[slot],
    setState: (slot, slotState) => {
      state[slot] = slotState
    },
    hitsAt: (slot) => hits[slot],
    setHits: (slot, slotHits) => {
      hits[slot] = slotHits
    },
    weightAt: (slot) => weight[slot],
    setWeight: (slot, slotWeight) => {
      weight[slot] = slotWeight
    },
    expiresAtOf: (slot) => expiresAt[slot],
    setExpiresAt: (slot, slotExpiresAt) => {
      expiresAt[slot] = slotExpiresAt
    },
    epochAt: (slot) => epochs[slot],
    createList: () => {
      let head = 0
      let tail = 0
      let size = 0

      return {
        get size() {
          return size
        },
        get head() {
          return head
        },
        get tail() {
          return tail
        },
        next: (slot) => next[slot],
        previous: (slot) => prev[slot],
        pushHead: (slot) => {
          prev[slot] = 0
          next[slot] = head
          if (head === 0) tail = slot
          else prev[head] = slot
          head = slot
          size += 1
        },
        remove: (slot) => {
          const before = prev[slot]
          const after = next[slot]
          if (before === 0) head = after
          else next[before] = after
          if (after === 0) tail = before
          else prev[after] = before
          prev[slot] = 0
          next[slot] = 0
          size -= 1
        },
        clear: () => {
          head = 0
          tail = 0
          size = 0
        },
      }
    },
  }
}

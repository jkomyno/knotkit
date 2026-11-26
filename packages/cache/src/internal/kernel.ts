import type { Cache, CacheEntry, CacheKind, CacheOptions, CustomCacheKind } from '../cache'
import { assertClockReading, assertEntryWeight, assertValue, resolveCacheOptions } from './validation'
import { createSlotStore, SLOT_GHOST, SLOT_LIVE, type SlotStore } from './slot-store'
import { createWeightSum } from './weight-sum'

/**
 * The part of a cache that differs between eviction policies.
 *
 * The kernel owns every slot's lifetime, the key map, weights, expiry,
 * validation, and iteration; a policy owns only the order its live slots sit
 * in. Every hook runs with the slot's columns intact, and none of them may
 * allocate or free a live slot: that is the kernel's job. Hooks are closures
 * in a frozen record, built once per cache by the policy's
 * {@link CachePolicyFactory}.
 *
 * - `attach(slot, wasGhost)` links a slot that just became live into the
 *   policy's queues. The kernel has already set its state to `SLOT_LIVE`;
 *   the policy may overwrite it with any state at or above `SLOT_LIVE` to
 *   record which queue holds it. `wasGhost` is true when the slot was a ghost
 *   of the same key until this write and still sits wherever the policy
 *   linked the ghost, so the policy must unlink it first.
 * - `hit(slot)` records a use from `get`.
 * - `replace(slot, previousWeight)` records a `set` of a key that was
 *   already live. The slot already carries the new value and weight;
 *   `previousWeight` lets a policy that sums weights per queue correct its sum.
 *   A replacement counts as a use.
 * - `evict(protect, now)` chooses the next slot to remove to make room,
 *   unlinks it from the policy's queues, and returns it. It must never return
 *   `protect` (the live slot of the key being set, or 0) and must return a
 *   live slot whenever one other than `protect` exists; the kernel only calls
 *   it then. It may reorder, promote, or demote other slots on the way, and it
 *   may free ghost slots it keeps (through `SlotStore.free`, after unlinking
 *   them). `now` is the clock reading of the `set` (0 without expiry): a
 *   candidate that has expired by then (`SlotStore.isExpired(slot, now)`)
 *   must be returned as soon as the policy reaches it, without promoting,
 *   reinserting, or clearing anything for it, so an expired entry never
 *   outlasts a live one on the strength of uses it banked while alive. The
 *   kernel drops an expired victim without reporting it.
 * - `bury(slot)`, optional, runs after an unexpired victim has been reported
 *   and its weight released. Returning `true` means the policy kept the slot
 *   as a ghost: it called `SlotStore.bury` and linked the slot into its own
 *   ghost bookkeeping. Returning `false`, or omitting the hook, lets the
 *   kernel free the slot. Expired victims are always freed.
 * - `detach(slot)` unlinks a live slot the kernel is about to free because it
 *   was deleted or expired.
 * - `clear()` forgets every queue, including ghosts; the kernel clears the
 *   store itself.
 */
export interface CachePolicy {
  readonly attach: (slot: number, wasGhost: boolean) => void
  readonly hit: (slot: number) => void
  readonly replace: (slot: number, previousWeight: number) => void
  readonly evict: (protect: number, now: number) => number
  readonly bury?: (slot: number) => boolean
  readonly detach: (slot: number) => void
  readonly clear: () => void
}

/**
 * Build one cache's policy over its slot store. `capacity` is the validated
 * bound, in entries or in weight, so a policy can size its queues by it.
 */
export type CachePolicyFactory = <K, V>(store: SlotStore<K, V>, capacity: number) => CachePolicy

/** The array `set` returns when nothing was evicted, shared so that path allocates nothing. */
const NOTHING_EVICTED: readonly never[] = Object.freeze([])

/**
 * Build a {@link Cache} that follows the policy `createPolicy` builds.
 *
 * @throws {CacheInvalidInputError} With `INVALID_CAPACITY`, `MISSING_CLOCK`, or
 * `INVALID_TIME_TO_LIVE` when the options cannot bound a cache.
 */
export function createCache<K, V>(
  kind: CacheKind | CustomCacheKind,
  options: CacheOptions<K, V>,
  createPolicy: (store: SlotStore<K, V>, capacity: number) => CachePolicy,
): Cache<K, V> {
  const { capacity, weigh, expiry } = resolveCacheOptions(options)
  const trace = options.trace
  const store = createSlotStore<K, V>(expiry?.timeToLive)
  const policy = createPolicy(store, capacity)

  let size = 0
  const totalWeight = createWeightSum()

  /** The current clock reading, or 0 when entries never expire. */
  function now(): number {
    return expiry === undefined ? 0 : assertClockReading(expiry.clock())
  }

  function releaseWeight(slot: number): void {
    size -= 1
    totalWeight.add(-store.weightAt(slot))
  }

  /** Remove a live slot outside of eviction: a delete or an expired read. */
  function drop(slot: number, reason: 'delete' | 'expire'): void {
    trace?.push({ kind: reason, key: store.keyAt(slot) })
    policy.detach(slot)
    releaseWeight(slot)
    store.free(slot)
  }

  /** The slot if it is live, 0 otherwise, dropping it first when it has expired. */
  function liveSlot(slot: number, at: number): number {
    if (slot === 0 || store.stateAt(slot) < SLOT_LIVE) {
      return 0
    }

    if (store.isExpired(slot, at)) {
      drop(slot, 'expire')
      return 0
    }

    return slot
  }

  /** The live slot holding the key, 0 when absent, dropping it first when it has expired. */
  const liveSlotOf = (key: K, at: number): number => liveSlot(store.slotOf(key), at)
  // The epoch is read here, outside the generator, so the cutoff is the call to
  // keys(), values(), or entries() rather than the first step. A slot allocated
  // after that carries a later epoch, which is how a reused slot is told apart
  // from the entry it held when the walk began.
  const walk = <T>(project: (slot: number) => T): Generator<T, undefined, undefined> => walkFrom(store.epoch, project)

  function* walkFrom<T>(startEpoch: number, project: (slot: number) => T): Generator<T, undefined, undefined> {
    for (let slot = 1; slot < store.extent; slot += 1) {
      if (store.stateAt(slot) >= SLOT_LIVE && store.epochAt(slot) <= startEpoch && !store.isExpired(slot, now())) {
        yield project(slot)
      }
    }
  }

  const entryAt = (slot: number): CacheEntry<K, V> => ({ key: store.keyAt(slot), value: store.valueAt(slot) })

  return {
    kind,
    get size() {
      return size
    },
    get totalWeight() {
      return totalWeight.value
    },
    get: (key) => {
      const slot = liveSlotOf(key, now())

      if (slot === 0) {
        trace?.push({ kind: 'miss', key })
        return undefined
      }

      trace?.push({ kind: 'hit', key })
      policy.hit(slot)
      return store.valueAt(slot)
    },
    peek: (key) => {
      const slot = liveSlotOf(key, now())

      return slot === 0 ? undefined : store.valueAt(slot)
    },
    has: (key) => liveSlotOf(key, now()) !== 0,
    set: (key, value) => {
      // Every check that can throw runs before the first mutation.
      assertValue(value)
      const weight = weigh === undefined ? 1 : assertEntryWeight(weigh(key, value), capacity)
      const at = now()
      const found = store.slotOf(key)
      const protect = liveSlot(found, at)
      const previousWeight = protect === 0 ? 0 : store.weightAt(protect)
      const othersLive = protect === 0 ? 0 : 1

      let evicted: CacheEntry<K, V>[] | undefined
      let evictedAny = false

      // Evict before attaching, so a policy never picks the entry being
      // written. Compare before adding so even a proposed sum above the largest
      // finite number cannot overflow the accounting.
      while (size > othersLive && totalWeight.compare(capacity, previousWeight, weight) > 0) {
        evictedAny = true
        const victim = policy.evict(protect, at)
        const expired = store.isExpired(victim, at)

        releaseWeight(victim)
        trace?.push({ kind: expired ? 'expire' : 'evict', key: store.keyAt(victim) })

        if (expired) {
          store.free(victim)
          continue
        }

        evicted ??= []
        evicted.push(entryAt(victim))

        if (policy.bury === undefined || !policy.bury(victim)) {
          store.free(victim)
        }
      }

      trace?.push({ kind: protect !== 0 ? 'update' : 'insert', key })

      if (protect !== 0) {
        store.setValue(protect, value)
        store.setWeight(protect, weight)
        store.setWrittenAt(protect, at)
        totalWeight.add(-previousWeight)
        totalWeight.add(weight)
        policy.replace(protect, previousWeight)
      } else {
        // Eviction may have freed this key's ghost, so look it up again only then.
        const ghost = evictedAny ? store.slotOf(key) : found

        // Count the entry before attaching it, so the kernel stays consistent
        // when a custom policy's attach throws after the slot is filled.
        size += 1
        totalWeight.add(weight)

        if (ghost !== 0 && store.stateAt(ghost) === SLOT_GHOST) {
          store.revive(ghost, value, weight, at, SLOT_LIVE)
          policy.attach(ghost, true)
        } else {
          policy.attach(store.allocate(key, value, weight, at, SLOT_LIVE), false)
        }
      }

      return evicted ?? NOTHING_EVICTED
    },
    delete: (key) => {
      const slot = store.slotOf(key)

      if (slot === 0 || store.stateAt(slot) < SLOT_LIVE) {
        return false
      }

      const expired = store.isExpired(slot, now())

      drop(slot, expired ? 'expire' : 'delete')
      return !expired
    },
    clear: () => {
      policy.clear()
      store.clear()
      size = 0
      totalWeight.clear()
    },
    deleteExpired: () => {
      if (expiry === undefined) {
        return 0
      }

      const at = now()

      let removed = 0

      for (let slot = 1; slot < store.extent; slot += 1) {
        if (store.stateAt(slot) >= SLOT_LIVE && store.isExpired(slot, at)) {
          drop(slot, 'expire')
          removed += 1
        }
      }

      return removed
    },
    keys: () => walk(store.keyAt),
    values: () => walk(store.valueAt),
    entries: () => walk(entryAt),
  }
}

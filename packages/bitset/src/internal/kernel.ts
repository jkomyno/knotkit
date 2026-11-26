import type { Bitset, BitsetKind, BitsetOperand } from '../bitset'
import {
  type ChunkSource,
  type ChunkView,
  foldChunks,
  idRunSource,
  sourceIsSubsetOf,
  sourcesAreDisjoint,
  sourcesEqual,
  sourcesIntersectionSize,
} from './chunks'
import { bitsetState } from './state'
import { assertBound, assertId, assertRange, failOperand, resolvePosition } from './validation'

/**
 * What a container layout must provide, and nothing more.
 *
 * The public contract — validation, operand staging, cross-layout algebra, and
 * iterator invalidation — lives once in {@link createBitset}, so `dense` and
 * `roaring` differ only in the container operations below.
 */
export interface BitsetKernel {
  readonly kind: BitsetKind
  /** A counter every mutating member bumps, so an open iterator can detect change. */
  readonly version: () => number
  readonly size: () => number
  /** `id` has already been validated. */
  readonly has: (id: number) => boolean
  /** `id` has already been validated. */
  readonly add: (id: number) => boolean
  /** `id` has already been validated. */
  readonly delete: (id: number) => boolean
  /** `[start, end)` has already been validated against the bound domain. */
  readonly addRange: (start: number, end: number) => number
  /** `[start, end)` has already been validated against the bound domain. */
  readonly deleteRange: (start: number, end: number) => number
  /** Number of stored ids in the validated `[start, end)`. */
  readonly countRange: (start: number, end: number) => number
  readonly clear: () => void
  /**
   * Ascending walk over stored ids that throws `MODIFIED_DURING_ITERATION` from
   * any step, including the final one, taken after `version()` moved past
   * `expected`.
   */
  readonly ids: (expected: number) => Generator<number, undefined, undefined>
  /** Number of stored ids at or below the validated `id`. */
  readonly rank: (id: number) => number
  /** The `index`-th smallest id, for a non-negative index below `size`. */
  readonly at: (index: number) => number
  /** The `index`-th largest id, for a non-negative index below `size`. */
  readonly atFromEnd: (index: number) => number
  /** Smallest stored id at or above the validated bound, or `undefined`. */
  readonly ceiling: (bound: number) => number | undefined
  /** Largest stored id at or below the validated id, or `undefined`. */
  readonly floor: (id: number) => number | undefined
  readonly source: () => ChunkSource
  /** Union one chunk in, returning the number of ids added. */
  readonly applyChunkUnion: (key: number, view: ChunkView) => number
  /** Keep only the ids one chunk holds, returning the number of ids deleted. */
  readonly applyChunkIntersect: (key: number, view: ChunkView) => number
  /** Remove the ids one chunk holds, returning the number of ids deleted. */
  readonly applyChunkDelete: (key: number, view: ChunkView) => number
  /** Remove every id whose chunk key is absent from `keys`, returning the number deleted. */
  readonly dropChunksNotIn: (keys: ReadonlySet<number>) => number
  /**
   * Add a staged run of validated ids, in any order and with repeats, returning
   * the number added. Each layout picks its own strategy: `roaring` sorts and
   * merges a chunk at a time, `dense` sets one bit per id.
   */
  readonly addIds: (ids: Uint32Array) => number
  /** Delete a staged run of validated ids, returning the number deleted. */
  readonly deleteIds: (ids: Uint32Array) => number
}

/**
 * Wire a container layout into the public contract.
 *
 * @param kernel - The layout's container operations.
 */
export function createBitset(kernel: BitsetKernel): Bitset {
  // The version is read when the iterator is created, not at its first step, so
  // a mutation between `values()` and the first `next()` is caught too.
  const iterate = (): IterableIterator<number> => kernel.ids(kernel.version())

  return {
    kind: kernel.kind,
    get size(): number {
      return kernel.size()
    },
    // `(id >>> 0) === id` is the id test inlined: true exactly for integers in `0 … 2 ** 32 - 1`.
    has: (id: number) => typeof id === 'number' && id >>> 0 === id && kernel.has(id),
    add: (id: number) => kernel.add(assertId(id, 'add')),
    delete: (id: number) => kernel.delete(assertId(id, 'delete')),
    addRange: (start: number, end: number) => {
      const range = assertRange(start, end, 'addRange')

      return kernel.addRange(range.start, range.end)
    },
    deleteRange: (start: number, end: number) => {
      const range = assertRange(start, end, 'deleteRange')

      return kernel.deleteRange(range.start, range.end)
    },
    countRange: (start: number, end: number) => {
      const range = assertRange(start, end, 'countRange')

      return kernel.countRange(range.start, range.end)
    },
    clear: () => kernel.clear(),
    addAll: (ids: Iterable<number>) => {
      const other = fieldKernel(ids)

      if (other === kernel) {
        return 0
      }

      if (other === undefined) {
        return kernel.addIds(stageIds(ids, 'addAll'))
      }

      return foldChunks(other.source(), kernel.applyChunkUnion)
    },
    deleteAll: (ids: Iterable<number>) => {
      const other = fieldKernel(ids)

      if (other === kernel) {
        const removed = kernel.size()

        kernel.clear()
        return removed
      }

      if (other === undefined) {
        return kernel.deleteIds(stageIds(ids, 'deleteAll'))
      }

      return foldChunks(other.source(), kernel.applyChunkDelete)
    },
    retainAll: (ids: Iterable<number>) => {
      const other = fieldKernel(ids)

      if (other === kernel) {
        return 0
      }

      return retainSource(kernel, other === undefined ? idRunSource(stageIds(ids, 'retainAll')) : other.source())
    },
    equals: (other: BitsetOperand) => {
      const operand = fieldKernel(other)

      if (operand === kernel) {
        return true
      }

      if (operand === undefined) {
        const set = setLikeOperand(other, 'equals')

        return set.size === kernel.size() && everyIdIn(kernel, set)
      }

      if (operand.size() !== kernel.size()) {
        return false
      }

      return sourcesEqual(kernel.source(), operand.source())
    },
    isSubsetOf: (other: BitsetOperand) => {
      const operand = fieldKernel(other)

      if (operand === kernel) {
        return true
      }

      if (operand === undefined) {
        const set = setLikeOperand(other, 'isSubsetOf')

        return kernel.size() <= set.size && everyIdIn(kernel, set)
      }

      if (kernel.size() > operand.size()) {
        return false
      }

      return sourceIsSubsetOf(kernel.source(), operand.source())
    },
    isDisjointFrom: (other: BitsetOperand) => {
      const operand = fieldKernel(other)

      if (operand === kernel) {
        return kernel.size() === 0
      }

      if (operand === undefined) {
        return sharedWith(kernel, setLikeOperand(other, 'isDisjointFrom'), true) === 0
      }

      return sourcesAreDisjoint(kernel.source(), operand.source())
    },
    intersectionSize: (other: BitsetOperand) => {
      const operand = fieldKernel(other)

      if (operand === kernel) {
        return kernel.size()
      }

      if (operand === undefined) {
        return sharedWith(kernel, setLikeOperand(other, 'intersectionSize'), false)
      }

      return sourcesIntersectionSize(kernel.source(), operand.source())
    },
    at: (position: number) => {
      const size = kernel.size()
      const index = resolvePosition(position, size, 'at')

      // Walk from whichever end is nearer, so `at(-1)` reads the largest id
      // without scanning past every smaller one.
      return index < size / 2 ? kernel.at(index) : kernel.atFromEnd(size - 1 - index)
    },
    rank: (id: number) => kernel.rank(assertId(id, 'rank')),
    ceiling: (bound: number) => kernel.ceiling(assertBound(bound, 'ceiling')),
    floor: (id: number) => kernel.floor(assertId(id, 'floor')),
    values: iterate,
    keys: iterate,
    [Symbol.iterator]: iterate,
  }
}

/** Whether a value is an id, without throwing: `has` is total. */
export function isId(value: unknown): value is number {
  return typeof value === 'number' && value >>> 0 === value
}

/** The kernel behind a value this package produced, or `undefined` for anything else. */
export function fieldKernel(operand: unknown): BitsetKernel | undefined {
  return bitsetState.stateOf(operand)?.kernel
}

/**
 * Drain a generic operand into a validated id run before anything is applied,
 * so a call applies completely or not at all.
 *
 * @param operation - The public member name, for the error message.
 */
export function stageIds(ids: Iterable<number>, operation: string): Uint32Array {
  let buffer = new Uint32Array(16)
  let length = 0

  for (const value of ids) {
    if (length === buffer.length) {
      const grown = new Uint32Array(buffer.length * 2)

      grown.set(buffer)
      buffer = grown
    }

    buffer[length] = assertId(value, operation)
    length += 1
  }

  return buffer.subarray(0, length)
}

function retainSource(kernel: BitsetKernel, source: ChunkSource): number {
  const keys = new Set<number>()
  const deleted = foldChunks(source, (key, view) => {
    keys.add(key)
    return kernel.applyChunkIntersect(key, view)
  })

  return deleted + kernel.dropChunksNotIn(keys)
}

/** Read the ES set-like record of an operand this package did not produce, or throw `INVALID_OPERAND`. */
function setLikeOperand(value: unknown, operation: string): BitsetOperand {
  if (typeof value === 'object' && value !== null) {
    const candidate = value as Partial<Record<keyof BitsetOperand, unknown>>

    if (
      typeof candidate.size === 'number' &&
      !Number.isNaN(candidate.size) &&
      typeof candidate.has === 'function' &&
      typeof candidate.keys === 'function'
    ) {
      return value as BitsetOperand
    }
  }

  return failOperand(operation)
}

/** Whether `set.has` holds for every id this bitset stores. */
function everyIdIn(kernel: BitsetKernel, set: BitsetOperand): boolean {
  for (const id of kernel.ids(kernel.version())) {
    if (!set.has(id)) {
      return false
    }
  }

  return true
}

/**
 * Count the ids a bitset shares with a set-like, walking whichever side is
 * smaller as the native set methods do. With `stopAtFirst`, return as soon as
 * one shared id is found.
 */
function sharedWith(kernel: BitsetKernel, set: BitsetOperand, stopAtFirst: boolean): number {
  let shared = 0

  if (kernel.size() <= set.size) {
    for (const id of kernel.ids(kernel.version())) {
      if (!set.has(id)) {
        continue
      }

      shared += 1

      if (stopAtFirst) {
        return shared
      }
    }

    return shared
  }

  const seen = new Set<number>()
  const iterator = set.keys()

  for (let step = iterator.next(); step.done !== true; step = iterator.next()) {
    const value: unknown = step.value

    if (!isId(value) || seen.has(value) || !kernel.has(value)) {
      continue
    }

    seen.add(value)
    shared += 1

    if (stopAtFirst) {
      return shared
    }
  }

  return shared
}

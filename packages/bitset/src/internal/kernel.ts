import { BITSET_MAX_ID, type Bitset, type BitsetKind } from '../bitset'
import {
  type ChunkSource,
  type ChunkView,
  nextChunk,
  sourceIsSubsetOf,
  sourcesAreDisjoint,
  sourcesEqual,
  sourcesIntersectionSize,
} from './chunks'
import { bitsetState } from './state'
import { assertBound, assertId, assertRange, failForeign, resolvePosition } from './validation'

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
  readonly clear: () => void
  /** Ascending, fail-fast walk over stored ids. */
  readonly ids: () => Generator<number, undefined, undefined>
  /** Number of stored ids at or below the validated `id`. */
  readonly rank: (id: number) => number
  /** The `index`-th smallest id, for a non-negative index below `size`. */
  readonly at: (index: number) => number
  /** Smallest stored id at or above the validated bound, or `undefined`. */
  readonly ceiling: (bound: number) => number | undefined
  readonly source: () => ChunkSource
  /** Union one chunk in, returning the number of ids added. */
  readonly applyChunkUnion: (key: number, view: ChunkView) => number
  /** Keep only the ids one chunk holds, returning the number of ids deleted. */
  readonly applyChunkIntersect: (key: number, view: ChunkView) => number
  /** Remove the ids one chunk holds, returning the number of ids deleted. */
  readonly applyChunkDelete: (key: number, view: ChunkView) => number
  /** Remove every id whose chunk key is absent from `keys`, returning the number deleted. */
  readonly dropChunksNotIn: (keys: ReadonlySet<number>) => number
}

/**
 * Wire a container layout into the public contract.
 *
 * @param kernel - The layout's container operations.
 */
export function createBitset(kernel: BitsetKernel): Bitset {
  const iterate = (): IterableIterator<number> => kernel.ids()

  return {
    kind: kernel.kind,
    get size(): number {
      return kernel.size()
    },
    has: (id: number) => isId(id) && kernel.has(id),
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
    clear: () => kernel.clear(),
    addAll: (ids: Iterable<number>) => {
      const other = fieldKernel(ids)
      if (other !== undefined) {
        if (other === kernel) return 0
        return unionSource(kernel, other.source())
      }

      const staged = stageIds(ids, 'addAll')
      let added = 0
      for (let index = 0; index < staged.length; index += 1) {
        if (kernel.add(staged[index])) added += 1
      }

      return added
    },
    deleteAll: (ids: Iterable<number>) => {
      const other = fieldKernel(ids)
      if (other !== undefined) {
        if (other === kernel) {
          const removed = kernel.size()
          kernel.clear()
          return removed
        }

        return deleteSource(kernel, other.source())
      }

      const staged = stageIds(ids, 'deleteAll')
      let deleted = 0
      for (let index = 0; index < staged.length; index += 1) {
        if (kernel.delete(staged[index])) deleted += 1
      }

      return deleted
    },
    retainAll: (ids: Iterable<number>) => {
      const other = fieldKernel(ids)
      if (other !== undefined) {
        if (other === kernel) return 0
        return retainSource(kernel, other.source())
      }

      const keep = new Set<number>(stageIds(ids, 'retainAll'))
      const doomed: number[] = []
      for (const id of kernel.ids()) {
        if (!keep.has(id)) doomed.push(id)
      }

      let deleted = 0
      for (const id of doomed) {
        if (kernel.delete(id)) deleted += 1
      }

      return deleted
    },
    equals: (other: Bitset) => {
      const operand = operandKernel(other, 'equals')
      if (operand === kernel) return true
      if (operand.size() !== kernel.size()) return false
      return sourcesEqual(kernel.source(), operand.source())
    },
    isSubsetOf: (other: Bitset) => {
      const operand = operandKernel(other, 'isSubsetOf')
      if (operand === kernel) return true
      if (kernel.size() > operand.size()) return false
      return sourceIsSubsetOf(kernel.source(), operand.source())
    },
    isDisjointFrom: (other: Bitset) => {
      const operand = operandKernel(other, 'isDisjointFrom')
      if (operand === kernel) return kernel.size() === 0
      return sourcesAreDisjoint(kernel.source(), operand.source())
    },
    intersectionSize: (other: Bitset) => {
      const operand = operandKernel(other, 'intersectionSize')
      if (operand === kernel) return kernel.size()
      return sourcesIntersectionSize(kernel.source(), operand.source())
    },
    at: (position: number) => kernel.at(resolvePosition(position, kernel.size(), 'at')),
    rank: (id: number) => kernel.rank(assertId(id, 'rank')),
    ceiling: (bound: number) => kernel.ceiling(assertBound(bound, 'ceiling')),
    values: iterate,
    keys: iterate,
    [Symbol.iterator]: iterate,
  }
}

/** Whether a value is an id, without throwing: `has` is total. */
export function isId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= BITSET_MAX_ID
}

function fieldKernel(operand: unknown): BitsetKernel | undefined {
  return bitsetState.stateOf(operand)?.kernel
}

function operandKernel(operand: unknown, operation: string): BitsetKernel {
  const kernel = fieldKernel(operand)
  if (kernel === undefined) failForeign(operation)
  return kernel
}

/** Drain a generic operand into a validated id run before anything is applied. */
function stageIds(ids: Iterable<number>, operation: string): Uint32Array {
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

function unionSource(kernel: BitsetKernel, source: ChunkSource): number {
  let added = 0
  let cursor = nextChunk(source, 0)
  while (cursor !== undefined) {
    added += kernel.applyChunkUnion(cursor.key, cursor.view)
    cursor = nextChunk(source, cursor.index + 1)
  }

  return added
}

function deleteSource(kernel: BitsetKernel, source: ChunkSource): number {
  let deleted = 0
  let cursor = nextChunk(source, 0)
  while (cursor !== undefined) {
    deleted += kernel.applyChunkDelete(cursor.key, cursor.view)
    cursor = nextChunk(source, cursor.index + 1)
  }

  return deleted
}

function retainSource(kernel: BitsetKernel, source: ChunkSource): number {
  const keys = new Set<number>()
  let deleted = 0
  let cursor = nextChunk(source, 0)
  while (cursor !== undefined) {
    keys.add(cursor.key)
    deleted += kernel.applyChunkIntersect(cursor.key, cursor.view)
    cursor = nextChunk(source, cursor.index + 1)
  }

  return deleted + kernel.dropChunksNotIn(keys)
}

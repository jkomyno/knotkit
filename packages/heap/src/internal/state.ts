import { stateBridge } from '@knotkit/wire'

import { HeapInvalidInputError } from '../errors'

/**
 * The state a heap closure holds, gathered into one shape so
 * `serializeHeap`/`deserializeHeap` can read and rebuild it without the public
 * interfaces exposing any of it. The node array *is* the whole state for a
 * plain heap; a priority queue's entry array is the same shape instantiated at
 * its entry type.
 */
export interface InternalState<A> {
  /** The node array in internal heap order. Mutated in place by the structure's methods. */
  readonly nodes: A[]
}

/**
 * The one bridge every heap layout attaches its state through.
 *
 * `@knotkit/wire` owns the mechanism, so the three packages that need it agree
 * on the key shape and on the duplicate-copy behavior instead of each
 * re-deriving `Symbol.for` and its rationale. Only the serializers and the
 * tests call {@link readInternalState}; nothing here is re-exported from
 * `src/index.ts`, and mutating state reached this way is unsupported: only
 * `deserializeHeap()` validates untrusted input.
 */
const heapStateBridge = stateBridge<InternalState<unknown>>('@knotkit/heap/internal-state@1')

/** Attach a heap's state to the object its factory returns, non-enumerably. */
export function attachState<A>(structure: object, state: InternalState<A>): void {
  heapStateBridge.attach(structure, state as InternalState<unknown>)
}

/**
 * Read the {@link InternalState} a structure carries. Shared by the per-layout
 * `getInternalState` wrappers.
 *
 * @throws {HeapInvalidInputError} With code `FOREIGN_STRUCTURE` when
 * `structure` was not produced by this package's own factories.
 */
export function readInternalState<A>(structure: object): InternalState<A> {
  const state = heapStateBridge.stateOf(structure)

  if (state === undefined) {
    throw new HeapInvalidInputError(
      'FOREIGN_STRUCTURE',
      'No internal state registered for this structure: it was not produced by the @knotkit/heap factories',
    )
  }

  return state as InternalState<A>
}

import { stateBridge } from '@knotkit/wire'

/**
 * The one bridge a snapshot set attaches its state through.
 *
 * `@knotkit/wire` owns the mechanism, so the packages that need private state
 * agree on the key shape and on the duplicate-copy behavior instead of each
 * re-deriving `Symbol.for` and its rationale. Untyped on purpose: the state
 * shape belongs to `../snapshot-set.ts`, and naming it here would make this
 * module and that one import each other.
 *
 * Only `../serialization.ts` and the tests read through this bridge, and
 * mutating what it returns is unsupported: only `deserializeSnapshotSet()`
 * validates untrusted input.
 */
const bridge = stateBridge<unknown>('@knotkit/snapshot-set/internal-state@1')

/** Attach a snapshot set's state to the object its factory returns, non-enumerably. */
export function attachState(structure: object, state: unknown): void {
  bridge.attach(structure, state)
}

/** Return the state attached to `structure`, or `undefined` when it carries none. */
export function stateOf(structure: unknown): unknown {
  return bridge.stateOf(structure)
}

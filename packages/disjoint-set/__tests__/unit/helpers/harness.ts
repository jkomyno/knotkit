import {
  GROWABLE_DISJOINT_SET_KINDS,
  GROWABLE_DISJOINT_SET_LAYOUTS,
  type GrowableDisjointSetFactory,
  type GrowableDisjointSetKind,
} from 'src'

/**
 * Every growable layout, derived from the package's own table rather than
 * listed here. A layout added to `GROWABLE_DISJOINT_SET_LAYOUTS` is enrolled in
 * every suite that iterates this array without an edit, which is the point of
 * the table existing.
 *
 * Labelled by `kind`, so a failing suite names the same value the failing
 * structure reports.
 */
export const factories: readonly (readonly [kind: GrowableDisjointSetKind, create: GrowableDisjointSetFactory])[] =
  GROWABLE_DISJOINT_SET_KINDS.map((kind) => [kind, GROWABLE_DISJOINT_SET_LAYOUTS[kind]] as const)

/** Send a serialized disjoint set through JSON, the way a caller persisting one would. */
export const throughJson = <Serialized>(serialized: Serialized): Serialized =>
  // JSON.parse is untyped by construction. The shape is checked by the assertions that follow.
  JSON.parse(JSON.stringify(serialized)) as Serialized

/**
 * Run `fn` and return the error it throws, so assertions on the error's shape
 * run unconditionally rather than inside a `try`/`catch` (which `expect`
 * cannot see into, and which vitest's `no-conditional-expect` rule flags).
 *
 * @throws {Error} When `fn` does not throw.
 */
export function captureError(fn: () => void): unknown {
  try {
    fn()
  } catch (error) {
    return error
  }

  throw new Error('Expected function to throw')
}

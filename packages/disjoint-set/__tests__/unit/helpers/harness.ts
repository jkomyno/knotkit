import { layoutRows } from '@knotkit/testing'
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
  layoutRows(GROWABLE_DISJOINT_SET_KINDS, GROWABLE_DISJOINT_SET_LAYOUTS)

/**
 * `throughJson` sends a serialized disjoint set through JSON the way a caller
 * persisting one would; `captureError` captures a thrown error so the
 * assertions that follow run unconditionally. Both live in `@knotkit/testing`.
 */
export { captureError, throughJson } from '@knotkit/testing'

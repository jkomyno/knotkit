import { layoutRows } from 'knotkit/testing'
import {
  GROWABLE_DISJOINT_SET_KINDS,
  __GROWABLE_DISJOINT_SET_LAYOUTS,
  type GrowableDisjointSetFactory,
  type GrowableDisjointSetKind,
} from '../../../src'

export const factories: readonly (readonly [kind: GrowableDisjointSetKind, create: GrowableDisjointSetFactory])[] =
  layoutRows(GROWABLE_DISJOINT_SET_KINDS, __GROWABLE_DISJOINT_SET_LAYOUTS)

export { captureError, throughJson } from 'knotkit/testing'

import { type SnapshotSet, type SnapshotSetKind, snapshotSet } from './snapshot-set'

/** Factory signature shared by every snapshot-set layout. */
export interface SnapshotSetFactory {
  <T>(values?: Iterable<T>): SnapshotSet<T>
}

/** Every snapshot-set layout, keyed by the `kind` its factory reports. */
export const __SNAPSHOT_SET_LAYOUTS: Readonly<Record<SnapshotSetKind, SnapshotSetFactory>> = Object.freeze({
  'version-chain': snapshotSet,
})

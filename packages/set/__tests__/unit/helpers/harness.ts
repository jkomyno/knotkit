import type { SerializedSnapshotSet } from 'src'

/** Send a serialized snapshot set through JSON, the way a caller persisting one would. */
export const throughJson = <T>(serialized: SerializedSnapshotSet<T>): SerializedSnapshotSet<T> =>
  // JSON.parse is untyped by construction. The shape is checked by the assertions that follow.
  JSON.parse(JSON.stringify(serialized)) as SerializedSnapshotSet<T>

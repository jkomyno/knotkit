/**
 * `throughJson` sends a serialized snapshot set through JSON the way a caller
 * persisting one would; `captureError` captures a thrown error so the
 * assertions that follow run unconditionally. Both live in `@knotkit/testing`.
 */
export { captureError, throughJson } from '@knotkit/testing'

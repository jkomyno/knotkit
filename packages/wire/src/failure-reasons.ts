/**
 * Reasons that a consumer maps exhaustively to its own package-scoped parse
 * codes. These values are deliberately not error codes.
 */
const failureReasons = [
  'invalid-magic',
  'unsupported-envelope-version',
  'unsupported-payload-version',
  'invalid-section-geometry',
  'nonzero-padding',
  'misaligned-section',
  'truncated-payload',
  'invalid-codec-result',
  'decode-budget-exceeded',
  'unstable-buffer',
  'wrong-format',
  'integrity-mismatch',
] as const

export const WIRE_FAILURE_REASONS: Readonly<typeof failureReasons> = Object.freeze(failureReasons)

export type WireFailureReason = (typeof WIRE_FAILURE_REASONS)[number]

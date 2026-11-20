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
  'unknown-kind',
] as const

export const WIRE_FAILURE_REASONS: Readonly<typeof failureReasons> = Object.freeze(failureReasons)

export type WireFailureReason = (typeof WIRE_FAILURE_REASONS)[number]

/**
 * The SCREAMING_SNAKE_CASE spelling of one kebab-case failure reason.
 */
type SnakeUpper<Reason extends string> = Reason extends `${infer Head}-${infer Rest}`
  ? `${Uppercase<Head>}_${SnakeUpper<Rest>}`
  : Uppercase<Reason>

/** The parse-code spelling a consumer package owns for a wire failure reason. */
export type WireFailureCode = SnakeUpper<WireFailureReason>

/** Every failure reason mapped to the parse code its consumer package must own. */
export const WIRE_FAILURE_CODES: Readonly<Record<WireFailureReason, WireFailureCode>> = Object.freeze(
  Object.fromEntries(
    WIRE_FAILURE_REASONS.map((reason) => [reason, reason.toUpperCase().replaceAll('-', '_')]),
  ) as Record<WireFailureReason, WireFailureCode>,
)

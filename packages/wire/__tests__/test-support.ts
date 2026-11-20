import { type WireFailureFactories, WireInvalidInputError } from '../src'

export const failureFactories: WireFailureFactories<WireInvalidInputError> = {
  'invalid-magic': invalid,
  'unsupported-envelope-version': invalid,
  'unsupported-payload-version': invalid,
  'invalid-section-geometry': invalid,
  'nonzero-padding': invalid,
  'misaligned-section': invalid,
  'truncated-payload': invalid,
  'invalid-codec-result': invalid,
  'decode-budget-exceeded': invalid,
  'unstable-buffer': invalid,
  'wrong-format': invalid,
  'integrity-mismatch': invalid,
  'unknown-kind': invalid,
}

function invalid(detail: string): WireInvalidInputError {
  return new WireInvalidInputError('INVALID_ARGUMENT', detail)
}

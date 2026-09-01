import { describe, expect, it } from 'vitest'

import { type WireFailureFactories, WireInvalidInputError, decodeEnvelope, encodeEnvelope } from 'src'

const failureFactories: WireFailureFactories<WireInvalidInputError> = {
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
}

function invalid(detail: string): WireInvalidInputError {
  return new WireInvalidInputError('INVALID_ARGUMENT', detail)
}

describe('encodeEnvelope', () => {
  it('round-trips a package header and aligned sections', () => {
    const bytes = encodeEnvelope({
      magic: Uint8Array.of(0x4b, 0x4b, 0x44, 0x53),
      payloadVersion: 1,
      packageHeader: Uint8Array.of(3, 5),
      sections: [
        { tag: 1, bytes: Uint8Array.of(1, 2, 3) },
        { tag: 7, bytes: Uint8Array.of(4, 5) },
      ],
    })

    expect(decodeEnvelope(bytes, Uint8Array.of(0x4b, 0x4b, 0x44, 0x53), failureFactories)).toEqual({
      payloadVersion: 1,
      packageHeader: Uint8Array.of(3, 5),
      sections: [
        { tag: 1, bytes: Uint8Array.of(1, 2, 3) },
        { tag: 7, bytes: Uint8Array.of(4, 5) },
      ],
    })
  })
})

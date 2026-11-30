import { deserializeEnvelope, serializeEnvelope, wireFailureFactories, WireInvalidInputError } from 'knotkit/wire'
import { describe, expect, it } from 'bun:test'

import { captureError, editArtifact } from '../../src'

const magic = Uint8Array.of(0x4b, 0x4b, 0x45, 0x58)
const failures = wireFailureFactories(
  (code, detail) => new WireInvalidInputError('INVALID_ARGUMENT', `${code}: ${detail}`),
)

function artifact(integrity = false): Uint8Array {
  return serializeEnvelope({
    magic,
    payloadVersion: 1,
    packageHeader: Uint8Array.of(1, 0, 0, 0, 7, 0, 0, 0),
    sections: [
      { tag: 1, bytes: Uint8Array.of(1, 2, 3) },
      { tag: 2, bytes: Uint8Array.of(4, 5) },
    ],
    integrity,
  })
}

describe('editArtifact', () => {
  it('changes a header field through the view and leaves the input untouched', () => {
    const bytes = artifact()
    const before = bytes.slice()
    const edited = editArtifact(bytes, { header: (header) => header.setUint32(4, 9, true) })

    expect(deserializeEnvelope(edited, magic, failures).packageHeader).toEqual(Uint8Array.of(1, 0, 0, 0, 9, 0, 0, 0))
    expect(bytes).toEqual(before)
  })

  it('changes a section in place, or replaces it with bytes of another length', () => {
    const edited = editArtifact(artifact(), {
      sections: {
        1: (section) => {
          section[0] = 9
        },
        2: (section) => section.subarray(0, 1),
      },
    })

    expect(deserializeEnvelope(edited, magic, failures).sections).toEqual([
      { tag: 1, bytes: Uint8Array.of(9, 2, 3) },
      { tag: 2, bytes: Uint8Array.of(4) },
    ])
  })

  it('keeps an integrity section valid around the edit', () => {
    const edited = editArtifact(artifact(true), { header: (header) => header.setUint8(0, 2) })

    expect(deserializeEnvelope(edited, magic, failures).packageHeader[0]).toBe(2)
    expect(edited.byteLength).toBe(artifact(true).byteLength)
  })

  it('refuses an edit for a section tag the artifact does not carry', () => {
    expect(captureError(() => editArtifact(artifact(), { sections: { 3: () => undefined } }))).toMatchObject({
      moduleName: 'knotkit/testing',
      code: 'INVALID_ARTIFACT',
      message: expect.stringContaining('tagged 1, 2; received an edit for tag 3'),
    })
  })

  it('refuses bytes that are not a valid envelope', () => {
    expect(captureError(() => editArtifact(Uint8Array.of(1, 2, 3), {}))).toMatchObject({
      moduleName: 'knotkit/testing',
      _tag: 'InvalidInputError',
      code: 'INVALID_ARTIFACT',
    })
  })
})

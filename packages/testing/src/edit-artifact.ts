import {
  inspectEnvelope,
  mapWireSerializationError,
  serializeEnvelope,
  type WireSerializationCodeMap,
} from 'knotkit/wire'

import { TestingInvalidInputError, type TestingInvalidInputErrorCode } from './errors'

/** The changes {@link editArtifact} applies to one valid artifact. */
export interface ArtifactEdits {
  /** Change the module's header in place, through a view over an owned copy of its bytes. */
  readonly header?: (header: DataView) => void
  /**
   * By section tag: change an owned copy of the section's bytes in place, or return the bytes that replace it.
   * A longer or shorter replacement is how a suite changes a section's length without touching the directory.
   */
  readonly sections?: Readonly<Record<number, (bytes: Uint8Array) => Uint8Array | void>>
}

/** Every wire caller-contract failure means the same thing here: the sample cannot be decoded or reframed. */
export const artifactCodes: WireSerializationCodeMap<TestingInvalidInputErrorCode> = {
  INVALID_ARGUMENT: 'INVALID_ARTIFACT',
  INVALID_STRING: 'INVALID_ARTIFACT',
  INVALID_CODEC_RESULT: 'INVALID_ARTIFACT',
  NON_INJECTIVE_CODEC: 'INVALID_ARTIFACT',
}

/**
 * Change the header or sections of a valid binary artifact and return it framed as a valid envelope again.
 *
 * A decoder's negative tests need bytes that are wrong in exactly one module-owned way: one count too large, one
 * section a byte short. Editing through the envelope keeps the geometry, padding, and checksum valid around the
 * change, so the test fails for the reason it names, and no suite computes an offset from the envelope layout.
 * The input is not modified.
 *
 * @example
 * ```ts
 * const overBudget = editArtifact(bytes, { header: (header) => header.setUint32(4, 1_000_001, true) })
 * const shortRun = editArtifact(bytes, { sections: { 2: (labels) => labels.subarray(0, -1) } })
 * ```
 *
 * @throws {TestingInvalidInputError} With `INVALID_ARTIFACT` when `bytes` is not a valid envelope, when `edits`
 * names a section tag the artifact does not carry, or when the edited parts cannot be framed.
 */
export function editArtifact(bytes: Uint8Array, edits: ArtifactEdits): Uint8Array {
  return mapWireSerializationError(
    artifactCodes,
    (code, detail) => new TestingInvalidInputError(code, detail),
    'artifact under edit',
    () => {
      const parts = inspectEnvelope(bytes)

      edits.header?.(new DataView(parts.packageHeader.buffer))

      const pending = new Map(Object.entries(edits.sections ?? {}))
      const sections = parts.sections.map((section) => {
        const edit = pending.get(String(section.tag))

        pending.delete(String(section.tag))
        return edit === undefined ? section : { tag: section.tag, bytes: edit(section.bytes) ?? section.bytes }
      })

      if (pending.size > 0) {
        throw new TestingInvalidInputError(
          'INVALID_ARTIFACT',
          `editArtifact edits sections the artifact carries, which are tagged ${parts.sections.map((section) => section.tag).join(', ')}; received an edit for tag ${[...pending.keys()].join(', ')}`,
        )
      }

      return serializeEnvelope({ ...parts, sections })
    },
  )
}

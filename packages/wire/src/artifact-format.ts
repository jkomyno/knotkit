import type { KnotkitError } from 'knotkit/errors'

import { deserializeEnvelope, isByte, MAGIC_BYTES, serializeEnvelope, type WireSection } from './envelope'
import { WireInvalidInputError } from './errors'
import type { WireFailureCode } from './failure-reasons'
import { failWire, type WireFailureFactories, wireFailureFactories } from './guards'
import { mapWireSerializationError, type WireSerializationCodeMap } from './serialization-errors'

/** What one module declares, once, about the binary artifact it writes and reads. */
export interface ArtifactFormatDefinition<
  Kind extends string,
  Failure extends KnotkitError,
  InvalidInputCode extends string,
> {
  /** How messages name the artifact, such as `heap` or `segmented-trie`. */
  readonly name: string
  /** The four bytes that identify the owning module. */
  readonly magic: Uint8Array
  /** The one payload version this release writes and reads. The number is the module's; the comparison is wire's. */
  readonly payloadVersion: number
  /** The byte each kind is written as. A tag is part of the wire contract, so it is never reused or renumbered. */
  readonly kindTags: Readonly<Record<Kind, number>>
  /** The section tags the module reads. Any other tag is validated and skipped without a copy. */
  readonly sectionTags: readonly number[]
  /** Where a value that is not bytes belongs, appended to the `wrong-format` message. */
  readonly wrongFormatHint?: string
  /** Builds the module's parse error from the code it owns for a wire failure reason. */
  readonly parseError: (code: WireFailureCode, detail: string) => Failure
  /** The module's translation of each wire caller-contract code raised while writing. */
  readonly serializationCodes: WireSerializationCodeMap<InvalidInputCode>
  /** Builds the module's invalid-input error from a translated code. */
  readonly invalidInputError: (code: InvalidInputCode, detail: string) => KnotkitError
}

/** The module-owned bytes of an artifact: its opaque header and its tagged sections. */
export interface ArtifactPayload {
  readonly packageHeader: Uint8Array
  readonly sections: readonly WireSection[]
}

/** Optional behavior shared by every artifact writer. */
export interface ArtifactSerializeOptions {
  /** Add and populate a CRC-32 integrity section. */
  readonly integrity?: boolean
}

/**
 * One module's binary artifact: the prelude every decoder runs before it reads its own header, and the framing
 * every encoder applies after it has built its own sections.
 */
export interface ArtifactFormat<Kind extends string, Failure extends KnotkitError> {
  /** The module's parse-error factory for every wire failure reason, for the wire guards and readers. */
  readonly failures: WireFailureFactories<Failure>
  /**
   * Run `build` and frame its payload under this format's magic and payload version.
   *
   * @throws {KnotkitError} The module's invalid-input error for every wire caller-contract failure raised by
   * `build` or by the framing; any other error is rethrown untouched.
   */
  readonly serialize: (build: () => ArtifactPayload, options?: ArtifactSerializeOptions) => Uint8Array
  /**
   * Validate untrusted input as this format's envelope and return the module-owned bytes.
   *
   * @throws {KnotkitError} The module's parse error: `wrong-format` for a value that is not a `Uint8Array`, an
   * envelope reason for malformed bytes, and `unsupported-payload-version` for another payload version.
   */
  readonly deserialize: (value: unknown) => ArtifactPayload
  /** The byte `kind` is written as. */
  readonly kindTag: (kind: Kind) => number
  /**
   * The kind a header's tag byte names.
   *
   * @throws {KnotkitError} The module's `unknown-kind` parse error for a tag no kind is written as.
   */
  readonly kindOf: (tag: number) => Kind
}

/**
 * Declare a module's binary artifact format.
 *
 * @throws {WireInvalidInputError} With `INVALID_ARGUMENT` when the magic is not four bytes, the payload version
 * or a tag is not a byte, or two kinds share a tag.
 */
export function artifactFormat<Kind extends string, Failure extends KnotkitError, InvalidInputCode extends string>(
  definition: ArtifactFormatDefinition<Kind, Failure, InvalidInputCode>,
): ArtifactFormat<Kind, Failure> {
  const { name, payloadVersion, serializationCodes, invalidInputError } = definition
  const magic = new Uint8Array(definition.magic)

  if (magic.byteLength !== MAGIC_BYTES || !isByte(payloadVersion)) {
    throw new WireInvalidInputError(
      'INVALID_ARGUMENT',
      `The ${name} artifact format needs four magic bytes and a payload version in 0…255, received ${magic.byteLength} magic bytes and version ${payloadVersion}`,
    )
  }

  const kindTags = { ...definition.kindTags }
  const kindByTag = new Map<number, Kind>()

  for (const kind of Object.keys(kindTags) as Kind[]) {
    const tag = kindTags[kind]

    if (!isByte(tag) || kindByTag.has(tag)) {
      throw new WireInvalidInputError(
        'INVALID_ARGUMENT',
        `The ${name} artifact format needs a distinct byte per kind, received tag ${tag} for ${kind}`,
      )
    }

    kindByTag.set(tag, kind)
  }

  const knownKinds = [...kindByTag].map(([tag, kind]) => `${tag} (${kind})`).join(', ')
  const sectionTags = new Set(definition.sectionTags)
  const failures = wireFailureFactories(definition.parseError)
  const wrongFormatHint = definition.wrongFormatHint === undefined ? '' : `; ${definition.wrongFormatHint}`

  return {
    failures,
    serialize: (build, options) =>
      mapWireSerializationError(serializationCodes, invalidInputError, `${name} artifact`, () =>
        serializeEnvelope({ magic, payloadVersion, ...build(), integrity: options?.integrity ?? false }),
      ),
    deserialize: (value) => {
      if (!(value instanceof Uint8Array)) {
        failWire(
          failures,
          'wrong-format',
          `Binary ${name} input must be a Uint8Array, received ${value === null ? 'null' : typeof value}${wrongFormatHint}`,
        )
      }

      const envelope = deserializeEnvelope(value, magic, failures, { retainSection: (tag) => sectionTags.has(tag) })

      if (envelope.payloadVersion !== payloadVersion) {
        failWire(
          failures,
          'unsupported-payload-version',
          `Binary ${name} artifact has payload version ${envelope.payloadVersion}, and this release reads version ${payloadVersion}`,
        )
      }

      return { packageHeader: envelope.packageHeader, sections: envelope.sections }
    },
    kindTag: (kind) => kindTags[kind],
    kindOf: (tag) => {
      const kind = kindByTag.get(tag)

      if (kind === undefined) {
        failWire(
          failures,
          'unknown-kind',
          `Binary ${name} artifact declares kind tag ${tag}, and this release reads ${knownKinds}`,
        )
      }

      return kind
    },
  }
}

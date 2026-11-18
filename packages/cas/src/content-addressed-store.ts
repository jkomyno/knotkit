import {
  type WireEnvelope,
  type WireFailureFactories,
  type WireSerializationCodeMap,
  deserializeEnvelope,
  mapWireSerializationError,
  serializeEnvelope,
  wireFailureFactories,
} from '@knotkit/wire'

import type { Artifact, ArtifactBackend, ContentAddressedStore } from './artifact'
import { type CasInvalidInputErrorCode, CasInvalidInputError, CasParseError } from './errors'

/**
 * Addresses are storage keys, so they must be safe in a path segment, a URL, an
 * object-store key, and a `Map` alike. The format of the hash output is the
 * caller's business; this is the narrowest shape every backend can accept.
 */
const ADDRESS = /^[A-Za-z0-9_-]{1,128}$/

/**
 * Wire's shared validation failures, mapped exhaustively onto this package's own
 * parse codes. The mapping is a record rather than a switch so a failure reason
 * added to `WIRE_FAILURE_CODES` fails to typecheck here instead of escaping as a
 * bare wire error.
 */
const wireFailures: WireFailureFactories<CasParseError> = wireFailureFactories(
  (code, detail) => new CasParseError(code, detail),
)

/**
 * Wire's caller-contract failures, translated into this package's closed
 * invalid-input list. An artifact the store cannot frame is one failure to the
 * caller — the record's exhaustiveness is what keeps a wire code from escaping
 * this package untranslated.
 */
const serializationCodes: WireSerializationCodeMap<CasInvalidInputErrorCode> = {
  INVALID_ARGUMENT: 'INVALID_ARTIFACT',
  INVALID_STRING: 'INVALID_ARTIFACT',
  INVALID_CODEC_RESULT: 'INVALID_ARTIFACT',
  NON_INJECTIVE_CODEC: 'INVALID_ARTIFACT',
}

/** Options for {@link contentAddressedStore}. */
export interface ContentAddressedStoreOptions {
  /** Where bytes are stored and read. The store never assumes it is local. */
  readonly backend: ArtifactBackend
  /**
   * Content hash from framed bytes to address. Injected, so a caller chooses the
   * algorithm and its width, and so a test can use a hash that cannot collide.
   *
   * It must be deterministic — two calls on equal bytes return one string — and
   * collision-resistant enough for the store's expected population. A 64-bit
   * non-cryptographic hash is adequate below roughly 2^32 artifacts; above that,
   * or against an adversary choosing the inputs, use SHA-256. A collision is not
   * silent: see {@link ContentAddressedStore.add}.
   */
  readonly hash: (bytes: Uint8Array) => string
  /**
   * The four-byte family marker this store accepts and writes. One store
   * addresses one family of artifacts, so a `@knotkit/heap` artifact read through
   * a `@knotkit/trie` store fails as `INVALID_MAGIC` rather than decoding under
   * the wrong package's rules.
   */
  readonly magic: Uint8Array
}

function requireAddress(address: string): string {
  if (typeof address !== 'string' || !ADDRESS.test(address)) {
    throw new CasInvalidInputError(
      'INVALID_ADDRESS',
      'A content address must be 1 to 128 characters of [A-Za-z0-9_-] so any backend can use it as a key',
    )
  }

  return address
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.byteLength !== right.byteLength) {
    return false
  }

  for (let index = 0; index < left.byteLength; index += 1) {
    if (left[index] !== right[index]) {
      return false
    }
  }

  return true
}

/**
 * Create a store that names each artifact by the hash of its framed bytes.
 *
 * Content addressing gives three properties a plain blob key cannot. Writing the
 * same artifact twice stores one copy, because identical bytes produce one
 * address. Reading an address cannot return different content later without
 * failing, because the bytes are re-hashed before decoding. And an address is
 * portable across processes and machines that share the hash function, which is
 * why the hash is injected rather than chosen here.
 *
 * A hash collision — two artifacts, one address — is detected rather than
 * served: `add` compares the stored bytes with the ones it was about to write,
 * and reports `ADDRESS_COLLISION` instead of returning an address whose content
 * is the other artifact. That check costs one read on the duplicate path, which
 * is the price of not depending on the hash being collision-free.
 *
 * @param options - The backend, the hash, and the artifact family's magic.
 * @returns A store whose every failure carries a code from `CAS_ERROR_CODES`.
 *
 * @throws {CasInvalidInputError} With `INVALID_ARTIFACT` when `options.magic` is
 * not four bytes, since no artifact of this family could ever be valid.
 */
export function contentAddressedStore(options: ContentAddressedStoreOptions): ContentAddressedStore {
  const { backend, hash } = options
  // Copied so a caller cannot change this store's family after construction.
  const magic = options.magic?.slice()

  if (magic?.byteLength !== 4) {
    throw new CasInvalidInputError('INVALID_ARTIFACT', 'A content-addressed store requires a four-byte family magic')
  }

  function hashOf(bytes: Uint8Array): string {
    let address: unknown

    try {
      address = hash(bytes)
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown failure'

      throw new CasInvalidInputError(
        'HASH_FAILURE',
        `The injected hash threw instead of returning an address: ${reason}`,
      )
    }

    if (typeof address !== 'string' || !ADDRESS.test(address)) {
      throw new CasInvalidInputError(
        'INVALID_HASH',
        'The injected hash must return 1 to 128 characters of [A-Za-z0-9_-], so its output is a usable key',
      )
    }

    return address
  }

  function frame(artifact: Artifact): Uint8Array {
    return mapWireSerializationError(
      serializationCodes,
      (code, detail) => new CasInvalidInputError(code, detail),
      'content-addressed artifact',
      () =>
        serializeEnvelope({
          magic,
          payloadVersion: artifact.payloadVersion,
          packageHeader: artifact.packageHeader,
          sections: artifact.sections,
          // Always on: an integrity section makes accidental corruption
          // detectable even when a backend overwrites a key behind the store.
          integrity: true,
        }),
    )
  }

  async function backendGet(address: string): Promise<Uint8Array | undefined> {
    let bytes: unknown

    try {
      bytes = await backend.get(address)
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown failure'

      throw new CasInvalidInputError('BACKEND_FAILURE', `The injected backend failed to read ${address}: ${reason}`)
    }

    if (bytes !== undefined && !(bytes instanceof Uint8Array)) {
      throw new CasInvalidInputError(
        'BACKEND_FAILURE',
        'The injected backend returned a value that is not a Uint8Array',
      )
    }

    return bytes
  }

  async function backendSet(address: string, bytes: Uint8Array): Promise<void> {
    try {
      await backend.set(address, bytes)
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown failure'

      throw new CasInvalidInputError('BACKEND_FAILURE', `The injected backend failed to store ${address}: ${reason}`)
    }
  }

  async function backendHas(address: string): Promise<boolean> {
    try {
      return await backend.has(address)
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown failure'

      throw new CasInvalidInputError(
        'BACKEND_FAILURE',
        `The injected backend failed to answer for ${address}: ${reason}`,
      )
    }
  }

  return {
    addressOf(artifact: Artifact): string {
      return hashOf(frame(artifact))
    },

    async add(artifact: Artifact): Promise<string> {
      const bytes = frame(artifact)
      const address = hashOf(bytes)
      // One read rather than a `has` plus a read: a backend that evicted the
      // address between the two would otherwise return an address with nothing
      // behind it.
      const stored = await backendGet(address)

      if (stored === undefined) {
        await backendSet(address, bytes)

        return address
      }

      if (sameBytes(stored, bytes)) {
        return address
      }

      // The address is present but holds other bytes. Which failure it is
      // depends on whether those bytes even hash to the address: if they do
      // not, the storage was corrupted and the address is still this
      // artifact's; if they do, two artifacts genuinely share one address.
      if (hashOf(stored) !== address) {
        throw new CasParseError(
          'ADDRESS_MISMATCH',
          'The address holds bytes that do not hash to it, so the store cannot vouch for their content',
        )
      }

      throw new CasParseError(
        'ADDRESS_COLLISION',
        'The injected hash maps two different artifacts to one address, so the store cannot serve either safely',
      )
    },

    async has(address: string): Promise<boolean> {
      return backendHas(requireAddress(address))
    },

    async get(address: string): Promise<WireEnvelope | undefined> {
      const key = requireAddress(address)
      const bytes = await backendGet(key)

      if (bytes === undefined) {
        return undefined
      }

      if (hashOf(bytes) !== key) {
        throw new CasParseError(
          'ADDRESS_MISMATCH',
          'Stored bytes do not hash to the address they were read from, so the store cannot vouch for their content',
        )
      }

      return deserializeEnvelope(bytes, magic, wireFailures)
    },
  }
}

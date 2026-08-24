import { safeString } from '@knotkit/errors'
import type { SegmentedTrie, SegmentedTrieEntry, SegmentedTrieFactory, SegmentedTrieKind } from './segmented-trie'
import { segmentedTrie } from './segmented-trie'
import { segmentedTrieCompressed } from './segmented-trie-compressed'
import { SegmentedTrieParseError } from './errors'

const SERIALIZED_SCHEMA_VERSION = 1

/**
 * A plain, inert description of a segmented trie: the implementation kind and
 * every entry, in the iteration order `entries()` reports. It holds no
 * behavior and no reference to the structure it came from, so it can be
 * stored, compared, structurally cloned, or sent through `postMessage`. It
 * survives `JSON.stringify` when the values themselves do.
 *
 * `kind` identifies the storage layout to restore. Restoring replays the
 * entries in order, so a round trip also preserves iteration order: replayed
 * children land in each node's `Map` exactly as the walk first found them.
 */
export interface SerializedSegmentedTrie<V> {
  /** Wire-schema version. */
  readonly schemaVersion: 1
  /** The storage layout to restore when no factory override is supplied. */
  readonly kind: SegmentedTrieKind
  /** Every entry, in iteration order. */
  readonly entries: readonly SegmentedTrieEntry<V>[]
}

/** Runtime decoding options for data whose value type is not yet known. */
export interface DeserializeSegmentedTrieOptions<V> {
  /** Prove the type of every decoded value. */
  readonly isValue: (value: unknown) => value is V
  /** Optional implementation override. */
  readonly create?: SegmentedTrieFactory
}

/**
 * Capture the kind and every entry of a segmented trie as a
 * {@link SerializedSegmentedTrie}. O(k) time and space for k stored segments.
 *
 * The value is a snapshot: later mutations of the source structure cannot
 * change it. Two tries that hold the same entries in the same iteration order
 * serialize identically, regardless of the operation history that built them,
 * because the tree shape and the pruning it experienced are not observable.
 */
export function serializeSegmentedTrie<V>(trie: SegmentedTrie<V>): SerializedSegmentedTrie<V> {
  return { schemaVersion: SERIALIZED_SCHEMA_VERSION, kind: trie.kind, entries: Array.from(trie.entries()) }
}

function validateShell(value: unknown): asserts value is SerializedSegmentedTrie<unknown> {
  if (typeof value !== 'object' || value === null) {
    throw new SegmentedTrieParseError('INVALID_SHAPE', 'A serialized segmented trie must be an object')
  }

  const candidate = value as Record<string, unknown>

  if (candidate.schemaVersion !== SERIALIZED_SCHEMA_VERSION) {
    throw new SegmentedTrieParseError(
      'UNSUPPORTED_SCHEMA_VERSION',
      `Unsupported segmented-trie schema version: ${safeString(candidate.schemaVersion)}`,
    )
  }

  if (candidate.kind !== 'segment' && candidate.kind !== 'compressed') {
    throw new SegmentedTrieParseError('UNKNOWN_KIND', `Unknown segmented-trie kind: ${safeString(candidate.kind)}`)
  }

  if (!Array.isArray(candidate.entries)) {
    throw new SegmentedTrieParseError('MISSING_ENTRIES', 'A serialized segmented trie must carry an entries array')
  }
}

function factoryForKind(kind: SegmentedTrieKind): SegmentedTrieFactory {
  switch (kind) {
    case 'segment':
      return segmentedTrie
    case 'compressed':
      return segmentedTrieCompressed
    default:
      throw new SegmentedTrieParseError('UNKNOWN_KIND', `Unknown segmented-trie kind: ${safeString(kind)}`)
  }
}

/** Validate the key side of one serialized entry and return it. */
function validatedSegments(entry: unknown, index: number): readonly string[] {
  if (typeof entry !== 'object' || entry === null || !Array.isArray((entry as { segments?: unknown }).segments)) {
    throw new SegmentedTrieParseError(
      'INVALID_ENTRY',
      `Serialized entry at index ${index} must be an object carrying a segments array`,
    )
  }

  const segments = (entry as { segments: unknown[] }).segments

  // An indexed read, not `findIndex`: callback-based iteration skips the
  // holes of a sparse array, while reading a hole yields `undefined` and
  // fails the string check, so a decoded key cannot smuggle a non-string
  // segment past validation.
  for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex += 1) {
    const segment = segments[segmentIndex]

    if (typeof segment !== 'string') {
      throw new SegmentedTrieParseError(
        'INVALID_SEGMENT',
        `Segment at index ${segmentIndex} of serialized entry ${index} is not a string`,
      )
    }
  }

  return segments as readonly string[]
}

/** Read the value side of an already shape-validated serialized entry. */
function valueOf(entry: unknown): unknown {
  return (entry as { value?: unknown }).value
}

function rebuild<V>(serialized: SerializedSegmentedTrie<V>, create?: SegmentedTrieFactory): SegmentedTrie<V> {
  const trie = create !== undefined ? create<V>() : factoryForKind(serialized.kind)<V>()
  // Canonical form of an already-validated segment array; the JSON encoding
  // of a string array is injective, so equal keys collide exactly.
  const firstIndexOfKey = new Map<string, number>()

  for (let index = 0; index < serialized.entries.length; index += 1) {
    const { segments, value } = serialized.entries[index]
    const canonicalKey = JSON.stringify(segments)
    const firstIndex = firstIndexOfKey.get(canonicalKey)

    if (firstIndex !== undefined) {
      throw new SegmentedTrieParseError(
        'DUPLICATE_KEY',
        `Serialized entry at index ${index} repeats the key first stored at index ${firstIndex}`,
      )
    }

    firstIndexOfKey.set(canonicalKey, index)
    trie.set(segments, value)
  }

  return trie
}

/**
 * Rebuild a segmented trie from a {@link SerializedSegmentedTrie}, restoring
 * its recorded implementation unless a factory override is supplied. O(k) time
 * for k stored segments.
 *
 * Entries are replayed in serialized order, so a round trip through
 * `serializeSegmentedTrie` and `deserializeSegmentedTrie` preserves `size`,
 * iteration order, every stored value, and every `longestPrefix` answer.
 *
 * Untyped input produces a `SegmentedTrie<unknown>`. Pass a value type guard
 * to validate decoded values and recover a narrower value type.
 *
 * @param serialized - The trie to restore, either statically typed or decoded
 * as `unknown`.
 * @param createOrOptions - An implementation override for statically typed
 * input, or runtime decoding options for untyped input.
 * @throws {SegmentedTrieParseError} When the serialized shape, a segment, or
 * a decoded value is invalid, or an entry repeats a key. Distinguish causes
 * with `error.code`, one of {@link SegmentedTrieErrorCode}.
 */
export function deserializeSegmentedTrie<V>(
  serialized: SerializedSegmentedTrie<V>,
  create?: SegmentedTrieFactory,
): SegmentedTrie<V>
export function deserializeSegmentedTrie<V>(
  serialized: unknown,
  options: DeserializeSegmentedTrieOptions<V>,
): SegmentedTrie<V>
export function deserializeSegmentedTrie(serialized: unknown): SegmentedTrie<unknown>
export function deserializeSegmentedTrie<V>(
  serialized: unknown,
  createOrOptions?: SegmentedTrieFactory | DeserializeSegmentedTrieOptions<V>,
): SegmentedTrie<V> | SegmentedTrie<unknown> {
  validateShell(serialized)

  if (typeof createOrOptions === 'object' && createOrOptions !== null) {
    const entries: SegmentedTrieEntry<V>[] = []

    for (let index = 0; index < serialized.entries.length; index += 1) {
      const raw = serialized.entries[index] as unknown
      const segments = validatedSegments(raw, index)
      const value: unknown = valueOf(raw)

      if (!createOrOptions.isValue(value)) {
        throw new SegmentedTrieParseError('INVALID_VALUE', `Value at index ${index} failed validation`)
      }

      entries.push({ segments, value })
    }

    return rebuild({ schemaVersion: SERIALIZED_SCHEMA_VERSION, kind: serialized.kind, entries }, createOrOptions.create)
  }

  // Runtime validation establishes each key; the values carry the static type
  // claim of `SerializedSegmentedTrie<V>` and stay untouched.
  const entries = serialized.entries.map((entry, index) => ({
    segments: validatedSegments(entry, index),
    value: valueOf(entry) as V,
  }))

  return rebuild({ schemaVersion: SERIALIZED_SCHEMA_VERSION, kind: serialized.kind, entries }, createOrOptions)
}

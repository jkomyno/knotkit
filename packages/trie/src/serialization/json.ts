import { safeString } from 'knotkit/errors'
import * as z from 'zod/mini'
import type {
  SegmentedTrie,
  SegmentedTrieEntry,
  SegmentedTrieFactory,
  SegmentedTrieKind,
} from '../uncompressed-segmented-trie'
import { SEGMENTED_TRIE_KINDS } from '../uncompressed-segmented-trie'
import { TrieParseError } from '../errors'
import { captureSegmentedTrie, preallocateArray, rebuildSegmentedTrie } from './support'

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
export interface DeserializeSegmentedTrieJsonOptions<V> {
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
export function serializeSegmentedTrieJson<V>(trie: SegmentedTrie<V>): SerializedSegmentedTrie<V> {
  return { schemaVersion: SERIALIZED_SCHEMA_VERSION, ...captureSegmentedTrie(trie) }
}

interface JsonShell {
  readonly schemaVersion?: unknown
  readonly kind?: unknown
  readonly entries?: unknown
}

function jsonSchemasOf() {
  return {
    shell: z.custom<JsonShell>().check((ctx) => {
      const value = ctx.value

      if (typeof value === 'function') {
        ctx.issues.push({ code: 'custom', message: 'must be a JSON object', input: value })
      } else if (typeof value !== 'object' || value === null) {
        ctx.issues.push({ code: 'custom', message: 'must be an object', input: value })
      }
    }),
    schemaVersion: z.literal(SERIALIZED_SCHEMA_VERSION),
    kind: z.enum(SEGMENTED_TRIE_KINDS),
    entries: z.array(z.unknown()),
    entry: z.looseObject({ segments: z.array(z.unknown()), value: z.optional(z.unknown()) }),
    segments: z.array(z.string()),
  }
}

let jsonSchemas: ReturnType<typeof jsonSchemasOf> | undefined

interface ParsedShell {
  readonly kind: SegmentedTrieKind
  readonly entries: readonly unknown[]
}

function parseShell(value: unknown): ParsedShell {
  if (value instanceof Uint8Array) {
    throw new TrieParseError(
      'WRONG_FORMAT',
      'deserializeSegmentedTrieJson accepts object projections; use deserializeSegmentedTrie for binary artifacts',
    )
  }

  const schemas = (jsonSchemas ??= jsonSchemasOf())
  const shellResult = schemas.shell.safeParse(value)

  if (!shellResult.success) {
    const summary = shellResult.error.issues.map((issue) => issue.message).join('\n')

    throw new TrieParseError('INVALID_SHAPE', `A serialized segmented trie must be an object: ${summary}`)
  }

  const shell = shellResult.data

  if (!schemas.schemaVersion.safeParse(shell.schemaVersion).success) {
    throw new TrieParseError(
      'UNSUPPORTED_SCHEMA_VERSION',
      `Unsupported segmented-trie schema version: ${safeString(shell.schemaVersion)}`,
    )
  }

  const kind = schemas.kind.safeParse(shell.kind)

  if (!kind.success) {
    throw new TrieParseError('UNKNOWN_KIND', `Unknown segmented-trie kind: ${safeString(shell.kind)}`)
  }

  const entries = schemas.entries.safeParse(shell.entries)

  if (!entries.success) {
    throw new TrieParseError('MISSING_ENTRIES', 'A serialized segmented trie must carry an entries array')
  }

  return { kind: kind.data, entries: entries.data }
}

function parseEntries<V>(
  source: readonly unknown[],
  isValue?: (value: unknown) => value is V,
): SegmentedTrieEntry<V>[] {
  const schemas = (jsonSchemas ??= jsonSchemasOf())
  const entries = preallocateArray<SegmentedTrieEntry<V>>(source.length)
  const firstIndexOfKey = new Map<string, number>()

  for (let index = 0; index < source.length; index += 1) {
    const entryResult = schemas.entry.safeParse(source[index])

    if (!entryResult.success) {
      throw new TrieParseError(
        'INVALID_ENTRY',
        `Serialized entry at index ${index} must be an object carrying a segments array`,
      )
    }

    const entry = entryResult.data
    const segmentsResult = schemas.segments.safeParse(entry.segments)

    if (!segmentsResult.success) {
      throw new TrieParseError(
        'INVALID_SEGMENT',
        `Segment at index ${String(segmentsResult.error.issues[0].path[0])} of serialized entry ${index} is not a string`,
      )
    }

    const segments = segmentsResult.data

    if (isValue !== undefined && !isValue(entry.value)) {
      throw new TrieParseError('INVALID_VALUE', `Value at index ${index} failed validation`)
    }

    const ownedSegments = segments.slice()
    const canonicalKey = JSON.stringify(ownedSegments)
    const firstIndex = firstIndexOfKey.get(canonicalKey)

    if (firstIndex !== undefined) {
      throw new TrieParseError(
        'DUPLICATE_KEY',
        `Serialized entry at index ${index} repeats the key first stored at index ${firstIndex}`,
      )
    }

    firstIndexOfKey.set(canonicalKey, index)
    entries[index] = { segments: ownedSegments, value: entry.value as V }
  }

  return entries
}

/**
 * Rebuild a segmented trie from a {@link SerializedSegmentedTrie}, restoring
 * its recorded implementation unless a factory override is supplied. O(k) time
 * for k stored segments.
 *
 * Entries are replayed in serialized order, so a round trip through
 * `serializeSegmentedTrieJson` and `deserializeSegmentedTrieJson` preserves `size`,
 * iteration order, every stored value, and every `longestPrefix` answer.
 *
 * Untyped input produces a `SegmentedTrie<unknown>`. Pass a value type guard
 * to validate decoded values and recover a narrower value type.
 *
 * @param serialized - The trie to restore, either statically typed or decoded
 * as `unknown`.
 * @param createOrOptions - An implementation override for statically typed
 * input, or runtime decoding options for untyped input.
 * @throws {TrieParseError} When the serialized shape, a segment, or
 * a decoded value is invalid, or an entry repeats a key. Distinguish causes
 * with `error.code`, one of {@link TrieParseErrorCode}.
 */
export function deserializeSegmentedTrieJson<V>(
  serialized: SerializedSegmentedTrie<V>,
  create?: SegmentedTrieFactory,
): SegmentedTrie<V>
export function deserializeSegmentedTrieJson<V>(
  serialized: unknown,
  options: DeserializeSegmentedTrieJsonOptions<V>,
): SegmentedTrie<V>
export function deserializeSegmentedTrieJson(serialized: unknown): SegmentedTrie<unknown>

export function deserializeSegmentedTrieJson<V>(
  serialized: unknown,
  createOrOptions?: SegmentedTrieFactory | DeserializeSegmentedTrieJsonOptions<V>,
): SegmentedTrie<V> | SegmentedTrie<unknown> {
  const shell = parseShell(serialized)

  if (createOrOptions === undefined || typeof createOrOptions === 'function') {
    // Parsing establishes each key; the values carry the static type claim of
    // `SerializedSegmentedTrie<V>` and stay untouched.
    const entries = parseEntries<V>(shell.entries)

    return rebuildSegmentedTrie(shell.kind, entries, createOrOptions, true)
  }

  const entries = parseEntries(shell.entries, createOrOptions.isValue)

  return rebuildSegmentedTrie(shell.kind, entries, createOrOptions.create, true)
}

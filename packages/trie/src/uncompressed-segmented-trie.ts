/*
 * Storage layout, drawn for the entries ['com'] -> 1, ['google'] -> 2,
 * ['google', 'analytics'] -> 3, and ['google', 'ads'] -> 4, where each key is
 * the array of segments on the path from the root and the numbers are the
 * stored values.
 *
 *   One node per distinct segment prefix, one Map of children per node:
 *
 *               root
 *               ├── 'com': 1
 *               └── 'google': 2
 *                   ├── 'ads': 4
 *                   └── 'analytics': 3
 *
 *   Walking the query ['google', 'analytics', 'run'] follows
 *   root -> 'google' (terminal, depth 1) -> 'analytics' (terminal, depth 2),
 *   then misses on 'run'. The deepest terminal passed on the way down,
 *   ['google', 'analytics'], is the longest-prefix match: one walk, three Map
 *   lookups, and no string is sliced or rejoined anywhere.
 *
 * A terminal node keeps its value inline. Nodes with no entry and no children
 * are pruned by `delete`, so allocated nodes track the distinct prefixes of
 * live keys.
 */

import { TrieInvalidInputError } from './errors'

/**
 * A segmented-trie key: an ordered sequence of string tokens, one per trie
 * level.
 *
 * Splitting a delimiter-separated string into segments is the caller's
 * decision, which keeps the delimiter and any normalization such as
 * lowercasing out of the structure. It also keeps keys unambiguous: joining
 * back with a delimiter cannot tell `['a_b', 'c']` from `['a', 'b_c']`, while
 * the segment arrays stay distinct.
 */
export type SegmentedKey = readonly string[]

/** One key-value pair stored in a segmented trie. A plain, inert record with no behavior. */
export interface SegmentedTrieEntry<V> {
  /** The stored key: one segment per trie level. */
  readonly segments: SegmentedKey
  /** The value stored under {@link segments}. */
  readonly value: V
}

/**
 * A prefix tree keyed on segment sequences rather than characters, mapping
 * each stored key to a value and resolving queries by longest prefix.
 *
 * Keys and queries are arrays of strings, the tokens a caller gets from
 * splitting a delimiter-separated string such as a slug or a dotted path.
 * Segments compare by exact string equality, so `'Google'` and `'google'` are
 * different tokens and the empty string is a legal one, as produced by
 * splitting on consecutive delimiters. The empty key `[]` is legal too and
 * makes `longestPrefix` answer every query, which suits default entries.
 *
 * The structure is built once from a known key set and queried many times,
 * which is the workload `longestPrefix` exists for: one O(m) walk replaces the
 * O(m²) scan that repeatedly slices and rejoins ever-shorter prefixes to test
 * them against a `Set`.
 *
 * All operations mutate in place and run in O(m) expected time for a key or
 * query of `m` segments. Lookups allocate only the arrays they return. How
 * keys share structure along a common prefix is each layout's choice, which
 * its factory documents.
 *
 * Mutating methods validate their key and throw on a non-array key or a
 * non-string segment. Reading methods treat such input as a miss instead,
 * because an invalid query cannot corrupt anything. Neither check costs more
 * than the walk itself.
 */
export interface SegmentedTrie<in out V> {
  /** Stable identifier for the implementation's storage layout. */
  readonly kind: SegmentedTrieKind
  /** Number of stored keys. O(1). */
  readonly size: number
  /** Return `true` when the exact key is stored. O(m) expected. */
  has: (segments: SegmentedKey) => boolean
  /**
   * Return the value stored under the exact key, or `undefined` when it is
   * not stored. O(m) expected.
   */
  get: (segments: SegmentedKey) => V | undefined
  /**
   * Store `value` under the key, overwriting any value already there without
   * changing `size`. O(m) expected.
   *
   * @throws {TrieInvalidInputError} When the key is not an array of
   * strings. Nothing is stored in that case, not even a partial path.
   */
  set: (segments: SegmentedKey, value: V) => void
  /**
   * Remove the key and its value. Empty branches are pruned, while prefixes
   * of the removed key stay stored. O(m) expected.
   *
   * @returns `true` when a stored key was removed.
   * @throws {TrieInvalidInputError} When the key is not an array of
   * strings.
   */
  delete: (segments: SegmentedKey) => boolean
  /**
   * Resolve the longest stored key that is a segment-wise prefix of the query,
   * including the query itself and the empty key. O(m) expected.
   *
   * The walk stops at the first missing segment, because no deeper key can
   * prefix the query. Returns the matched
   * key as a fresh prefix of the query array together with its value, or
   * `undefined` when no stored key prefixes the query.
   */
  longestPrefix: (segments: SegmentedKey) => SegmentedTrieEntry<V> | undefined
  /**
   * Iterate over every stored key, depth-first with each node's children in
   * insertion order, so a key precedes its extensions. O(k) total for k stored
   * segments, plus O(n) for the n keys collected.
   *
   * The keys present when the call was made are collected before the first
   * step, so mutating the trie while iterating neither extends nor disturbs
   * the walk. Each yielded array is fresh and safe to keep.
   */
  keys: () => IterableIterator<SegmentedKey>
  /**
   * Iterate over every stored entry in the order {@link keys} documents, each
   * with its value. Same complexity and snapshot guarantees as {@link keys}.
   */
  entries: () => IterableIterator<SegmentedTrieEntry<V>>
}

/**
 * Every storage layout this package provides, as a runtime value.
 *
 * Exported so a caller can enumerate the layouts exhaustively without
 * restating them, and so {@link SegmentedTrieKind} is derived from the list
 * rather than duplicating it. `__SEGMENTED_TRIE_LAYOUTS` in `layouts.ts` is the
 * matching construction table.
 */
export const SEGMENTED_TRIE_KINDS = ['uncompressed', 'compressed'] as const

/** Storage layouts provided by this package. */
export type SegmentedTrieKind = (typeof SEGMENTED_TRIE_KINDS)[number]

/**
 * Narrow an untrusted value to a {@link SegmentedTrieKind}, against
 * {@link SEGMENTED_TRIE_KINDS} rather than a second copy of the list. Internal
 * to this package: deserialization is the only caller.
 */
export function isSegmentedTrieKind(value: unknown): value is SegmentedTrieKind {
  return SEGMENTED_TRIE_KINDS.some((kind) => kind === value)
}

/**
 * Create a {@link SegmentedTrie} from an optional iterable of entries,
 * pre-populated in iteration order.
 */
export type SegmentedTrieFactory = <V>(entries?: Iterable<SegmentedTrieEntry<V>>) => SegmentedTrie<V>

/** One level of the tree: the children keyed by next segment, and the entry stored at this depth. */
interface TrieNode<V> {
  readonly children: Map<string, TrieNode<V>>
  hasEntry: boolean
  /**
   * The value stored at this node. Meaningful only while `hasEntry` is true;
   * reads under that invariant are the single place the implementation widens
   * `V | undefined` back to `V`.
   */
  value: V | undefined
}

function createNode<V>(): TrieNode<V> {
  return { children: new Map(), hasEntry: false, value: undefined }
}

/**
 * Reject a key that could not be stored faithfully: not an array, or holding
 * a segment that is not a string. Runs before any node is created, so a
 * rejected `set` or `delete` leaves the trie untouched.
 *
 * Shared by both storage layouts, which validate keys identically.
 */
export function validateKey(segments: SegmentedKey): void {
  if (!Array.isArray(segments)) {
    throw new TrieInvalidInputError('INVALID_KEY', 'A segmented-trie key must be an array of segments')
  }

  // An indexed read, not `findIndex`: callback-based iteration skips the
  // holes of a sparse array, while reading a hole yields `undefined` and
  // fails the string check, so the rejection covers every index.
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]

    if (typeof segment !== 'string') {
      throw new TrieInvalidInputError(
        'INVALID_SEGMENT',
        `A segmented-trie key must hold only string segments, but index ${index} holds ${typeof segment}`,
      )
    }
  }
}

/** One frame of the iteration stack: the walk's position inside one node's children. */
interface WalkFrame<V> {
  /** The segment leading to this frame's node, or `null` for the root frame. */
  readonly segment: string | null
  readonly iterator: Iterator<[string, TrieNode<V>]>
}

/**
 * Walk the tree depth-first, projecting every stored entry. The root's own
 * entry comes first and each node's children follow in insertion order, so a
 * key is always visited before its extensions. Explicit stack, no recursion:
 * iteration depth is bounded by memory rather than the call stack.
 */
function* walkTrie<T, V>(root: TrieNode<V>, project: (segments: readonly string[], value: V) => T): Generator<T> {
  const path: string[] = []
  const stack: WalkFrame<V>[] = [{ segment: null, iterator: root.children.entries() }]

  if (root.hasEntry) {
    yield project([], root.value as V)
  }

  while (stack.length > 0) {
    const frame = stack[stack.length - 1]
    const next = frame.iterator.next()

    if (next.done) {
      stack.pop()

      if (frame.segment !== null) {
        path.pop()
      }

      continue
    }

    const [segment, child] = next.value

    path.push(segment)

    if (child.hasEntry) {
      // A fresh array per entry, because `path` keeps mutating as the walk
      // descends and the projection outlives the step.
      yield project(path.slice(), child.value as V)
    }

    stack.push({ segment, iterator: child.children.entries() })
  }
}

/**
 * Create a {@link SegmentedTrie} backed by one node per distinct segment
 * prefix, each holding its children in a `Map` keyed by the next segment.
 *
 * Shared key prefixes are stored once and looked up once, which is what turns
 * longest-prefix resolution into a single top-down walk. Prefer
 * {@link compressedSegmentedTrie} when keys are deep or mostly non-branching,
 * which is when packing segment runs into edge labels pays for its split
 * bookkeeping; prefer a plain `Map<string, V>` keyed on the joined string
 * when only exact matches are needed.
 *
 * @param entries - Key-value pairs to store, in iteration order. A repeated
 * key overwrites the earlier value, mirroring `Map`, and entries before an
 * invalid one stay stored.
 * @throws {TrieInvalidInputError} When an entry key is not an array
 * of strings.
 */
export function uncompressedSegmentedTrie<V>(entries?: Iterable<SegmentedTrieEntry<V>>): SegmentedTrie<V> {
  const root = createNode<V>()

  let count = 0

  /** Descend to the node at the key, or `undefined` when the path breaks. A non-array query misses. */
  function nodeAt(segments: SegmentedKey): TrieNode<V> | undefined {
    if (!Array.isArray(segments)) {
      return undefined
    }

    let node = root

    for (let index = 0; index < segments.length; index += 1) {
      // A non-string segment cannot be a Map key the trie stores, so the walk
      // reports a miss rather than validating the whole query up front.
      const child = node.children.get(segments[index])

      if (child === undefined) {
        return undefined
      }

      node = child
    }

    return node
  }

  function setEntry(segments: SegmentedKey, value: V): void {
    validateKey(segments)

    let node = root

    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index]

      let child = node.children.get(segment)

      if (child === undefined) {
        child = createNode<V>()
        node.children.set(segment, child)
      }

      node = child
    }

    if (!node.hasEntry) {
      count += 1
    }

    node.hasEntry = true
    node.value = value
  }

  if (entries !== undefined) {
    for (const entry of entries) {
      setEntry(entry.segments, entry.value)
    }
  }

  return {
    kind: 'uncompressed',

    get size(): number {
      return count
    },

    has(segments: SegmentedKey): boolean {
      const node = nodeAt(segments)

      return node !== undefined && node.hasEntry
    },

    get(segments: SegmentedKey): V | undefined {
      const node = nodeAt(segments)

      return node !== undefined && node.hasEntry ? node.value : undefined
    },

    set: setEntry,

    delete(segments: SegmentedKey): boolean {
      validateKey(segments)

      // The walked path, so empty branches can be pruned on the way back up.
      const path: { node: TrieNode<V>; segment: string }[] = []

      let node = root

      for (let index = 0; index < segments.length; index += 1) {
        const segment = segments[index]
        const child = node.children.get(segment)

        if (child === undefined) {
          return false
        }

        path.push({ node, segment })
        node = child
      }

      if (!node.hasEntry) {
        return false
      }

      node.hasEntry = false
      node.value = undefined
      count -= 1

      // Prune from the deepest node upwards, stopping at the first node that
      // still carries an entry or a child. The root itself is never pruned.
      for (let index = path.length - 1; index >= 0; index -= 1) {
        if (node.children.size > 0 || node.hasEntry) {
          break
        }

        const step = path[index]

        step.node.children.delete(step.segment)
        node = step.node
      }

      return true
    },

    longestPrefix(segments: SegmentedKey): SegmentedTrieEntry<V> | undefined {
      if (!Array.isArray(segments)) {
        return undefined
      }

      let node = root
      // Depth of the deepest terminal passed so far, or -1 before any.
      let matchDepth = root.hasEntry ? 0 : -1
      let matchValue = root.value

      for (let index = 0; index < segments.length; index += 1) {
        const child = node.children.get(segments[index])

        if (child === undefined) {
          break
        }

        node = child

        if (child.hasEntry) {
          matchDepth = index + 1
          matchValue = child.value
        }
      }

      if (matchDepth < 0) {
        return undefined
      }

      return { segments: segments.slice(0, matchDepth), value: matchValue as V }
    },

    keys(): IterableIterator<SegmentedKey> {
      return Array.from(walkTrie(root, (segments) => segments)).values()
    },

    entries(): IterableIterator<SegmentedTrieEntry<V>> {
      return Array.from(walkTrie(root, (segments, value) => ({ segments, value }))).values()
    },
  }
}

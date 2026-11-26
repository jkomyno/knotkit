/*
 * Storage layout, drawn for the entries ['a', 'b', 'c'] -> 1 and
 * ['a', 'b', 'd'] -> 2, where each key is the array of segments on the path
 * from the root and the numbers are the stored values.
 *
 *   The uncompressed layout of `segmented-trie.ts`, one node per segment:
 *
 *               root
 *               └── 'a'
 *                   └── 'b'
 *                       ├── 'c' -> 1
 *                       └── 'd' -> 2
 *
 *   The same keys with edges packed by path compression. A node is created
 *   only where keys branch or end, so the non-branching run ['a', 'b'] is
 *   carried by one edge label instead of two chained nodes:
 *
 *               root
 *               └── edge ['a', 'b']        no entry of its own
 *                   ├── 'c' -> 1
 *                   └── 'd' -> 2
 *
 *   Storing ['a', 'b'] -> 3 afterwards splits that edge, because a key may
 *   only end at a node:
 *
 *               root
 *               └── edge ['a'] -> 3
 *                   └── edge ['b']
 *                       ├── 'c' -> 1
 *                       └── 'd' -> 2
 *
 * Walking a query compares its segments against each edge label in turn, so
 * the walk costs one `Map` lookup per edge rather than one per segment, and
 * the labels it skips are compared with `===` instead of being hashed.
 */

import type { SegmentedKey, SegmentedTrie, SegmentedTrieEntry } from './uncompressed-segmented-trie'
import { validateKey } from './uncompressed-segmented-trie'

/**
 * One level of the compressed tree: the edge label that leads here, the
 * children keyed by the first segment of their own edge, and the entry stored
 * at this depth.
 */
interface CompressedNode<V> {
  /**
   * The segments of the edge leading to this node, empty only for the root.
   * Reassigned exactly once, when a shorter key splits the edge: the node is
   * re-keyed under its shortened label before the split returns.
   */
  edge: string[]
  readonly children: Map<string, CompressedNode<V>>
  hasEntry: boolean
  /**
   * The value stored at this node. Meaningful only while `hasEntry` is true;
   * reads under that invariant are the single place the implementation widens
   * `V | undefined` back to `V`.
   */
  value: V | undefined
}

function createNode<V>(edge: string[]): CompressedNode<V> {
  return { edge, children: new Map(), hasEntry: false, value: undefined }
}

/**
 * Compare an edge label against the not-yet-consumed part of a key, returning
 * the number of leading segments they share.
 */
function commonLength(edge: readonly string[], segments: readonly string[], offset: number): number {
  const limit = Math.min(edge.length, segments.length - offset)

  let matched = 0

  while (matched < limit && edge[matched] === segments[offset + matched]) {
    matched += 1
  }

  return matched
}

/** Descend to the node at the key, or `undefined` when the path breaks or ends inside an edge. */
function nodeAt<V>(root: CompressedNode<V>, segments: SegmentedKey): CompressedNode<V> | undefined {
  if (!Array.isArray(segments)) {
    return undefined
  }

  let node = root
  let offset = 0

  while (offset < segments.length) {
    const child = node.children.get(segments[offset])

    if (child === undefined) {
      return undefined
    }

    const matched = commonLength(child.edge, segments, offset)

    if (matched < child.edge.length) {
      return undefined
    }

    node = child
    offset += matched
  }

  return node
}

/** One frame of the iteration stack: the walk's position inside one node's children, and the path length to restore when that frame is exhausted. */
interface CompressedWalkFrame<V> {
  readonly depthBefore: number
  readonly iterator: Iterator<[string, CompressedNode<V>]>
}

/**
 * Walk the tree depth-first, projecting every stored entry. The root's own
 * entry comes first and each node's children follow in insertion order, so a
 * key is always visited before its extensions. Explicit stack, no recursion:
 * iteration depth is bounded by memory rather than the call stack. Entering a
 * node pushes its edge onto `path`, and the frame pops back to the depth it
 * recorded, so the projected keys never carry another node's segments.
 */
function* walkCompressed<T, V>(
  root: CompressedNode<V>,
  project: (segments: readonly string[], value: V) => T,
): Generator<T> {
  const path: string[] = []
  const stack: CompressedWalkFrame<V>[] = [{ depthBefore: 0, iterator: root.children.entries() }]

  if (root.hasEntry) {
    yield project([], root.value as V)
  }

  while (stack.length > 0) {
    const frame = stack[stack.length - 1]
    const next = frame.iterator.next()

    if (next.done) {
      stack.pop()
      path.length = frame.depthBefore
      continue
    }

    const [, child] = next.value
    const depthBefore = path.length

    for (const segment of child.edge) {
      path.push(segment)
    }

    if (child.hasEntry) {
      // A fresh array per entry, because `path` keeps mutating as the walk
      // descends and the projection outlives the step.
      yield project(path.slice(), child.value as V)
    }

    stack.push({ depthBefore, iterator: child.children.entries() })
  }
}

/**
 * Create a {@link SegmentedTrie} that packs runs of non-branching segments
 * into edge labels: the path compression a radix tree applies to characters,
 * applied here to whole segments.
 *
 * A node exists only where keys branch or end. Keys always end at nodes: an
 * insert whose key runs out inside an edge splits the edge around a fresh
 * node. `delete` prunes nodes it empties and folds a resulting single-child
 * chain back into its parent's edge, so the layout holds one node per branch
 * point or key end of the live keys, whatever the operation history.
 *
 * The observable contract matches {@link uncompressedSegmentedTrie} exactly. The trade is
 * in the constants: fewer nodes, and one `Map` lookup per edge instead of one
 * per segment during a walk, against edge comparisons on every operation and
 * split bookkeeping on insert. Prefer it when keys are deep or mostly
 * non-branching, the shapes that also make its smaller node count matter.
 *
 * @param entries - Key-value pairs to store, in iteration order. A repeated
 * key overwrites the earlier value, mirroring `Map`, and entries before an
 * invalid one stay stored.
 * @throws {TrieInvalidInputError} When an entry key is not an array
 * of strings.
 */
export function compressedSegmentedTrie<V>(entries?: Iterable<SegmentedTrieEntry<V>>): SegmentedTrie<V> {
  const root = createNode<V>([])

  let count = 0

  function setEntry(segments: SegmentedKey, value: V): void {
    validateKey(segments)

    let node = root
    let offset = 0

    while (offset < segments.length) {
      const child = node.children.get(segments[offset])

      if (child === undefined) {
        // The rest of the key becomes one fresh leaf edge.
        const leaf = createNode<V>(segments.slice(offset))

        node.children.set(leaf.edge[0], leaf)
        node = leaf
        offset = segments.length
        break
      }

      const edge = child.edge
      const matched = commonLength(edge, segments, offset)

      if (matched < edge.length) {
        // The key diverges from, or ends inside, this edge. Split the edge at
        // the shared part: a middle node takes it over, and the child keeps
        // what is left, re-keyed under the middle.
        const middle = createNode<V>(edge.slice(0, matched))

        child.edge = edge.slice(matched)
        node.children.set(middle.edge[0], middle)
        middle.children.set(child.edge[0], child)
        node = middle
      } else {
        node = child
      }

      offset += matched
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
    kind: 'compressed',

    get size(): number {
      return count
    },

    has(segments: SegmentedKey): boolean {
      const node = nodeAt(root, segments)

      return node !== undefined && node.hasEntry
    },

    get(segments: SegmentedKey): V | undefined {
      const node = nodeAt(root, segments)

      return node !== undefined && node.hasEntry ? node.value : undefined
    },

    set: setEntry,

    delete(segments: SegmentedKey): boolean {
      validateKey(segments)

      // The walked path, so emptied branches can be pruned on the way back
      // up. Each step records the parent and the key its child sits under.
      const path: { parent: CompressedNode<V>; key: string }[] = []

      let node = root
      let offset = 0

      while (offset < segments.length) {
        const key = segments[offset]
        const child = node.children.get(key)

        if (child === undefined) {
          return false
        }

        const matched = commonLength(child.edge, segments, offset)

        // A key that ends inside an edge was never stored there; keys end at
        // nodes, so a partial match is a miss.
        if (matched < child.edge.length) {
          return false
        }

        path.push({ parent: node, key })
        node = child
        offset += matched
      }

      if (!node.hasEntry) {
        return false
      }

      node.hasEntry = false
      node.value = undefined
      count -= 1

      // Prune from the deepest node upwards, stopping at the first node that
      // still carries an entry or a child. The root itself is never pruned.
      let index = path.length - 1

      for (; index >= 0; index -= 1) {
        if (node.children.size > 0 || node.hasEntry) {
          break
        }

        const step = path[index]

        step.parent.children.delete(step.key)
        node = step.parent
      }

      // Fold a node left with neither an entry nor a branch into its parent's
      // edge, so a delete history cannot accumulate pass-through nodes. The
      // folded child takes the emptied node's slot, and the walk continues
      // upward in case the parent in turn lost its last branch.
      for (; index >= 0; index -= 1) {
        if (node === root || node.hasEntry || node.children.size !== 1) {
          break
        }

        const step = path[index]
        const child = node.children.values().next().value

        if (child === undefined) {
          break
        }

        child.edge = node.edge.concat(child.edge)
        step.parent.children.set(step.key, child)
        node = step.parent
      }

      return true
    },

    longestPrefix(segments: SegmentedKey): SegmentedTrieEntry<V> | undefined {
      if (!Array.isArray(segments)) {
        return undefined
      }

      let node = root
      // Depth of the deepest entry passed so far, or -1 before any.
      let matchDepth = root.hasEntry ? 0 : -1
      let matchValue = root.value
      let offset = 0

      while (offset < segments.length) {
        const child = node.children.get(segments[offset])

        if (child === undefined) {
          break
        }

        const matched = commonLength(child.edge, segments, offset)

        // The query diverges from, or runs out inside, this edge, so nothing
        // deeper can prefix it. Entries live at node ends only, all of which
        // the walk has already passed.
        if (matched < child.edge.length) {
          break
        }

        node = child
        offset += matched

        if (node.hasEntry) {
          matchDepth = offset
          matchValue = node.value
        }
      }

      if (matchDepth < 0) {
        return undefined
      }

      return { segments: segments.slice(0, matchDepth), value: matchValue as V }
    },

    keys(): IterableIterator<SegmentedKey> {
      return Array.from(walkCompressed(root, (segments) => segments)).values()
    },

    entries(): IterableIterator<SegmentedTrieEntry<V>> {
      return Array.from(walkCompressed(root, (segments, value) => ({ segments, value }))).values()
    },
  }
}

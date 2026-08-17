import type { DisjointSet, DisjointSetFactory, DisjointSetKind } from './disjoint-set'
import { disjointSet } from './disjoint-set'
import { disjointSetSoA } from './disjoint-set-soa'
import { DisjointSetParseError } from './errors'
import { indexedDisjointSet } from './indexed-disjoint-set'

/**
 * A plain, inert description of a partition. It holds no behavior and no
 * reference to the structure it came from, so it can be stored, compared,
 * structurally cloned, or sent through `postMessage`. It survives
 * `JSON.stringify` when the elements themselves do.
 *
 * `kind` identifies the storage layout to restore. The two arrays are parallel
 * and always have the same length. `labels[i]` is the group of `elements[i]`.
 * Labels are opaque. Two elements share a set when their labels are equal, and
 * nothing else about the value is meaningful. `serialize` emits dense labels
 * counting from 0, and `deserialize` accepts any numbers and groups them by
 * equality.
 */
export interface SerializedDisjointSet<T> {
  /** The storage layout to restore when no factory override is supplied. */
  readonly kind: DisjointSetKind
  /** Every element, in the order it was added. */
  readonly elements: readonly T[]
  /** The group label of the element at the same position. */
  readonly labels: readonly number[]
}

/** Runtime decoding options for data whose element type is not yet known. */
export interface DeserializeOptions<T> {
  /** Prove the type of every decoded element. */
  readonly isElement: (value: unknown) => value is T
  /** Optional implementation override. */
  readonly create?: DisjointSetFactory
}

/**
 * Capture the implementation kind and partition of a disjoint set as a
 * {@link SerializedDisjointSet}. O(n * alpha(n)) time and O(n) space.
 *
 * Only the partition is captured. The internal tree shape, the ranks, and the
 * choice of representative are not, because none of them are observable through
 * {@link DisjointSet}. Labels are assigned from 0 upwards in order of first
 * appearance, so two structures with the same partition and the same element
 * order serialize identically.
 */
export function serialize<T>(set: DisjointSet<T>): SerializedDisjointSet<T> {
  const elements = [...set.elements()]
  const labels: number[] = []
  const labelByRepresentative = new Map<T, number>()

  for (const element of elements) {
    const representative = set.find(element)
    let label = labelByRepresentative.get(representative)

    if (label === undefined) {
      label = labelByRepresentative.size
      labelByRepresentative.set(representative, label)
    }

    labels.push(label)
  }

  return { kind: set.kind, elements, labels }
}

function factoryForKind(kind: Exclude<DisjointSetKind, 'indexed'>): DisjointSetFactory {
  switch (kind) {
    case 'object':
      return disjointSet
    case 'soa':
      return disjointSetSoA
    default:
      throw new DisjointSetParseError('UNKNOWN_KIND', `Unknown disjoint-set kind: ${String(kind)}`)
  }
}

function validateSerialized(value: unknown): asserts value is SerializedDisjointSet<unknown> {
  if (typeof value !== 'object' || value === null) {
    throw new DisjointSetParseError('INVALID_SHAPE', 'A serialized disjoint set must be an object')
  }

  const candidate = value as Record<string, unknown>

  if (candidate.kind !== 'indexed' && candidate.kind !== 'object' && candidate.kind !== 'soa') {
    throw new DisjointSetParseError('UNKNOWN_KIND', `Unknown disjoint-set kind: ${String(candidate.kind)}`)
  }

  if (!Array.isArray(candidate.elements)) {
    throw new DisjointSetParseError('MISSING_ELEMENTS', 'A serialized disjoint set must carry an elements array')
  }

  if (!Array.isArray(candidate.labels) || !candidate.labels.every((label) => typeof label === 'number')) {
    throw new DisjointSetParseError('INVALID_LABELS', 'A serialized disjoint set must carry a numeric labels array')
  }
}

function validateIndexedElements(elements: readonly unknown[]): asserts elements is readonly number[] {
  const invalidIndex = elements.findIndex((element, index) => element !== index)

  if (invalidIndex !== -1) {
    throw new DisjointSetParseError(
      'INVALID_INDEXED_ELEMENT',
      `An indexed disjoint set must contain the dense range 0..size - 1; invalid element at index ${invalidIndex}`,
    )
  }
}

function validateElements<T>(
  elements: readonly unknown[],
  isElement: (value: unknown) => value is T,
): asserts elements is readonly T[] {
  const invalidIndex = elements.findIndex((element) => !isElement(element))

  if (invalidIndex !== -1) {
    throw new DisjointSetParseError('INVALID_ELEMENT', `Serialized element at index ${invalidIndex} failed validation`)
  }
}

function restore<T>(serialized: SerializedDisjointSet<T>, create?: DisjointSetFactory): DisjointSet<T> {
  const { kind, elements, labels } = serialized

  if (elements.length !== labels.length) {
    throw new DisjointSetParseError(
      'ELEMENTS_LABELS_LENGTH_MISMATCH',
      `A serialized disjoint set must carry one label per element, but element count ${elements.length} and label count ${labels.length} differ`,
    )
  }

  let set: DisjointSet<T>

  if (create !== undefined) {
    set = create(elements)
  } else if (kind === 'indexed') {
    validateIndexedElements(elements)
    // Runtime validation establishes that T is number for an indexed payload.
    set = indexedDisjointSet(elements.length) as DisjointSet<T>
  } else {
    set = factoryForKind(kind)(elements)
  }
  // Indices, not elements, so a `Map` miss is unambiguous even when `T` itself
  // includes `undefined`.
  const firstIndexOfLabel = new Map<number, number>()

  for (let index = 0; index < elements.length; index += 1) {
    const label = labels[index]
    const firstIndex = firstIndexOfLabel.get(label)

    if (firstIndex === undefined) {
      firstIndexOfLabel.set(label, index)
    } else {
      set.unite(elements[firstIndex], elements[index])
    }
  }

  return set
}

/**
 * Rebuild a disjoint set from a {@link SerializedDisjointSet}, restoring its
 * recorded implementation unless a factory override is supplied. O(n *
 * alpha(n)) time.
 *
 * Elements are added in serialized order, then every element is merged with the
 * first element carrying its label. A round trip through `serialize` and
 * `deserialize` preserves `size`, `setCount`, element order, and connectivity.
 * It does not preserve which member is the representative.
 *
 * Untyped input produces a `DisjointSet<unknown>`. Pass an element type guard to
 * validate decoded values and recover a narrower element type.
 *
 * @param serialized - The partition to restore, either statically typed or
 * decoded as `unknown`.
 * @param createOrOptions - An implementation override for statically typed
 * input, or runtime decoding options for untyped input.
 * @throws {DisjointSetParseError} When the serialized shape or an element is
 * invalid, or the two arrays have different lengths. Distinguish causes with
 * `error.code`, one of {@link DisjointSetErrorCode}.
 * @throws {DisjointSetInvalidInputError} When an element occurs twice.
 */
export function deserialize<T>(serialized: SerializedDisjointSet<T>, create?: DisjointSetFactory): DisjointSet<T>
export function deserialize<T>(serialized: unknown, options: DeserializeOptions<T>): DisjointSet<T>
export function deserialize(serialized: unknown): DisjointSet<unknown>
export function deserialize<T>(
  serialized: unknown,
  createOrOptions?: DisjointSetFactory | DeserializeOptions<T>,
): DisjointSet<T> | DisjointSet<unknown> {
  validateSerialized(serialized)

  if (typeof createOrOptions === 'object' && createOrOptions !== null) {
    const elements = serialized.elements
    validateElements(elements, createOrOptions.isElement)

    return restore({ kind: serialized.kind, elements, labels: serialized.labels }, createOrOptions.create)
  }

  return restore(serialized, createOrOptions)
}

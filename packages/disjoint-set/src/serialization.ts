import { assertElements, safeString } from '@knotkit/errors'
import type { DisjointSet, DisjointSetKind, GrowableDisjointSet, GrowableDisjointSetFactory } from './disjoint-set'
import { objectDisjointSet } from './disjoint-set'
import { soaDisjointSet } from './disjoint-set-soa'
import { DisjointSetParseError } from './errors'
import { type IndexedDisjointSet, indexedDisjointSet } from './indexed-disjoint-set'

const SERIALIZED_SCHEMA_VERSION = 1

/**
 * A plain, inert description of a partition. It holds no behavior and no
 * reference to the structure it came from, so it can be stored, compared,
 * structurally cloned, or sent through `postMessage`. It survives
 * `JSON.stringify` when the elements themselves do.
 *
 * `kind` identifies the storage layout to restore. The two arrays are parallel
 * and always have the same length. `labels[i]` is the group of `elements[i]`.
 * Labels are opaque. Two elements share a set when their labels are equal, and
 * nothing else about the value is meaningful. `serializeDisjointSet` emits dense labels
 * counting from 0, and `deserializeDisjointSet` accepts any numbers and groups them by
 * equality.
 */
export interface SerializedGrowableDisjointSet<T> {
  /** Wire-schema version. */
  readonly schemaVersion: 1
  /** The storage layout to restore when no factory override is supplied. */
  readonly kind: Exclude<DisjointSetKind, 'indexed'>
  /** Every element, in the order it was added. */
  readonly elements: readonly T[]
  /** The group label of the element at the same position. */
  readonly labels: readonly number[]
}

/** A serialized dense integer disjoint set. */
export interface SerializedIndexedDisjointSet {
  readonly schemaVersion: 1
  readonly kind: 'indexed'
  readonly elements: readonly number[]
  readonly labels: readonly number[]
}

/** Any serialized disjoint-set layout. Indexed payloads always contain numbers. */
export type SerializedDisjointSet<T> = SerializedGrowableDisjointSet<T> | SerializedIndexedDisjointSet

/** The result of decoding a payload whose implementation kind is known only at runtime. */
export type DeserializedDisjointSet<T> = GrowableDisjointSet<T> | IndexedDisjointSet

/** Runtime decoding options for data whose element type is not yet known. */
export interface DeserializeDisjointSetOptions<T> {
  /** Prove the type of every decoded element. */
  readonly isElement: (value: unknown) => value is T
  /** Optional implementation override. */
  readonly create?: GrowableDisjointSetFactory
}

function serializePartition<T, Kind extends DisjointSetKind>(
  set: DisjointSet<T> & { readonly kind: Kind },
): {
  readonly schemaVersion: 1
  readonly kind: Kind
  readonly elements: readonly T[]
  readonly labels: readonly number[]
} {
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

  return { schemaVersion: SERIALIZED_SCHEMA_VERSION, kind: set.kind, elements, labels }
}

/**
 * Capture the implementation kind and partition of a disjoint set. O(n *
 * alpha(n)) time and O(n) space.
 *
 * Only the partition is captured. Labels are assigned from 0 upwards in order
 * of first appearance, so structures with the same partition and element
 * order serialize identically.
 */
export function serializeDisjointSet(set: IndexedDisjointSet): SerializedIndexedDisjointSet
export function serializeDisjointSet<T>(set: GrowableDisjointSet<T>): SerializedGrowableDisjointSet<T>
export function serializeDisjointSet<T>(
  set: GrowableDisjointSet<T> | IndexedDisjointSet,
): SerializedGrowableDisjointSet<T> | SerializedIndexedDisjointSet {
  if (set.kind === 'indexed') {
    return serializePartition(set)
  }

  return serializePartition(set)
}

function factoryForKind(kind: Exclude<DisjointSetKind, 'indexed'>): GrowableDisjointSetFactory {
  switch (kind) {
    case 'object':
      return objectDisjointSet
    case 'struct-of-arrays':
      return soaDisjointSet
  }
}

interface ValidatedSerializedDisjointSet {
  readonly schemaVersion: 1
  readonly kind: DisjointSetKind
  readonly elements: readonly unknown[]
  readonly labels: readonly number[]
}

function validateSerialized(value: unknown): asserts value is ValidatedSerializedDisjointSet {
  if (typeof value !== 'object' || value === null) {
    throw new DisjointSetParseError('INVALID_SHAPE', 'A serialized disjoint set must be an object')
  }

  const candidate = value as Record<string, unknown>

  if (candidate.schemaVersion !== SERIALIZED_SCHEMA_VERSION) {
    throw new DisjointSetParseError(
      'UNSUPPORTED_SCHEMA_VERSION',
      `Unsupported disjoint-set schema version: ${safeString(candidate.schemaVersion)}`,
    )
  }

  if (candidate.kind !== 'indexed' && candidate.kind !== 'object' && candidate.kind !== 'struct-of-arrays') {
    throw new DisjointSetParseError('UNKNOWN_KIND', `Unknown disjoint-set kind: ${safeString(candidate.kind)}`)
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

function restore<T>(
  serialized: ValidatedSerializedDisjointSet & { readonly elements: readonly T[] },
  create?: GrowableDisjointSetFactory,
): GrowableDisjointSet<T> | IndexedDisjointSet {
  const { kind, elements, labels } = serialized

  if (elements.length !== labels.length) {
    throw new DisjointSetParseError(
      'ELEMENTS_LABELS_LENGTH_MISMATCH',
      `A serialized disjoint set must carry one label per element, but element count ${elements.length} and label count ${labels.length} differ`,
    )
  }

  if (create !== undefined) {
    return restorePartition(create(elements), elements, labels)
  }

  if (kind === 'indexed') {
    validateIndexedElements(elements)
    return restorePartition(indexedDisjointSet(elements.length), elements, labels)
  }

  return restorePartition(factoryForKind(kind)(elements), elements, labels)
}

function restorePartition<T, Set extends DisjointSet<T>>(
  set: Set,
  elements: readonly T[],
  labels: readonly number[],
): Set {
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
 * first element carrying its label. A round trip through
 * `serializeDisjointSet` and `deserializeDisjointSet` preserves `size`,
 * `setCount`, element order, and connectivity.
 * It does not preserve which member is the representative.
 *
 * Untyped input produces a {@link DeserializedDisjointSet} of `unknown` because
 * the runtime `kind` may select either a generic layout or the numeric indexed
 * layout. Pass an element type guard to validate generic decoded values.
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
export function deserializeDisjointSet<T>(
  serialized: SerializedGrowableDisjointSet<T>,
  create: GrowableDisjointSetFactory,
): GrowableDisjointSet<T>
export function deserializeDisjointSet<T>(serialized: SerializedGrowableDisjointSet<T>): GrowableDisjointSet<T>
export function deserializeDisjointSet(
  serialized: SerializedIndexedDisjointSet,
  create: GrowableDisjointSetFactory,
): GrowableDisjointSet<number>
export function deserializeDisjointSet(serialized: SerializedIndexedDisjointSet): IndexedDisjointSet
export function deserializeDisjointSet<T>(
  serialized: SerializedDisjointSet<T>,
  create: GrowableDisjointSetFactory,
): GrowableDisjointSet<T | number>
export function deserializeDisjointSet<T>(serialized: SerializedDisjointSet<T>): DeserializedDisjointSet<T>
export function deserializeDisjointSet<T>(
  serialized: unknown,
  options: DeserializeDisjointSetOptions<T> & { readonly create: GrowableDisjointSetFactory },
): GrowableDisjointSet<T>
export function deserializeDisjointSet<T>(
  serialized: unknown,
  options: DeserializeDisjointSetOptions<T>,
): DeserializedDisjointSet<T>
export function deserializeDisjointSet(serialized: unknown): DeserializedDisjointSet<unknown>
export function deserializeDisjointSet<T>(
  serialized: unknown,
  createOrOptions?: GrowableDisjointSetFactory | DeserializeDisjointSetOptions<T>,
): GrowableDisjointSet<T> | IndexedDisjointSet | GrowableDisjointSet<unknown> {
  validateSerialized(serialized)

  if (typeof createOrOptions === 'object' && createOrOptions !== null) {
    const elements = serialized.elements
    assertElements(
      elements,
      createOrOptions.isElement,
      (invalidIndex) =>
        new DisjointSetParseError('INVALID_ELEMENT', `Serialized element at index ${invalidIndex} failed validation`),
    )

    return restore(
      {
        schemaVersion: SERIALIZED_SCHEMA_VERSION,
        kind: serialized.kind,
        elements,
        labels: serialized.labels,
      },
      createOrOptions.create,
    )
  }

  return restore(serialized, createOrOptions)
}

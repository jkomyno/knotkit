import { assertElements, safeString } from 'knotkit/errors'
import * as z from 'zod/mini'
import type {
  DisjointSetKind,
  GrowableDisjointSet,
  GrowableDisjointSetFactory,
  GrowableDisjointSetKind,
} from '../disjoint-set'
import { DISJOINT_SET_KINDS } from '../disjoint-set'
import { DisjointSetParseError } from '../errors'
import { type IndexedDisjointSet, indexedDisjointSet } from '../indexed-disjoint-set'
import { __GROWABLE_DISJOINT_SET_LAYOUTS } from '../layouts'
import { capturePartition, restorePartition, SERIALIZED_SCHEMA_VERSION } from './support'

/**
 * A plain, inert description of a partition. It holds no behavior and no
 * reference to the structure it came from, so it can be stored, compared,
 * structurally cloned, or sent through `postMessage`. It survives
 * `JSON.stringify` when the elements themselves do.
 *
 * `kind` identifies the storage layout to restore. The two arrays are parallel
 * and always have the same length. `labels[i]` is the group of `elements[i]`.
 * Labels are opaque. Two elements share a set when their labels are equal, and
 * nothing else about the value is meaningful. `serializeDisjointSetJson` emits dense labels
 * counting from 0, and `deserializeDisjointSetJson` accepts any numbers and groups them by
 * equality.
 */
export interface SerializedGrowableDisjointSet<T> {
  /** Wire-schema version. */
  readonly schemaVersion: 1
  /** The storage layout to restore when no factory override is supplied. */
  readonly kind: GrowableDisjointSetKind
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
export interface DeserializeDisjointSetJsonOptions<T> {
  /** Prove the type of every decoded element. */
  readonly isElement: (value: unknown) => value is T
  /** Optional implementation override. */
  readonly create?: GrowableDisjointSetFactory
}

/**
 * Capture the implementation kind and partition of a disjoint set. O(n *
 * alpha(n)) time and O(n) space.
 *
 * Only the partition is captured. Labels are assigned from 0 upwards in order
 * of first appearance, so structures with the same partition and element
 * order serialize identically.
 */
export function serializeDisjointSetJson(set: IndexedDisjointSet): SerializedIndexedDisjointSet
export function serializeDisjointSetJson<T>(set: GrowableDisjointSet<T>): SerializedGrowableDisjointSet<T>

export function serializeDisjointSetJson<T>(
  set: GrowableDisjointSet<T> | IndexedDisjointSet,
): SerializedGrowableDisjointSet<T> | SerializedIndexedDisjointSet {
  const { kind, elements, labels } = capturePartition(set)

  // `kind` and `elements` stay correlated at runtime, but the union cannot be
  // rebuilt from locals the compiler tracks independently.
  return { schemaVersion: SERIALIZED_SCHEMA_VERSION, kind, elements, labels } as SerializedDisjointSet<T>
}

interface ValidatedSerializedDisjointSet {
  readonly schemaVersion: 1
  readonly kind: DisjointSetKind
  readonly elements: readonly unknown[]
  readonly labels: readonly number[]
}

interface SerializedShape {
  readonly schemaVersion?: unknown
  readonly kind?: unknown
  readonly elements?: unknown
  readonly labels?: unknown
}

function serializedSchemasOf() {
  return {
    shape: z.custom<SerializedShape>((value) => typeof value === 'object' && value !== null, {
      message: 'must be a JSON object',
    }),
    schemaVersion: z.literal(SERIALIZED_SCHEMA_VERSION),
    kind: z.enum(DISJOINT_SET_KINDS),
    elements: z.array(z.unknown()),
    labels: z.array(z.custom<number>((value) => typeof value === 'number', { message: 'must be a number' })),
  }
}

function summarize(error: z.core.$ZodError): string {
  return error.issues
    .map((issue) => (issue.path.length === 0 ? issue.message : `${issue.path.map(String).join('.')} ${issue.message}`))
    .join('\n')
}

let serializedSchemas: ReturnType<typeof serializedSchemasOf> | undefined

function parseSerialized(value: unknown): ValidatedSerializedDisjointSet {
  if (value instanceof Uint8Array) {
    throw new DisjointSetParseError(
      'WRONG_FORMAT',
      'deserializeDisjointSetJson accepts JSON projections; use deserializeDisjointSet for binary artifacts',
    )
  }

  const schemas = (serializedSchemas ??= serializedSchemasOf())
  const shapeResult = schemas.shape.safeParse(value)

  if (!shapeResult.success) {
    throw new DisjointSetParseError(
      'INVALID_SHAPE',
      `A serialized disjoint set must be an object: ${summarize(shapeResult.error)}`,
    )
  }

  const shape = shapeResult.data
  const schemaVersion = schemas.schemaVersion.safeParse(shape.schemaVersion)

  if (!schemaVersion.success) {
    throw new DisjointSetParseError(
      'UNSUPPORTED_SCHEMA_VERSION',
      `Unsupported disjoint-set schema version: ${safeString(shape.schemaVersion)} (${summarize(schemaVersion.error)})`,
    )
  }

  const kind = schemas.kind.safeParse(shape.kind)

  if (!kind.success) {
    throw new DisjointSetParseError(
      'UNKNOWN_KIND',
      `Unknown disjoint-set kind: ${safeString(shape.kind)} (${summarize(kind.error)})`,
    )
  }

  const elements = schemas.elements.safeParse(shape.elements)

  if (!elements.success) {
    throw new DisjointSetParseError(
      'MISSING_ELEMENTS',
      `A serialized disjoint set must carry an elements array: ${summarize(elements.error)}`,
    )
  }

  const labels = schemas.labels.safeParse(shape.labels)

  if (!labels.success) {
    throw new DisjointSetParseError(
      'INVALID_LABELS',
      `A serialized disjoint set must carry a numeric labels array: ${summarize(labels.error)}`,
    )
  }

  return { schemaVersion: schemaVersion.data, kind: kind.data, elements: elements.data, labels: labels.data }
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

  return restorePartition(__GROWABLE_DISJOINT_SET_LAYOUTS[kind](elements), elements, labels)
}

/**
 * Rebuild a disjoint set from a {@link SerializedDisjointSet}, restoring its
 * recorded implementation unless a factory override is supplied. O(n *
 * alpha(n)) time.
 *
 * Elements are added in serialized order, then every element is merged with the
 * first element carrying its label. A round trip through
 * `serializeDisjointSetJson` and `deserializeDisjointSetJson` preserves `size`,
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
export function deserializeDisjointSetJson<T>(
  serialized: SerializedGrowableDisjointSet<T>,
  create: GrowableDisjointSetFactory,
): GrowableDisjointSet<T>
export function deserializeDisjointSetJson<T>(serialized: SerializedGrowableDisjointSet<T>): GrowableDisjointSet<T>
export function deserializeDisjointSetJson(
  serialized: SerializedIndexedDisjointSet,
  create: GrowableDisjointSetFactory,
): GrowableDisjointSet<number>
export function deserializeDisjointSetJson(serialized: SerializedIndexedDisjointSet): IndexedDisjointSet
export function deserializeDisjointSetJson<T>(
  serialized: SerializedDisjointSet<T>,
  create: GrowableDisjointSetFactory,
): GrowableDisjointSet<T | number>
export function deserializeDisjointSetJson<T>(serialized: SerializedDisjointSet<T>): DeserializedDisjointSet<T>
export function deserializeDisjointSetJson<T>(
  serialized: unknown,
  options: DeserializeDisjointSetJsonOptions<T> & { readonly create: GrowableDisjointSetFactory },
): GrowableDisjointSet<T>
export function deserializeDisjointSetJson<T>(
  serialized: unknown,
  options: DeserializeDisjointSetJsonOptions<T>,
): DeserializedDisjointSet<T>
export function deserializeDisjointSetJson(serialized: unknown): DeserializedDisjointSet<unknown>

export function deserializeDisjointSetJson<T>(
  serialized: unknown,
  createOrOptions?: GrowableDisjointSetFactory | DeserializeDisjointSetJsonOptions<T>,
): GrowableDisjointSet<T> | IndexedDisjointSet | GrowableDisjointSet<unknown> {
  const parsed = parseSerialized(serialized)

  if (typeof createOrOptions === 'object' && createOrOptions !== null) {
    const elements = parsed.elements

    assertElements(
      elements,
      createOrOptions.isElement,
      (invalidIndex) =>
        new DisjointSetParseError('INVALID_ELEMENT', `Serialized element at index ${invalidIndex} failed validation`),
    )

    return restore(
      {
        schemaVersion: SERIALIZED_SCHEMA_VERSION,
        kind: parsed.kind,
        elements,
        labels: parsed.labels,
      },
      createOrOptions.create,
    )
  }

  return restore(parsed, createOrOptions)
}

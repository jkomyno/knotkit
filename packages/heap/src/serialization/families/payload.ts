import * as z from 'zod/mini'
import {
  DENSE_INTEGER_PRIORITY_QUEUE_KINDS,
  type DenseIntegerPriorityQueueKind,
  isDenseQueueCapacity,
} from '../../dense-integer-priority-queue'
import { BINARY_HEAP_KINDS, type BinaryHeapKind } from '../../binary-heap'
import { HeapParseError } from '../../errors'
import { isSafeArity } from '../../internal/heap-kernel'
import { K_HEAP_KINDS, type KHeapKind } from '../../k-heap'
import {
  BINARY_PRIORITY_QUEUE_KINDS,
  K_PRIORITY_QUEUE_KINDS,
  type BinaryPriorityQueueKind,
  type KPriorityQueueKind,
} from '../../priority-queue'
import { HEAP_MAX_DECODE_ELEMENTS, SERIALIZED_SCHEMA_VERSION, safeString } from './support'

/** The fields every JSON payload may carry, left unparsed for the stage that owns each. */
export interface PayloadFields {
  readonly kind?: unknown
  readonly arity?: unknown
  readonly capacity?: unknown
  readonly nodes?: unknown
  readonly entries?: unknown
}

type PayloadFamily = 'heap' | 'priority queue'

function jsonObjectOf<Output extends object>() {
  return z.custom<Output>().check((ctx) => {
    const value = ctx.value

    if (typeof value !== 'object' || value === null) {
      ctx.issues.push({ code: 'custom', message: 'must be a JSON object', input: value })
    }
  })
}

function payloadSchemasOf() {
  return {
    bytes: z.instanceof(Uint8Array),
    shape: jsonObjectOf<PayloadFields & { readonly schemaVersion?: unknown }>(),
    schemaVersion: z.literal(SERIALIZED_SCHEMA_VERSION),
    heapKind: z.enum([...BINARY_HEAP_KINDS, ...K_HEAP_KINDS]),
    priorityQueueKind: z.enum([
      ...BINARY_PRIORITY_QUEUE_KINDS,
      ...K_PRIORITY_QUEUE_KINDS,
      ...DENSE_INTEGER_PRIORITY_QUEUE_KINDS,
    ]),
    denseCapacity: z.number().check(z.refine(isDenseQueueCapacity)),
    denseKey: z.custom<number>((value) => typeof value === 'number'),
    array: z.instanceof(Array<unknown>),
    arity: z.number().check(z.refine((value) => isSafeArity(value), { message: 'must be a safe integer >= 2' })),
    pair: z.tuple([z.unknown(), z.unknown()]),
  }
}

function summaryOf(error: { readonly issues: readonly z.core.$ZodIssue[] }): string {
  return error.issues
    .map((issue) => (issue.path.length === 0 ? issue.message : `${issue.path.join('.')} ${issue.message}`))
    .join('\n')
}

let payloadSchemas: ReturnType<typeof payloadSchemasOf> | undefined

function schemas() {
  return (payloadSchemas ??= payloadSchemasOf())
}

/**
 * Parse a JSON payload's outer layer: a non-bytes object whose
 * `schemaVersion` is the supported one.
 *
 * @throws {HeapParseError} With `WRONG_FORMAT` for a `Uint8Array`,
 * `INVALID_SHAPE` for a non-object, or `UNSUPPORTED_SCHEMA_VERSION`.
 */
export function parsePayloadFields(value: unknown, family: PayloadFamily): PayloadFields {
  const { bytes, shape, schemaVersion } = schemas()

  if (bytes.safeParse(value).success) {
    throw new HeapParseError(
      'WRONG_FORMAT',
      `The ${family} JSON deserializer accepts object projections; use the canonical binary deserializer for Uint8Array artifacts`,
    )
  }

  const shaped = shape.safeParse(value)

  if (!shaped.success) {
    throw new HeapParseError('INVALID_SHAPE', `A serialized ${family} must be an object: ${summaryOf(shaped.error)}`)
  }

  const fields = shaped.data
  const version = fields.schemaVersion

  if (!schemaVersion.safeParse(version).success) {
    throw new HeapParseError(
      'UNSUPPORTED_SCHEMA_VERSION',
      `Unsupported ${family} schema version: ${safeString(version)}`,
    )
  }

  return fields
}

/**
 * @throws {HeapParseError} With `UNKNOWN_KIND` when `kind` is not a binary or
 * k-ary heap kind.
 */
export function parseHeapKind(kind: unknown): BinaryHeapKind | KHeapKind {
  const parsed = schemas().heapKind.safeParse(kind)

  if (!parsed.success) {
    throw new HeapParseError('UNKNOWN_KIND', `Unknown heap kind: ${safeString(kind)}`)
  }

  return parsed.data
}

/**
 * @throws {HeapParseError} With `UNKNOWN_KIND` when `kind` is not a binary or
 * k-ary priority-queue kind.
 */
export function parsePriorityQueueKind(
  kind: unknown,
): BinaryPriorityQueueKind | KPriorityQueueKind | DenseIntegerPriorityQueueKind {
  const parsed = schemas().priorityQueueKind.safeParse(kind)

  if (!parsed.success) {
    throw new HeapParseError('UNKNOWN_KIND', `Unknown priority-queue kind: ${safeString(kind)}`)
  }

  return parsed.data
}

/**
 * @throws {HeapParseError} With `MISSING_NODES` when `nodes` is not an array.
 */
export function parseNodes(nodes: unknown, kind: string): readonly unknown[] {
  const parsed = schemas().array.safeParse(nodes)

  if (!parsed.success) {
    throw new HeapParseError(
      'MISSING_NODES',
      `A serialized heap of kind ${kind} must carry a nodes array: ${summaryOf(parsed.error)}`,
    )
  }

  return parsed.data
}

/**
 * @throws {HeapParseError} With `MISSING_ENTRIES` when `entries` is not an
 * array.
 */
export function parseEntries(entries: unknown, kind: string): readonly unknown[] {
  const parsed = schemas().array.safeParse(entries)

  if (!parsed.success) {
    throw new HeapParseError(
      'MISSING_ENTRIES',
      `A serialized priority queue of kind ${kind} must carry an entries array: ${summaryOf(parsed.error)}`,
    )
  }

  return parsed.data
}

/**
 * @throws {HeapParseError} With `INVALID_ARITY` when `arity` is not a safe
 * integer of at least 2; `structure` names the payload in the message.
 */
export function parseArity(arity: unknown, structure: string): number {
  const parsed = schemas().arity.safeParse(arity)

  if (!parsed.success) {
    throw new HeapParseError(
      'INVALID_ARITY',
      `Serialized ${structure} arity must be a safe integer >= 2, got ${safeString(arity)}: ${summaryOf(parsed.error)}`,
    )
  }

  return parsed.data
}

/**
 * @throws {HeapParseError} With `INVALID_SHAPE` when `entry` is not a
 * `[key, value]` pair; `index` names the entry in the message.
 */
export function parseEntryPair(entry: unknown, index: number): readonly [unknown, unknown] {
  const parsed = schemas().pair.safeParse(entry)

  if (!parsed.success) {
    throw new HeapParseError(
      'INVALID_SHAPE',
      `Serialized entry at entry index ${index} must be a [key, value] pair: ${summaryOf(parsed.error)}`,
    )
  }

  return parsed.data
}

export function parseDenseCapacity(value: unknown): number {
  const parsed = schemas().denseCapacity.safeParse(value)

  if (!parsed.success) {
    throw new HeapParseError(
      'INVALID_PACKAGE_HEADER',
      'Dense queue capacity must be a nonnegative signed 32-bit integer',
    )
  }

  if (parsed.data > HEAP_MAX_DECODE_ELEMENTS) {
    throw new HeapParseError('DECODE_BUDGET_EXCEEDED', 'Dense queue capacity exceeds the heap decode budget')
  }

  return parsed.data
}

export function parseDenseNumber(value: unknown, code: 'INVALID_KEY' | 'INVALID_VALUE', index: number): number {
  const parsed = schemas().denseKey.safeParse(value)

  if (!parsed.success) {
    throw new HeapParseError(
      code,
      `Dense queue entry ${index} requires a numeric ${code === 'INVALID_KEY' ? 'key' : 'value'}`,
    )
  }

  return parsed.data
}

import * as z from 'zod/mini'
import { ScalarSketchParseError } from '../errors'
import type { ScalarSketchParseErrorCode } from '../errors'
import { SCALAR_KINDS, SKETCH_KINDS } from '../internal/compatibility'
import type { ScalarKind, SketchKind } from '../internal/compatibility'
import { UINT64_DECIMAL_MAX_LENGTH } from '../internal/validation'
import { MAX_UINT32 } from './support'

const UINT8_MAX = 0xff
const MAX_PARSE_DETAIL_LENGTH = 500
const UINT64_MAX = 0xffff_ffff_ffff_ffffn

export type ParseSchema<Output> = z.ZodMiniType<Output>

function isOwnDataRecord(value: object): boolean {
  const prototype = Object.getPrototypeOf(value)

  if (prototype !== Object.prototype && prototype !== null) {
    return false
  }

  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)

    if (
      typeof key === 'symbol' ||
      descriptor === undefined ||
      !descriptor.enumerable ||
      !Object.hasOwn(descriptor, 'value')
    ) {
      return false
    }
  }

  return true
}

function isDenseDataArray(value: readonly unknown[]): boolean {
  if (Object.getPrototypeOf(value) !== Array.prototype) {
    return false
  }

  let elementCount = 0

  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === 'symbol') {
      return false
    }

    const descriptor = Object.getOwnPropertyDescriptor(value, key)

    if (descriptor === undefined || !descriptor.enumerable) {
      continue
    }

    const index = Number(key)

    if (
      !Number.isInteger(index) ||
      index >= value.length ||
      String(index) !== key ||
      !Object.hasOwn(descriptor, 'value')
    ) {
      return false
    }

    elementCount += 1
  }

  return elementCount === value.length
}

function unsignedIntegerOf(maximum: number) {
  return z.int().check(
    z.gte(0),
    z.lte(maximum),
    z.refine((value) => !Object.is(value, -0), { message: 'must be a canonical unsigned integer' }),
  )
}

function sharedSchemasOf() {
  const uint8Element = unsignedIntegerOf(UINT8_MAX)
  const uint32Element = unsignedIntegerOf(MAX_UINT32)

  return {
    sketchKind: z.enum(SKETCH_KINDS),
    scalarKind: z.enum(SCALAR_KINDS),
    dataRecord: z.custom<object>().check((ctx) => {
      const value = ctx.value

      if (typeof value !== 'object' && typeof value !== 'function') {
        ctx.issues.push({ code: 'custom', message: 'must be an object', input: value })
      } else if (value === null) {
        ctx.issues.push({ code: 'custom', message: 'must be an object (was null)', input: value })
      } else if (!isOwnDataRecord(value)) {
        ctx.issues.push({
          code: 'custom',
          message:
            'must be a plain object whose fields are own data properties (was an object with inherited fields, accessors, or symbol keys)',
          input: value,
        })
      }
    }),
    dataArray: z.custom<unknown[]>().check((ctx) => {
      const value = ctx.value

      if (!Array.isArray(value)) {
        ctx.issues.push({ code: 'custom', message: 'must be an array', input: value })
      } else if (!isDenseDataArray(value)) {
        ctx.issues.push({
          code: 'custom',
          message:
            'must be a plain dense array of own data elements (was an array with holes, accessors, extra fields, or a foreign prototype)',
          input: value,
        })
      }
    }),
    uint32: uint32Element,
    uint8Array: z.pipe(
      z.array(uint8Element),
      z.transform((values) => Uint8Array.from(values)),
    ),
    uint32Array: z.pipe(
      z.array(uint32Element),
      z.transform((values) => Uint32Array.from(values)),
    ),
    canonicalUint64: z.pipe(
      z.string().check(z.regex(/^(0|[1-9][0-9]*)$/), z.maxLength(UINT64_DECIMAL_MAX_LENGTH)),
      z.transform((digits, ctx) => {
        const parsed = BigInt(digits)

        if (parsed > UINT64_MAX) {
          ctx.issues.push({ code: 'custom', message: 'must be an unsigned 64-bit integer', input: digits })
          return z.NEVER
        }

        return parsed
      }),
    ),
  }
}

let sharedSchemas: ReturnType<typeof sharedSchemasOf> | undefined

function schemas(): ReturnType<typeof sharedSchemasOf> {
  return (sharedSchemas ??= sharedSchemasOf())
}

/** Parse `value` with `schema`, or throw a scalar-sketch parse error carrying `code`. */
export function parseAs<Output>(
  schema: ParseSchema<Output>,
  value: unknown,
  code: ScalarSketchParseErrorCode,
  context: string,
): Output {
  const result = schema.safeParse(value)

  if (!result.success) {
    const summary = result.error.issues
      .map((issue) => (issue.path.length === 0 ? issue.message : `${issue.path.join('.')} ${issue.message}`))
      .join('\n')
    const detail =
      summary.length > MAX_PARSE_DETAIL_LENGTH ? `${summary.slice(0, MAX_PARSE_DETAIL_LENGTH)}...` : summary

    throw new ScalarSketchParseError(code, `${context}: ${detail}`)
  }

  return result.data
}

/** Parse a plain record whose fields are own data properties, with exactly the keys `shape` declares. */
export function parseRecord<Output extends object>(
  shape: ParseSchema<Output>,
  value: unknown,
  context: string,
): Output {
  parseAs(schemas().dataRecord, value, 'INVALID_SHAPE', context)
  return parseAs(shape, value, 'INVALID_SHAPE', context)
}

/** Parse a plain dense array of own data elements with exactly `expectedLength` entries, each a canonical uint8. */
export function parseUint8Array(value: unknown, expectedLength: number, context: string): Uint8Array {
  return parseUnsignedArray(schemas().uint8Array, value, expectedLength, context)
}

/** Parse a plain dense array of own data elements with exactly `expectedLength` entries, each a canonical uint32. */
export function parseUint32Array(value: unknown, expectedLength: number, context: string): Uint32Array {
  return parseUnsignedArray(schemas().uint32Array, value, expectedLength, context)
}

function parseUnsignedArray<Output extends Uint8Array | Uint32Array>(
  elements: ParseSchema<Output>,
  value: unknown,
  expectedLength: number,
  context: string,
): Output {
  const array = parseAs(schemas().dataArray, value, 'INVALID_SHAPE', context)

  if (array.length !== expectedLength) {
    throw new ScalarSketchParseError('INVALID_STATE', `${context} has an invalid length`)
  }

  return parseAs(elements, array, 'INVALID_STATE', context)
}

export function parseUint32(value: unknown, context: string): number {
  return parseAs(schemas().uint32, value, 'INVALID_STATE', context)
}

export function parseCanonicalUint64(value: unknown, context: string): bigint {
  return parseAs(schemas().canonicalUint64, value, 'INVALID_STATE', context)
}

export function parseSketchKind(value: unknown): SketchKind {
  return parseAs(schemas().sketchKind, value, 'UNKNOWN_KIND', 'Scalar-sketch envelope names an unknown sketch kind')
}

export function parseScalarKind(value: unknown): ScalarKind {
  return parseAs(
    schemas().scalarKind,
    value,
    'UNKNOWN_SCALAR_KIND',
    'Scalar-sketch envelope names an unknown scalar kind',
  )
}

import * as z from 'zod/mini'

export const SERIALIZED_SCHEMA_VERSION = 1

/** The envelope of a JSON projection: every field is present or absent, none is yet proven. */
export interface SerializedSnapshotSetShape {
  readonly schemaVersion?: unknown
  readonly kind?: unknown
  readonly values?: unknown
  readonly history?: unknown
  readonly snapshots?: unknown
  readonly version?: unknown
}

export type SchemaParseResult<Output> = ReturnType<z.ZodMiniType<Output>['safeParse']>

function jsonObjectOf(requireSchemaVersion: boolean) {
  return z.custom<SerializedSnapshotSetShape>().check((ctx) => {
    const value = ctx.value
    if (typeof value === 'function') {
      ctx.issues.push({ code: 'custom', message: 'must be a JSON object (was function)', input: value })
    } else if (typeof value !== 'object' || value === null) {
      ctx.issues.push({
        code: 'custom',
        message: value === null ? 'must be an object (was null)' : `must be an object (was ${typeof value})`,
        input: value,
      })
    } else if (requireSchemaVersion && !('schemaVersion' in value)) {
      ctx.issues.push({ code: 'custom', message: 'schemaVersion must be present', input: value })
    }
  })
}

function snapshotSetSchemasOf() {
  return {
    jsonProjection: jsonObjectOf(true),
    jsonShape: jsonObjectOf(false),
    schemaVersion: z.literal(SERIALIZED_SCHEMA_VERSION),
    array: z.array(z.unknown()),
  }
}

let snapshotSetSchemas: ReturnType<typeof snapshotSetSchemasOf> | undefined

function schemasOf(): ReturnType<typeof snapshotSetSchemasOf> {
  return (snapshotSetSchemas ??= snapshotSetSchemasOf())
}

/** Whether a value carries a `schemaVersion` field, the mark of a JSON projection. */
export function isJsonProjection(value: unknown): boolean {
  return schemasOf().jsonProjection.safeParse(value).success
}

export function parseJsonShape(value: unknown): SchemaParseResult<SerializedSnapshotSetShape> {
  return schemasOf().jsonShape.safeParse(value)
}

export function isSupportedSchemaVersion(value: unknown): boolean {
  return schemasOf().schemaVersion.safeParse(value).success
}

export function parseArray(value: unknown): SchemaParseResult<unknown[]> {
  return schemasOf().array.safeParse(value)
}

/** Join the issues of a failed parse into one line of detail for an error message. */
export function summarizeIssues(error: z.core.$ZodError): string {
  return error.issues
    .map((issue) => (issue.path.length === 0 ? issue.message : `${issue.path.join('.')} ${issue.message}`))
    .join('\n')
}

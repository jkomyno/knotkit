import * as zod from 'zod'
import * as z from 'zod/mini'

export const allowed = z.string()
export const classic = zod.string()

export interface SerializedFixture {
  readonly kind: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function hasOptions(options: { readonly limit?: number } | undefined): boolean {
  return typeof options === 'object'
}

export function serializeFixture(): SerializedFixture {
  if (hasOptions(undefined)) {
    return { kind: 'options' }
  }
  return { kind: 'fixture' }
}

export function deserializeFixtureJson(value: unknown): SerializedFixture {
  if (!isRecord(value) || !('kind' in value) || typeof value.kind !== 'string') {
    throw new TypeError('not a fixture')
  }
  return { kind: value.kind }
}

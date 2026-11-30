import { ParseError } from 'knotkit/errors'
import {
  artifactFormat,
  assertDecodeBudget,
  WIRE_FAILURE_CODES,
  WIRE_FAILURE_REASONS,
  type WireFailureCode,
  WireInvalidInputError,
} from 'knotkit/wire'
import { afterEach, describe, expect, it } from 'bun:test'

import { captureError, editArtifact, replaceGlobal, wireConformanceRows } from '../../src'

class ExampleParseError extends ParseError<WireFailureCode> {
  readonly moduleName = 'knotkit/testing' as const
}

const format = artifactFormat({
  name: 'example',
  magic: Uint8Array.of(0x4b, 0x4b, 0x45, 0x58),
  payloadVersion: 1,
  kindTags: { only: 1 },
  sectionTags: [1],
  parseError: (code, detail) => new ExampleParseError(code, detail),
  serializationCodes: {
    INVALID_ARGUMENT: 'INVALID_ARGUMENT',
    INVALID_STRING: 'INVALID_ARGUMENT',
    INVALID_CODEC_RESULT: 'INVALID_ARGUMENT',
    NON_INJECTIVE_CODEC: 'INVALID_ARGUMENT',
  },
  invalidInputError: (code: 'INVALID_ARGUMENT', detail) => new WireInvalidInputError(code, detail),
})

const sample = format.serialize(() => ({
  packageHeader: Uint8Array.of(1, 3),
  sections: [{ tag: 1, bytes: Uint8Array.of(7, 8, 9) }],
}))

function deserialize(value: unknown): string {
  const { packageHeader } = format.deserialize(value)
  const kind = format.kindOf(packageHeader[0])

  assertDecodeBudget(packageHeader[1], 3, format.failures)
  return kind
}

const probes = {
  'invalid-codec-result': 'unreachable',
  'decode-budget-exceeded': () => deserialize(editArtifact(sample, { header: (header) => header.setUint8(1, 4) })),
  'unknown-kind': () => deserialize(editArtifact(sample, { header: (header) => header.setUint8(0, 9) })),
} as const

describe('wireConformanceRows', () => {
  let restore: (() => void) | undefined

  afterEach(() => {
    restore?.()
  })

  const rows = wireConformanceRows({ sample, deserialize, probes })

  it('accepts the sample it derives every row from', () => {
    expect(deserialize(sample)).toBe('only')
  })

  it('lists one row per reachable reason, in WIRE_FAILURE_REASONS order', () => {
    const reachable = WIRE_FAILURE_REASONS.filter((reason) => reason !== 'invalid-codec-result')

    expect(rows.map(([code]) => code)).toEqual(reachable.map((reason) => WIRE_FAILURE_CODES[reason]))
  })

  it('leaves out UNSTABLE_BUFFER where the runtime exposes no SharedArrayBuffer', () => {
    restore = replaceGlobal('SharedArrayBuffer', undefined)

    const codes = wireConformanceRows({ sample, deserialize, probes }).map(([code]) => code)

    expect(codes).not.toContain('UNSTABLE_BUFFER')
    expect(codes).toHaveLength(rows.length - 1)
  })

  it.each(rows)('provokes %s from the decoder under test', (code, probe) => {
    expect(captureError(probe)).toMatchObject({ _tag: 'ParseError', moduleName: 'knotkit/testing', code })
  })

  it('refuses a sample that is not a valid envelope', () => {
    expect(
      captureError(() => wireConformanceRows({ sample: Uint8Array.of(1, 2, 3), deserialize, probes })),
    ).toMatchObject({ moduleName: 'knotkit/testing', _tag: 'InvalidInputError', code: 'INVALID_ARTIFACT' })
  })
})

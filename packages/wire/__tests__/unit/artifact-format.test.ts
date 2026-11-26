import { InvalidInputError, ParseError } from 'knotkit/errors'
import { describe, expect, it } from 'vitest'

import { ViewBytes } from '../../../__tests__/view-bytes'
import {
  type ArtifactPayload,
  artifactFormat,
  encodeStringTable,
  serializeEnvelope,
  WIRE_FAILURE_CODES,
  type WireFailureCode,
  WireInvalidInputError,
} from '../../src'

type ExampleInvalidInputCode = 'LIMIT' | 'SEGMENT' | 'CODEC'

class ExampleParseError extends ParseError<WireFailureCode> {
  readonly moduleName = 'knotkit/wire' as const
}

class ExampleInvalidInputError extends InvalidInputError<ExampleInvalidInputCode> {
  readonly moduleName = 'knotkit/wire' as const
}

const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x45, 0x58)

const definition = {
  name: 'example',
  magic: MAGIC,
  payloadVersion: 3,
  kindTags: { dense: 1, sparse: 2 },
  sectionTags: [1, 2],
  parseError: (code: WireFailureCode, detail: string) => new ExampleParseError(code, detail),
  serializationCodes: {
    INVALID_ARGUMENT: 'LIMIT',
    INVALID_STRING: 'SEGMENT',
    INVALID_CODEC_RESULT: 'CODEC',
    NON_INJECTIVE_CODEC: 'CODEC',
  },
  invalidInputError: (code: ExampleInvalidInputCode, detail: string) => new ExampleInvalidInputError(code, detail),
} as const

const format = artifactFormat(definition)

const payload = {
  packageHeader: Uint8Array.of(2, 0),
  sections: [
    { tag: 1, bytes: Uint8Array.of(7, 8, 9) },
    { tag: 2, bytes: Uint8Array.of(5) },
  ],
}

function unpaired(): ArtifactPayload {
  return { packageHeader: new Uint8Array(), sections: [{ tag: 1, bytes: encodeStringTable(['\ud800']) }] }
}

function oversizedTag(): ArtifactPayload {
  return { packageHeader: new Uint8Array(), sections: [{ tag: 256, bytes: new Uint8Array() }] }
}

function captured(probe: () => unknown): unknown {
  try {
    probe()
  } catch (error) {
    return error
  }

  return undefined
}

describe('artifactFormat', () => {
  it('keeps its magic bytes when the caller overwrites the original view', () => {
    const magic = ViewBytes.from(MAGIC)
    const declared = artifactFormat({ ...definition, magic })

    magic.fill(0)
    expect(declared.serialize(() => payload)).toEqual(format.serialize(() => payload))
  })

  it('round-trips a payload under its own magic and payload version', () => {
    const bytes = format.serialize(() => payload)

    expect(bytes).toEqual(serializeEnvelope({ magic: MAGIC, payloadVersion: 3, ...payload }))
    expect(format.deserialize(bytes)).toEqual(payload)
    expect(format.deserialize(format.serialize(() => payload, { integrity: true }))).toEqual(payload)
  })

  it('skips a section whose tag the module does not read', () => {
    const bytes = serializeEnvelope({
      magic: MAGIC,
      payloadVersion: 3,
      packageHeader: payload.packageHeader,
      sections: [...payload.sections, { tag: 9, bytes: Uint8Array.of(1) }],
    })

    expect(format.deserialize(bytes)).toEqual(payload)
  })

  it.each([
    [null, 'null'],
    [undefined, 'undefined'],
    ['bytes', 'string'],
    [[1, 2], 'object'],
    [{ schemaVersion: 1 }, 'object'],
  ])('refuses %j as wrong-format before touching it', (value, received) => {
    expect(captured(() => format.deserialize(value))).toMatchObject({
      _tag: 'ParseError',
      code: WIRE_FAILURE_CODES['wrong-format'],
      message: `Binary example input must be a Uint8Array, received ${received}`,
    })
  })

  it('appends the module hint to a wrong-format message', () => {
    const hinted = artifactFormat({ ...definition, wrongFormatHint: 'use deserializeExampleJson for a projection' })

    expect(captured(() => hinted.deserialize({}))).toMatchObject({
      code: 'WRONG_FORMAT',
      message:
        'Binary example input must be a Uint8Array, received object; use deserializeExampleJson for a projection',
    })
  })

  it('refuses another payload version, naming both', () => {
    const newer = serializeEnvelope({ magic: MAGIC, payloadVersion: 4, ...payload })

    expect(captured(() => format.deserialize(newer))).toMatchObject({
      code: 'UNSUPPORTED_PAYLOAD_VERSION',
      message: 'Binary example artifact has payload version 4, and this release reads version 3',
    })
  })

  it('routes an envelope failure through the module parse error', () => {
    const foreign = serializeEnvelope({ magic: Uint8Array.of(1, 2, 3, 4), payloadVersion: 3, ...payload })

    expect(captured(() => format.deserialize(foreign))).toBeInstanceOf(ExampleParseError)
    expect(captured(() => format.deserialize(foreign))).toMatchObject({ code: 'INVALID_MAGIC' })
    expect(format.failures['truncated-payload']('detail')).toBeInstanceOf(ExampleParseError)
  })

  it('maps each kind to its tag and back', () => {
    expect(format.kindTag('dense')).toBe(1)
    expect(format.kindTag('sparse')).toBe(2)
    expect(format.kindOf(1)).toBe('dense')
    expect(format.kindOf(2)).toBe('sparse')
  })

  it('refuses a tag no kind is written as, naming the tags it reads', () => {
    expect(captured(() => format.kindOf(9))).toMatchObject({
      _tag: 'ParseError',
      code: 'UNKNOWN_KIND',
      message: 'Binary example artifact declares kind tag 9, and this release reads 1 (dense), 2 (sparse)',
    })
  })

  it('translates a wire failure raised while building or framing into the module invalid-input error', () => {
    expect(captured(() => format.serialize(unpaired))).toBeInstanceOf(ExampleInvalidInputError)
    expect(captured(() => format.serialize(unpaired))).toMatchObject({
      code: 'SEGMENT',
      message: expect.stringContaining('Binary example artifact: '),
    })
    expect(captured(() => format.serialize(oversizedTag))).toMatchObject({ code: 'LIMIT' })
  })

  it('rethrows a failure that is not a wire caller-contract error untouched', () => {
    const failure = new ExampleInvalidInputError('CODEC', 'already translated')

    expect(
      captured(() =>
        format.serialize(() => {
          throw failure
        }),
      ),
    ).toBe(failure)
  })

  it.each([
    ['three magic bytes', { magic: Uint8Array.of(1, 2, 3) }],
    ['a payload version past one byte', { payloadVersion: 256 }],
    ['a kind tag past one byte', { kindTags: { dense: 1, sparse: 256 } }],
    ['two kinds sharing a tag', { kindTags: { dense: 1, sparse: 1 } }],
  ])('rejects a definition with %s', (_name, override) => {
    expect(captured(() => artifactFormat({ ...definition, ...override }))).toBeInstanceOf(WireInvalidInputError)
    expect(captured(() => artifactFormat({ ...definition, ...override }))).toMatchObject({ code: 'INVALID_ARGUMENT' })
  })
})

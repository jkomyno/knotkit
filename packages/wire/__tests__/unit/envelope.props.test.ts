import fc from 'fast-check'
import { deserializeEnvelope, serializeEnvelope } from '../../src'
import { test } from 'bun:test'

import { failureFactories } from '../test-support'

test('round-trips canonical envelopes', () => {
  fc.assert(
    fc.property(
      fc.uint8Array({ minLength: 4, maxLength: 4 }),
      fc.integer({ min: 0, max: 0xff }),
      fc.uint8Array({ maxLength: 32 }),
      fc.array(fc.record({ tag: fc.integer({ min: 0, max: 0xfe }), bytes: fc.uint8Array({ maxLength: 64 }) }), {
        maxLength: 8,
      }),
      (magic, payloadVersion, packageHeader, sections) => {
        const encoded = serializeEnvelope({ magic, payloadVersion, packageHeader, sections })
        const decoded = deserializeEnvelope(encoded, magic, failureFactories)

        return (
          decoded.payloadVersion === payloadVersion &&
          decoded.packageHeader.length === packageHeader.length &&
          decoded.packageHeader.every((byte, index) => byte === packageHeader[index]) &&
          decoded.sections.length === sections.length &&
          decoded.sections.every(
            (section, index) =>
              section.tag === sections[index].tag &&
              section.bytes.length === sections[index].bytes.length &&
              section.bytes.every((byte, offset) => byte === sections[index].bytes[offset]),
          )
        )
      },
    ),
  )
})

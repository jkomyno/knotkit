import { describe, expect, it } from 'bun:test'
import {
  SCALAR_SKETCH_ERROR_CODES,
  SCALAR_SKETCH_INVALID_INPUT_ERROR_CODES,
  SCALAR_SKETCH_PARSE_ERROR_CODES,
  ScalarSketchInvalidInputError,
  ScalarSketchParseError,
} from '../../src'

describe('scalar-sketch errors', () => {
  it('exports package-owned invalid-input errors with closed codes', () => {
    const error = new ScalarSketchInvalidInputError('INVALID_DIMENSION', 'invalid dimension')

    expect(error).toMatchObject({
      name: 'ScalarSketchInvalidInputError',
      moduleName: 'knotkit/scalar-sketch',
      _tag: 'InvalidInputError',
      code: 'INVALID_DIMENSION',
      message: 'invalid dimension',
    })
    expect(SCALAR_SKETCH_INVALID_INPUT_ERROR_CODES).toEqual([
      'INVALID_PROBABILITY',
      'INVALID_DIMENSION',
      'INVALID_PRECISION',
      'INVALID_SIGNATURE_SIZE',
      'STATE_TOO_LARGE',
      'FOREIGN_STRUCTURE',
      'WRONG_FAMILY',
      'INCOMPATIBLE_SKETCH',
      'INVALID_REDUCTION',
      'INVALID_WEIGHT',
      'CAPACITY_EXCEEDED',
      'COUNTER_OVERFLOW',
    ])
  })

  it('exports package-owned parse errors with closed codes', () => {
    const error = new ScalarSketchParseError('INVALID_ENVELOPE', 'invalid envelope')

    expect(error).toMatchObject({
      name: 'ScalarSketchParseError',
      moduleName: 'knotkit/scalar-sketch',
      _tag: 'ParseError',
      code: 'INVALID_ENVELOPE',
      message: 'invalid envelope',
    })
    expect(SCALAR_SKETCH_PARSE_ERROR_CODES).toEqual([
      'INVALID_SHAPE',
      'INVALID_ENVELOPE',
      'INVALID_MAGIC',
      'UNSUPPORTED_ENVELOPE_VERSION',
      'UNSUPPORTED_PAYLOAD_VERSION',
      'INVALID_SECTION_GEOMETRY',
      'NONZERO_PADDING',
      'MISALIGNED_SECTION',
      'TRUNCATED_PAYLOAD',
      'INVALID_CODEC_RESULT',
      'DECODE_BUDGET_EXCEEDED',
      'UNSTABLE_BUFFER',
      'WRONG_FORMAT',
      'INTEGRITY_MISMATCH',
      'INVALID_PACKAGE_HEADER',
      'UNKNOWN_KIND',
      'UNKNOWN_SCALAR_KIND',
      'UNSUPPORTED_WIRE_VERSION',
      'UNSUPPORTED_PRODUCER_VERSION',
      'UNSUPPORTED_SCHEDULE',
      'INVALID_STATE',
      'STATE_TOO_LARGE',
    ])
  })

  it('publishes the stable union in category order without duplicate codes', () => {
    expect(SCALAR_SKETCH_ERROR_CODES).toEqual([
      ...new Set([...SCALAR_SKETCH_INVALID_INPUT_ERROR_CODES, ...SCALAR_SKETCH_PARSE_ERROR_CODES]),
    ])
  })
})

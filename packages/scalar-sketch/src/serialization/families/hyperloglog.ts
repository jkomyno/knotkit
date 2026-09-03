import { ScalarSketchParseError } from '../../errors'
import { HYPERLOGLOG_MAX_PRECISION, HYPERLOGLOG_MIN_PRECISION } from '../../internal/validation'
import { MAX_UINT32, checkedStateByteLength, requireUnsignedInteger } from '../support'

/** Validate a persisted precision and derive the register count its state must carry. */
export function validateHyperLogLogDimensions(precisionValue: unknown): {
  readonly precision: number
  readonly registerCount: number
} {
  const precision = requireUnsignedInteger(precisionValue, MAX_UINT32, 'HyperLogLog precision')
  if (precision < HYPERLOGLOG_MIN_PRECISION || precision > HYPERLOGLOG_MAX_PRECISION) {
    throw new ScalarSketchParseError(
      'INVALID_STATE',
      `HyperLogLog precision must be ${HYPERLOGLOG_MIN_PRECISION} through ${HYPERLOGLOG_MAX_PRECISION}`,
    )
  }
  const registerCount = 2 ** precision
  checkedStateByteLength(registerCount, Uint8Array.BYTES_PER_ELEMENT, 'HyperLogLog state')
  return { precision, registerCount }
}

/** No register may exceed the largest rank a 64-bit digest leaves after `precision` index bits. */
export function validateHyperLogLogState(registers: ArrayLike<number>, precision: number): void {
  const maximumRank = 65 - precision
  for (let index = 0; index < registers.length; index += 1) {
    if (registers[index] > maximumRank) {
      throw new ScalarSketchParseError('INVALID_STATE', 'HyperLogLog register exceeds the precision-specific rank')
    }
  }
}

import * as z from 'zod/mini'
import { ScalarSketchParseError } from '../../errors'
import type { ScalarKind } from '../../internal/compatibility'
import { createHyperLogLog } from '../../internal/hyperloglog'
import { bindScalarHash } from '../../internal/hash'
import { HYPERLOGLOG_MAX_PRECISION, HYPERLOGLOG_MIN_PRECISION } from '../../internal/validation'
import type { ScalarSketch } from '../../scalar-sketch'
import type { HyperLogLogJson } from '../json'
import type { EnvelopeProvenance } from '../provenance'
import { parseAs, parseRecord, parseUint8Array, parseUint32 } from '../schemas'
import { assertStateLength, checkedStateByteLength, copyNumbers } from '../support'
import type { PersistedHyperLogLogState } from '../support'

const HYPERLOGLOG_BIT_LAYOUT_TAG = 1

export function restoreHyperLogLog(state: PersistedHyperLogLogState): ScalarSketch {
  const { scalarKind, hash, config } = state.identity
  const data = { registers: state.registers }
  switch (scalarKind) {
    case 'string':
      return createHyperLogLog(bindScalarHash('string', hash.seed), config.precision, data)
    case 'bytes':
      return createHyperLogLog(bindScalarHash('bytes', hash.seed), config.precision, data)
    case 'uint32':
      return createHyperLogLog(bindScalarHash('uint32', hash.seed), config.precision, data)
    case 'uint64':
      return createHyperLogLog(bindScalarHash('uint64', hash.seed), config.precision, data)
  }
}

export function writeHyperLogLogBinaryMetadata(view: DataView, offset: number, state: PersistedHyperLogLogState): void {
  view.setUint32(offset, state.identity.config.precision, true)
  view.setUint32(offset + Uint32Array.BYTES_PER_ELEMENT, HYPERLOGLOG_BIT_LAYOUT_TAG, true)
}

export function serializeHyperLogLogBinaryState(state: PersistedHyperLogLogState): Uint8Array {
  return state.registers.slice()
}

export function parseHyperLogLogBinaryState(
  state: Uint8Array,
  precision: number,
  bitLayoutTag: number,
  scalarKind: ScalarKind,
  provenance: EnvelopeProvenance,
): PersistedHyperLogLogState {
  if (bitLayoutTag !== HYPERLOGLOG_BIT_LAYOUT_TAG) {
    throw new ScalarSketchParseError('INVALID_STATE', 'HyperLogLog bit allocation is invalid')
  }
  const registerCount = requireHyperLogLogRegisterCount(precision)
  assertStateLength(state, registerCount)
  validateHyperLogLogState(state, precision)
  return persistedHyperLogLogState(scalarKind, provenance, precision, state.slice())
}

export function serializeHyperLogLogJsonState(
  state: PersistedHyperLogLogState,
): Pick<HyperLogLogJson, 'config' | 'state'> {
  const { precision, indexBits, rankBits } = state.identity.config
  return {
    config: { precision, indexBits, rankBits },
    state: { registers: copyNumbers(state.registers) },
  }
}

function jsonSchemasOf() {
  return {
    config: z.strictObject({ precision: z.unknown(), indexBits: z.unknown(), rankBits: z.unknown() }),
    state: z.strictObject({ registers: z.unknown() }),
    bitAllocation: z.object({ indexBits: z.literal('high'), rankBits: z.literal('remaining') }),
  }
}

let jsonSchemas: ReturnType<typeof jsonSchemasOf> | undefined

export function parseHyperLogLogJsonState(
  configValue: unknown,
  stateValue: unknown,
  scalarKind: ScalarKind,
  provenance: EnvelopeProvenance,
): PersistedHyperLogLogState {
  const schemas = (jsonSchemas ??= jsonSchemasOf())
  const config = parseRecord(schemas.config, configValue, 'HyperLogLog config')
  const state = parseRecord(schemas.state, stateValue, 'HyperLogLog state')
  const precision = parseUint32(config.precision, 'HyperLogLog precision')
  const registerCount = requireHyperLogLogRegisterCount(precision)
  parseAs(schemas.bitAllocation, config, 'INVALID_STATE', 'HyperLogLog bit allocation')
  const registers = parseUint8Array(state.registers, registerCount, 'HyperLogLog registers')
  validateHyperLogLogState(registers, precision)
  return persistedHyperLogLogState(scalarKind, provenance, precision, registers)
}

function persistedHyperLogLogState(
  scalarKind: ScalarKind,
  { hashIdentity, seedSchedule }: EnvelopeProvenance,
  precision: number,
  registers: Uint8Array,
): PersistedHyperLogLogState {
  return {
    kind: 'hyperloglog',
    identity: {
      kind: 'hyperloglog',
      scalarKind,
      hash: hashIdentity,
      seedSchedule,
      config: { precision, indexBits: 'high', rankBits: 'remaining' },
    },
    registers,
  }
}

/** Validate a persisted precision and derive the register count its state must carry. */
function requireHyperLogLogRegisterCount(precision: number): number {
  if (precision < HYPERLOGLOG_MIN_PRECISION || precision > HYPERLOGLOG_MAX_PRECISION) {
    throw new ScalarSketchParseError(
      'INVALID_STATE',
      `HyperLogLog precision must be ${HYPERLOGLOG_MIN_PRECISION} through ${HYPERLOGLOG_MAX_PRECISION}`,
    )
  }
  const registerCount = 2 ** precision
  checkedStateByteLength(registerCount, Uint8Array.BYTES_PER_ELEMENT, 'HyperLogLog state')
  return registerCount
}

/** No register may exceed the largest rank a 64-bit digest leaves after `precision` index bits. */
function validateHyperLogLogState(registers: Uint8Array, precision: number): void {
  const maximumRank = 65 - precision
  for (let index = 0; index < registers.length; index += 1) {
    if (registers[index] > maximumRank) {
      throw new ScalarSketchParseError('INVALID_STATE', 'HyperLogLog register exceeds the precision-specific rank')
    }
  }
}

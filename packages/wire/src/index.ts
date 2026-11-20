export type { WireErrorCode, WireInvalidInputErrorCode } from './errors'
export { WIRE_ERROR_CODES, WIRE_INVALID_INPUT_ERROR_CODES, WireInvalidInputError } from './errors'
export type { WireFailureCode, WireFailureReason } from './failure-reasons'
export { WIRE_FAILURE_CODES, WIRE_FAILURE_REASONS } from './failure-reasons'
export type {
  WireEnvelope,
  WireEnvelopeDecodeOptions,
  WireEnvelopeInput,
  WireEnvelopeParts,
  WireSection,
  WireTamperReason,
} from './envelope'
export {
  crc32,
  deserializeEnvelope,
  inspectEnvelope,
  serializeEnvelope,
  tamperEnvelope,
  WIRE_TAMPER_REASONS,
} from './envelope'
export type {
  ArtifactFormat,
  ArtifactFormatDefinition,
  ArtifactPayload,
  ArtifactSerializeOptions,
} from './artifact-format'
export { artifactFormat } from './artifact-format'
export type { WireSerializationCodeMap } from './serialization-errors'
export { mapWireSerializationError } from './serialization-errors'
export type { StateBridge } from './state-bridge'
export { stateBridge } from './state-bridge'
export type { WireFailureFactories } from './guards'
export {
  assertDecodeBudget,
  assertStableBuffer,
  failWire,
  rejectSection,
  requireSection,
  wireFailureFactories,
} from './guards'
export type { ElementCodec, InjectiveElementOptions } from './element-codec'
export {
  decodeElements,
  encodeElements,
  encodeInjectiveElements,
  float64Codec,
  isElementCodec,
  stringCodec,
  uint32Codec,
  uint64Codec,
} from './element-codec'
export type { IntegerWidth } from './primitives'
export {
  chooseIntegerWidth,
  decodeDeltas,
  encodeDeltas,
  integerWidthMaximum,
  readIntegerRun,
  readSemver,
  readUint32ViewOrCopy,
  readUnsigned,
  writeIntegerRun,
  writeSemver,
  writeUnsigned,
} from './primitives'
export { decodeStringTable, encodeStringTable } from './string-table'
export { KNOTKIT_PACKAGE_VERSION } from './version'

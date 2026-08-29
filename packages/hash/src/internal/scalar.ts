import { HashInvalidInputError } from '../errors'

const UINT32_MAX = 0xffff_ffff
const UINT64_MAX = (1n << 64n) - 1n

export function assertBytes(value: unknown): asserts value is Uint8Array {
  if (!(value instanceof Uint8Array)) {
    throw new HashInvalidInputError('INVALID_BYTES', 'Hash bytes must be a Uint8Array')
  }
}

export function assertString(value: unknown): asserts value is string {
  if (typeof value !== 'string') {
    throw new HashInvalidInputError('INVALID_STRING', 'Hash strings must be strings')
  }
}

export function assertUint32(value: unknown): asserts value is number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > UINT32_MAX) {
    throw new HashInvalidInputError('INVALID_UINT32', 'Hash uint32 inputs must be unsigned 32-bit integers')
  }
}

export function assertUint64(value: unknown): asserts value is bigint {
  if (typeof value !== 'bigint' || value < 0n || value > UINT64_MAX) {
    throw new HashInvalidInputError('INVALID_UINT64', 'Hash uint64 inputs must be unsigned 64-bit bigints')
  }
}

export function assertSeed32(value: unknown): asserts value is number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > UINT32_MAX) {
    throw new HashInvalidInputError('INVALID_SEED', 'MurmurHash3 seeds must be unsigned 32-bit integers')
  }
}

export function assertSeed64(value: unknown): asserts value is bigint {
  if (typeof value !== 'bigint' || value < 0n || value > UINT64_MAX) {
    throw new HashInvalidInputError('INVALID_SEED', 'xxHash seeds must be unsigned 64-bit bigints')
  }
}

export function assertChunk(value: unknown): asserts value is Uint8Array {
  if (!(value instanceof Uint8Array)) {
    throw new HashInvalidInputError('INVALID_CHUNK', 'Hash chunks must be Uint8Array instances')
  }
}

export function writeUint32LittleEndian(value: number, out: Uint8Array): void {
  out[0] = value
  out[1] = value >>> 8
  out[2] = value >>> 16
  out[3] = value >>> 24
}

export function writeUint64LittleEndian(value: bigint, out: Uint8Array): void {
  for (let index = 0; index < 8; index += 1) {
    out[index] = Number((value >> BigInt(index * 8)) & 0xffn)
  }
}

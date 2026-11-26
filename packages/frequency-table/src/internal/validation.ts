import { FrequencyTableInvalidInputError } from '../errors'

const MAX_CAPACITY = 0x7fff_ffff
const MAX_SIZE = 0xffff_ffff

export function assertCapacity(capacity: number): void {
  if (!Number.isInteger(capacity) || capacity < 0 || capacity > MAX_CAPACITY) {
    throw new FrequencyTableInvalidInputError('INVALID_CAPACITY', 'Capacity must be an integer in [0, 2^31 - 1]')
  }
}

export function assertIndex(index: number, minimum: number, limit: number): void {
  if (!Number.isInteger(index) || index < minimum || index >= limit) {
    throw new FrequencyTableInvalidInputError('INVALID_INDEX', `Expected an integer index in [${minimum}, ${limit})`)
  }
}

export function assertRange(start: number, end: number, capacity: number): void {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || end > capacity) {
    throw new FrequencyTableInvalidInputError('INVALID_RANGE', 'Expected integer bounds 0 <= start <= end <= capacity')
  }
}

export function assertUpdate(delta: number, count: () => number, size: number): void {
  if (!Number.isSafeInteger(delta)) {
    throw new FrequencyTableInvalidInputError('INVALID_DELTA', 'Delta must be a safe integer')
  }

  if (delta < 0 && -delta > count()) {
    throw new FrequencyTableInvalidInputError('COUNT_UNDERFLOW', 'Update would make the key frequency negative')
  }

  if (delta > MAX_SIZE - size) {
    throw new FrequencyTableInvalidInputError('COUNT_OVERFLOW', 'Update would exceed the maximum total of 2^32 - 1')
  }
}

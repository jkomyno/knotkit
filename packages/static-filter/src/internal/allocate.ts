import { StaticFilterInvalidInputError } from '../errors'

/** Allocate filter storage, translating runtime allocation limits to the package error. */
export function allocate<T extends Uint8Array | Uint16Array | Uint32Array>(
  array: new (length: number) => T,
  length: number,
): T {
  try {
    return new array(length)
  } catch {
    throw new StaticFilterInvalidInputError('MAX_CAPACITY_EXCEEDED', `The runtime refused an array of ${length} slots`)
  }
}

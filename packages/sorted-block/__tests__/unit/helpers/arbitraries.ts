import fc from 'fast-check'
import type { SortedBlockEntry } from '../../../src'
import { normalize } from './harness'

/** Bytes from a four-letter alphabet, including both extremes, so generated keys share long prefixes. */
export const keyBytes: fc.Arbitrary<Uint8Array> = fc
  .array(fc.constantFrom(0x00, 0x01, 0x7f, 0xff), { maxLength: 8 })
  .map((bytes) => Uint8Array.from(bytes))

export const valueBytes: fc.Arbitrary<Uint8Array> = fc.uint8Array({ maxLength: 6 })

/** Distinct entries in ascending key order, as a factory requires. */
export const sortedEntries: fc.Arbitrary<SortedBlockEntry[]> = fc
  .array(fc.tuple(keyBytes, valueBytes), { maxLength: 80 })
  .map((pairs) => normalize(pairs))

export const restartInterval: fc.Arbitrary<number> = fc.constantFrom(1, 2, 4, 16, 64)

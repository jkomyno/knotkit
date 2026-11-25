import { compareBytes, encodeFloat64Key, decodeFloat64Key } from 'knotkit/key-encoding'

/** Sorting encoded keys with `compareBytes` sorts the numbers they encode, negatives and extremes included. */
export default function example(): number[] {
  return [3.5, -1e300, -2, 0, 1e-300, -0.25]
    .map(encodeFloat64Key)
    .toSorted(compareBytes)
    .map((key) => decodeFloat64Key(key))
}

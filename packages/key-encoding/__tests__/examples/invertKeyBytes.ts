import { compareBytes, encodeUint32Key, invertKeyBytes } from 'knotkit/key-encoding'

/** Complementing fixed-width keys reverses their order. */
export default function example(): number[] {
  return [1, 3, 2]
    .map((value) => ({ value, key: invertKeyBytes(encodeUint32Key(value)) }))
    .toSorted((left, right) => compareBytes(left.key, right.key))
    .map(({ value }) => value)
}

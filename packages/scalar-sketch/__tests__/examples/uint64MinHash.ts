import { uint64MinHash } from 'knotkit/scalar-sketch'

/** Disjoint 64-bit id sets share no minimum, so the estimate is 0. */
export default function example(): number {
  const first = uint64MinHash({ signatureSize: 32, seed: 7n })
  const second = uint64MinHash({ signatureSize: 32, seed: 7n })

  first.update(1n << 60n)
  second.update(2n << 60n)
  return first.similarity(second)
}

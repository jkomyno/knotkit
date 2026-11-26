import { bytesMinHash } from 'knotkit/scalar-sketch'

/** Identical byte sets give identical signatures, whatever order they arrive in. */
export default function example(): number {
  const left = bytesMinHash({ signatureSize: 64, seed: 7n })
  const right = bytesMinHash({ signatureSize: 64, seed: 7n })

  left.update(new Uint8Array([1]))
  left.update(new Uint8Array([2]))
  right.update(new Uint8Array([2]))
  right.update(new Uint8Array([1]))
  return left.similarity(right)
}

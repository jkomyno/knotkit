import { stringMinHash } from 'knotkit/scalar-sketch'

/** Estimate the Jaccard similarity of two word sets from fixed-size signatures; the exact value is 3 / 5. */
export default function example(): number {
  const left = stringMinHash({ signatureSize: 256, seed: 7n })
  const right = stringMinHash({ signatureSize: 256, seed: 7n })

  for (const word of ['the', 'quick', 'brown', 'fox']) {
    left.update(word)
  }

  for (const word of ['the', 'quick', 'brown', 'dog']) {
    right.update(word)
  }

  return left.similarity(right)
}

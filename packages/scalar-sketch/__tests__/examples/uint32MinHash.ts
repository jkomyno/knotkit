import { uint32MinHash } from 'knotkit/scalar-sketch'

/** Estimate how much two documents' shingle sets overlap; the exact Jaccard similarity is 50 / 150. */
export default function example(): number {
  const first = uint32MinHash({ signatureSize: 128, seed: 7n })
  const second = uint32MinHash({ signatureSize: 128, seed: 7n })

  for (let shingle = 0; shingle < 100; shingle += 1) {
    first.update(shingle)
    second.update(shingle + 50)
  }

  return first.similarity(second)
}

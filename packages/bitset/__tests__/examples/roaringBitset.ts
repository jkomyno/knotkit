import { roaringBitset } from 'knotkit/bitset'

/** Sparse ids with order statistics a `Set` cannot answer: k-th smallest, rank, and successor. */
export default function example(): { size: number; smallest: number; rankOf3: number; ceilingOf3: number | undefined } {
  const ids = roaringBitset({ items: [9, 2, 5, 2] })

  return { size: ids.size, smallest: ids.at(0), rankOf3: ids.rank(3), ceilingOf3: ids.ceiling(3) }
}

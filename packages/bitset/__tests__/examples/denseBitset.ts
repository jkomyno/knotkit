import { denseBitset } from 'knotkit/bitset'

/** In-place set algebra over dense ids: each verb returns how many memberships changed. */
export default function example(): { added: number; overlap: number; today: number[] } {
  const today = denseBitset({ items: [1, 2, 3] })
  const yesterday = denseBitset({ items: [3, 4] })
  const overlap = today.intersectionSize(yesterday)
  const added = today.addAll(yesterday)

  return { added, overlap, today: [...today] }
}

import { roaringBitset } from 'knotkit/bitset'
import { serializeBitset } from 'knotkit/bitset/wire'
import { splitmix32 } from 'knotkit/prng'
import { shuffled } from 'knotkit/sampling'

// 20,000 rows over 10,000 distinct ids, arriving in shuffled order.
const rows = Array.from({ length: 20_000 }, (_, index) => ({ id: index % 10_000, name: `row-${index}` }))
const arrivals = shuffled(splitmix32(2026), rows)

const seen = roaringBitset()
const unique = arrivals.filter((row) => {
  if (seen.has(row.id)) {
    return false
  }

  seen.add(row.id)
  return true
})

unique.length // 10000
seen.size // 10000
serializeBitset(seen).byteLength // 8272, one bit per possible id from 0 to 65,535 rather than one object per row

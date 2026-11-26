import { roaringBitset } from 'knotkit/bitset'

const rows = [
  { id: 7, name: 'ada' },
  { id: 4, name: 'grace' },
  { id: 7, name: 'ada' },
]

const seen = roaringBitset()
const unique = rows.filter((row) => {
  if (seen.has(row.id)) {
    return false
  }

  seen.add(row.id)
  return true
})

unique.map((row) => row.name) // ['ada', 'grace']
seen.size // 2

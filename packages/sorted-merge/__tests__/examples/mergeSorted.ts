import { mergeSorted } from 'knotkit/sorted-merge'

interface Entry {
  key: number
  value: string
}

export default function example(): string[] {
  const recent = [{ key: 2, value: 'new' }]
  const older = [
    { key: 1, value: 'first' },
    { key: 2, value: 'old' },
  ]

  return Array.from(
    mergeSorted<Entry>((a, b) => a.key - b.key, [recent, older]),
    (row) => row.value,
  )
}

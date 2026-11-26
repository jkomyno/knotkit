import { fenwickFrequencyTable } from 'knotkit/frequency-table'

export default function example(): unknown[] {
  const counts = fenwickFrequencyTable(8)

  counts.add(2, 3)
  counts.add(6, 2)
  return [counts.prefixSum(6), counts.at(2), counts.at(3), counts.at(-1)]
}

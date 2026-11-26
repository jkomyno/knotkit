import { flatFrequencyTable, FrequencyTableInvalidInputError } from 'knotkit/frequency-table'

export default function example(): unknown[] {
  const counts = flatFrequencyTable(8)

  counts.add(3)

  try {
    counts.add(3, -2)
  } catch (error) {
    if (error instanceof FrequencyTableInvalidInputError) {
      return [error.code, counts.count(3)]
    }

    throw error
  }

  return []
}

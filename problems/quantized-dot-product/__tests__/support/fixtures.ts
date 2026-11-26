import { splitmix32 } from 'knotkit/prng'
import rows from '../../fixtures/rows.json'

interface Fixture {
  readonly name: string
  readonly length: number
  readonly load: () => { readonly weights: Float32Array; readonly input: Float32Array }
}

export function loadFixtures(): readonly Fixture[] {
  return rows.map(({ name, length, seed }) => ({
    name,
    length,
    load() {
      const random = splitmix32(seed)
      const weights = Float32Array.from({ length }, () => 3 * random() - 1.5)
      const input = Float32Array.from({ length }, () => 2 * random() - 1)

      return { weights, input }
    },
  }))
}

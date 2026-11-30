import { expect } from 'bun:test'
import type { Order } from 'knotkit/heap'
import type { OrderedMap } from '../../../src'

/** Compare every read of `map` with a sorted copy of `model`, probing each bound in `probes` and every pair of them. */
export function expectMatchesReference<K, V>(
  map: OrderedMap<K, V>,
  model: ReadonlyMap<K, V>,
  order: Order<K>,
  probes: readonly K[],
): void {
  const sorted = [...model].toSorted(([a], [b]) => order(a, b))

  expect(map.size).toBe(sorted.length)
  expect([...map]).toEqual(sorted)
  expect([...map.entries()]).toEqual(sorted)
  expect([...map.entriesReverse()]).toEqual(sorted.toReversed())

  for (const [i, entry] of sorted.entries()) {
    expect(map.at(i)).toEqual(entry)
    expect(map.at(i - sorted.length)).toEqual(entry)
  }

  for (const probe of probes) {
    expect(map.get(probe)).toBe(model.get(probe))
    expect(map.has(probe)).toBe(model.has(probe))
    expect(map.rank(probe)).toBe(sorted.filter(([k]) => order(k, probe) <= 0).length)
    expect(map.ceiling(probe)).toEqual(sorted.find(([k]) => order(k, probe) >= 0))
    expect(map.floor(probe)).toEqual(sorted.findLast(([k]) => order(k, probe) <= 0))
    const from = sorted.filter(([k]) => order(k, probe) >= 0)

    expect([...map.entries(probe)]).toEqual(from)
    expect([...map.entriesReverse(probe)]).toEqual(from.toReversed())

    for (const end of probes) {
      const within = from.filter(([k]) => order(k, end) < 0)

      expect([...map.entries(probe, end)]).toEqual(within)
      expect([...map.entriesReverse(probe, end)]).toEqual(within.toReversed())
    }
  }
}

import assert from 'node:assert/strict'
import { numberOrder } from 'knotkit/heap'
import { __INTERVAL_INDEX_LAYOUTS } from 'knotkit/interval-index'

// Mirrors IntervalIndex.tla's Adds, Points, Ranges and Ids.
const adds = [
  [1, 2],
  [2, 3],
  [0, 4],
  [3, 3],
]
const points = [-1, 0, 1, 2, 3, 4, 5]
const ranges = [
  [-1, 0],
  [1, 1],
  [2, 2],
  [3, 3],
  [3, 5],
  [4, 6],
  [5, 6],
  [0, 5],
]
const ids = [0, 1, 2, 3, 4]

const row = (entry) => {
  assert.ok(Object.isFrozen(entry), 'Entries are frozen')
  return [entry.id, entry.start, entry.end, entry.value]
}

export const intervalIndex = []

for (const [kind, factory] of Object.entries(__INTERVAL_INDEX_LAYOUTS)) {
  intervalIndex.push({
    pkg: 'interval-index',
    kinds: [kind],
    factory: factory.name,
    model: 'IntervalIndex',
    actions: [...adds.map(([start, end]) => `add(${start},${end})`), 'delete(0)', 'delete(last id)', 'clear()'],
    depth: 5,
    replay(history) {
      const index = factory(numberOrder)

      let last = -1
      let returned = -2

      for (const op of history) {
        if (op <= 4) {
          const id = index.add(...adds[op - 1], op)

          assert.ok(id > last, `add returned ${id} after ${last}`)
          last = id
          returned = id
        } else if (op === 5) {
          returned = Number(index.delete(0))
        } else if (op === 6) {
          returned = Number(index.delete(last))
        } else {
          index.clear()
          returned = -1
        }
      }

      assert.equal(index.kind, kind)
      assert.throws(() => index.overlapping(3, 1), { code: 'INVALID_INTERVAL' })
      const all = [...index.entries()].map(row)

      assert.deepEqual([...index].map(row), all)
      return [
        index.size,
        returned,
        ids.map((id) => {
          const entry = index.get(id)

          return [index.has(id), entry === undefined ? [] : [row(entry)]]
        }),
        all,
        points.map((point) => [...index.atPoint(point)].map(row)),
        ranges.map(([start, end]) => [...index.overlapping(start, end)].map(row)),
      ]
    },
  })
}

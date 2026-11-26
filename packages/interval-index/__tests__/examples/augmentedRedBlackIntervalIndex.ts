import { augmentedRedBlackIntervalIndex } from 'knotkit/interval-index'

/** L0 tables arrive on flush and leave on compaction; a point read asks which tables may hold a key. */
export default function example(): unknown[] {
  const tables = augmentedRedBlackIntervalIndex<number, string>((a, b) => a - b)

  tables.add(10, 40, 'sst-1')
  const second = tables.add(30, 70, 'sst-2')

  tables.add(60, 90, 'sst-3')
  const before = [...tables.atPoint(35)].map((entry) => entry.value)

  tables.delete(second)
  const after = [...tables.overlapping(35, 60)].map((entry) => entry.value)

  return [before, after, tables.size]
}

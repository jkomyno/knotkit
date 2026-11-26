import assert from 'node:assert/strict'
import { COMPACTION_KINDS, COMPACTION_PRESETS, compactionStore } from '../problems/lsm-compaction/src/index.ts'

const actions = ['set(1, 1)', 'set(2, 2) and flush', 'delete(1) and flush', 'flush', 'compact']

function seedOlderRun(store, policy) {
  for (const [key, value] of [
    [1, 7],
    [3, 9],
    [2, 8],
    [4, 10],
  ]) {
    store.set(key, value)
    store.flush()

    for (let bytes = store.compact(); bytes > 0; bytes = store.compact()) {
      // Drain eligible work so the seed lands below the first destination level.
    }
  }

  assert.deepEqual(store.snapshot().levelRunSizes, policy === 'overlap-leveled' ? [[], [1, 1], [1, 1]] : [[], [], [4]])
}

export const lsmCompaction = COMPACTION_KINDS.flatMap((policy) =>
  [false, true].map((populated) => ({
    pkg: 'lsm-compaction',
    kinds: [],
    scenario: policy + (populated ? '/older-run' : '/empty'),
    model: 'LsmCompaction',
    constants: `Populated = ${populated ? 'TRUE' : 'FALSE'} Leveled = ${policy === 'leveled' ? 'TRUE' : 'FALSE'} Partitioned = ${policy === 'overlap-leveled' ? 'TRUE' : 'FALSE'}`,
    actions,
    depth: 5,
    replay(history) {
      const store = compactionStore(COMPACTION_PRESETS[policy], { fanout: 2, flushEntries: 1 })

      if (populated) {
        seedOlderRun(store, policy)
      }

      for (const op of history) {
        switch (op) {
          case 1:
            store.set(1, 1)
            break
          case 2:
            store.set(2, 2)
            store.flush()
            break
          case 3:
            store.delete(1)
            store.flush()
            break
          case 4:
            store.flush()
            break
          case 5:
            store.compact()
            break
        }
      }

      const snapshot = store.snapshot()

      return [
        [1, 2, 3, 4].map((key) => store.get(key).value ?? 0),
        store.scan(1, 5).entries,
        store.scan(2, 4).entries,
        store.scan(2, 2).entries,
        snapshot.levelRunSizes,
        snapshot.levelKeyRanges,
      ]
    },
  })),
)

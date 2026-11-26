import assert from 'node:assert/strict'
import { __SORTED_BLOCK_LAYOUTS, SortedBlockInvalidInputError } from 'knotkit/sorted-block'

// Mirrors SortedBlock.tla: action i hands Vocabulary[i] to the builder with the one-byte value i.
const vocabulary = [[1, 2], [], [1], [1, 2, 0], [1, 1], [2]]
const probes = [...vocabulary, [0], [1, 0], [1, 1, 255], [1, 3], [2, 0], [255]].map((key) => Uint8Array.from(key))

// An order written here rather than imported from knotkit/key-encoding, so the builder's input does not depend on
// the comparison the block itself uses.
function lexicographic(left, right) {
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    if (left[i] !== right[i]) {
      return left[i] - right[i]
    }
  }

  return left.length - right.length
}

const bytes = (array) => [...array]
const pair = (entry) => {
  assert.ok(entry, 'Expected an entry')
  return [bytes(entry[0]), bytes(entry[1])]
}
const entry = (op) => [Uint8Array.from(vocabulary[op - 1]), Uint8Array.of(op)]
const option = (value, map) => (value === undefined ? [] : [map(value)])

function attempt(build) {
  try {
    build()
    return 'OK'
  } catch (error) {
    assert.ok(error instanceof SortedBlockInvalidInputError, `Unexpected ${error}`)
    return error.code
  }
}

export const sortedBlock = []

for (const restartInterval of [1, 2, 3]) {
  for (const [kind, factory] of Object.entries(__SORTED_BLOCK_LAYOUTS)) {
    sortedBlock.push({
      pkg: 'sorted-block',
      kinds: [kind],
      factory: factory.name,
      scenario: `restart-interval-${restartInterval}`,
      model: 'SortedBlock',
      actions: vocabulary.map((key) => `key([${key}])`),
      depth: 4,
      replay(history) {
        const raw = attempt(() => factory(history.map(entry), { restartInterval }))
        const distinct = [...new Set(history)].map(entry).toSorted(([a], [b]) => lexicographic(a, b))
        const block = factory(distinct, { restartInterval })
        const all = [...block.entries()].map(pair)

        assert.deepEqual([...block].map(pair), all)
        assert.equal(block.kind, kind)

        const reads = probes.map((key) => [
          option(block.get(key), bytes),
          block.has(key),
          option(block.ceiling(key), pair),
          [...block.entries(key)].map(pair),
        ])
        const ranges = probes.map((start) =>
          probes.map((end) => {
            if (lexicographic(end, start) < 0) {
              assert.throws(() => block.entries(start, end), { code: 'INVALID_RANGE' })
              return [false, []]
            }

            return [true, [...block.entries(start, end)].map(pair)]
          }),
        )

        return [raw, block.size, option(block.firstKey, bytes), option(block.lastKey, bytes), all, reads, ranges]
      },
    })
  }
}

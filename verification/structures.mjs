import assert from 'node:assert/strict'
import { __BITSET_LAYOUTS } from 'knotkit/bitset'
import { contentAddressedStore } from 'knotkit/cas'
import { __DEQUE_LAYOUTS } from 'knotkit/deque'
import { __GROWABLE_DISJOINT_SET_LAYOUTS, indexedDisjointSet } from 'knotkit/disjoint-set'
import { __FREQUENCY_TABLE_LAYOUTS, FrequencyTableInvalidInputError } from 'knotkit/frequency-table'
import { __GRAPH_LAYOUTS, gridAdjacency } from 'knotkit/graph'
import {
  __BINARY_HEAP_LAYOUTS,
  __K_HEAP_LAYOUTS,
  __BINARY_PRIORITY_QUEUE_LAYOUTS,
  __DENSE_INTEGER_PRIORITY_QUEUE_LAYOUTS,
  __K_PRIORITY_QUEUE_LAYOUTS,
  numberOrder,
} from 'knotkit/heap'
import { invertedIndex } from 'knotkit/inverted-index'
import { bTreeOrderedMap, indexedSkipListOrderedMap } from 'knotkit/ordered-map'
import { prefixIndex } from 'knotkit/prefix-index'
import { reservoirSampler } from 'knotkit/sampling'
import { __SNAPSHOT_SET_LAYOUTS } from 'knotkit/snapshot-set'
import { termIndex } from 'knotkit/term-index'
import { __SEGMENTED_TRIE_LAYOUTS } from 'knotkit/trie'
import { inMemoryBackend } from '../packages/cas/__tests__/unit/helpers/in-memory-backend.ts'
import { bTreeLayout } from '../packages/ordered-map/src/b-tree-ordered-map.ts'
import { scanBm25 } from '../packages/term-index/__tests__/helpers/document-scan.ts'

export const structures = []

function register(pkg, layouts, spec, replay) {
  for (const [kind, factory] of Object.entries(layouts)) {
    structures.push({
      pkg,
      kinds: [kind],
      factory: factory.name,
      ...spec,
      replay: (history) => replay(factory, history, kind),
    })
  }
}

const option = (entry) => (entry === undefined ? [] : [entry])

// Mirrors OrderedMap.tla: action k <= keys sets k to k, action keys + 1 sets 2 to 9, action keys + 1 + k deletes k.
/**
 * Assert a B-tree's shape: occupancy within the capacity bounds, one leaf depth, separators equal to the first key under
 * the child they lead to, exact per-child counts, and a leaf chain linked in both directions. A replay assertion is a
 * violation, so a rebalance that keeps answers right but breaks the shape still fails.
 */
function assertBTree(root, leafCapacity, branchCapacity) {
  const leaves = []
  const visit = (node, isRoot) => {
    if (node.children === undefined) {
      assert.ok(node.keys.length <= leafCapacity && (isRoot || node.keys.length >= Math.ceil(leafCapacity / 2)))
      leaves.push(node)
      return { height: 0, count: node.keys.length, first: node.keys[0] }
    }

    assert.ok(node.children.length <= branchCapacity)
    assert.ok(node.children.length >= (isRoot ? 2 : Math.ceil(branchCapacity / 2)))
    assert.equal(node.keys.length, node.children.length - 1)
    const parts = node.children.map((child) => visit(child, false))

    for (const [i, part] of parts.entries()) {
      assert.equal(part.height, parts[0].height)
      assert.equal(node.sizes[i], part.count)

      if (i > 0) {
        assert.equal(node.keys[i - 1], part.first)
      }
    }

    return {
      height: parts[0].height + 1,
      count: parts.reduce((sum, part) => sum + part.count, 0),
      first: parts[0].first,
    }
  }

  visit(root, true)

  for (const [i, leaf] of leaves.entries()) {
    assert.equal(leaf.prev, leaves[i - 1])
    assert.equal(leaf.next, leaves[i + 1])
  }
}

function orderedMapPlan(kind, factory, keys, depth, scenario, create, check = () => {}) {
  const probes = Array.from({ length: keys + 2 }, (_, i) => i)

  return {
    pkg: 'ordered-map',
    kinds: [kind],
    factory,
    scenario,
    model: 'OrderedMap',
    constants: `Keys = ${keys}`,
    actions: [
      ...probes.slice(1, -1).map((k) => `set(${k},${k})`),
      'set(2,9)',
      ...probes.slice(1, -1).map((k) => `delete(${k})`),
    ],
    depth,
    replay(history) {
      const map = create()

      assert.equal(map.kind, kind)

      for (const op of history) {
        if (op <= keys) {
          map.set(op, op)
        } else if (op === keys + 1) {
          map.set(2, 9)
        } else {
          map.delete(op - keys - 1)
        }

        check()
      }

      const all = [...map.entries()]

      return [
        map.size,
        probes.slice(1, -1).map((k) => map.get(k) ?? 0),
        all,
        [...map],
        [...map.entriesReverse()],
        Array.from({ length: map.size }, (_, i) => map.at(i)),
        Array.from({ length: map.size }, (_, i) => map.at(i - map.size)),
        probes.map((p) => [
          map.rank(p),
          option(map.ceiling(p)),
          option(map.floor(p)),
          [...map.entries(p)],
          [...map.entriesReverse(p)],
        ]),
        probes.map((p) => probes.map((q) => [[...map.entries(p, q)], [...map.entriesReverse(p, q)]])),
      ]
    },
  }
}

for (const [scenario, draws] of [
  ['growing-towers', [0.75, 0.375, 0]],
  ['shrinking-towers', [0, 0.375, 0.75]],
  ['equal-towers', [0.375, 0.375, 0.75]],
]) {
  structures.push(
    orderedMapPlan('indexed-skip-list', indexedSkipListOrderedMap.name, 3, 4, scenario, () => {
      let draw = 0
      return indexedSkipListOrderedMap(numberOrder, () => draws[draw++ % draws.length])
    }),
  )
}

// The public factory's 64-entry nodes never split on a handful of keys, so the replay also drives the same B-tree code
// at the smallest legal capacities: one-entry leaves split on the second key, and three-child branches split on the
// fourth, so four keys through depth five reach leaf and branch splits, borrows, merges, and root growth and collapse.
structures.push(
  orderedMapPlan('b-tree', bTreeOrderedMap.name, 3, 4, 'default-capacity', () => bTreeOrderedMap(numberOrder)),
)

for (const [keys, depth, leafCapacity, branchCapacity] of [
  [3, 4, 2, 3],
  [4, 5, 1, 3],
]) {
  let layout
  structures.push(
    orderedMapPlan(
      'b-tree',
      bTreeOrderedMap.name,
      keys,
      depth,
      `leaf-${leafCapacity}-branch-${branchCapacity}`,
      () => {
        layout = bTreeLayout(numberOrder, leafCapacity, branchCapacity)
        return layout.map
      },
      () => assertBTree(layout.root(), leafCapacity, branchCapacity),
    ),
  )
}

register(
  'frequency-table',
  __FREQUENCY_TABLE_LAYOUTS,
  {
    model: 'FrequencyTable',
    actions: ['add(0)', 'add(3)', 'add(4)', 'add(0,-1)', 'add(3,-1)', 'add(4,-1)', 'clear()'],
    depth: 4,
  },
  (factory, history) => {
    const table = factory(5)
    const keys = [0, 3, 4]

    let rejected = false

    for (const op of history) {
      rejected = false

      if (op === 7) {
        table.clear()
      } else {
        try {
          table.add(keys[(op - 1) % 3], op <= 3 ? 1 : -1)
        } catch (error) {
          assert.ok(error instanceof FrequencyTableInvalidInputError && error.code === 'COUNT_UNDERFLOW')
          rejected = true
        }
      }
    }

    return [
      rejected,
      table.size,
      Array.from({ length: table.capacity }, (_, key) => table.count(key)),
      Array.from({ length: 6 }, (_, end) => table.prefixSum(end)),
      table.rangeSum(3, 5),
      Array.from({ length: table.size }, (_, i) => table.at(i)),
    ]
  },
)

function membership(keys, depth, insertOnly = false) {
  const insert = keys.map((key) => `add(${key})`)
  const actions = insertOnly ? insert : [...insert, ...keys.map((key) => `delete(${key})`)]

  return { model: 'Membership', actions, depth, constants: `Width = ${keys.length}` }
}

const ids = [31, 32, 65536]
register('bitset', __BITSET_LAYOUTS, membership(ids, 4), (factory, history) => {
  const set = factory()

  for (const op of history) {
    if (op <= 3) {
      set.add(ids[op - 1])
    } else {
      set.delete(ids[op - 4])
    }
  }

  const bits = ids.map((id) => Number(set.has(id)))
  const members = ids.filter((_, i) => bits[i])

  assert.deepEqual([...set.values()], members)

  for (const id of ids) {
    assert.equal(set.rank(id), members.filter((member) => member <= id).length)
  }

  return [set.size, bits]
})

structures.push({
  pkg: 'inverted-index',
  kinds: [],
  factory: 'invertedIndex',
  model: 'InvertedIndex',
  actions: ['record([])', 'record([0,0])', 'record([1])', 'record([1,0,1])'],
  depth: 4,
  replay(history) {
    const rows = [[], [0, 0], [1], [1, 0, 1]]
    const index = invertedIndex(history, (op) => rows[op - 1])
    const union = []

    index.forEachAny([1, 0, 1], (id) => union.push(id))
    return [index.recordCount, [...index.postings(0)], [...index.postings(1)], union]
  },
})

structures.push({
  pkg: 'prefix-index',
  kinds: [],
  factory: 'prefixIndex',
  model: 'PrefixIndex',
  actions: ['key("")', 'key("a")', 'key("aa")', 'key("ab")', 'key("b")', 'key("ba")'],
  depth: 4,
  replay(history) {
    const vocabulary = ['', 'a', 'aa', 'ab', 'b', 'ba']
    const index = prefixIndex(history.map((op) => vocabulary[op - 1]))
    const prefixes = ['', 'a', 'aa', 'ac', 'b', 'z']
    const limits = [0, 1, 2, 6]

    return [
      index.size,
      [...index.keys()],
      prefixes.map((prefix) => limits.map((limit) => [...index.keysWithPrefix(prefix, limit)])),
    ]
  },
})

structures.push({
  pkg: 'term-index',
  kinds: [],
  factory: 'termIndex',
  model: 'TermIndex',
  actions: ['document([])', 'document([a,a])', 'document([b])', 'document([b,a,b])', 'document([a,b,b,b,b,b])'],
  depth: 4,
  replay(history) {
    const rows = [[], ['a', 'a'], ['b'], ['b', 'a', 'b'], ['a', 'b', 'b', 'b', 'b', 'b']]
    const documents = history.map((op) => rows[op - 1])
    const index = termIndex(documents, (tokens) => tokens)
    const documentIds = documents.map((_, id) => id)
    const terms = ['a', 'b', 'missing']
    const eligibleIds = new Set(documentIds.filter((id) => id % 2 === 1))
    const tokenCount = documents.reduce((sum, tokens) => sum + tokens.length, 0)

    assert.equal(index.averageDocumentLength, documentIds.length === 0 ? 0 : tokenCount / documentIds.length)
    assert.deepEqual(index.search(['a', 'b'], { limit: 0 }), [])

    for (const [query, limit, eligibility] of [
      [['a'], 2, undefined],
      [['b'], 1, eligibleIds],
      [['b', 'a', 'b', 'missing'], 3, undefined],
      [['a', 'b'], 2, eligibleIds],
    ]) {
      const actual = index.search(query, { limit, eligibleIds: eligibility })
      const expected = scanBm25(documents, query, limit, eligibility)

      assert.deepEqual(
        actual.map(({ id }) => id),
        expected.map(({ id }) => id),
      )

      for (const [i, { score }] of actual.entries()) {
        assert.ok(Math.abs(score - expected[i].score) < 1e-12)
      }
    }

    return [
      index.size,
      index.documentCount,
      index.tokenCount,
      [...index.keys()],
      documentIds.map(index.documentLength),
      terms.map(index.documentFrequency),
      terms.map((term) => [...index.postings(term)].map(({ id, count }) => [id, count])),
      index.search(['a'], { limit: 2 }).map(({ id }) => id),
      index.search(['b'], { limit: 1, eligibleIds }).map(({ id }) => id),
    ]
  },
})

const keys = [['a', 'b'], ['a', 'c'], ['a']]
register('trie', __SEGMENTED_TRIE_LAYOUTS, membership(keys, 4), (factory, history) => {
  const trie = factory()

  for (const op of history) {
    if (op <= 3) {
      trie.set(keys[op - 1], op)
    } else {
      trie.delete(keys[op - 4])
    }
  }

  const bits = keys.map((key) => Number(trie.has(key)))

  for (const [i, key] of keys.entries()) {
    assert.equal(trie.get(key), bits[i] ? i + 1 : undefined)
    const prefix = bits[i] ? i : 2

    assert.deepEqual(
      trie.longestPrefix([...key, 'x']),
      bits[prefix] ? { segments: keys[prefix], value: prefix + 1 } : undefined,
    )
  }

  return [trie.size, bits]
})

register(
  'deque',
  __DEQUE_LAYOUTS,
  { model: 'Deque', actions: ['pushFront(1)', 'pushBack(2)', 'popFront', 'popBack'], depth: 5 },
  (factory, history) => {
    const deque = factory({ capacity: 2 })

    for (const op of history) {
      const before = [...deque.values()]

      if (op === 1) {
        assert.equal(deque.pushFront(1), before.length === 2 ? before.at(-1) : undefined)
      }

      if (op === 2) {
        assert.equal(deque.pushBack(2), before.length === 2 ? before[0] : undefined)
      }

      if (op === 3 && deque.size) {
        assert.equal(deque.popFront(), before[0])
      }

      if (op === 4 && deque.size) {
        assert.equal(deque.popBack(), before.at(-1))
      }
    }

    const values = [...deque.values()]

    assert.equal(deque.size, values.length)
    return values
  },
)

register(
  'snapshot-set',
  __SNAPSHOT_SET_LAYOUTS,
  { model: 'Snapshots', actions: ['add(x)', 'delete(x)', 'createSnapshot'], depth: 7 },
  (factory, history) => {
    const set = factory()
    const snapshots = []

    for (const op of history) {
      if (op === 1) {
        set.add('x')
      }

      if (op === 2) {
        set.delete('x')
      }

      if (op === 3) {
        snapshots.push(set.createSnapshot())
      }
    }

    const present = Number(set.has('x'))
    const past = snapshots.map((id) => Number(set.hasAt(id, 'x')))

    assert.equal(set.size, present)
    assert.equal(new Set(snapshots).size, snapshots.length)
    assert.deepEqual(
      snapshots.map((id) => [...set.valuesAt(id)]),
      past.map((bit) => (bit ? ['x'] : [])),
    )
    return [present, past]
  },
)

const pairs = [
  [0, 1],
  [1, 2],
  [0, 2],
]
register(
  'disjoint-set',
  { ...__GROWABLE_DISJOINT_SET_LAYOUTS, indexed: indexedDisjointSet },
  { model: 'Partition', actions: pairs.map((pair) => `unite(${pair})`), depth: 4 },
  (factory, history, kind) => {
    const set = factory(kind === 'indexed' ? 3 : [0, 1, 2])

    for (const op of history) {
      set.unite(...pairs[op - 1])
    }

    return [set.setCount, pairs.map((pair) => Number(set.areConnected(...pair)))]
  },
)

for (const directed of [false, true]) {
  register(
    'graph',
    __GRAPH_LAYOUTS,
    { ...membership(pairs, 3, true), scenario: directed ? 'directed' : 'undirected' },
    (factory, history) => {
      const edges = history.map((op) => pairs[op - 1])
      const graph = factory({ vertexCount: 3, directed, weighted: false, edges })
      const bits = pairs.map((pair) => Number(graph.hasEdge(...pair)))

      for (let from = 0; from < 3; from++) {
        const targets = pairs
          .filter((_, i) => bits[i])
          .flatMap(([a, b]) => {
            if (a === from) {
              return [b]
            }

            if (!directed && b === from) {
              return [a]
            }

            return []
          })

        assert.deepEqual([...graph.neighbors(from)].toSorted(), targets.toSorted())

        for (let to = 0; to < 3; to++) {
          assert.equal(graph.hasEdge(from, to), targets.includes(to))
        }
      }

      return [graph.edgeCount, bits]
    },
  )
}

for (const directed of [false, true]) {
  register(
    'graph',
    { 'adjacency-list': __GRAPH_LAYOUTS['adjacency-list'] },
    { ...membership(pairs, 4), scenario: directed ? 'mutate-directed' : 'mutate-undirected' },
    (factory, history) => {
      const graph = factory({ vertexCount: 3, directed, weighted: false })

      for (const op of history) {
        if (op <= 3) {
          graph.addEdge(...pairs[op - 1])
        } else {
          graph.deleteEdge(...pairs[op - 4])
        }
      }

      const bits = pairs.map((pair) => Number(graph.hasEdge(...pair)))

      for (let vertex = 0; vertex < 3; vertex++) {
        const predecessors = []

        graph.forEachPredecessor(vertex, (from) => predecessors.push(from))
        assert.deepEqual(
          predecessors.toSorted(),
          [0, 1, 2].filter((from) => graph.hasEdge(from, vertex)),
        )
        assert.equal(graph.inDegree(vertex), predecessors.length)
      }

      return [graph.edgeCount, bits]
    },
  )
}

register('graph', { gridAdjacency }, membership([0, 1, 2, 3], 4, true), (factory, history) => {
  const bits = [0, 1, 2, 3].map((i) => Number(history.includes(i + 1)))

  for (const connectivity of [4, 8]) {
    const grid = factory({ rows: 2, columns: 2, connectivity, open: (i) => Boolean(bits[i]) })

    for (let i = 0; i < 4; i++) {
      const seen = []

      grid.forEachNeighbor(i, (j) => seen.push(j))
      assert.deepEqual(
        seen,
        [0, 1, 2, 3].filter(
          (j) =>
            bits[i] &&
            bits[j] &&
            i !== j &&
            (connectivity === 8 || Math.floor(i / 2) === Math.floor(j / 2) || i % 2 === j % 2),
        ),
      )
    }
  }

  return [bits.reduce((sum, n) => sum + n, 0), bits]
})

for (const [layouts, arity] of [
  [__BINARY_HEAP_LAYOUTS, []],
  [__K_HEAP_LAYOUTS, [3]],
]) {
  for (const [kind, factory] of Object.entries(layouts)) {
    const min = kind.endsWith('-min')

    register(
      'heap',
      { [kind]: factory },
      {
        model: 'Heap',
        constants: `Smallest = ${min ? 'TRUE' : 'FALSE'}`,
        actions: ['push(1)', 'push(2)', 'push(3)', 'pop', 'replaceRoot(2)'],
        depth: 5,
      },
      (make, history) => {
        const heap = make(...arity, numberOrder)

        let removed = 0

        for (const op of history) {
          removed = 0

          if (op < 4) {
            heap.push(op)
          } else if (op === 4) {
            if (heap.size) {
              removed = heap.pop()
            }
          } else if (heap.size) {
            removed = heap.replaceRoot(2)
          } else {
            assert.throws(() => heap.replaceRoot(2), { code: 'EMPTY' })
          }
        }

        const drained = Array.from({ length: heap.size }, () => heap.pop())

        assert.equal(heap.size, 0)
        assert.ok(drained.every((x) => [1, 2, 3].includes(x)))
        assert.deepEqual(
          drained,
          drained.toSorted((a, b) => (min ? a - b : b - a)),
        )
        return [[1, 2, 3].map((value) => drained.filter((x) => x === value).length), removed]
      },
    )
  }
}

for (const [layouts, layoutArguments] of [
  [__BINARY_PRIORITY_QUEUE_LAYOUTS, []],
  [__K_PRIORITY_QUEUE_LAYOUTS, [3]],
  [__DENSE_INTEGER_PRIORITY_QUEUE_LAYOUTS, [3]],
]) {
  for (const [kind, factory] of Object.entries(layouts)) {
    const min = kind.endsWith('-min')

    register(
      'heap',
      { [kind]: factory },
      {
        model: 'PriorityQueue',
        constants: `Smallest = ${min ? 'TRUE' : 'FALSE'}`,
        actions: ['insert(a,1)', 'insert(b,2)', 'rekey(a,3)', 'pop', 'delete(a)'],
        depth: 5,
      },
      (make, history) => {
        const queue = make(...layoutArguments, numberOrder)
        const entries = new Map()
        const ordered = () => [...entries].toSorted((a, b) => (min ? a[1] - b[1] : b[1] - a[1]))

        let deleted = false

        for (const op of history) {
          deleted = false

          if (op <= 2 && !entries.has(op)) {
            queue.push(op, op)
            entries.set(op, op)
          }

          if (op === 3 && entries.has(1)) {
            queue.updateKey(3, 1)
            entries.set(1, 3)
          }

          if (op === 4 && entries.size) {
            const [[value, key]] = ordered()

            assert.deepEqual(queue.popEntry(), [key, value])
            entries.delete(value)
          }

          if (op === 5) {
            deleted = queue.delete(1)
            assert.equal(deleted, entries.delete(1))
          }
        }

        assert.equal(queue.size, entries.size)
        const residentKeys = [1, 2].map((value) => (queue.has(value) ? queue.keyOf(value) : 0))

        for (const [value, key] of entries) {
          assert.equal(queue.keyOf(value), key)
        }

        for (const [value, key] of ordered()) {
          assert.deepEqual(queue.popEntry(), [key, value])
        }

        return [residentKeys, deleted]
      },
    )
  }
}

register(
  'sampling',
  { 'reservoir-sampler': reservoirSampler },
  {
    model: 'Reservoir',
    actions: [...[0, 1, 2, 3, 4].map((i) => `add with draw word ${i}`), 'add with maximum word then 1'],
    depth: 5,
  },
  (factory, history) => {
    let word = 0
    let retry = false
    const sampler = factory(() => {
      const draw = retry ? 1 : word

      retry = true
      return draw / 2 ** 32
    }, 2)

    for (const [i, op] of history.entries()) {
      word = op === 6 ? 0xffffffff : op - 1
      retry = false
      sampler.add(i + 1)
    }

    return [sampler.seenCount(), sampler.snapshot()]
  },
)

register('cas', { contentAddressedStore }, membership([1, 2], 3, true), async (factory, history) => {
  const backend = inMemoryBackend()
  const store = factory({
    backend,
    magic: Uint8Array.of(1, 2, 3, 4),
    hash: (bytes) => bytes.toHex(),
  })
  const artifacts = [1, 2].map((i) => ({ payloadVersion: 1, packageHeader: Uint8Array.of(i), sections: [] }))

  for (const op of history) {
    const artifact = artifacts[op - 1]

    assert.equal(await store.add(artifact), store.addressOf(artifact))
  }

  const bits = []

  for (const [i, artifact] of artifacts.entries()) {
    const key = store.addressOf(artifact)

    bits.push(Number(await store.has(key)))
    assert.deepEqual((await store.get(key))?.packageHeader, bits[i] ? artifact.packageHeader : undefined)

    if (bits[i]) {
      backend.corrupt(key, Uint8Array.of(0))
      await assert.rejects(store.get(key), { code: 'ADDRESS_MISMATCH' })
    }
  }

  return [backend.setCount(), bits]
})

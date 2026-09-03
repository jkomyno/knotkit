import fc from 'fast-check'
import {
  type SegmentedTrie,
  deserializeSegmentedTrieJson,
  segmentedTrie,
  segmentedTrieCompressed,
  serializeSegmentedTrieJson,
} from 'src'
import { expectTypeOf, test } from 'vitest'
import { factories, throughJson } from './helpers/harness'
import { type ReferenceTrie, isSegmentPrefix, referenceTrie, sameEntry, sameKeySet } from './helpers/model'

/**
 * Small vocabulary, so generated keys collide and share leading segments
 * often: the interesting trie shapes are shared paths, empty segments, and
 * keys that prefix each other.
 */
const WORDS = ['a', 'b', 'ab', '', 'c'] as const

const keyArb = fc.array(fc.constantFrom(...WORDS), { maxLength: 4 })

/** Distinct small integers, so values also survive JSON round trips. */
const valueArb = fc.integer({ min: 0, max: 999 })

const entriesArb = fc.array(
  fc.tuple(keyArb, valueArb).map(([segments, value]) => ({ segments, value })),
  {
    maxLength: 12,
  },
)

/** Set and delete requests applied to both the trie and the model. */
type Operation =
  | { readonly op: 'set'; readonly segments: readonly string[]; readonly value: number }
  | { readonly op: 'delete'; readonly segments: readonly string[] }

const operationsArb = fc.array(
  fc
    .tuple(fc.constantFrom('set', 'delete'), keyArb, valueArb)
    .map(([op, segments, value]): Operation => (op === 'set' ? { op, segments, value } : { op: 'delete', segments })),
  { maxLength: 32 },
)

const queriesArb = fc.array(keyArb, { maxLength: 8 })

/** Apply the generated operations to both implementations. */
const applyOperations = (
  trie: SegmentedTrie<number>,
  model: ReferenceTrie<number>,
  operations: readonly Operation[],
): void => {
  for (const operation of operations) {
    if (operation.op === 'set') {
      trie.set(operation.segments, operation.value)
      model.set(operation.segments, operation.value)
    } else {
      trie.delete(operation.segments)
      model.delete(operation.segments)
    }
  }
}

/** Every key worth probing after the operations: generated queries, every key the sequence mentioned, and the empty key. */
const probeKeys = (
  entries: readonly { readonly segments: readonly string[] }[],
  operations: readonly Operation[],
  queries: readonly (readonly string[])[],
): (readonly string[])[] => [
  ...queries,
  ...operations.map((operation) => operation.segments),
  ...entries.map((e) => e.segments),
  [],
]

describe.each(factories)('%s', (_name, create) => {
  test('agrees with the reference model', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, queriesArb, (entries, operations, queries) => {
        const trie = create(entries)
        const model = referenceTrie(entries)
        applyOperations(trie, model, operations)

        return (
          trie.size === model.size &&
          probeKeys(entries, operations, queries).every(
            (key) => trie.has(key) === model.has(key) && trie.get(key) === model.get(key),
          ) &&
          sameKeySet(trie.keys(), model.keys())
        )
      }),
    )
  })

  test('answers longestPrefix like the reference model', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, queriesArb, (entries, operations, queries) => {
        const trie = create(entries)
        const model = referenceTrie(entries)
        applyOperations(trie, model, operations)

        return queries.every((query) => sameEntry(trie.longestPrefix(query), model.longestPrefix(query)))
      }),
    )
  })

  test('resolves longestPrefix to a stored key that prefixes the query', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, queriesArb, (entries, operations, queries) => {
        const trie = create(entries)
        applyOperations(trie, referenceTrie(entries), operations)

        return queries.every((query) => {
          const match = trie.longestPrefix(query)

          return (
            match === undefined ||
            (trie.has(match.segments) &&
              trie.get(match.segments) === match.value &&
              isSegmentPrefix(match.segments, query))
          )
        })
      }),
    )
  })

  test('prefers the longest stored prefix of the query', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, queriesArb, (entries, operations, queries) => {
        const trie = create(entries)
        applyOperations(trie, referenceTrie(entries), operations)
        const storedKeys = [...trie.keys()]

        return queries.every((query) => {
          const match = trie.longestPrefix(query)

          if (match === undefined) {
            return storedKeys.every((key) => !isSegmentPrefix(key, query))
          }

          // A prefix of any given length is unique, so the longest stored
          // prefix is unambiguous: nothing stored may be strictly longer.
          return storedKeys.every((key) => !isSegmentPrefix(key, query) || key.length <= match.segments.length)
        })
      }),
    )
  })

  test('overwrites a value without changing the keys', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, (entries, operations) => {
        const trie = create(entries)
        applyOperations(trie, referenceTrie(entries), operations)
        const keys = [...trie.keys()]
        const size = trie.size

        if (keys.length === 0) {
          return true
        }

        const target = keys[0]
        trie.set(target, -1)

        return trie.size === size && trie.get(target) === -1 && sameKeySet(trie.keys(), keys)
      }),
    )
  })

  test('deletes exactly the addressed key', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, keyArb, (entries, operations, key) => {
        const trie = create(entries)
        applyOperations(trie, referenceTrie(entries), operations)

        const wasStored = trie.has(key)
        const keysBefore = [...trie.keys()]

        if (trie.delete(key) !== wasStored) {
          return false
        }

        if (!wasStored) {
          return sameKeySet(trie.keys(), keysBefore)
        }

        const keysAfter = [...trie.keys()]
        // The stored keys that still prefix the deleted key; the longest of them
        // is what longestPrefix must now resolve to.
        const remaining = keysAfter.filter((stored) => isSegmentPrefix(stored, key))
        const longestRemaining =
          remaining.length === 0
            ? undefined
            : remaining.reduce((best, stored) => (stored.length > best.length ? stored : best))

        return (
          trie.size === keysBefore.length - 1 &&
          !trie.has(key) &&
          trie.get(key) === undefined &&
          sameEntry(
            trie.longestPrefix(key),
            longestRemaining === undefined
              ? undefined
              : { segments: longestRemaining, value: trie.get(longestRemaining) },
          ) &&
          keysAfter.every((stored) => JSON.stringify(stored) !== JSON.stringify(key))
        )
      }),
    )
  })

  test('lists every stored key exactly once', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, (entries, operations) => {
        const trie = create(entries)
        const model = referenceTrie(entries)
        applyOperations(trie, model, operations)

        const canonical = [...trie.keys()].map((key) => JSON.stringify(key))

        return canonical.length === new Set(canonical).size && sameKeySet(trie.keys(), model.keys())
      }),
    )
  })

  test('repeats keys() and entries() identically on every call', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, (entries, operations) => {
        const trie = create(entries)
        applyOperations(trie, referenceTrie(entries), operations)

        return (
          JSON.stringify([...trie.keys()]) === JSON.stringify([...trie.keys()]) &&
          JSON.stringify([...trie.entries()]) === JSON.stringify([...trie.entries()])
        )
      }),
    )
  })

  test('pairs each entry with the value get reports', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, (entries, operations) => {
        const trie = create(entries)
        applyOperations(trie, referenceTrie(entries), operations)

        const entriesList = [...trie.entries()]

        return (
          entriesList.length === trie.size &&
          entriesList.every((e) => trie.has(e.segments) && trie.get(e.segments) === e.value) &&
          sameKeySet(
            entriesList.map((e) => e.segments),
            [...trie.keys()],
          )
        )
      }),
    )
  })

  test('round-trips through serialization', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, queriesArb, (entries, operations, queries) => {
        const trie = create(entries)
        applyOperations(trie, referenceTrie(entries), operations)
        const before = [...trie.entries()]

        const restored = deserializeSegmentedTrieJson(serializeSegmentedTrieJson(trie), create)

        return (
          restored.size === trie.size &&
          // Replay restores the iteration order exactly, not just the key set.
          JSON.stringify([...restored.entries()]) === JSON.stringify(before) &&
          probeKeys(entries, operations, queries).every(
            (key) => restored.has(key) === trie.has(key) && restored.get(key) === trie.get(key),
          ) &&
          queries.every((query) => sameEntry(restored.longestPrefix(query), trie.longestPrefix(query)))
        )
      }),
    )
  })

  test('re-serializes a restored trie identically', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, (entries, operations) => {
        const trie = create(entries)
        applyOperations(trie, referenceTrie(entries), operations)

        const serialized = serializeSegmentedTrieJson(trie)

        return (
          JSON.stringify(serializeSegmentedTrieJson(deserializeSegmentedTrieJson(serialized, create))) ===
          JSON.stringify(serialized)
        )
      }),
    )
  })

  test('captures a serialized value that later mutations cannot change', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, (entries, operations) => {
        const trie = create(entries)
        applyOperations(trie, referenceTrie(entries), operations)

        const serialized = serializeSegmentedTrieJson(trie)
        const captured = JSON.stringify(serialized)

        for (const e of trie.entries()) {
          trie.delete(e.segments)
        }

        return trie.size === 0 && JSON.stringify(serialized) === captured
      }),
    )
  })

  test('restores an equivalent structure through JSON', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, queriesArb, (entries, operations, queries) => {
        const trie = create(entries)
        applyOperations(trie, referenceTrie(entries), operations)

        const restored = deserializeSegmentedTrieJson(throughJson(serializeSegmentedTrieJson(trie)), create)

        return (
          restored.size === trie.size &&
          JSON.stringify([...restored.entries()]) === JSON.stringify([...trie.entries()]) &&
          queries.every((query) => sameEntry(restored.longestPrefix(query), trie.longestPrefix(query)))
        )
      }),
    )
  })
})

describe('cross-implementation equivalence', () => {
  test('produces the same entries and answers in either layout', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, queriesArb, (entries, operations, queries) => {
        const plain = segmentedTrie(entries)
        const compressed = segmentedTrieCompressed(entries)
        applyOperations(plain, referenceTrie(entries), operations)
        applyOperations(compressed, referenceTrie(entries), operations)

        return (
          plain.size === compressed.size &&
          // The same insertion sequence lands in the same child order in both
          // layouts, so the walks agree entry for entry.
          JSON.stringify([...plain.entries()]) === JSON.stringify([...compressed.entries()]) &&
          probeKeys(entries, operations, queries).every(
            (key) => plain.has(key) === compressed.has(key) && plain.get(key) === compressed.get(key),
          ) &&
          queries.every((query) => sameEntry(plain.longestPrefix(query), compressed.longestPrefix(query)))
        )
      }),
    )
  })

  test('keeps the layouts equivalent when entries arrive late', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, queriesArb, (entries, operations, queries) => {
        const plain = segmentedTrie<number>()
        const compressed = segmentedTrieCompressed<number>()

        for (const e of entries) {
          plain.set(e.segments, e.value)
          compressed.set(e.segments, e.value)
        }

        applyOperations(plain, referenceTrie(), operations)
        applyOperations(compressed, referenceTrie(), operations)

        return (
          plain.size === compressed.size &&
          JSON.stringify([...plain.entries()]) === JSON.stringify([...compressed.entries()]) &&
          queries.every((query) => sameEntry(plain.longestPrefix(query), compressed.longestPrefix(query)))
        )
      }),
    )
  })

  test('serializes either layout with the same entry data', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, (entries, operations) => {
        const plain = segmentedTrie(entries)
        const compressed = segmentedTrieCompressed(entries)
        applyOperations(plain, referenceTrie(entries), operations)
        applyOperations(compressed, referenceTrie(entries), operations)

        const plainSerialized = serializeSegmentedTrieJson(plain)
        const compressedSerialized = serializeSegmentedTrieJson(compressed)

        return (
          plainSerialized.kind === 'uncompressed' &&
          compressedSerialized.kind === 'compressed' &&
          JSON.stringify(plainSerialized.entries) === JSON.stringify(compressedSerialized.entries)
        )
      }),
    )
  })

  test('restores one serialized value into either layout', () => {
    fc.assert(
      fc.property(entriesArb, operationsArb, queriesArb, (entries, operations, queries) => {
        const source = segmentedTrie(entries)
        applyOperations(source, referenceTrie(entries), operations)

        const serialized = serializeSegmentedTrieJson(source)
        const intoPlain = deserializeSegmentedTrieJson(serialized, segmentedTrie)
        const intoCompressed = deserializeSegmentedTrieJson(serialized, segmentedTrieCompressed)

        return (
          intoPlain.size === source.size &&
          intoCompressed.size === source.size &&
          JSON.stringify([...intoPlain.entries()]) === JSON.stringify([...source.entries()]) &&
          JSON.stringify([...intoCompressed.entries()]) === JSON.stringify([...source.entries()]) &&
          queries.every(
            (query) =>
              sameEntry(intoPlain.longestPrefix(query), source.longestPrefix(query)) &&
              sameEntry(intoCompressed.longestPrefix(query), source.longestPrefix(query)),
          )
        )
      }),
    )
  })
})

type Model = ReferenceTrie<number>
type Real = SegmentedTrie<number>

/**
 * Model commands run outside a test block, so they report failures by throwing
 * rather than through `expect`. `modelRun` surfaces the throw together with
 * the command sequence that produced it.
 */
const invariant = (condition: boolean, message: string): void => {
  if (!condition) {
    throw new Error(`Segmented trie diverged from the model: ${message}`)
  }
}

const setCommand = (segments: readonly string[], value: number): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    real.set(segments, value)
    model.set(segments, value)

    invariant(real.has(segments), `has(${JSON.stringify(segments)}) after set`)
    invariant(real.get(segments) === value, `get(${JSON.stringify(segments)}) did not return the value just set`)
    invariant(real.size === model.size, `size ${real.size} !== ${model.size}`)
  },
  toString: () => `set(${JSON.stringify(segments)}, ${value})`,
})

const overwriteCommand = (index: number, value: number): fc.Command<Model, Real> => ({
  check: (model) => model.size > 0,
  run: (model, real) => {
    const segments = model.keys()[index % model.size]
    const size = real.size

    real.set(segments, value)
    model.set(segments, value)

    invariant(real.size === size, `an overwrite changed size to ${real.size}`)
    invariant(real.get(segments) === value && model.get(segments) === value, `overwrite of ${JSON.stringify(segments)}`)
  },
  toString: () => `overwrite(#${index}, ${value})`,
})

const deleteCommand = (segments: readonly string[]): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    const removed = real.delete(segments)

    invariant(removed === model.delete(segments), `delete(${JSON.stringify(segments)}) returned ${removed}`)
    invariant(real.size === model.size, `size ${real.size} !== ${model.size}`)
    invariant(!real.has(segments), `has(${JSON.stringify(segments)}) after delete`)
  },
  toString: () => `delete(${JSON.stringify(segments)})`,
})

const getCommand = (segments: readonly string[]): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    invariant(real.get(segments) === model.get(segments), `get(${JSON.stringify(segments)})`)
    invariant(real.has(segments) === model.has(segments), `has(${JSON.stringify(segments)})`)
  },
  toString: () => `get(${JSON.stringify(segments)})`,
})

const longestPrefixCommand = (query: readonly string[]): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    invariant(
      sameEntry(real.longestPrefix(query), model.longestPrefix(query)),
      `longestPrefix(${JSON.stringify(query)})`,
    )
  },
  toString: () => `longestPrefix(${JSON.stringify(query)})`,
})

const keysCommand = (): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    const keys = [...real.keys()]

    invariant(keys.length === real.size, `keys() yielded ${keys.length} of ${real.size}`)
    invariant(sameKeySet(keys, model.keys()), 'keys() disagrees with the model key set')
  },
  toString: () => 'keys()',
})

const entriesCommand = (): fc.Command<Model, Real> => ({
  check: () => true,
  run: (_model, real) => {
    const entries = [...real.entries()]

    invariant(
      entries.length === real.size && entries.every((e) => real.get(e.segments) === e.value),
      'entries() disagrees with get()',
    )
  },
  toString: () => 'entries()',
})

const serializationCommand = (): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    const serialized = serializeSegmentedTrieJson(real)
    const restored = deserializeSegmentedTrieJson(serialized)

    invariant(restored.size === real.size, `restored size ${restored.size} !== ${real.size}`)
    invariant(
      JSON.stringify([...restored.entries()]) === JSON.stringify([...real.entries()]),
      'the serialization round trip changed the iteration order',
    )
    invariant(sameKeySet(restored.keys(), model.keys()), 'the round trip disagrees with the model key set')
  },
  toString: () => 'deserializeSegmentedTrieJson(serializeSegmentedTrieJson())',
})

const commandsArb = fc.commands<Model, Real>(
  [
    fc.tuple(keyArb, valueArb).map(([segments, value]) => setCommand(segments, value)),
    fc.tuple(fc.nat(), valueArb).map(([index, value]) => overwriteCommand(index, value)),
    keyArb.map((segments) => deleteCommand(segments)),
    keyArb.map((segments) => getCommand(segments)),
    keyArb.map((query) => longestPrefixCommand(query)),
    fc.constant(keysCommand()),
    fc.constant(entriesCommand()),
    fc.constant(serializationCommand()),
  ],
  { size: '+1' },
)

describe.each(factories)('%s command sequences', (_name, create) => {
  test('follow the reference model', () => {
    fc.assert(
      fc.property(commandsArb, (commands) => {
        fc.modelRun(() => ({ model: referenceTrie<number>(), real: create<number>() }), commands)
      }),
    )
  })
})

describe('type surface', () => {
  class Animal {
    readonly name = 'animal'
  }

  class Dog extends Animal {
    readonly breed = 'labrador'
  }

  it('rejects unsound widening of mutable value types', () => {
    expectTypeOf<SegmentedTrie<Dog>>().not.toExtend<SegmentedTrie<Animal>>()
  })
})

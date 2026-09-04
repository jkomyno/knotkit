import fc from 'fast-check'
import {
  type DisjointSet,
  type GrowableDisjointSet,
  deserializeDisjointSetJson,
  objectDisjointSet,
  serializeDisjointSetJson,
  structOfArraysDisjointSet,
} from 'src'
import { expectTypeOf, test } from 'vitest'
import { factories, throughJson } from './helpers/harness'
import { type ReferenceDisjointSet, referenceDisjointSet, samePartition } from './helpers/model'

/** Distinct elements to partition. */
const elementsArb = fc.uniqueArray(fc.integer({ min: 0, max: 64 }), { minLength: 1, maxLength: 32 })

/** Fewer elements, for properties that inspect every pair or triple. */
const smallElementsArb = fc.uniqueArray(fc.integer({ min: 0, max: 24 }), { minLength: 1, maxLength: 12 })

/** Unresolved union requests, turned into element pairs once the element count is known. */
const requestsArb = fc.array(fc.tuple(fc.nat(), fc.nat()), { maxLength: 64 })

type UnionRequest = readonly [number, number]

/** Resolve index requests against the generated elements, so every pair names present elements. */
const resolveUnions = (elements: readonly number[], requests: readonly UnionRequest[]): UnionRequest[] =>
  requests.map(([left, right]) => [elements[left % elements.length], elements[right % elements.length]] as const)

/** Apply every union request and return how many of them merged two distinct sets. */
const applyUnions = (set: DisjointSet<number>, unions: readonly UnionRequest[]): number => {
  let merges = 0

  for (const [x, y] of unions) {
    if (set.unite(x, y)) {
      merges += 1
    }
  }

  return merges
}

/** Check every invariant `sets` promises about the partition it returns. */
const isValidPartition = (set: DisjointSet<number>, elements: readonly number[]): boolean => {
  const sets = set.sets()
  const seen = new Set<number>()

  for (const [representative, members] of sets) {
    if (members.length === 0 || !members.includes(representative)) {
      return false
    }

    for (const member of members) {
      // Groups are disjoint, so no earlier group can have claimed this member.
      if (seen.has(member) || !set.has(member) || set.find(member) !== representative) {
        return false
      }

      seen.add(member)
    }
  }

  // The groups cover exactly the element set, one group per disjoint set.
  return sets.size === set.setCount && seen.size === set.size && elements.every((element) => seen.has(element))
}

describe.each(factories)('%s', (_name, create) => {
  test('keeps areConnected an equivalence relation', () => {
    fc.assert(
      fc.property(smallElementsArb, requestsArb, (elements, requests) => {
        const set = create(elements)
        applyUnions(set, resolveUnions(elements, requests))

        const reflexive = elements.every((x) => set.areConnected(x, x))

        const symmetric = elements.every((x) =>
          elements.every((y) => set.areConnected(x, y) === set.areConnected(y, x)),
        )

        const transitive = elements.every((x) =>
          elements.every(
            (y) => !set.areConnected(x, y) || elements.every((z) => !set.areConnected(y, z) || set.areConnected(x, z)),
          ),
        )

        return reflexive && symmetric && transitive
      }),
    )
  })

  test('agrees with the reference model', () => {
    fc.assert(
      fc.property(elementsArb, requestsArb, (elements, requests) => {
        const set = create(elements)
        const model = referenceDisjointSet(elements)

        const merges = resolveUnions(elements, requests).every(([x, y]) => set.unite(x, y) === model.unite(x, y))

        return (
          merges &&
          set.size === model.size &&
          set.setCount === model.setCount &&
          elements.every((x) => elements.every((y) => set.areConnected(x, y) === model.areConnected(x, y))) &&
          samePartition(set.sets().values(), model.partition())
        )
      }),
    )
  })

  test('agrees with the reference model when elements arrive late', () => {
    fc.assert(
      fc.property(elementsArb, requestsArb, (elements, requests) => {
        const set = create<number>()
        const model = referenceDisjointSet<number>()

        const grows = elements.every((element) => {
          set.add(element)
          model.add(element)

          return set.size === model.size && set.setCount === model.setCount && set.has(element)
        })

        const merges = resolveUnions(elements, requests).every(([x, y]) => set.unite(x, y) === model.unite(x, y))

        return (
          grows && merges && set.setCount === model.setCount && samePartition(set.sets().values(), model.partition())
        )
      }),
    )
  })

  test('keeps sets a partition of the element set', () => {
    fc.assert(
      fc.property(elementsArb, requestsArb, (elements, requests) => {
        const set = create(elements)
        applyUnions(set, resolveUnions(elements, requests))

        return isValidPartition(set, elements)
      }),
    )
  })

  test('derives setCount from the merges that happened', () => {
    fc.assert(
      fc.property(elementsArb, requestsArb, (elements, requests) => {
        const set = create(elements)
        const merges = applyUnions(set, resolveUnions(elements, requests))

        return set.setCount === set.size - merges && set.setCount >= 1 && set.setCount <= set.size
      }),
    )
  })

  test('resolves every member of a set to one representative', () => {
    fc.assert(
      fc.property(elementsArb, requestsArb, (elements, requests) => {
        const set = create(elements)
        applyUnions(set, resolveUnions(elements, requests))

        return elements.every((element) => {
          const representative = set.find(element)

          return (
            set.has(representative) &&
            // find is idempotent, and a representative represents itself.
            set.find(element) === representative &&
            set.find(representative) === representative &&
            set.areConnected(element, representative)
          )
        })
      }),
    )
  })

  test('iterates every element once, in insertion order', () => {
    fc.assert(
      fc.property(elementsArb, requestsArb, (elements, requests) => {
        const set = create<number>()

        for (const element of elements) {
          set.add(element)
        }

        const beforeMerges = [...set.elements()]

        applyUnions(set, resolveUnions(elements, requests))

        const afterMerges = [...set.elements()]

        return (
          beforeMerges.length === set.size &&
          afterMerges.length === set.size &&
          beforeMerges.every((element, index) => element === elements[index]) &&
          afterMerges.every((element, index) => element === elements[index])
        )
      }),
    )
  })

  test('round-trips through serialization', () => {
    fc.assert(
      fc.property(elementsArb, requestsArb, (elements, requests) => {
        const set = create(elements)
        applyUnions(set, resolveUnions(elements, requests))

        const restored = deserializeDisjointSetJson(serializeDisjointSetJson(set), create)

        return (
          restored.size === set.size &&
          restored.setCount === set.setCount &&
          [...restored.elements()].every((element, index) => element === elements[index]) &&
          elements.every((x) => elements.every((y) => restored.areConnected(x, y) === set.areConnected(x, y))) &&
          samePartition(restored.sets().values(), set.sets().values())
        )
      }),
    )
  })

  test('re-serializes a restored structure identically', () => {
    fc.assert(
      fc.property(elementsArb, requestsArb, (elements, requests) => {
        const set = create(elements)
        applyUnions(set, resolveUnions(elements, requests))

        const serialized = serializeDisjointSetJson(set)
        const restored = deserializeDisjointSetJson(serialized, create)

        return JSON.stringify(serializeDisjointSetJson(restored)) === JSON.stringify(serialized)
      }),
    )
  })

  test('captures a serialized value that later merges cannot change', () => {
    fc.assert(
      fc.property(elementsArb, requestsArb, (elements, requests) => {
        const set = create(elements)
        applyUnions(set, resolveUnions(elements, requests))

        const serialized = serializeDisjointSetJson(set)
        const captured = JSON.stringify(serialized)

        // Collapse the whole structure into one set, which changes every partition
        // that was not already trivial.
        for (const element of elements) {
          set.unite(elements[0], element)
        }

        return set.setCount === 1 && JSON.stringify(serialized) === captured
      }),
    )
  })

  test('restores an equivalent structure through JSON', () => {
    fc.assert(
      fc.property(elementsArb, requestsArb, (elements, requests) => {
        const set = create(elements)
        applyUnions(set, resolveUnions(elements, requests))

        const restored = deserializeDisjointSetJson(throughJson(serializeDisjointSetJson(set)), create)

        return (
          restored.size === set.size &&
          restored.setCount === set.setCount &&
          samePartition(restored.sets().values(), set.sets().values())
        )
      }),
    )
  })
})

describe('cross-implementation equivalence', () => {
  test('produces the same partition and setCount', () => {
    fc.assert(
      fc.property(elementsArb, requestsArb, (elements, requests) => {
        const objectSet = objectDisjointSet(elements)
        const soaSet = structOfArraysDisjointSet(elements)

        const merges = resolveUnions(elements, requests).every(
          ([x, y]) => objectSet.unite(x, y) === soaSet.unite(x, y) && objectSet.setCount === soaSet.setCount,
        )

        return (
          merges &&
          objectSet.size === soaSet.size &&
          objectSet.setCount === soaSet.setCount &&
          elements.every((x) => elements.every((y) => objectSet.areConnected(x, y) === soaSet.areConnected(x, y))) &&
          samePartition(objectSet.sets().values(), soaSet.sets().values())
        )
      }),
    )
  })

  test('agrees when elements arrive after construction', () => {
    fc.assert(
      fc.property(elementsArb, requestsArb, (elements, requests) => {
        const objectSet = objectDisjointSet<number>()
        const soaSet = structOfArraysDisjointSet<number>()

        for (const element of elements) {
          objectSet.add(element)
          soaSet.add(element)
        }

        const merges = resolveUnions(elements, requests).every(([x, y]) => objectSet.unite(x, y) === soaSet.unite(x, y))

        return (
          merges &&
          objectSet.setCount === soaSet.setCount &&
          samePartition(objectSet.sets().values(), soaSet.sets().values())
        )
      }),
    )
  })

  test('serializes either implementation with identical partition data', () => {
    fc.assert(
      fc.property(elementsArb, requestsArb, (elements, requests) => {
        const objectSet = objectDisjointSet(elements)
        const soaSet = structOfArraysDisjointSet(elements)
        const unions = resolveUnions(elements, requests)

        applyUnions(objectSet, unions)
        applyUnions(soaSet, unions)

        const objectSerialized = serializeDisjointSetJson(objectSet)
        const soaSerialized = serializeDisjointSetJson(soaSet)

        return (
          objectSerialized.kind === 'object' &&
          soaSerialized.kind === 'struct-of-arrays' &&
          JSON.stringify(objectSerialized.elements) === JSON.stringify(soaSerialized.elements) &&
          JSON.stringify(objectSerialized.labels) === JSON.stringify(soaSerialized.labels)
        )
      }),
    )
  })

  test('restores one serialized value into either implementation', () => {
    fc.assert(
      fc.property(elementsArb, requestsArb, (elements, requests) => {
        const source = objectDisjointSet(elements)
        applyUnions(source, resolveUnions(elements, requests))

        const serialized = serializeDisjointSetJson(source)
        const intoObject = deserializeDisjointSetJson(serialized, objectDisjointSet)
        const intoSoA = deserializeDisjointSetJson(serialized, structOfArraysDisjointSet)

        return (
          intoObject.setCount === source.setCount &&
          intoSoA.setCount === source.setCount &&
          samePartition(intoObject.sets().values(), source.sets().values()) &&
          samePartition(intoSoA.sets().values(), source.sets().values()) &&
          samePartition(intoObject.sets().values(), intoSoA.sets().values())
        )
      }),
    )
  })
})

type Model = ReferenceDisjointSet<number>
type Real = GrowableDisjointSet<number>

/**
 * Model commands run outside a test block, so they report failures by throwing
 * rather than through `expect`. `modelRun` surfaces the throw together with the
 * command sequence that produced it.
 */
const invariant = (condition: boolean, message: string): void => {
  if (!condition) {
    throw new Error(`Disjoint set diverged from the model: ${message}`)
  }
}

/** Turn a generated index into one of the elements the model currently holds. */
const pick = (model: Model, index: number): number => model.elements[index % model.elements.length]

const addCommand = (element: number): fc.Command<Model, Real> => ({
  check: (model) => !model.has(element),
  run: (model, real) => {
    real.add(element)
    model.add(element)

    invariant(real.has(element), `has(${element}) after add`)
    invariant(real.size === model.size, `size ${real.size} !== ${model.size}`)
    invariant(real.setCount === model.setCount, `setCount ${real.setCount} !== ${model.setCount}`)
    invariant(real.find(element) === element, `find(${element}) is not its own representative`)
  },
  toString: () => `add(${element})`,
})

const duplicateAddCommand = (index: number): fc.Command<Model, Real> => ({
  check: (model) => model.size > 0,
  run: (model, real) => {
    const element = pick(model, index)
    const size = real.size
    const setCount = real.setCount
    let rejected = false

    try {
      real.add(element)
    } catch {
      rejected = true
    }

    invariant(rejected, `add(${element}) accepted a duplicate`)
    invariant(real.size === size, `a rejected add changed size to ${real.size}`)
    invariant(real.setCount === setCount, `a rejected add changed setCount to ${real.setCount}`)
  },
  toString: () => `add(duplicate #${index})`,
})

const uniteCommand = (left: number, right: number): fc.Command<Model, Real> => ({
  check: (model) => model.size > 0,
  run: (model, real) => {
    const x = pick(model, left)
    const y = pick(model, right)
    const merged = real.unite(x, y)

    invariant(merged === model.unite(x, y), `unite(${x}, ${y}) returned ${merged}`)
    invariant(real.size === model.size, `size ${real.size} !== ${model.size}`)
    invariant(real.setCount === model.setCount, `setCount ${real.setCount} !== ${model.setCount}`)
    invariant(real.areConnected(x, y), `${x} and ${y} are not connected after unite`)
  },
  toString: () => `unite(#${left}, #${right})`,
})

const areConnectedCommand = (left: number, right: number): fc.Command<Model, Real> => ({
  check: (model) => model.size > 0,
  run: (model, real) => {
    const x = pick(model, left)
    const y = pick(model, right)

    invariant(real.areConnected(x, y) === model.areConnected(x, y), `areConnected(${x}, ${y})`)
  },
  toString: () => `areConnected(#${left}, #${right})`,
})

const findCommand = (index: number): fc.Command<Model, Real> => ({
  check: (model) => model.size > 0,
  run: (model, real) => {
    const element = pick(model, index)
    const representative = real.find(element)

    invariant(real.has(representative), `find(${element}) returned an absent element`)
    invariant(model.areConnected(element, representative), `find(${element}) left its own set`)
    invariant(real.find(representative) === representative, `find(${element}) is not a fixed point`)
  },
  toString: () => `find(#${index})`,
})

const setsCommand = (): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    const sets = real.sets()

    invariant(sets.size === real.setCount, `sets returned ${sets.size} groups for setCount ${real.setCount}`)
    invariant(samePartition(sets.values(), model.partition()), 'sets disagrees with the model partition')
  },
  toString: () => 'sets()',
})

const elementsCommand = (): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    const iterated = [...real.elements()]

    invariant(iterated.length === model.size, `elements() yielded ${iterated.length} of ${model.size}`)
    invariant(
      iterated.every((element, index) => element === model.elements[index]),
      'elements() lost the insertion order',
    )
  },
  toString: () => 'elements()',
})

const serializationCommand = (): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    const serialized = serializeDisjointSetJson(real)
    const restored = deserializeDisjointSetJson(serialized)

    invariant(restored.size === real.size, `restored size ${restored.size} !== ${real.size}`)
    invariant(restored.setCount === real.setCount, `restored setCount ${restored.setCount} !== ${real.setCount}`)
    invariant(
      serialized.elements.every((element, index) => element === model.elements[index]),
      'serialization lost the insertion order',
    )
    invariant(
      samePartition(restored.sets().values(), model.partition()),
      'the serialization round trip changed the partition',
    )
  },
  toString: () => 'deserializeDisjointSetJson(serializeDisjointSetJson())',
})

const commandsArb = fc.commands<Model, Real>(
  [
    fc.integer({ min: 0, max: 40 }).map(addCommand),
    fc.tuple(fc.nat(), fc.nat()).map(([left, right]) => uniteCommand(left, right)),
    fc.tuple(fc.nat(), fc.nat()).map(([left, right]) => areConnectedCommand(left, right)),
    fc.nat().map(findCommand),
    fc.nat().map(duplicateAddCommand),
    fc.constant(setsCommand()),
    fc.constant(elementsCommand()),
    fc.constant(serializationCommand()),
  ],
  { size: '+1' },
)

describe.each(factories)('%s command sequences', (_name, create) => {
  test('follow the reference model', () => {
    fc.assert(
      fc.property(commandsArb, (commands) => {
        fc.modelRun(() => ({ model: referenceDisjointSet<number>(), real: create<number>() }), commands)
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

  it('rejects unsound widening of mutable element types', () => {
    expectTypeOf<DisjointSet<Dog>>().not.toExtend<DisjointSet<Animal>>()
    expectTypeOf<GrowableDisjointSet<Dog>>().not.toExtend<GrowableDisjointSet<Animal>>()
  })
})

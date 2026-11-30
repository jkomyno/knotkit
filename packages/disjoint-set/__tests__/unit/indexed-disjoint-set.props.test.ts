import fc from 'fast-check'
import { describe, test } from 'bun:test'
import { type IndexedDisjointSet, indexedDisjointSet } from '../../src'
import { deserializeDisjointSetJson, serializeDisjointSetJson } from '../../src/wire'
import { type ReferenceDisjointSet, referenceDisjointSet, samePartition } from './helpers/model'

const sizeArb = fc.integer({ min: 1, max: 64 })
const requestsArb = fc.array(fc.tuple(fc.nat(), fc.nat()), { maxLength: 128 })

type Model = ReferenceDisjointSet<number>
type Real = IndexedDisjointSet

const appendCommand = (): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    const next = model.size

    model.add(next)
    const appended = real.append()

    if (appended !== next || real.size !== model.size || real.setCount !== model.setCount) {
      throw new Error('Indexed disjoint set diverged after appending the next index')
    }
  },
  toString: () => 'add(size)',
})

const uniteCommand = (left: number, right: number): fc.Command<Model, Real> => ({
  check: (model) => model.size > 0,
  run: (model, real) => {
    const x = left % model.size
    const y = right % model.size

    if (real.unite(x, y) !== model.unite(x, y)) {
      throw new Error(`Indexed disjoint set diverged on unite(${x}, ${y})`)
    }
  },
  toString: () => `unite(#${left}, #${right})`,
})

const inspectCommand = (): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    const restored = deserializeDisjointSetJson(serializeDisjointSetJson(real))

    if (
      restored.kind !== 'indexed' ||
      restored.size !== model.size ||
      restored.setCount !== model.setCount ||
      !samePartition(restored.sets().values(), model.partition())
    ) {
      throw new Error('Indexed disjoint set diverged during inspection and serialization')
    }
  },
  toString: () => 'inspect and serializeDisjointSetJson',
})

const commandsArb = fc.commands<Model, Real>(
  [
    fc.constant(appendCommand()),
    fc.tuple(fc.nat(), fc.nat()).map(([left, right]) => uniteCommand(left, right)),
    fc.constant(inspectCommand()),
  ],
  { size: '+1' },
)

describe('indexedDisjointSet properties', () => {
  test('agrees with the reference model', () => {
    fc.assert(
      fc.property(sizeArb, requestsArb, (size, requests) => {
        const elements = Array.from({ length: size }, (_, index) => index)
        const set = indexedDisjointSet(size)
        const model = referenceDisjointSet(elements)
        const mergesAgree = requests.every(([left, right]) => {
          const x = left % size
          const y = right % size

          return set.unite(x, y) === model.unite(x, y)
        })

        return (
          mergesAgree &&
          set.size === model.size &&
          set.setCount === model.setCount &&
          elements.every((x) => elements.every((y) => set.areConnected(x, y) === model.areConnected(x, y))) &&
          samePartition(set.sets().values(), model.partition())
        )
      }),
    )
  })

  test('round-trips through JSON', () => {
    fc.assert(
      fc.property(sizeArb, requestsArb, (size, requests) => {
        const set = indexedDisjointSet(size)

        for (const [left, right] of requests) {
          set.unite(left % size, right % size)
        }

        const decoded: unknown = JSON.parse(JSON.stringify(serializeDisjointSetJson(set)))
        const restored = deserializeDisjointSetJson(decoded, {
          isElement: (value): value is number => typeof value === 'number',
        })

        return (
          restored.kind === 'indexed' &&
          restored.size === set.size &&
          restored.setCount === set.setCount &&
          samePartition(restored.sets().values(), set.sets().values())
        )
      }),
    )
  })

  test('appends a dense suffix without changing existing connectivity', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 64 }), fc.integer({ min: 0, max: 64 }), (initialSize, appendCount) => {
        const set = indexedDisjointSet(initialSize)

        if (initialSize > 1) {
          set.unite(0, initialSize - 1)
        }

        for (let index = initialSize; index < initialSize + appendCount; index += 1) {
          if (set.append() !== index) {
            return false
          }
        }

        return (
          set.size === initialSize + appendCount &&
          set.setCount === initialSize + appendCount - (initialSize > 1 ? 1 : 0) &&
          [...set.elements()].every((element, index) => element === index) &&
          (initialSize <= 1 || set.areConnected(0, initialSize - 1))
        )
      }),
    )
  })

  test('follows the reference model across generated operation sequences', () => {
    fc.assert(
      fc.property(commandsArb, (commands) => {
        fc.modelRun(() => ({ model: referenceDisjointSet<number>(), real: indexedDisjointSet(0) }), commands)
      }),
    )
  })
})

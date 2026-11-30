import fc from 'fast-check'
import { layoutRows } from 'knotkit/testing'
import { describe, expect, it } from 'bun:test'
import { E_GRAPH_KINDS, __E_GRAPH_LAYOUTS } from '../../src'

const price = (op: string) => (op === 'b' ? 4 : Number(op !== 'g'))

describe.each(layoutRows(E_GRAPH_KINDS, __E_GRAPH_LAYOUTS))('eGraph (%s)', (_kind, factory) => {
  it('agrees with explicit pairwise closure and bounded tree costs after every operation', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.nat(4), fc.nat(99), fc.nat(99)), { maxLength: 28 }), (ops) => {
        const graph = factory()
        const handles = [graph.add('a'), graph.add('b')]
        const terms = [
          { op: 'a', children: [] as number[] },
          { op: 'b', children: [] as number[] },
        ]
        const labels = [0, 1]

        function merge(a: number, b: number): boolean {
          const from = labels[b]
          const to = labels[a]

          if (from === to) {
            return false
          }

          for (let i = 0; i < labels.length; i++) {
            if (labels[i] === from) {
              labels[i] = to
            }
          }

          return true
        }

        for (const [action, u, v] of ops) {
          const a = u % terms.length
          const b = v % terms.length

          if (action < 2) {
            graph.unite(handles[a], handles[b])
            merge(a, b)
          } else {
            const op = action === 2 ? 'f' : 'g'
            const children = action === 4 ? [a, b] : [a]

            handles.push(
              graph.add(
                op,
                children.map((i) => handles[i]),
              ),
            )
            labels.push(terms.length)
            terms.push({ op, children })
          }

          let changed: boolean

          do {
            changed = false

            for (const [i, left] of terms.entries()) {
              for (const [j, right] of terms.entries()) {
                if (
                  left.op === right.op &&
                  left.children.length === right.children.length &&
                  left.children.every((c, k) => labels[c] === labels[right.children[k]])
                ) {
                  changed = merge(i, j) || changed
                }
              }
            }
          } while (changed)

          // Enumerate costs by height, independently of the implementation's frontier.
          let costs = labels.map(() => Infinity)
          const classCount = new Set(labels).size

          for (let height = 0; height < classCount; height++) {
            const next = [...costs]

            for (const [i, term] of terms.entries()) {
              const cost = term.children.reduce((sum, c) => sum + costs[labels[c]], price(term.op))

              next[labels[i]] = Math.min(next[labels[i]], cost)
            }

            costs = next
          }

          expect(graph.size).toBe(classCount)

          for (const [i, handle] of handles.entries()) {
            expect(graph.equivalent(handle, handles[a])).toBe(labels[i] === labels[a])
            expect(graph.extract(handle, price).cost).toBe(costs[labels[i]])
          }
        }
      }),
      { seed: 7511, numRuns: 100 },
    )
  })
})

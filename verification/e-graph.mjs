import assert from 'node:assert/strict'
import { eGraph } from 'knotkit/e-graph'

// Encode the complete unary tree as its leaf and the number of enclosing f terms.
function witness(expression) {
  let term = expression
  let depth = 0

  while (term.operator === 'f') {
    assert.equal(term.children.length, 1)
    assert.ok(depth < 4, 'A minimum positive-cost tree cannot repeat a class on a path')
    term = term.children[0]
    depth += 1
  }

  assert.equal(term.children.length, 0)
  assert.ok(term.operator === 'a' || term.operator === 'b')
  return [term.operator === 'a' ? 1 : 2, depth, expression.cost]
}

export const eGraphClosure = {
  pkg: 'e-graph',
  factory: 'eGraph',
  kinds: ['hash-consed'],
  model: 'EGraph',
  actions: ['unite a and b', 'unite f(a) and f(b)', 'unite a and f(a)', 'unite b and f(a)'],
  depth: 4,
  replay(history) {
    const graph = eGraph()
    const a = graph.add('a')
    const b = graph.add('b')
    const fa = graph.add('f', [a])
    const fb = graph.add('f', [b])
    const handles = [a, b, fa, fb]
    const pairs = [
      [a, b],
      [fa, fb],
      [a, fa],
      [b, fa],
    ]

    for (const op of history) {
      graph.unite(...pairs[op - 1])
    }

    const costs = { a: 1, b: 5, f: 1 }

    return [
      graph.size,
      handles.map((left) => handles.map((right) => graph.equivalent(left, right))),
      handles.map((root) => witness(graph.extract(root, (operator) => costs[operator]))),
    ]
  },
}

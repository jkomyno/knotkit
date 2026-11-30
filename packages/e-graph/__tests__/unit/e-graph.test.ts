import { captureError } from 'knotkit/testing'
import { describe, expect, it } from 'bun:test'
import { eGraph } from '../../src'

const price = (op: string) => (op === 'a' ? 9 : Number(op === 'b'))

describe('eGraph', () => {
  it('propagates a leaf merge through both enclosing levels and interns canonical children', () => {
    const graph = eGraph()
    const x = graph.add('x')
    const y = graph.add('x + 0')
    const fx = graph.add('sin', [x])
    const fy = graph.add('sin', [y])
    const gx = graph.add('cos', [fx])
    const gy = graph.add('cos', [fy])

    expect(graph.size).toBe(6)
    expect(graph.unite(x, y)).toBe(true)
    expect(graph.equivalent(gx, gy)).toBe(true)
    expect(graph.unite(fx, fy)).toBe(false)
    expect(graph.add('cos', [fy])).toBe(gx)
    expect(graph.size).toBe(3)
  })

  it('revisits earlier parents when a later term connects their children', () => {
    const graph = eGraph()
    const a = graph.add('a')
    const b = graph.add('b')
    const c = graph.add('c')
    const fa = graph.add('f', [a])
    const left = graph.add('g', [fa])
    const right = graph.add('g', [c])

    graph.unite(c, graph.add('f', [b]))
    expect(graph.equivalent(left, right)).toBe(false)
    graph.unite(a, b)
    expect(graph.equivalent(left, right)).toBe(true)
  })

  it('retains ordered operands, arity, and independent ownership', () => {
    const graph = eGraph()
    const a = graph.add('a')
    const b = graph.add('b')
    const pair = graph.add(',', [a, b])

    expect(graph.equivalent(pair, graph.add(',', [b, a]))).toBe(false)
    expect(graph.equivalent(pair, graph.add(',', [a]))).toBe(false)
    const foreign = eGraph().add('a')
    const size = graph.size

    for (const probe of [
      () => graph.add('x', [foreign]),
      () => graph.add('x', Array<typeof a>(1)),
      () => graph.unite(a, foreign),
      () => graph.equivalent(foreign, b),
      () => graph.extract(foreign, () => 1),
    ]) {
      expect(captureError(probe)).toMatchObject({ code: 'FOREIGN_CLASS' })
    }

    expect(graph.size).toBe(size)
  })

  it('charges repeated children per occurrence and changes the winner when prices change', () => {
    const graph = eGraph()
    const x = graph.add('x')
    const product = graph.add('×', [graph.add('2'), x])
    const sum = graph.add('+', [x, x])

    graph.unite(sum, product)
    const small = graph.extract(sum, (op) => Number(op === 'x'))

    expect([small.operator, small.cost]).toEqual(['×', 1])
    const cheap = graph.extract(product, (op) => (op === '×' ? 5 : 1))

    expect([cheap.operator, cheap.cost]).toEqual(['+', 3])
    expect(cheap.children.map((child) => child.operator)).toEqual(['x', 'x'])
  })

  it('extracts finite trees through zero-cost cycles and resolves ties deterministically', () => {
    const graph = eGraph()
    const a = graph.add('a')
    const b = graph.add('b')

    graph.unite(a, graph.add('f', [b]))
    graph.unite(b, graph.add('g', [a]))
    expect(graph.extract(a, price)).toEqual({
      operator: 'f',
      cost: 1,
      children: [{ operator: 'b', cost: 1, children: [] }],
    })
    graph.unite(a, b)
    expect(graph.extract(b, () => 0)).toEqual({ operator: 'a', cost: 0, children: [] })
  })

  it('rejects invalid prices and skips overflowing alternatives', () => {
    const graph = eGraph()
    const leaf = graph.add('x')
    const root = graph.add('+', [leaf, leaf])

    for (const cost of [-1, Number.NaN, Infinity]) {
      expect(captureError(() => graph.extract(root, () => cost))).toMatchObject({ code: 'INVALID_COST' })
    }

    expect(captureError(() => graph.extract(root, () => Number.MAX_VALUE))).toMatchObject({ code: 'COST_OVERFLOW' })
    graph.unite(root, graph.add('y'))
    expect(graph.extract(root, () => Number.MAX_VALUE).operator).toBe('y')
  })
})

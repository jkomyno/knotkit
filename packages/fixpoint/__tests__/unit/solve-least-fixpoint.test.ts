import { describe, expect, it } from 'bun:test'
import { type FixpointOptions, type FixpointStep, solveLeastFixpoint } from 'knotkit/fixpoint'
import { captureError } from 'knotkit/testing'

type Definition = 'A' | 'B' | 'null' | 'unused'
const schema = (allowNull: boolean): FixpointOptions<Definition, boolean> => ({
  roots: ['B'],
  bottom: false,
  lessThanOrEqual: (a, b) => !a || b,
  maxEvaluations: 20,
  equations: [
    {
      id: 'A',
      dependencies: ['B', 'null'],
      evaluate: (read) => read('B') || read('null'),
    },
    { id: 'B', dependencies: ['A', 'A'], evaluate: (read) => read('A') },
    { id: 'null', dependencies: [], evaluate: () => allowNull },
    { id: 'unused', dependencies: [], evaluate: () => true },
  ],
})

describe('solveLeastFixpoint', () => {
  it('returns the least answer for a cycle with and without a concrete null branch', () => {
    for (const allowNull of [true, false]) {
      expect(solveLeastFixpoint(schema(allowNull))).toEqual({
        status: 'converged',
        evaluations: allowNull ? 6 : 3,
        facts: new Map([
          ['B', allowNull],
          ['A', allowNull],
          ['null', allowNull],
        ]),
      })
    }
  })

  it('traces evaluation order and lists only newly enqueued IDs', () => {
    const trace: FixpointStep<Definition>[] = []

    solveLeastFixpoint({ ...schema(true), roots: ['null', 'B', 'B'], trace })

    expect(trace).toEqual([
      { id: 'null', changed: true, enqueued: [] },
      { id: 'B', changed: false, enqueued: [] },
      { id: 'A', changed: true, enqueued: ['B'] },
      { id: 'B', changed: true, enqueued: ['A'] },
      { id: 'A', changed: false, enqueued: [] },
    ])
  })

  it('uses the prepared definitions if the trace sink clears the input array', () => {
    const options = schema(true)
    const expected = solveLeastFixpoint(options)
    const equations = [...options.equations]
    const result = solveLeastFixpoint({
      ...options,
      equations,
      trace: {
        push: () => {
          equations.length = 0
        },
      },
    })

    expect(equations).toHaveLength(0)
    expect(result).toEqual(expected)
  })

  it('keeps discovered fact keys if the trace sink renames an equation', () => {
    const equation = { id: 'root', dependencies: [], evaluate: () => true }

    expect(
      solveLeastFixpoint({
        roots: ['root'],
        equations: [equation],
        bottom: false,
        lessThanOrEqual: (a, b) => !a || b,
        maxEvaluations: 1,
        trace: {
          push: () => {
            equation.id = 'renamed'
          },
        },
      }),
    ).toEqual({ status: 'converged', evaluations: 1, facts: new Map([['root', true]]) })
  })

  it('reschedules a self-dependency and distinguishes the exact budget from exhaustion', () => {
    const options: FixpointOptions<number, number> = {
      roots: [0],
      equations: [
        {
          id: 0,
          dependencies: [0],
          evaluate: (read) => Math.min(2, read(0) + 1),
        },
      ],
      bottom: 0,
      lessThanOrEqual: (a, b) => a <= b,
      maxEvaluations: 3,
    }

    expect(solveLeastFixpoint(options)).toEqual({
      status: 'converged',
      evaluations: 3,
      facts: new Map([[0, 2]]),
    })
    expect(solveLeastFixpoint({ ...options, maxEvaluations: 2 })).toEqual({
      status: 'budget-exhausted',
      evaluations: 2,
    })
    expect(solveLeastFixpoint({ ...options, maxEvaluations: 0 })).toEqual({
      status: 'budget-exhausted',
      evaluations: 0,
    })
    expect(solveLeastFixpoint({ ...options, roots: [], maxEvaluations: 0 })).toEqual({
      status: 'converged',
      evaluations: 0,
      facts: new Map(),
    })
  })

  it('queues each reader once on a shared change with many dependents', () => {
    const roots = Array.from({ length: 80 }, (_, index) => index + 1)
    const trace: FixpointStep<number>[] = []
    const evaluations = 2 * roots.length + 1
    const result = solveLeastFixpoint<number, boolean>({
      roots,
      equations: [
        { id: 0, dependencies: [], evaluate: () => true },
        ...roots.map((id) => ({
          id,
          dependencies: [0, 0],
          evaluate: (read: (id: number) => boolean) => read(0),
        })),
      ],
      bottom: false,
      lessThanOrEqual: (a, b) => !a || b,
      maxEvaluations: evaluations,
      trace,
    })

    expect(result).toEqual({
      status: 'converged',
      evaluations,
      facts: new Map([...roots, 0].map((id) => [id, true])),
    })
    expect(trace[roots.length]).toEqual({ id: 0, changed: true, enqueued: roots })
  })

  it('supports undefined as a reached fact', () => {
    expect(
      solveLeastFixpoint<number, undefined>({
        roots: [0],
        equations: [
          { id: 0, dependencies: [1], evaluate: (read) => read(1) },
          { id: 1, dependencies: [], evaluate: () => undefined },
        ],
        bottom: undefined,
        lessThanOrEqual: () => true,
        maxEvaluations: 2,
      }),
    ).toEqual({
      status: 'converged',
      evaluations: 2,
      facts: new Map([
        [0, undefined],
        [1, undefined],
      ]),
    })
  })

  it.each([-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])('rejects evaluation budget %s', (maxEvaluations) => {
    expect(captureError(() => solveLeastFixpoint({ ...schema(true), maxEvaluations }))).toMatchObject({
      moduleName: 'knotkit/fixpoint',
      code: 'INVALID_EVALUATION_BUDGET',
    })
  })

  it('rejects duplicate definitions even outside the dependency closure', () => {
    const options = schema(true)

    expect(
      captureError(() =>
        solveLeastFixpoint({
          ...options,
          equations: [...options.equations, options.equations[3]],
        }),
      ),
    ).toMatchObject({ code: 'DUPLICATE_EQUATION' })
  })

  it('rejects an unknown root and a reachable missing dependency before evaluating', () => {
    let called = false
    const options: FixpointOptions<string, boolean> = {
      roots: ['root'],
      equations: [
        {
          id: 'root',
          dependencies: ['missing'],
          evaluate: () => {
            called = true
            return true
          },
        },
      ],
      bottom: false,
      lessThanOrEqual: (a, b) => !a || b,
      maxEvaluations: 5,
    }

    expect(captureError(() => solveLeastFixpoint({ ...options, roots: ['missing'] }))).toMatchObject({
      code: 'UNKNOWN_ROOT',
    })
    expect(captureError(() => solveLeastFixpoint(options))).toMatchObject({
      code: 'UNKNOWN_DEPENDENCY',
    })
    expect(called).toBe(false)
  })

  it('rejects a read absent from the evaluated equation even if the ID is a root', () => {
    const options: FixpointOptions<string, boolean> = {
      roots: ['outside', 'root'],
      equations: [
        { id: 'root', dependencies: [], evaluate: (read) => read('outside') },
        { id: 'outside', dependencies: [], evaluate: () => true },
      ],
      bottom: false,
      lessThanOrEqual: (a, b) => !a || b,
      maxEvaluations: 3,
    }

    expect(captureError(() => solveLeastFixpoint(options))).toMatchObject({
      code: 'UNDECLARED_DEPENDENCY',
    })
  })

  it('rejects a fact that decreases during iteration', () => {
    const options: FixpointOptions<number, boolean> = {
      roots: [0],
      equations: [{ id: 0, dependencies: [0], evaluate: (read) => !read(0) }],
      bottom: false,
      lessThanOrEqual: (a, b) => !a || b,
      maxEvaluations: 3,
    }

    expect(captureError(() => solveLeastFixpoint(options))).toMatchObject({
      code: 'NON_ASCENDING_FACT',
    })
  })
})
